import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { harvestNetworkSignals } from '../../src/extension/content/network-probe';

describe('SiteStack Network Probe Layer', () => {
  let originalPerformance: typeof performance;

  beforeEach(() => {
    originalPerformance = globalThis.performance;
    document.head.innerHTML = '';
    document.body.innerHTML = '';
  });

  afterEach(() => {
    globalThis.performance = originalPerformance;
    vi.restoreAllMocks();
  });

  it('1. harvests and prioritizes PerformanceResourceTiming entries (scripts before images)', () => {
    const mockEntries: Partial<PerformanceResourceTiming>[] = [
      {
        name: 'https://example.com/assets/hero-banner.jpg',
        initiatorType: 'img',
        nextHopProtocol: 'h2',
      },
      {
        name: 'https://example.com/_next/static/chunks/main-app.js',
        initiatorType: 'script',
        nextHopProtocol: 'h2',
      },
      {
        name: 'https://example.com/styles/theme.css',
        initiatorType: 'css',
        nextHopProtocol: 'h2',
      },
      {
        name: 'https://example.com/api/telemetry/collect',
        initiatorType: 'beacon',
        nextHopProtocol: 'h2',
      },
    ];

    globalThis.performance = {
      ...originalPerformance,
      getEntriesByType: vi.fn((type: string) => {
        if (type === 'resource') return mockEntries as PerformanceResourceTiming[];
        return [];
      }),
    } as unknown as Performance;

    const payload = harvestNetworkSignals();

    expect(payload.resources.length).toBe(4);
    // Priority 1: script
    expect(payload.resources[0]).toBe('https://example.com/_next/static/chunks/main-app.js');
    // Priority 2: css
    expect(payload.resources[1]).toBe('https://example.com/styles/theme.css');
    // Priority 3: beacon
    expect(payload.resources[2]).toBe('https://example.com/api/telemetry/collect');
    // Priority 5: img
    expect(payload.resources[3]).toBe('https://example.com/assets/hero-banner.jpg');
    expect(payload.protocols).toContain('h2');
  });

  it('2. strips sensitive query parameters and credential tokens from resource URLs', () => {
    const mockEntries: Partial<PerformanceResourceTiming>[] = [
      {
        name: 'https://cdn.example.com/bundle.js?token=secret123&ver=1.2.3&v=9.9.9&auth=bearer_abc&user_id=45#frag_secret',
        initiatorType: 'script',
      },
      {
        name: 'https://api.example.com/data?key=pk_live_xyz987&version=2&email=alice@example.com',
        initiatorType: 'fetch',
      },
      {
        name: 'https://example.com/checkout.js?signature=sig_abc&sig=short_sig&id=normal_id&tid=G-TEST1234',
        initiatorType: 'script',
      },
    ];

    globalThis.performance = {
      ...originalPerformance,
      getEntriesByType: vi.fn((type: string) => {
        if (type === 'resource') return mockEntries as PerformanceResourceTiming[];
        return [];
      }),
    } as unknown as Performance;

    const payload = harvestNetworkSignals();

    // Find each resource by URL base
    const bundleRes = payload.resources.find((r) => r.includes('bundle.js'));
    const apiRes = payload.resources.find((r) => r.includes('api.example.com'));
    const checkoutRes = payload.resources.find((r) => r.includes('checkout.js'));

    // Verify token, auth, user_id, v, and fragment removed, safe param ver preserved
    expect(bundleRes).toBeDefined();
    expect(bundleRes).toContain('ver=1.2.3');
    expect(bundleRes).not.toContain('secret123');
    expect(bundleRes).not.toContain('bearer_abc');
    expect(bundleRes).not.toContain('user_id');
    expect(bundleRes).not.toContain('9.9.9');
    expect(bundleRes).not.toContain('frag_secret');

    // Verify key & email removed, version preserved
    expect(apiRes).toBeDefined();
    expect(apiRes).toContain('version=2');
    expect(apiRes).not.toContain('pk_live_xyz987');
    expect(apiRes).not.toContain('alice@example.com');

    // Verify signature, sig, and arbitrary id removed, public measurement tid preserved
    expect(checkoutRes).toBeDefined();
    expect(checkoutRes).toContain('tid=G-TEST1234');
    expect(checkoutRes).not.toContain('normal_id');
    expect(checkoutRes).not.toContain('sig_abc');
    expect(checkoutRes).not.toContain('short_sig');

    // Verify resourceEntries never retain raw unsanitized `url`
    for (const entry of payload.resourceEntries || []) {
      expect('url' in entry).toBe(false);
      expect(entry.sanitizedUrl).not.toContain('secret123');
      expect(entry.sanitizedUrl).not.toContain('frag_secret');
    }
  });

  it('3. filters out data: and blob: URIs to prevent synthetic noise', () => {
    const mockEntries: Partial<PerformanceResourceTiming>[] = [
      { name: 'data:text/javascript;base64,YWxlcnQoMSk=', initiatorType: 'script' },
      { name: 'blob:https://example.com/9a38f4d2-28', initiatorType: 'script' },
      { name: 'https://cdn.example.com/real-script.js', initiatorType: 'script' },
    ];

    globalThis.performance = {
      ...originalPerformance,
      getEntriesByType: vi.fn((type: string) => {
        if (type === 'resource') return mockEntries as PerformanceResourceTiming[];
        return [];
      }),
    } as unknown as Performance;

    const payload = harvestNetworkSignals();

    expect(payload.resources.length).toBe(1);
    expect(payload.resources[0]).toBe('https://cdn.example.com/real-script.js');
  });

  it('4. extracts Server-Timing entries from resource and navigation timings', () => {
    const mockResourceEntries: Partial<PerformanceResourceTiming>[] = [
      {
        name: 'https://example.com/assets/app.js',
        initiatorType: 'script',
        serverTiming: [
          { name: 'cf-ray', description: '8e4a1b2c3d', duration: 15 } as PerformanceServerTiming,
          { name: 'cf-cache-status', description: 'HIT', duration: 0 } as PerformanceServerTiming,
        ],
      },
    ];

    const mockNavEntries: Partial<PerformanceNavigationTiming>[] = [
      {
        name: 'https://example.com/',
        nextHopProtocol: 'h3',
        serverTiming: [
          { name: 'vercel', description: 'render', duration: 8 } as PerformanceServerTiming,
        ],
      },
    ];

    globalThis.performance = {
      ...originalPerformance,
      getEntriesByType: vi.fn((type: string) => {
        if (type === 'resource') return mockResourceEntries as PerformanceResourceTiming[];
        if (type === 'navigation') return mockNavEntries as PerformanceNavigationTiming[];
        return [];
      }),
    } as unknown as Performance;

    const payload = harvestNetworkSignals();

    expect(payload.serverTimings).toBeDefined();
    expect(payload.serverTimings?.length).toBe(3);

    const cfRay = payload.serverTimings?.find((st) => st.name === 'cf-ray');
    expect(cfRay).toBeDefined();
    expect(cfRay?.description).toBe('8e4a1b2c3d');

    const vercel = payload.serverTimings?.find((st) => st.name === 'vercel');
    expect(vercel).toBeDefined();
    expect(vercel?.description).toBe('render');

    expect(payload.protocols).toContain('h3');
  });

  it('5. harvests DOM script elements with integrity, modules, and data attributes', () => {
    const script1 = document.createElement('script');
    script1.src = 'https://cdn.example.com/secure-framework.js';
    script1.integrity = 'sha384-oqVuAfXRKap7fdgcCY5uykM6+R9GqQ8K/uxy9rx7HNQlGYl1kPzQho1wx4JwY8wC';
    script1.type = 'module';
    script1.setAttribute('data-website-id', 'umami-site-123');
    document.head.appendChild(script1);

    const script2 = document.createElement('script');
    script2.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js';
    script2.async = true;
    script2.setAttribute('data-cfasync', 'false');
    document.body.appendChild(script2);

    const payload = harvestNetworkSignals();

    expect(payload.scriptSources).toBeDefined();
    expect(payload.scriptSources?.length).toBe(2);

    const modScript = payload.scriptSources?.find((s) => s.src.includes('secure-framework.js'));
    expect(modScript?.isModule).toBe(true);
    expect(modScript?.integrity).toContain('sha384-');
    expect(modScript?.customAttributes?.['data-website-id']).toBe('umami-site-123');

    const cfScript = payload.scriptSources?.find((s) => s.src.includes('turnstile'));
    expect(cfScript?.async).toBe(true);
    expect(cfScript?.customAttributes?.['data-cfasync']).toBe('false');

    // Both should be included in resources
    expect(payload.resources.some((r) => r.includes('secure-framework.js'))).toBe(true);
    expect(payload.resources.some((r) => r.includes('turnstile'))).toBe(true);
    expect(payload.cdnSignatures).toContain('cloudflare');
  });

  it('6. harvests DOM link elements with rel and as attributes', () => {
    const link1 = document.createElement('link');
    link1.href = 'https://example.com/wp-content/themes/twentytwentyfour/style.css';
    link1.rel = 'stylesheet';
    document.head.appendChild(link1);

    const link2 = document.createElement('link');
    link2.href = 'https://example.com/wp-json/';
    link2.rel = 'https://api.w.org/';
    document.head.appendChild(link2);

    const payload = harvestNetworkSignals();

    expect(payload.linkSources).toBeDefined();
    expect(payload.linkSources?.length).toBe(2);

    const styleLink = payload.linkSources?.find((l) => l.rel === 'stylesheet');
    expect(styleLink?.href).toContain('style.css');

    const restLink = payload.linkSources?.find((l) => l.rel === 'https://api.w.org/');
    expect(restLink?.href).toContain('/wp-json/');
  });

  it('7. detects recognized CDN signatures across network resources', () => {
    const mockEntries: Partial<PerformanceResourceTiming>[] = [
      { name: 'https://cdn.shopify.com/s/files/1/0001/theme.js', initiatorType: 'script' },
      { name: 'https://assets.website-files.com/site/webflow.js', initiatorType: 'script' },
      { name: 'https://images.ctfassets.net/space/image.webp', initiatorType: 'img' },
      { name: 'https://js.stripe.com/v3/', initiatorType: 'script' },
    ];

    globalThis.performance = {
      ...originalPerformance,
      getEntriesByType: vi.fn((type: string) => {
        if (type === 'resource') return mockEntries as PerformanceResourceTiming[];
        return [];
      }),
    } as unknown as Performance;

    const payload = harvestNetworkSignals();

    expect(payload.cdnSignatures).toContain('shopify-cdn');
    expect(payload.cdnSignatures).toContain('webflow-assets');
    expect(payload.cdnSignatures).toContain('contentful-assets');
    expect(payload.cdnSignatures).toContain('stripe-network');
  });

  it('8. strictly bounds collected resources to maxResources limit (default 600)', () => {
    const largeEntries: Partial<PerformanceResourceTiming>[] = [];
    for (let i = 0; i < 750; i++) {
      largeEntries.push({
        name: `https://example.com/assets/asset-${i}.png`,
        initiatorType: 'img',
      });
    }

    globalThis.performance = {
      ...originalPerformance,
      getEntriesByType: vi.fn((type: string) => {
        if (type === 'resource') return largeEntries as PerformanceResourceTiming[];
        return [];
      }),
    } as unknown as Performance;

    const payloadDefault = harvestNetworkSignals();
    expect(payloadDefault.resources.length).toBe(600);

    const payloadCustom = harvestNetworkSignals({ maxResources: 150 });
    expect(payloadCustom.resources.length).toBe(150);
  });
});
