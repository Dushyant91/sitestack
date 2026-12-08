import { HarvestedMeta, HarvestedDomElement } from '../../engine/types';
import { getExtensionApi } from '../../shared/browser-api';

export interface IsolatedProbePayload {
  url: string;
  meta: HarvestedMeta[];
  dom: HarvestedDomElement[];
  resources: string[];
  isErrorPage?: boolean;
  errorCode?: string;
  protocols?: string[];
  serverTimings?: {
    name: string;
    description?: string;
    duration?: number;
    sourceUrl?: string;
    entryType?: 'navigation' | 'resource';
  }[];
}

/**
 * Harvests DOM meta tags, structural selectors, and ResourceTiming asset URLs
 * Strictly read-only: never alters DOM, never accesses user input or passwords.
 * Completely self-contained: contains no module-level closures or external function calls
 * so it can be safely serialized and injected via chrome.scripting.executeScript.
 */
export function harvestIsolatedSignals(): IsolatedProbePayload {
  const rawUrl = typeof window !== 'undefined' && window.location ? window.location.href : '';

  // Self-contained URL sanitizer matching shared/url.ts and network-probe.ts
  const SENSITIVE_PARAM_KEYS = new Set([
    'token', 'access_token', 'refreshtoken', 'refresh_token', 'id_token',
    'auth', 'authorization', 'key', 'api_key', 'apikey', 'access_key',
    'secret_key', 'private_key', 'public_key', 'secret', 'password',
    'passwd', 'pwd', 'passcode', 'pin', 'otp', 'oauth', 'csrf', 'xsrf',
    'csrf_token', 'xsrf_token', 'hash', 'hmac', 'magic_link', 'reset_token',
    'invite_code', 'verification_code', 'session', 'session_id', 'sessionid',
    'sess', 'jsessionid', 'phpsessid', 'aspsessionid', 'sid', 'cookie',
    'cookies', 'credential', 'credentials', 'code', 'state', 'nonce', 'sig',
    'signature', 'jwt', 'bearer', 'private', 'client_secret',
    'email', 'e-mail', 'e_mail', 'mail', 'user', 'username', 'user_name',
    'user_id', 'userid', 'uid', 'account', 'account_id', 'accountid',
    'member', 'member_id', 'customer', 'customer_id', 'client_id', 'login',
    'profile', 'profile_id', 'subscriber', 'subscriber_id', 'phone',
    'phone_number', 'mobile', 'tel', 'name', 'full_name', 'fullname',
    'first_name', 'firstname', 'last_name', 'lastname', 'address', 'street',
    'zip', 'postal', 'dob', 'ssn',
    'fbclid', 'gclid', 'gclsrc', 'dclid', 'msclkid', 'twclid', 'yclid',
    'ttclid', 'sc_lid', 'mc_cid', 'mc_eid', '_ga', '_gl', '_hsenc',
    '_hsmi', '_openstat', 'igshid', 'si', 'ref', 'ref_src', 'ref_url',
    'referrer'
  ]);

  const COMPOUND_SENSITIVE_PATTERN =
    /(?:^|[_-])(?:auth|token|secret|password|passwd|pwd|session|sess|apikey|api_key|credential|signature|jwt|bearer|email|mail|userid|user_id|uid|account|phone|mobile|ssn|dob|oauth|otp|csrf|xsrf|private|hash)(?:[_-]|$)/i;
  const PUBLIC_MEASUREMENT_ID_PATTERN = /^(?:G-[A-Z0-9]+|GTM-[A-Z0-9]+|UA-[0-9]+-[0-9]+)$/i;
  const SAFE_VERSION_PATTERN =
    /^[0-9]+(?:\.[0-9]+)+(?:-(?:dev\.[0-9]+|beta[0-9]+(?:-[0-9]+)?|rc(?:\.[0-9]+|[0-9]+)|alpha[0-9]+(?:-[0-9]+)?))?$/i;
  const EMAIL_VALUE_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
  const JWT_VALUE_PATTERN = /^eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}$/;
  const BEARER_VALUE_PATTERN = /^bearer\s+\S+/i;
  const NON_HTTP_INTERNAL_PREFIXES = [
    'about:', 'chrome:', 'chrome-error:', 'chrome-extension:', 'moz-extension:',
    'edge:', 'edge-error:', 'brave:', 'brave-error:', 'devtools:', 'resource:',
    'view-source:', 'file:'
  ];

  function isSensitiveParam(rawKey: string, rawVal?: string): boolean {
    if (!rawKey || typeof rawKey !== 'string') return false;
    let decodedKey = rawKey;
    try {
      decodedKey = decodeURIComponent(rawKey);
    } catch {
      // Keep rawKey on malformed encoding
    }
    const key = decodedKey.toLowerCase().trim();
    if (!key) return false;

    if (key.startsWith('utm_')) return true;
    if (SENSITIVE_PARAM_KEYS.has(key)) return true;
    if (COMPOUND_SENSITIVE_PATTERN.test(key)) return true;

    if (rawVal && typeof rawVal === 'string') {
      let decodedValCheck = rawVal.trim();
      try {
        decodedValCheck = decodeURIComponent(decodedValCheck);
      } catch {
        // Keep trimmed value
      }
      if (
        EMAIL_VALUE_PATTERN.test(decodedValCheck) ||
        JWT_VALUE_PATTERN.test(decodedValCheck) ||
        BEARER_VALUE_PATTERN.test(decodedValCheck)
      ) {
        return true;
      }
    }

    if (key === 'id' || key === 'tid') {
      if (!rawVal || typeof rawVal !== 'string') return true;
      let decodedVal = rawVal.trim();
      try {
        decodedVal = decodeURIComponent(decodedVal);
      } catch {
        // Keep trimmed value
      }
      if (!PUBLIC_MEASUREMENT_ID_PATTERN.test(decodedVal)) return true;
    }

    if (key === 'v') return true;

    if (key === 'ver') {
      if (!rawVal || typeof rawVal !== 'string') return true;
      let decodedVal = rawVal.trim();
      try {
        decodedVal = decodeURIComponent(decodedVal);
      } catch {
        // Keep trimmed value
      }
      if (!SAFE_VERSION_PATTERN.test(decodedVal)) return true;
    }

    return false;
  }

  function sanitizeMalformed(raw: string): string {
    const noHash = raw.split('#')[0];
    if (!noHash) return '';
    const qIndex = noHash.indexOf('?');
    if (qIndex === -1) return noHash;

    const base = noHash.slice(0, qIndex);
    const query = noHash.slice(qIndex + 1);
    const pairs = query.split(/[&;]/);
    const cleanPairs: string[] = [];

    for (let i = 0; i < pairs.length; i++) {
      const pair = pairs[i];
      if (!pair) continue;
      const eqIndex = pair.indexOf('=');
      const k = eqIndex === -1 ? pair : pair.slice(0, eqIndex);
      const v = eqIndex === -1 ? '' : pair.slice(eqIndex + 1);
      if (!isSensitiveParam(k, v)) {
        cleanPairs.push(pair);
      }
    }

    return cleanPairs.length > 0 ? `${base}?${cleanPairs.join('&')}` : base;
  }

  function sanitizeUrl(inputUrl: string): string {
    if (!inputUrl || typeof inputUrl !== 'string') return '';
    const trimmed = inputUrl.trim();
    if (!trimmed) return '';

    const lowerTrimmed = trimmed.toLowerCase();
    if (
      lowerTrimmed.startsWith('data:') ||
      lowerTrimmed.startsWith('blob:') ||
      lowerTrimmed.startsWith('javascript:') ||
      lowerTrimmed.startsWith('mailto:') ||
      lowerTrimmed.startsWith('tel:')
    ) {
      return '';
    }

    const noHash = trimmed.split('#')[0];
    if (!noHash) return '';

    const lowerNoHash = noHash.toLowerCase();
    for (let i = 0; i < NON_HTTP_INTERNAL_PREFIXES.length; i++) {
      if (lowerNoHash.startsWith(NON_HTTP_INTERNAL_PREFIXES[i])) {
        return noHash.split('?')[0];
      }
    }

    const isProtocolRelative = noHash.startsWith('//');
    const isRelative = !isProtocolRelative && !/^https?:\/\//i.test(noHash);
    const DUMMY_BASE = 'https://sitestack-relative.local';

    try {
      const urlToParse = isProtocolRelative
        ? `https:${noHash}`
        : isRelative
          ? `${DUMMY_BASE}${noHash.startsWith('/') ? '' : '/'}${noHash}`
          : noHash;

      const parsed = new URL(urlToParse);
      parsed.username = '';
      parsed.password = '';

      const cleanParams = new URLSearchParams();
      parsed.searchParams.forEach((val, key) => {
        if (!isSensitiveParam(key, val)) {
          cleanParams.append(key, val);
        }
      });

      const search = cleanParams.toString();
      const searchSuffix = search ? `?${search}` : '';

      if (isRelative) {
        const path = noHash.startsWith('/') ? parsed.pathname : parsed.pathname.replace(/^\//, '');
        return `${path}${searchSuffix}`;
      }

      if (isProtocolRelative) {
        return `//${parsed.host}${parsed.pathname}${searchSuffix}`;
      }

      return `${parsed.protocol}//${parsed.host}${parsed.pathname}${searchSuffix}`;
    } catch {
      return sanitizeMalformed(noHash);
    }
  }

  const url = sanitizeUrl(rawUrl);

  // 0. Detect Browser-Generated Network/Connection Error Pages (Chrome, Brave, Edge, Firefox)
  try {
    const docHref = rawUrl;
    const docUri = typeof document !== 'undefined' ? (document.documentURI || '') : '';
    const docProtocol = typeof window !== 'undefined' && window.location ? window.location.protocol : '';

    let isErrorPage = false;
    let errorCode: string | undefined;

    if (
      docProtocol === 'chrome-error:' ||
      docHref.startsWith('chrome-error://') ||
      docUri.startsWith('chrome-error://') ||
      docHref.startsWith('edge-error://') ||
      docUri.startsWith('edge-error://') ||
      docHref.startsWith('brave-error://') ||
      docUri.startsWith('brave-error://')
    ) {
      isErrorPage = true;
      errorCode = 'BROWSER_ERROR_PAGE';
    } else if (
      docHref.startsWith('about:neterror') ||
      docUri.startsWith('about:neterror') ||
      docHref.startsWith('about:certerror') ||
      docUri.startsWith('about:certerror')
    ) {
      isErrorPage = true;
      errorCode =
        docHref.startsWith('about:certerror') || docUri.startsWith('about:certerror')
          ? 'CERTERROR'
          : 'NETERROR';
    }

    if (typeof document !== 'undefined') {
      const errorEl = document.querySelector('.error-code, [jscontent="errorCode"], #main-frame-error .error-code');
      if (errorEl) {
        const text = (errorEl.textContent || '').trim();
        if (
          text.startsWith('ERR_') ||
          text.startsWith('DNS_PROBE_') ||
          text.startsWith('NET::ERR_')
        ) {
          isErrorPage = true;
          errorCode = text;
        }
      } else if (document.getElementById('main-frame-error')) {
        isErrorPage = true;
        errorCode = 'ERR_CONNECTION_FAILED';
      } else if (
        document.getElementById('errorPageContainer') ||
        document.body?.classList?.contains('neterror') ||
        document.body?.classList?.contains('certerror')
      ) {
        isErrorPage = true;
        errorCode = document.body?.classList?.contains('certerror') ? 'CERTERROR' : 'NETERROR';
      }
    }

    if (isErrorPage) {
      return {
        url,
        meta: [],
        dom: [],
        resources: [],
        isErrorPage: true,
        errorCode,
      };
    }
  } catch {
    // Graceful fallback if DOM is in restricted state
  }

  /**
   * Known structural DOM selectors to probe without parsing full page body.
   * Declared strictly inside function body to ensure self-contained serialization.
   */
  const PROBE_SELECTORS = [
    '#__next',
    'script#__NEXT_DATA__',
    'meta[name="next-head-count"]',
    'link[href*="/_next/static/"]',
    'link[data-precedence="next"]',
    '[data-reactroot]',
    '[data-reactid]',
    '[data-react-checksum]',
    '[ng-version]',
    'app-root',
    'adev-root',
    '[ng-app]',
    '[ng-server-context]',
    '[data-v-app]',
    '#__nuxt',
    'script#__NUXT_DATA__',
    'html[data-n-head]',
    '[data-sveltekit-preload-data]',
    '[data-sveltekit-preload-code]',
    'script[data-sveltekit-fetched]',
    'div#__docusaurus',
    'nav[class*="navbar--fixed-top"]',
    'astro-island',
    'link[href*="/_astro/"]',
    'script[src*="/build/_shared/chunk-"]',
    'div#___gatsby',
    'div#gatsby-focus-wrapper',
    '[x-data]',
    '[x-init]',
    '[hx-get]',
    '[hx-post]',
    '[hx-target]',
    'meta[name="generator"][content*="Hugo"]',
    'link[type="application/atom+xml"][title*="Jekyll"]',
    'meta[name="generator"][content*="Eleventy"]',
    '[q\\:container]',
    '[q\\:key]',
    '[q\\:version]',
    '[q\\:container][q\\:city]',
    '[data-solid-start]',
    '[data-preact-root]',
    '[data-preact]',
    '.ember-view',
    '.ember-application',
    '[data-stencil-build]',
    '#ghost-portal-root',
    'html[data-authenticated-account]',
    'body.woocommerce',
    'body.woocommerce-page',
    'body.woocommerce-js',
    'body.woocommerce-active',
    '.woocommerce',
    'html[data-wf-page]',
    'html[data-wf-site]',
    'link[rel*="https://api.w.org/"]',
    'link[rel="EditURI"][type="application/rsd+xml"]',
    'link[rel="EditURI"][type="application/rsd+xml"][href*="xmlrpc.php"]',
    'link[href*="bootstrap"]',
    'input[name="shopify-digital-wallet"]',
    'script[type="text/x-magento-init"]',
    '[data-mage-init]',
    'form[action*="index.php?route="], a[href*="index.php?route="]',
    '.paypal-button, .paypal-buttons-context-iframe',
    'klarna-placement, [data-key="klarna-placement"]',
    '#posthog-toolbar, [data-posthog-survey]',
    '#snipcart',
    'button.snipcart-add-item',
    'div.cl-rootBox',
    '[data-clerk-component]',
    '.g-recaptcha',
    'svg.lucide',
    '[data-lucide]',
    'svg.svg-inline--fa',
    'pre[class*="language-"] > code[class*="language-"]',
    'code.hljs',
    '.swiper, .swiper-container',
    '.swiper-wrapper > .swiper-slide',
    'style[data-emotion]',
    'style[data-emotion-css]',
    'style[data-styled]',
    'style[data-styled-version]',
    'style[data-styled-components]',
    '[class*="MuiButton-root"]',
    '[class*="MuiBox-root"]',
    'style[data-mui-color-scheme]',
    '.chakra-ui-light, .chakra-ui-dark',
    '[class*="chakra-button"]',
    'style[data-chakra-theme]',
    'iframe[src*="js.stripe.com"]',
    'script[src*="js.stripe.com"]',
    'iframe[src*="checkout.razorpay.com"]',
    'iframe[src*="googletagmanager.com/ns.html"]',
    'script[src*="jquery"]',
  ];

  // 1. Harvest Meta Tags
  const meta: HarvestedMeta[] = [];
  try {
    const metaElements = document.querySelectorAll('meta');
    metaElements.forEach((el) => {
      const name = el.getAttribute('name') || undefined;
      const property = el.getAttribute('property') || undefined;
      const content = el.getAttribute('content') || '';

      if (name || property) {
        meta.push({
          name: name ? name.toLowerCase() : undefined,
          property: property ? property.toLowerCase() : undefined,
          content,
        });
      }
    });
  } catch {
    // Graceful fallback if DOM is in restricted state
  }

  // 2. Harvest Specific Structural Selectors
  const dom: HarvestedDomElement[] = [];
  try {
    for (const selector of PROBE_SELECTORS) {
      const el = document.querySelector(selector);
      if (el) {
        // For ng-version or data-* attributes, capture value
        let attribute: string | undefined;
        let value: string | undefined;

        if (selector === '[ng-version]') {
          attribute = 'ng-version';
          value = el.getAttribute('ng-version') || undefined;
        } else if (selector === '[data-sveltekit-preload-data]') {
          attribute = 'data-sveltekit-preload-data';
          const rawAttr = el.getAttribute('data-sveltekit-preload-data');
          value = rawAttr !== null ? (rawAttr.length > 0 ? rawAttr.slice(0, 40) : 'present') : undefined;
        } else if (selector === '[data-sveltekit-preload-code]') {
          attribute = 'data-sveltekit-preload-code';
          const rawAttr = el.getAttribute('data-sveltekit-preload-code');
          value = rawAttr !== null ? (rawAttr.length > 0 ? rawAttr.slice(0, 40) : 'present') : undefined;
        } else if (selector === '[q\\:version]') {
          attribute = 'q:version';
          const rawAttr = el.getAttribute('q:version');
          value = rawAttr && rawAttr.length > 0 ? rawAttr.slice(0, 40) : undefined;
        }

        dom.push({
          selector,
          attribute,
          value,
        });
      }
    }

    // Check for Tailwind CSS and Vue custom property/directive signatures in stylesheets (inline and accessible styleSheets)
    try {
      let hasTw = false;
      let hasTwRing = false;
      let hasTwV4Theme = false;
      let hasTwV4Tokens = false;
      let hasVueScoped = false;

      const checkCssText = (text: string) => {
        if (!text) return;
        if (!hasTw && text.includes('--tw-')) {
          hasTw = true;
          dom.push({ selector: 'style:has-text(--tw-)' });
        }
        if (!hasTwRing && text.includes('--tw-ring-offset-shadow')) {
          hasTwRing = true;
          dom.push({ selector: 'style:has-text(--tw-ring-offset-shadow)' });
        }
        if (!hasTwV4Theme && text.includes('@layer theme')) {
          hasTwV4Theme = true;
          dom.push({ selector: 'style:has-text(@layer theme)' });
        }
        if (!hasTwV4Tokens && text.includes('--default-font-family')) {
          hasTwV4Tokens = true;
          dom.push({ selector: 'style:has-text(--default-font-family)' });
        }
        if (!hasVueScoped && /\[data-v-[a-f0-9]+\]/i.test(text)) {
          hasVueScoped = true;
          dom.push({ selector: 'style:has-text([data-v-])' });
        }
      };

      // 1. Inspect inline <style> tags
      const styleTags = document.querySelectorAll('style');
      styleTags.forEach((st) => {
        checkCssText(st.textContent || '');
      });

      // 2. Safely inspect accessible document.styleSheets (same-origin linked stylesheets)
      if (typeof document !== 'undefined' && document.styleSheets) {
        const maxSheets = Math.min(document.styleSheets.length, 10);
        for (let i = 0; i < maxSheets; i++) {
          if (hasTw && hasTwRing && hasTwV4Theme && hasTwV4Tokens && hasVueScoped) {
            break;
          }
          const sheet = document.styleSheets[i];
          try {
            const rules = sheet.cssRules;
            if (rules) {
              const maxRules = Math.min(rules.length, 30);
              for (let j = 0; j < maxRules; j++) {
                const rule = rules[j];
                if (rule && typeof rule.cssText === 'string') {
                  checkCssText(rule.cssText);
                }
              }
            }
          } catch {
            // Cross-origin CSSStyleSheet.cssRules throws SecurityError (DOMException)
            // Silently ignore to preserve sandbox security and performance
          }
        }
      }
    } catch {
      // Ignore stylesheet security restrictions
    }

    // Check for Tailwind CSS distinctive utility classes on sampled DOM elements
    // Inspects first 30 elements for combinations of distinctive utility patterns without full DOM traversal
    try {
      const sampleElements = Array.from(document.querySelectorAll('body, body *')).slice(0, 30);
      const variantRegex = /(?:^|\s)(?:sm|md|lg|xl|2xl|dark|hover|focus|active|group-hover|focus-within|peer-checked|disabled):[a-z0-9-]+/;
      const spacingRegex = /(?:^|\s)-?(?:space-[xy]|divide-[xy]|inset-[xy]|translate-[xy])-[0-9.]+/;
      const paletteRegex = /(?:^|\s)(?:bg|text|border|ring)-(?:slate|zinc|neutral|stone|emerald|indigo|violet|rose|amber|cyan|sky|teal|fuchsia|lime)-[0-9]{2,3}(?:\/[0-9]+)?/;
      const arbitraryRegex = /(?:^|\s)(?:bg|text|border|w|h|min-w|min-h|max-w|max-h|p|m|top|bottom|left|right|grid-cols|grid-rows)-\[[^\]]+\]/;
      const ringRegex = /(?:^|\s)ring(?:-offset)?-[0-9]+/;

      let variantCount = 0;
      let spacingCount = 0;
      let paletteCount = 0;
      let arbitraryCount = 0;
      let ringCount = 0;

      for (const el of sampleElements) {
        const cls = typeof el.className === 'string' ? el.className : (el.getAttribute('class') || '');
        if (!cls) continue;
        if (variantRegex.test(cls)) variantCount++;
        if (spacingRegex.test(cls)) spacingCount++;
        if (paletteRegex.test(cls)) paletteCount++;
        if (arbitraryRegex.test(cls)) arbitraryCount++;
        if (ringRegex.test(cls)) ringCount++;
      }

      let categories = 0;
      if (variantCount > 0) categories++;
      if (spacingCount > 0) categories++;
      if (paletteCount > 0) categories++;
      if (arbitraryCount > 0) categories++;
      if (ringCount > 0) categories++;

      const totalMatches = variantCount + spacingCount + paletteCount + arbitraryCount + ringCount;
      // Require multiple distinct utility categories or strong variant usage across elements
      if ((categories >= 2 && totalMatches >= 3) || (variantCount >= 2 && totalMatches >= 3)) {
        dom.push({ selector: 'dom:tailwind-utilities' });
      }
    } catch {
      // Graceful fallback
    }

    // Check for Vue.js scoped CSS attributes on root container and descendants
    try {
      const rootContainer = document.querySelector('#app, [id="__nuxt"], [data-v-app]');
      if (rootContainer) {
        const hasScoped = Array.from(rootContainer.attributes).some((a) => a.name.startsWith('data-v-')) ||
          Array.from(rootContainer.children).slice(0, 15).some((child) =>
            Array.from(child.attributes).some((a) => a.name.startsWith('data-v-'))
          );
        if (hasScoped) {
          dom.push({ selector: '[data-v-scoped]' });
        }
      }
    } catch {
      // Graceful fallback
    }

    // Check for Svelte compiler-generated scoped CSS classes (bounded sample, no arbitrary class leakage)
    try {
      const svelteCandidates = Array.from(document.querySelectorAll('[class*="svelte-"]')).slice(0, 20);
      const svelteHashRegex =
        /(?:^|\s)(svelte-(?!(?:button|header|footer|navbar|banner|active|slider|styles|widget|custom)\b)[a-z0-9]{6,8})(?=$|\s)/i;

      for (const el of svelteCandidates) {
        const cls = typeof el.className === 'string' ? el.className : (el.getAttribute('class') || '');
        const match = cls.match(svelteHashRegex);
        if (match && match[1]) {
          dom.push({
            selector: '[class*="svelte-"]',
            attribute: 'class',
            value: match[1],
          });
          break;
        }
      }
    } catch {
      // Graceful fallback
    }
  } catch {
    // Graceful fallback
  }

  // 3. Harvest ResourceTiming Asset URLs & DOM Network Resources (Prioritized, max 600 items)
  const resources: string[] = [];
  const protocols: string[] = [];
  const serverTimings: {
    name: string;
    description?: string;
    duration?: number;
    sourceUrl?: string;
    entryType?: 'navigation' | 'resource';
  }[] = [];

  try {
    const seenUrls = new Set<string>();
    const priorityItems: { url: string; priority: number }[] = [];

    // Helper: determine priority (1: script, 2: css, 3: fetch/beacon, 4: frame, 5: other)
    const getPriority = (u: string, initiator?: string) => {
      const lower = u.toLowerCase().split('?')[0];
      if (initiator === 'script' || lower.endsWith('.js') || lower.endsWith('.mjs') || lower.includes('/chunk') || lower.includes('/_next/') || lower.includes('/_nuxt/')) return 1;
      if (initiator === 'css' || initiator === 'link' || lower.endsWith('.css')) return 2;
      if (initiator === 'fetch' || initiator === 'xmlhttprequest' || initiator === 'beacon' || lower.includes('/api/')) return 3;
      if (initiator === 'subdocument' || initiator === 'iframe') return 4;
      return 5;
    };

    if (typeof performance !== 'undefined' && typeof performance.getEntriesByType === 'function') {
      if (typeof performance.setResourceTimingBufferSize === 'function') {
        try {
          performance.setResourceTimingBufferSize(600);
        } catch {
          // Graceful fallback if buffer size cannot be modified
        }
      }
      const entries = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
      for (const entry of entries) {
        const rawName = entry.name;
        if (!rawName || rawName.startsWith('data:') || rawName.startsWith('blob:')) continue;
        const clean = sanitizeUrl(rawName);
        if (clean && !seenUrls.has(clean)) {
          seenUrls.add(clean);
          priorityItems.push({ url: clean, priority: getPriority(clean, entry.initiatorType) });
          if (entry.nextHopProtocol && !protocols.includes(entry.nextHopProtocol)) {
            protocols.push(entry.nextHopProtocol);
          }
          if (Array.isArray(entry.serverTiming)) {
            for (const st of entry.serverTiming) {
              if (st && st.name) {
                serverTimings.push({
                  name: st.name,
                  description: st.description || undefined,
                  duration: typeof st.duration === 'number' ? st.duration : undefined,
                  sourceUrl: clean,
                  entryType: 'resource',
                });
              }
            }
          }
        }
      }

      // Check navigation timing for main document serverTiming and protocol
      const navEntries = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
      if (navEntries.length > 0) {
        const nav = navEntries[0];
        if (nav.nextHopProtocol && !protocols.includes(nav.nextHopProtocol)) {
          protocols.push(nav.nextHopProtocol);
        }
        if (Array.isArray(nav.serverTiming)) {
          for (const st of nav.serverTiming) {
            if (st && st.name) {
              serverTimings.push({
                name: st.name,
                description: st.description || undefined,
                duration: typeof st.duration === 'number' ? st.duration : undefined,
                sourceUrl: url,
                entryType: 'navigation',
              });
            }
          }
        }
      }
    }

    // Also harvest DOM scripts and links that might not be in ResourceTiming
    if (typeof document !== 'undefined') {
      const domScripts = document.querySelectorAll('script[src]');
      for (let s = 0; s < Math.min(domScripts.length, 600); s++) {
        const rawSrc = (domScripts[s] as HTMLScriptElement).src || (domScripts[s] as HTMLScriptElement).getAttribute('src') || '';
        if (!rawSrc || rawSrc.startsWith('data:') || rawSrc.startsWith('blob:')) continue;
        const clean = sanitizeUrl(rawSrc);
        if (clean && !seenUrls.has(clean)) {
          seenUrls.add(clean);
          priorityItems.push({ url: clean, priority: 1 });
        }
      }

      const domLinks = document.querySelectorAll('link[href]');
      for (let l = 0; l < Math.min(domLinks.length, 300); l++) {
        const rawHref = (domLinks[l] as HTMLLinkElement).href || (domLinks[l] as HTMLLinkElement).getAttribute('href') || '';
        if (!rawHref || rawHref.startsWith('data:') || rawHref.startsWith('blob:')) continue;
        const clean = sanitizeUrl(rawHref);
        if (clean && !seenUrls.has(clean)) {
          seenUrls.add(clean);
          const rel = ((domLinks[l] as HTMLLinkElement).rel || '').toLowerCase();
          priorityItems.push({ url: clean, priority: rel === 'stylesheet' ? 2 : 4 });
        }
      }
    }

    // Sort by priority and cap at 600 items
    priorityItems.sort((a, b) => a.priority - b.priority);
    const maxEntries = Math.min(priorityItems.length, 600);
    for (let i = 0; i < maxEntries; i++) {
      resources.push(priorityItems[i].url);
    }
  } catch {
    // ResourceTiming disabled or unavailable
  }

  return {
    url,
    meta,
    dom,
    resources,
    protocols: protocols.length > 0 ? protocols : undefined,
    serverTimings: serverTimings.length > 0 ? serverTimings : undefined,
  };
}

// If loaded directly as a content script on a web page (never inside background/extension pages)
const extApi = getExtensionApi();
if (
  typeof window !== 'undefined' &&
  window.location?.protocol !== 'chrome-extension:' &&
  window.location?.protocol !== 'moz-extension:' &&
  extApi?.runtime?.onMessage
) {
  extApi.runtime.onMessage.addListener((request, _sender, sendResponse) => {
    if (request?.type === 'PROBE_ISOLATED_WORLD') {
      const payload = harvestIsolatedSignals();
      sendResponse(payload);
      return true;
    }
    return false;
  });
}
