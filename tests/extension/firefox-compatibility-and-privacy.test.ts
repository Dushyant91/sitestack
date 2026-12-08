import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { harvestIsolatedSignals } from '../../src/extension/content/isolated-probe';
import { harvestNetworkSignals } from '../../src/extension/content/network-probe';
import { performTabScan } from '../../src/extension/background/service-worker';
import { validateScannableUrl, ScanError } from '../../src/shared/messages';
import {
  sanitizeResourceUrl,
  normalizeScanUrl,
  isSensitiveQueryParam,
} from '../../src/shared/url';
import {
  saveScanToStorage,
  getScanHistory,
  setTabScan,
  getTabScan,
} from '../../src/extension/storage/history';
import {
  createCanvasLaunchRecord,
  getCanvasLaunchRecord,
} from '../../src/canvas/transfer';
import { sendExtensionMessage } from '../../src/shared/browser-api';

describe('Firefox Compatibility & Probe URL Sanitization Suite', () => {
  const originalLocation = window.location;
  let originalPerformance: typeof performance;
  let originalChrome: unknown;
  let originalBrowser: unknown;

  beforeEach(() => {
    originalPerformance = globalThis.performance;
    originalChrome = (globalThis as unknown as { chrome?: unknown }).chrome;
    originalBrowser = (globalThis as unknown as { browser?: unknown }).browser;
    document.head.innerHTML = '';
    document.body.innerHTML = '';
    document.body.className = '';
  });

  afterEach(() => {
    globalThis.performance = originalPerformance;
    Object.defineProperty(window, 'location', {
      value: originalLocation,
      configurable: true,
    });
    (globalThis as unknown as { chrome?: unknown }).chrome = originalChrome;
    (globalThis as unknown as { browser?: unknown }).browser = originalBrowser;
    vi.restoreAllMocks();
  });

  function mockWindowLocation(href: string) {
    const parsed = new URL(href.startsWith('http') ? href : 'https://example.com/');
    Object.defineProperty(window, 'location', {
      value: {
        href,
        protocol: href.split(':')[0] + ':',
        hostname: parsed.hostname,
        pathname: parsed.pathname,
        search: parsed.search,
        hash: parsed.hash,
      },
      configurable: true,
    });
  }

  describe('1. Consistent URL Sanitization Across Shared Utils & Probes', () => {
    it('1.1. Strips tokens, session IDs, emails, PII, credentials, and fragments case-insensitively', () => {
      const dirty =
        'https://user:pass@example.com/checkout?TOKEN=sec_1&Session_ID=sess_2&Email=alice%40example.com&contact=bob@corp.org&jwt=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0.sig12345678&utm_medium=cpc&id=99999&ver=6.4.2&page=2#access_token=frag_secret';

      const cleanShared = sanitizeResourceUrl(dirty);
      expect(cleanShared).toBe('https://example.com/checkout?ver=6.4.2&page=2');
      expect(cleanShared).not.toContain('user:pass');
      expect(cleanShared).not.toContain('sec_1');
      expect(cleanShared).not.toContain('sess_2');
      expect(cleanShared).not.toContain('alice');
      expect(cleanShared).not.toContain('bob@corp.org');
      expect(cleanShared).not.toContain('eyJhbGci');
      expect(cleanShared).not.toContain('utm_medium');
      expect(cleanShared).not.toContain('99999');
      expect(cleanShared).not.toContain('frag_secret');
    });

    it('1.2. Preserves safe technical identifiers and handles non-HTTP/malformed URLs', () => {
      expect(
        sanitizeResourceUrl(
          'https://www.googletagmanager.com/gtag/js?id=G-ABC12345&AUTH=secret#frag'
        )
      ).toBe('https://www.googletagmanager.com/gtag/js?id=G-ABC12345');

      expect(isSensitiveQueryParam('EMAIL', 'user@example.com')).toBe(true);
      expect(isSensitiveQueryParam('user_email', 'a@b.co')).toBe(true);
      expect(isSensitiveQueryParam('q', 'alice@example.com')).toBe(true);
      expect(isSensitiveQueryParam('version', '2.1')).toBe(false);

      expect(normalizeScanUrl('about:neterror?e=dnsNotFound&u=https://secret.test/#hash')).toBe(
        'about:neterror'
      );
      expect(sanitizeResourceUrl('not a valid url?Token=SECRET&ver=1.2.0#secret_hash')).toBe(
        'not%20a%20valid%20url?ver=1.2.0'
      );
      expect(sanitizeResourceUrl('http://[invalid?Token=SECRET&ver=1.2.0#secret_hash')).toBe(
        'http://[invalid?ver=1.2.0'
      );
    });

    it('1.3. network-probe sanitizes currentUrl, resourceEntries, scriptSources, linkSources, and serverTimings without retaining raw url', () => {
      mockWindowLocation(
        'https://app.example.com/dashboard?TOKEN=page_secret&email=me@example.com&tab=overview#id_token=hash_jwt'
      );

      const script = document.createElement('script');
      script.src =
        'https://cdn.example.com/wp-includes/js/wp-emoji-release.min.js?ver=6.4.2&ACCESS_TOKEN=script_secret#hash';
      document.head.appendChild(script);

      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = 'https://cdn.example.com/style.css?sessionId=sess_xyz&ver=1.0.0#frag';
      document.head.appendChild(link);

      globalThis.performance = {
        ...originalPerformance,
        getEntriesByType: vi.fn((type: string) => {
          if (type === 'resource') {
            return [
              {
                name: 'https://app.example.com/api/data?api_key=k_secret&email=u@test.com&page=1#frag',
                initiatorType: 'fetch',
                serverTiming: [{ name: 'edge', description: 'hit', duration: 2 }],
              },
            ] as unknown as PerformanceResourceTiming[];
          }
          if (type === 'navigation') {
            return [
              {
                name: window.location.href,
                nextHopProtocol: 'h2',
                serverTiming: [{ name: 'vercel', description: 'ssr', duration: 5 }],
              },
            ] as unknown as PerformanceNavigationTiming[];
          }
          return [];
        }),
      } as unknown as Performance;

      const payload = harvestNetworkSignals();

      expect(payload.url).toBe('https://app.example.com/dashboard?tab=overview');
      expect(payload.url).not.toContain('page_secret');
      expect(payload.url).not.toContain('me@example.com');
      expect(payload.url).not.toContain('hash_jwt');

      for (const entry of payload.resourceEntries || []) {
        expect('url' in entry).toBe(false);
        expect(entry.sanitizedUrl).not.toContain('script_secret');
        expect(entry.sanitizedUrl).not.toContain('sess_xyz');
        expect(entry.sanitizedUrl).not.toContain('k_secret');
        expect(entry.sanitizedUrl).not.toContain('u@test.com');
        expect(entry.sanitizedUrl).not.toContain('#');
      }

      expect(payload.scriptSources?.[0]?.src).toBe(
        'https://cdn.example.com/wp-includes/js/wp-emoji-release.min.js?ver=6.4.2'
      );
      expect(payload.linkSources?.[0]?.href).toBe(
        'https://cdn.example.com/style.css?ver=1.0.0'
      );

      for (const st of payload.serverTimings || []) {
        expect(st.sourceUrl).not.toContain('page_secret');
        expect(st.sourceUrl).not.toContain('k_secret');
        expect(st.sourceUrl).not.toContain('#');
      }
    });

    it('1.4. isolated-probe sanitizes page url, ResourceTiming entries, DOM scripts/links, and serverTimings', () => {
      mockWindowLocation(
        'https://shop.example.com/cart?auth_token=tok_123&Email=buyer@example.com&route=home#secret_frag'
      );

      const script = document.createElement('script');
      script.src = 'https://shop.example.com/_next/static/chunks/main.js?SESSION_ID=s999#hash';
      document.head.appendChild(script);

      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = 'https://shop.example.com/app.css?token=css_secret&ver=2.0.1#frag2';
      document.head.appendChild(link);

      globalThis.performance = {
        ...originalPerformance,
        getEntriesByType: vi.fn((type: string) => {
          if (type === 'resource') {
            return [
              {
                name: 'https://www.googletagmanager.com/gtag/js?id=G-998877&fbclid=fb_123#hash_ga',
                initiatorType: 'script',
                serverTiming: [{ name: 'cdn', description: 'ok', duration: 1 }],
              },
            ] as unknown as PerformanceResourceTiming[];
          }
          if (type === 'navigation') {
            return [
              {
                name: window.location.href,
                serverTiming: [{ name: 'app', description: 'ok', duration: 4 }],
              },
            ] as unknown as PerformanceNavigationTiming[];
          }
          return [];
        }),
      } as unknown as Performance;

      const payload = harvestIsolatedSignals();

      expect(payload.url).toBe('https://shop.example.com/cart?route=home');
      expect(payload.url).not.toContain('tok_123');
      expect(payload.url).not.toContain('buyer@example.com');
      expect(payload.url).not.toContain('secret_frag');

      const gaRes = payload.resources.find((r) => r.includes('googletagmanager.com'));
      expect(gaRes).toBe('https://www.googletagmanager.com/gtag/js?id=G-998877');

      const nextRes = payload.resources.find((r) => r.includes('_next/static/chunks/main.js'));
      expect(nextRes).toBe('https://shop.example.com/_next/static/chunks/main.js');

      const cssRes = payload.resources.find((r) => r.includes('app.css'));
      expect(cssRes).toBe('https://shop.example.com/app.css?ver=2.0.1');

      for (const st of payload.serverTimings || []) {
        expect(st.sourceUrl).not.toContain('tok_123');
        expect(st.sourceUrl).not.toContain('fb_123');
        expect(st.sourceUrl).not.toContain('#');
      }
    });

    it('1.5. harvestNetworkSignals serializes cleanly with zero external closures', () => {
      const fnString = harvestNetworkSignals.toString();
      const isolatedRunner = new Function('return (' + fnString + ')()');
      const result = isolatedRunner();
      expect(result).toBeDefined();
      expect(Array.isArray(result.resources)).toBe(true);
      expect(Array.isArray(result.resourceEntries)).toBe(true);
      expect(typeof result.url).toBe('string');
    });
  });

  describe('2. Firefox Restricted & Error Page Handling', () => {
    it('2.1. Classifies Firefox internal URLs and AMO as RESTRICTED_URL and about:neterror/certerror as PAGE_UNAVAILABLE', () => {
      for (const restricted of [
        'moz-extension://1234-5678/popup.html',
        'resource://gre/modules/Test.jsm',
        'https://addons.mozilla.org/en-US/firefox/',
        'about:debugging#/runtime/this-firefox',
        'about:config',
      ]) {
        const res = validateScannableUrl(restricted);
        expect(res.scannable).toBe(false);
        expect(res.code).toBe('RESTRICTED_URL');
      }

      for (const errorUrl of [
        'about:neterror?e=dnsNotFound&u=https%3A//example.invalid/',
        'about:certerror?e=nssBadCert',
      ]) {
        const res = validateScannableUrl(errorUrl);
        expect(res.scannable).toBe(false);
        expect(res.code).toBe('PAGE_UNAVAILABLE');
      }
    });

    it('2.2. isolated-probe detects Firefox error page DOM markers (#errorPageContainer / .neterror)', () => {
      document.body.className = 'neterror';
      document.body.innerHTML = '<div id="errorPageContainer"><h1>Hmm. We’re having trouble finding that site.</h1></div>';
      const payload = harvestIsolatedSignals();
      expect(payload.isErrorPage).toBe(true);
      expect(payload.errorCode).toBe('NETERROR');
    });

    it('2.3. performTabScan works via `browser` namespace alone and classifies Firefox errors safely', async () => {
      (globalThis as unknown as { chrome?: unknown }).chrome = undefined;

      const mockLocal: Record<string, unknown> = {};
      const mockSession: Record<string, unknown> = {};

      (globalThis as unknown as { browser?: unknown }).browser = {
        storage: {
          local: {
            get: vi.fn(async (k: string) => ({ [k]: mockLocal[k] })),
            set: vi.fn(async (items: Record<string, unknown>) => Object.assign(mockLocal, items)),
            remove: vi.fn(async (k: string) => {
              delete mockLocal[k];
            }),
          },
          session: {
            get: vi.fn(async (k: string) => ({ [k]: mockSession[k] })),
            set: vi.fn(async (items: Record<string, unknown>) => Object.assign(mockSession, items)),
            remove: vi.fn(async (k: string) => {
              delete mockSession[k];
            }),
          },
        },
        tabs: {
          get: vi.fn(async (id: number) => ({ id, url: 'https://react-app.example/?token=SECRET' })),
        },
        scripting: {
          executeScript: vi
            .fn()
            .mockResolvedValueOnce([
              {
                result: {
                  url: 'https://react-app.example/',
                  meta: [],
                  dom: [{ selector: '[data-reactroot]' }],
                  resources: ['https://react-app.example/react.production.min.js'],
                },
              },
            ])
            .mockResolvedValueOnce([{ result: { React: { version: '18.3.1' } } }])
            .mockResolvedValueOnce([
              {
                result: {
                  url: 'https://react-app.example/',
                  resources: ['https://react-app.example/react.production.min.js'],
                  resourceEntries: [
                    { sanitizedUrl: 'https://react-app.example/react.production.min.js' },
                  ],
                  protocols: ['h2'],
                },
              },
            ]),
        },
      };

      const scan = await performTabScan(42, 'https://react-app.example/?token=SECRET', true);
      expect(scan.url).toBe('https://react-app.example/');
      expect(scan.technologies.some((t) => t.id === 'react')).toBe(true);

      const history = await getScanHistory();
      expect(history).toHaveLength(1);
      expect(history[0].url).toBe('https://react-app.example/');

      await setTabScan(42, 'https://react-app.example/', scan);
      expect(await getTabScan(42, 'https://react-app.example/')).not.toBeNull();

      // Also verify Firefox `about:neterror` rejection in scripting.executeScript
      (
        (globalThis as unknown as { browser: { scripting: { executeScript: ReturnType<typeof vi.fn> } } })
          .browser.scripting.executeScript
      ).mockRejectedValueOnce(new Error('Failed to access about:neterror document'));

      let caught: ScanError | null = null;
      try {
        await performTabScan(43, 'https://offline.example/?token=TOPSECRET', true);
      } catch (err) {
        caught = err as ScanError;
      }
      expect(caught?.code).toBe('PAGE_UNAVAILABLE');
      expect(caught?.url).toBe('https://offline.example/');
    });
  });

  describe('3. Cross-Browser Messaging & Canvas Storage Compatibility (`browser` namespace)', () => {
    it('3.1. sendExtensionMessage and canvas transfer work when only Promise-based `browser` is defined', async () => {
      (globalThis as unknown as { chrome?: unknown }).chrome = undefined;

      const mockLocal: Record<string, unknown> = {};
      (globalThis as unknown as { browser?: unknown }).browser = {
        runtime: {
          sendMessage: vi.fn(async (msg: { type: string }) => ({
            type: 'MSG_TAB_STATUS',
            isScanned: false,
            echoType: msg.type,
          })),
        },
        storage: {
          local: {
            get: vi.fn(async (keys: string[] | null) => {
              if (!keys) return { ...mockLocal };
              const res: Record<string, unknown> = {};
              for (const k of keys) res[k] = mockLocal[k];
              return res;
            }),
            set: vi.fn(async (items: Record<string, unknown>) => Object.assign(mockLocal, items)),
            remove: vi.fn(async (keys: string[]) => {
              for (const k of keys) delete mockLocal[k];
            }),
          },
        },
      };

      const msgResp = await sendExtensionMessage<{ type: string }, { type: string; echoType: string }>({
        type: 'MSG_GET_TAB_STATUS',
      });
      expect(msgResp.type).toBe('MSG_TAB_STATUS');
      expect(msgResp.echoType).toBe('MSG_GET_TAB_STATUS');

      const sampleScan = {
        id: 'ff_scan_1',
        url: 'https://example.org/',
        domain: 'example.org',
        timestamp: Date.now(),
        technologies: [],
        stats: { total: 0, high: 0, medium: 0, low: 0 },
        scanDurationMs: 1,
      };
      await saveScanToStorage(sampleScan);

      const launchId = await createCanvasLaunchRecord(sampleScan);
      const record = await getCanvasLaunchRecord(launchId);
      expect(record).not.toBeNull();
      expect(record?.domain).toBe('example.org');
    });
  });
});
