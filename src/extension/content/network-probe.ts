/**
 * SiteStack Network Intelligence Layer — Dedicated Network Probe
 * Location: src/extension/content/network-probe.ts
 *
 * Harvests network-layer signals from the browser execution context:
 * - ResourceTiming & NavigationTiming entries with priority ranking (up to 600 items)
 * - Resource initiator types, protocols, and transfer metrics
 * - Server-Timing header entries from navigation and resources
 * - DOM-declared network elements: scripts (integrity, module, data-*), links (stylesheet, preloads, rel), iframes
 * - Recognized CDN and hosting infrastructure host signatures
 * - Strict query parameter sanitization (stripping tokens, passwords, keys)
 * - Sensitive header exclusion (zero authorization or cookie capture)
 * - Passive, read-only observation with zero outbound network calls generated
 *
 * Completely self-contained: safe for serialization and injection via chrome.scripting.executeScript.
 */

import { NetworkHarvestPayload, NetworkResourceEntry } from '../../engine/types';

export interface NetworkProbeOptions {
  maxResources?: number;
  includeMedia?: boolean;
}

export type NetworkProbePayload = NetworkHarvestPayload & {
  url: string;
  resources: string[];
};

/**
 * Executes inside page context to harvest network-level evidence.
 * Declares all internal tables and helpers inside the function body
 * to ensure 100% self-contained serialization when injected via chrome.scripting.executeScript.
 */
export function harvestNetworkSignals(options?: NetworkProbeOptions): NetworkProbePayload {
  const maxLimit = (options && typeof options.maxResources === 'number') ? options.maxResources : 600;
  const rawCurrentUrl = typeof window !== 'undefined' && window.location ? window.location.href : '';

  // -------------------------------------------------------------------------
  // 1. Sensitive Parameter Sanitization (Self-Contained, matches shared/url.ts)
  // -------------------------------------------------------------------------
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

  function sanitizeUrl(rawUrl: string): string {
    if (!rawUrl || typeof rawUrl !== 'string') return '';
    const trimmed = rawUrl.trim();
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

  const safeCurrentUrl = sanitizeUrl(rawCurrentUrl);

  // -------------------------------------------------------------------------
  // 2. Recognized CDN & Infrastructure Host Signatures
  // -------------------------------------------------------------------------
  const CDN_PATTERNS: { id: string; pattern: RegExp }[] = [
    { id: 'cloudflare', pattern: /(?:cdnjs\.cloudflare\.com|static\.cloudflareinsights\.com|challenges\.cloudflare\.com|ajax\.cloudflare\.com)/i },
    { id: 'fastly', pattern: /(?:fastly\.net|fastly-edge|global\.ssl\.fastly\.net)/i },
    { id: 'amazon-cloudfront', pattern: /(?:cloudfront\.net)/i },
    { id: 'akamai', pattern: /(?:akamaihd\.net|akamaized\.net|edgekey\.net|edgesuite\.net)/i },
    { id: 'vercel', pattern: /(?:_vercel\/insights|_vercel\/speed-insights|vercel-storage\.com|vercel-live\.com)/i },
    { id: 'netlify', pattern: /(?:identity\.netlify\.com|\.netlify\/functions|netlify-cdp\.net)/i },
    { id: 'shopify-cdn', pattern: /(?:cdn\.shopify\.com|monorail-edge\.shopifysvc\.com|\/\.well-known\/shopify\/)/i },
    { id: 'wordpress-cdn', pattern: /(?:s\.w\.org|wp\.com\/[a-z0-9]|stats\.wp\.com)/i },
    { id: 'webflow-assets', pattern: /(?:assets\.website-files\.com|uploads-ssl\.webflow\.com)/i },
    { id: 'wix-assets', pattern: /(?:static\.parastorage\.com|static\.wixstatic\.com)/i },
    { id: 'contentful-assets', pattern: /(?:images\.ctfassets\.net|assets\.ctfassets\.net)/i },
    { id: 'sanity-cdn', pattern: /(?:cdn\.sanity\.io)/i },
    { id: 'supabase-storage', pattern: /(?:\.supabase\.co\/storage|\.supabase\.co\/auth)/i },
    { id: 'stripe-network', pattern: /(?:js\.stripe\.com|m\.stripe\.network|hooks\.stripe\.com)/i },
    { id: 'google-cdn', pattern: /(?:ajax\.googleapis\.com|fonts\.googleapis\.com|fonts\.gstatic\.com|googletagmanager\.com|google-analytics\.com)/i },
    { id: 'public-js-cdn', pattern: /(?:unpkg\.com|cdn\.jsdelivr\.net|cdnjs\.com)/i },
  ];

  // -------------------------------------------------------------------------
  // 3. Harvest Performance Resource Timing Entries with Priority Ranking
  // -------------------------------------------------------------------------
  interface PriorityItem {
    sanitizedUrl: string;
    priority: number; // 1 = Script/Bundle, 2 = Stylesheet, 3 = Fetch/XHR/Beacon, 4 = Frame, 5 = Media/Other
    initiatorType?: string;
    protocol?: string;
    serverTiming?: { name: string; description?: string; duration?: number }[];
  }

  const priorityItems: PriorityItem[] = [];
  const seenUrls = new Set<string>();
  const collectedServerTimings: {
    name: string;
    description?: string;
    duration?: number;
    sourceUrl?: string;
    entryType?: 'navigation' | 'resource';
  }[] = [];
  const protocolsSet = new Set<string>();
  const detectedCdnSet = new Set<string>();

  function determineResourcePriority(url: string, initiatorType?: string): number {
    const lower = url.toLowerCase();
    const cleanPath = lower.split('?')[0];

    // Priority 1: Executable JavaScript, application chunks, modules
    if (
      initiatorType === 'script' ||
      cleanPath.endsWith('.js') ||
      cleanPath.endsWith('.mjs') ||
      cleanPath.includes('/chunk') ||
      cleanPath.includes('/bundle') ||
      cleanPath.includes('/_next/') ||
      cleanPath.includes('/_nuxt/') ||
      cleanPath.includes('/_astro/') ||
      cleanPath.includes('/_build/') ||
      cleanPath.includes('/wp-content/')
    ) {
      return 1;
    }

    // Priority 2: CSS Stylesheets & Typography
    if (
      initiatorType === 'css' ||
      initiatorType === 'link' ||
      cleanPath.endsWith('.css') ||
      cleanPath.endsWith('.woff2') ||
      cleanPath.endsWith('.woff')
    ) {
      return 2;
    }

    // Priority 3: API calls, Telemetry beacons, XHR/Fetch
    if (
      initiatorType === 'fetch' ||
      initiatorType === 'xmlhttprequest' ||
      initiatorType === 'beacon' ||
      cleanPath.includes('/api/') ||
      cleanPath.includes('/graphql') ||
      cleanPath.includes('/collect') ||
      cleanPath.includes('/event')
    ) {
      return 3;
    }

    // Priority 4: Subdocuments & Embedded Frames
    if (initiatorType === 'subdocument' || initiatorType === 'iframe') {
      return 4;
    }

    // Priority 5: Static images and generic media
    return 5;
  }

  // 3a. Read Resource Timing entries
  try {
    if (typeof performance !== 'undefined' && typeof performance.getEntriesByType === 'function') {
      if (typeof performance.setResourceTimingBufferSize === 'function') {
        try {
          performance.setResourceTimingBufferSize(maxLimit);
        } catch {
          // Graceful fallback if buffer size cannot be modified
        }
      }
      const rawEntries = performance.getEntriesByType('resource') as PerformanceResourceTiming[];

      for (let i = 0; i < rawEntries.length; i++) {
        const entry = rawEntries[i];
        const rawName = entry.name;
        if (!rawName || rawName.startsWith('data:') || rawName.startsWith('blob:')) continue;

        const clean = sanitizeUrl(rawName);
        if (!clean || seenUrls.has(clean)) continue;
        seenUrls.add(clean);

        const initiator = entry.initiatorType || undefined;
        const protocol = entry.nextHopProtocol || undefined;
        if (protocol) protocolsSet.add(protocol);

        // Check CDN matches against sanitized URL (host & path are preserved)
        for (let c = 0; c < CDN_PATTERNS.length; c++) {
          if (CDN_PATTERNS[c].pattern.test(clean)) {
            detectedCdnSet.add(CDN_PATTERNS[c].id);
          }
        }

        // Server-Timing extraction
        let entryServerTiming: { name: string; description?: string; duration?: number }[] | undefined;
        try {
          if (Array.isArray(entry.serverTiming) && entry.serverTiming.length > 0) {
            entryServerTiming = [];
            for (let st = 0; st < entry.serverTiming.length; st++) {
              const item = entry.serverTiming[st];
              if (item && item.name) {
                const timingRec = {
                  name: item.name,
                  description: item.description || undefined,
                  duration: typeof item.duration === 'number' ? item.duration : undefined,
                };
                entryServerTiming.push(timingRec);
                collectedServerTimings.push({
                  ...timingRec,
                  sourceUrl: clean,
                  entryType: 'resource',
                });
              }
            }
          }
        } catch {
          // Graceful fallback
        }

        priorityItems.push({
          sanitizedUrl: clean,
          priority: determineResourcePriority(clean, initiator),
          initiatorType: initiator,
          protocol,
          serverTiming: entryServerTiming,
        });
      }
    }
  } catch {
    // ResourceTiming access blocked or unavailable
  }

  // 3b. Read Navigation Timing entry for main document Server-Timing & Protocol
  try {
    if (typeof performance !== 'undefined' && typeof performance.getEntriesByType === 'function') {
      const navEntries = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
      if (navEntries.length > 0) {
        const nav = navEntries[0];
        if (nav.nextHopProtocol) {
          protocolsSet.add(nav.nextHopProtocol);
        }
        if (Array.isArray(nav.serverTiming)) {
          for (let st = 0; st < nav.serverTiming.length; st++) {
            const item = nav.serverTiming[st];
            if (item && item.name) {
              collectedServerTimings.push({
                name: item.name,
                description: item.description || undefined,
                duration: typeof item.duration === 'number' ? item.duration : undefined,
                sourceUrl: safeCurrentUrl,
                entryType: 'navigation',
              });
            }
          }
        }
      }
    }
  } catch {
    // NavigationTiming fallback
  }

  // -------------------------------------------------------------------------
  // 4. Harvest DOM Scripts, Links, and Embedded Network Tags
  // -------------------------------------------------------------------------
  const scriptSources: {
    src: string;
    integrity?: string;
    isModule?: boolean;
    async?: boolean;
    defer?: boolean;
    customAttributes?: Record<string, string>;
  }[] = [];

  const linkSources: {
    href: string;
    rel: string;
    as?: string;
  }[] = [];

  if (typeof document !== 'undefined') {
    // 4a. Script elements
    try {
      const scripts = document.querySelectorAll('script[src]');
      const maxScripts = Math.min(scripts.length, maxLimit);

      for (let s = 0; s < maxScripts; s++) {
        const scriptEl = scripts[s] as HTMLScriptElement;
        const rawSrc = scriptEl.src || scriptEl.getAttribute('src') || '';
        if (!rawSrc || rawSrc.startsWith('data:') || rawSrc.startsWith('blob:')) continue;

        const clean = sanitizeUrl(rawSrc);
        if (!clean) continue;

        if (!seenUrls.has(clean)) {
          seenUrls.add(clean);
          priorityItems.push({
            sanitizedUrl: clean,
            priority: 1, // High priority script
            initiatorType: 'script',
          });
        }

        // Check CDN matches
        for (let c = 0; c < CDN_PATTERNS.length; c++) {
          if (CDN_PATTERNS[c].pattern.test(clean)) {
            detectedCdnSet.add(CDN_PATTERNS[c].id);
          }
        }

        // Collect custom data-* attributes that often declare technology fingerprints
        const customAttrs: Record<string, string> = {};
        try {
          if (scriptEl.attributes) {
            for (let a = 0; a < scriptEl.attributes.length; a++) {
              const attr = scriptEl.attributes[a];
              if (attr.name.startsWith('data-')) {
                customAttrs[attr.name] = attr.value.slice(0, 80);
              }
            }
          }
        } catch {
          // Graceful fallback
        }

        scriptSources.push({
          src: clean,
          integrity: scriptEl.integrity || undefined,
          isModule: scriptEl.type === 'module',
          async: scriptEl.async || undefined,
          defer: scriptEl.defer || undefined,
          customAttributes: Object.keys(customAttrs).length > 0 ? customAttrs : undefined,
        });
      }
    } catch {
      // DOM script query error
    }

    // 4b. Link elements (Stylesheets, Preloads, APIs)
    try {
      const links = document.querySelectorAll('link[href]');
      const maxLinks = Math.min(links.length, maxLimit);

      for (let l = 0; l < maxLinks; l++) {
        const linkEl = links[l] as HTMLLinkElement;
        const rawHref = linkEl.href || linkEl.getAttribute('href') || '';
        if (!rawHref || rawHref.startsWith('data:') || rawHref.startsWith('blob:')) continue;

        const clean = sanitizeUrl(rawHref);
        if (!clean) continue;

        const rel = (linkEl.rel || linkEl.getAttribute('rel') || '').toLowerCase();
        const asVal = (linkEl.as || linkEl.getAttribute('as') || '').toLowerCase();

        if (!seenUrls.has(clean)) {
          seenUrls.add(clean);
          const priority = (rel === 'stylesheet' || asVal === 'style' || asVal === 'script') ? 2 : 4;
          priorityItems.push({
            sanitizedUrl: clean,
            priority,
            initiatorType: rel === 'stylesheet' ? 'css' : 'link',
          });
        }

        // Check CDN matches
        for (let c = 0; c < CDN_PATTERNS.length; c++) {
          if (CDN_PATTERNS[c].pattern.test(clean)) {
            detectedCdnSet.add(CDN_PATTERNS[c].id);
          }
        }

        linkSources.push({
          href: clean,
          rel,
          as: asVal || undefined,
        });
      }
    } catch {
      // DOM link query error
    }

    // 4c. Iframe elements
    try {
      const iframes = document.querySelectorAll('iframe[src]');
      const maxIframes = Math.min(iframes.length, 100);

      for (let f = 0; f < maxIframes; f++) {
        const frameEl = iframes[f] as HTMLIFrameElement;
        const rawSrc = frameEl.src || frameEl.getAttribute('src') || '';
        if (!rawSrc || rawSrc.startsWith('data:') || rawSrc.startsWith('about:')) continue;

        const clean = sanitizeUrl(rawSrc);
        if (clean && !seenUrls.has(clean)) {
          seenUrls.add(clean);
          priorityItems.push({
            sanitizedUrl: clean,
            priority: 4,
            initiatorType: 'iframe',
          });

          for (let c = 0; c < CDN_PATTERNS.length; c++) {
            if (CDN_PATTERNS[c].pattern.test(clean)) {
              detectedCdnSet.add(CDN_PATTERNS[c].id);
            }
          }
        }
      }
    } catch {
      // DOM iframe query error
    }
  }

  // -------------------------------------------------------------------------
  // 5. Priority Sorting & Bounding to maxLimit (e.g. 600 items)
  // -------------------------------------------------------------------------
  // Stable sort: lower priority number first (1 = scripts, 2 = styles, 3 = APIs, 4 = frames, 5 = media)
  priorityItems.sort((a, b) => a.priority - b.priority);

  const boundedItems = priorityItems.slice(0, maxLimit);
  const finalResources: string[] = [];
  const resourceEntries: NetworkResourceEntry[] = [];

  for (let b = 0; b < boundedItems.length; b++) {
    const item = boundedItems[b];
    finalResources.push(item.sanitizedUrl);

    let domain: string | undefined;
    try {
      if (item.sanitizedUrl.startsWith('http://') || item.sanitizedUrl.startsWith('https://')) {
        domain = new URL(item.sanitizedUrl).hostname;
      }
    } catch {
      // Ignore URL parse error
    }

    resourceEntries.push({
      sanitizedUrl: item.sanitizedUrl,
      initiatorType: item.initiatorType,
      protocol: item.protocol,
      serverTiming: item.serverTiming,
      domain,
    });
  }

  return {
    url: safeCurrentUrl,
    resources: finalResources,
    resourceEntries,
    serverTimings: collectedServerTimings.length > 0 ? collectedServerTimings : undefined,
    protocols: Array.from(protocolsSet),
    scriptSources: scriptSources.length > 0 ? scriptSources : undefined,
    linkSources: linkSources.length > 0 ? linkSources : undefined,
    cdnSignatures: Array.from(detectedCdnSet),
  };
}
