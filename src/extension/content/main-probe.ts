/**
 * MAIN-world Probe
 * Executes directly in the page's execution context (world: 'MAIN')
 * Safely inspects an approved allowlist of read-only JavaScript global properties.
 * Returns only serializable JSON primitives back to the service worker.
 * Completely self-contained: contains no module-level closures or external function calls
 * so it can be safely serialized and injected via chrome.scripting.executeScript.
 */
export function harvestMainSignals(): Record<string, unknown> {
  const result: Record<string, unknown> = {};

  if (typeof window === 'undefined') return result;

  /**
   * Approved read-only global window properties.
   * Declared strictly inside function body to ensure self-contained serialization.
   */
  const APPROVED_GLOBAL_ALLOWLIST = [
    // CMS
    'wp',
    '_wpemojiSettings',
    'Shopify',
    'ShopifyAnalytics',
    'BOOMR',
    'Webflow',
    'wixBiSession',
    'wixPerformanceMeasurements',
    'Drupal',
    'drupalSettings',
    'Static',
    'Y',
    'Joomla',
    'storyblok',

    // Frameworks
    '__NEXT_DATA__',
    '__next_f',
    '__next_p',
    'next',
    'React',
    '__REACT_DEVTOOLS_GLOBAL_HOOK__',
    'Vue',
    '__VUE__',
    '__VUE_DEVTOOLS_GLOBAL_HOOK__',
    '__VP_HASH_MAP__',
    '__VITEPRESS__',
    '__NUXT__',
    '__SVELTE__',
    '__remixContext',
    '__remixManifest',
    '__reactRouterManifest',
    'Alpine',
    '_$HY',
    '__SOLID_DEVTOOLS_GLOBAL_HOOK__',
    'qc',
    'Ember',
    'Em',
    '___gatsby',
    'ng',
    'getAllAngularRootElements',

    // Libraries
    'jQuery',
    '$',
    'bootstrap',
    'htmx',
    '__PREACT_DEVTOOLS__',
    'litHtmlVersions',
    'litElementVersions',
    'THREE',
    'lucide',
    'FontAwesome',
    'Prism',
    'hljs',
    'Swiper',
    'gsap',
    'TweenMax',
    'Chart',
    '_',
    'lodash',

    // Analytics
    'gtag',
    'gaGlobal',
    'google_tag_data',
    'google_tag_manager',
    'dataLayer',
    'hj',
    '_hjSettings',
    'mixpanel',
    'amplitude',
    'posthog',
    '__SENTRY__',
    'Sentry',
    'analytics',
    'DD_RUM',

    // Marketing
    'fbq',
    '_fbq',
    '_hsq',
    'HubSpotConversations',
    'Intercom',
    'intercomSettings',

    // Ecommerce & Payments
    'woocommerce_params',
    'wc_cart_fragments_params',
    'Mage',
    'BCData',
    'stencilBootstrap',
    'prestashop',
    'Snipcart',
    'Stripe',
    'Razorpay',
    'paypal',
    'Klarna',
    'asyncKlarnaElements',

    // Infrastructure
    '__cfRLUnblockHandlers',
    '_cf_chl_opt',
    'va',
    'si',
    'Clerk',
    'grecaptcha',
  ];

  for (const key of APPROVED_GLOBAL_ALLOWLIST) {
    try {
      const val = (window as unknown as Record<string, unknown>)[key];
      if (val !== undefined && val !== null) {
        // Handle specific objects with nested version numbers safely
        if (key === 'jQuery' || key === '$') {
          const fn = (val as Record<string, unknown>).fn;
          const jqueryVer = fn && typeof fn === 'object' ? (fn as Record<string, unknown>).jquery : undefined;
          result[key] = {
            fn: { jquery: typeof jqueryVer === 'string' ? jqueryVer : 'present' },
          };
        } else if (key === 'React') {
          const ver = (val as Record<string, unknown>).version;
          result[key] = {
            version: typeof ver === 'string' ? ver : undefined,
          };
        } else if (key === 'Vue') {
          const ver = (val as Record<string, unknown>).version;
          result[key] = {
            version: typeof ver === 'string' ? ver : undefined,
          };
        } else if (key === 'next') {
          const ver = (val as Record<string, unknown>).version;
          result[key] = {
            version: typeof ver === 'string' ? ver : undefined,
          };
        } else if (key === 'Shopify') {
          const theme = (val as Record<string, unknown>).theme;
          result[key] = {
            theme: theme && typeof theme === 'object' ? {
              name: (theme as Record<string, unknown>).name,
              version: (theme as Record<string, unknown>).version,
            } : {},
          };
        } else if (key === 'bootstrap') {
          const tooltip = (val as Record<string, unknown>).Tooltip;
          const ver = tooltip && typeof tooltip === 'object' ? (tooltip as Record<string, unknown>).VERSION : undefined;
          result[key] = {
            Tooltip: { VERSION: typeof ver === 'string' ? ver : undefined },
          };
        } else if (key === '__VP_HASH_MAP__') {
          result[key] = { chunkMap: true };
        } else if (key === '__VITEPRESS__') {
          result[key] = true;
        } else if (key === '__NUXT__') {
          const serverRendered = (val as Record<string, unknown>).serverRendered;
          const config = (val as Record<string, unknown>).config;
          result[key] = {
            detected: true,
            serverRendered: typeof serverRendered === 'boolean' ? serverRendered : undefined,
            hasConfig: Boolean(config && typeof config === 'object'),
          };
        } else if (key === '__VUE_DEVTOOLS_GLOBAL_HOOK__' || key === '__SVELTE__') {
          result[key] = { active: true };
        } else if (key === 'Static') {
          const ctx = (val as Record<string, unknown>).SQUARESPACE_CONTEXT;
          if (ctx !== undefined && ctx !== null) {
            result[key] = { SQUARESPACE_CONTEXT: true };
          }
        } else if (key === 'Y') {
          const sq = (val as Record<string, unknown>).Squarespace;
          if (sq !== undefined && sq !== null) {
            result[key] = { Squarespace: true };
          }
        } else if (key === 'analytics') {
          const obj = val as Record<string, unknown>;
          const ver = typeof obj.VERSION === 'string' ? obj.VERSION.slice(0, 32) : undefined;
          const hasMethods = Array.isArray(obj.methods);
          if (ver !== undefined || hasMethods) {
            result[key] = {
              VERSION: ver,
              methods: hasMethods ? true : undefined,
            };
          }
        } else if (key === '_') {
          const ver = (val as Record<string, unknown>).VERSION;
          if (typeof ver === 'string' && ver.length > 0) {
            result[key] = { VERSION: ver.slice(0, 32) };
          }
        } else if (key === 'litHtmlVersions' || key === 'litElementVersions') {
          if (Array.isArray(val) && typeof val[0] === 'string') {
            result[key] = [val[0].slice(0, 32)];
          }
        } else if (key === 'Ember') {
          const ver = (val as Record<string, unknown>).VERSION;
          result[key] = { VERSION: typeof ver === 'string' ? ver.slice(0, 32) : undefined };
        } else if (key === 'Sentry') {
          const ver = (val as Record<string, unknown>).SDK_VERSION;
          result[key] = { SDK_VERSION: typeof ver === 'string' ? ver.slice(0, 32) : undefined };
        } else if (key === 'DD_RUM' || key === 'Clerk' || key === 'FontAwesome' || key === 'gsap' || key === 'Chart') {
          const ver = (val as Record<string, unknown>).version;
          result[key] = { version: typeof ver === 'string' ? ver.slice(0, 32) : undefined };
        } else if (key === 'hljs') {
          const ver = (val as Record<string, unknown>).versionString;
          result[key] = { versionString: typeof ver === 'string' ? ver.slice(0, 32) : undefined };
        } else if (key === 'THREE') {
          const rev = (val as Record<string, unknown>).REVISION;
          result[key] = {
            REVISION: typeof rev === 'string' || typeof rev === 'number' ? String(rev).slice(0, 16) : undefined,
          };
        } else if (key === '__NEXT_DATA__') {
          const buildId = (val as Record<string, unknown>).buildId;
          const page = (val as Record<string, unknown>).page;
          result[key] = { buildId, page };
        } else if (key === '__next_f') {
          result[key] = {
            rscStream: true,
            chunkCount: Array.isArray(val) ? val.length : 1,
          };
        } else if (typeof val === 'function') {
          result[key] = { __type: 'function' };
        } else if (typeof val === 'object') {
          // Store shallow existence marker for tracking objects
          result[key] = {};
        } else {
          // Primitive number/string/boolean
          result[key] = val;
        }
      }
    } catch {
      // Ignore security errors on restricted properties
    }
  }

  return result;
}
