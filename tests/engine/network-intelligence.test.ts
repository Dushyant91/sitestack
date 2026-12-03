import { describe, it, expect } from 'vitest';
import { evaluateSignals } from '../../src/engine/evaluator';
import { HarvestedSignals } from '../../src/engine/types';

describe('SiteStack Network Intelligence Engine Integration', () => {
  it('1. detects Cloudflare with authoritative High confidence when cf-ray header is present', () => {
    const signals: HarvestedSignals = {
      url: 'https://cdn-hosted.org',
      globals: {
        __cfRLUnblockHandlers: 1,
      },
      resources: [
        'https://static.cloudflareinsights.com/beacon.min.js',
      ],
      dom: [],
      meta: [],
      headers: {
        'cf-ray': '8e4a1b2c3d4e5f-FRA',
        server: 'cloudflare',
      },
    };

    const result = evaluateSignals(signals);
    const cloudflare = result.technologies.find((t) => t.id === 'cloudflare');

    expect(cloudflare).toBeDefined();
    expect(cloudflare?.name).toBe('Cloudflare');
    expect(cloudflare?.confidenceTier).toBe('high');
    expect(cloudflare?.confidenceScore).toBeGreaterThanOrEqual(80);

    // Evidence must include header
    const headerEv = cloudflare?.evidence.find((e) => e.type === 'header');
    expect(headerEv).toBeDefined();
    expect(headerEv?.source).toContain('cf-ray');
  });

  it('2. detects Vercel with direct header evidence when x-vercel-id header is present', () => {
    const signals: HarvestedSignals = {
      url: 'https://modern-app.com',
      globals: {
        va: () => {},
      },
      resources: [
        'https://modern-app.com/_vercel/insights/script.js',
      ],
      dom: [],
      meta: [],
      headers: {
        'x-vercel-id': 'iad1::iad1-1700000000000-abcdef',
        server: 'Vercel',
      },
    };

    const result = evaluateSignals(signals);
    const vercel = result.technologies.find((t) => t.id === 'vercel');

    expect(vercel).toBeDefined();
    expect(vercel?.name).toBe('Vercel');
    expect(vercel?.confidenceTier).toBe('medium');
    expect(vercel?.confidenceScore).toBe(69);

    const headerEv = vercel?.evidence.find((e) => e.type === 'header');
    expect(headerEv).toBeDefined();
    expect(headerEv?.source).toContain('x-vercel-id');
  });

  it('3. enforces 69 Medium ceiling on Vercel when ONLY client telemetry is present (no headers)', () => {
    const signals: HarvestedSignals = {
      url: 'https://third-party-host.com',
      globals: {
        va: () => {},
        si: () => {},
      },
      resources: [
        'https://third-party-host.com/_vercel/insights/script.js',
        'https://third-party-host.com/_vercel/speed-insights/v1/script.js',
      ],
      dom: [],
      meta: [],
    };

    const result = evaluateSignals(signals);
    const vercel = result.technologies.find((t) => t.id === 'vercel');

    expect(vercel).toBeDefined();
    expect(vercel?.confidenceTier).toBe('medium');
    expect(vercel?.confidenceScore).toBe(69);
    expect(vercel?.evidence.some((e) => e.type === 'header')).toBe(false);
  });

  it('4. detects Netlify with authoritative High confidence when x-nf-request-id is present', () => {
    const signals: HarvestedSignals = {
      url: 'https://jamstack-site.net',
      globals: {},
      resources: [
        'https://identity.netlify.com/v1/netlify-identity-widget.js',
      ],
      dom: [],
      meta: [],
      headers: {
        'x-nf-request-id': '01HQZX9ABCDEF1234567890',
        server: 'Netlify',
      },
    };

    const result = evaluateSignals(signals);
    const netlify = result.technologies.find((t) => t.id === 'netlify');

    expect(netlify).toBeDefined();
    expect(netlify?.name).toBe('Netlify');
    expect(netlify?.confidenceTier).toBe('high');
    expect(netlify?.confidenceScore).toBeGreaterThanOrEqual(80);

    const headerEv = netlify?.evidence.find((e) => e.type === 'header');
    expect(headerEv).toBeDefined();
    expect(headerEv?.source).toContain('x-nf-request-id');
  });

  it('5. detects Next.js via x-powered-by header and implies React', () => {
    const signals: HarvestedSignals = {
      url: 'https://ssr-site.io',
      globals: {},
      resources: [
        'https://ssr-site.io/_next/static/chunks/main.js',
      ],
      dom: [{ selector: '#__next' }],
      meta: [],
      headers: {
        'x-powered-by': 'Next.js',
      },
    };

    const result = evaluateSignals(signals);
    const nextjs = result.technologies.find((t) => t.id === 'nextjs');

    expect(nextjs).toBeDefined();
    expect(nextjs?.name).toBe('Next.js');
    expect(nextjs?.confidenceTier).toBe('high');

    const headerEv = nextjs?.evidence.find((e) => e.type === 'header');
    expect(headerEv).toBeDefined();
    expect(headerEv?.source).toContain('x-powered-by');

    // React implied
    const react = result.technologies.find((t) => t.id === 'react');
    expect(react).toBeDefined();
    expect(react?.detectionType).toBe('inferred');
  });

  it('6. detects WordPress via x-powered-by and link headers', () => {
    const signals: HarvestedSignals = {
      url: 'https://news-portal.com',
      globals: {},
      resources: [
        'https://news-portal.com/wp-content/themes/pub/style.css',
      ],
      dom: [{ selector: 'link[rel*="https://api.w.org/"]' }],
      meta: [],
      headers: {
        'x-powered-by': 'WordPress',
        link: '<https://news-portal.com/wp-json/>; rel="https://api.w.org/"',
      },
    };

    const result = evaluateSignals(signals);
    const wp = result.technologies.find((t) => t.id === 'wordpress');

    expect(wp).toBeDefined();
    expect(wp?.confidenceTier).toBe('high');
    expect(wp?.evidence.some((e) => e.type === 'header')).toBe(true);
  });

  it('7. detects Shopify store via x-shopid infrastructure header', () => {
    const signals: HarvestedSignals = {
      url: 'https://merch-store.com',
      globals: {},
      resources: [
        'https://cdn.shopify.com/s/files/1/0001/theme.js',
      ],
      dom: [],
      meta: [],
      headers: {
        'x-shopid': '987654321',
        'x-shardid': '10',
      },
    };

    const result = evaluateSignals(signals);
    const shopify = result.technologies.find((t) => t.id === 'shopify');

    expect(shopify).toBeDefined();
    expect(shopify?.name).toBe('Shopify');
    expect(shopify?.confidenceTier).toBe('high');
    expect(shopify?.evidence.some((e) => e.source.includes('x-shopid'))).toBe(true);
  });

  it('8. integrates network-layer metadata without altering scoring invariants', () => {
    const signals: HarvestedSignals = {
      url: 'https://vite-site.dev',
      globals: {
        React: { version: '18.2.0' },
      },
      resources: [
        'https://vite-site.dev/assets/index.js',
        'https://vite-site.dev/assets/index.css',
      ],
      dom: [{ selector: '[data-reactroot]' }],
      meta: [],
      network: {
        protocols: ['h2'],
        cdnSignatures: ['cloudflare'],
        serverTimings: [{ name: 'cf-cache-status', description: 'DYNAMIC' }],
      },
    };

    const result = evaluateSignals(signals);
    const react = result.technologies.find((t) => t.id === 'react');

    expect(react).toBeDefined();
    expect(react?.version).toBe('18.2.0');
    expect(react?.confidenceTier).toBe('high');
    expect(result.technologies.length).toBeGreaterThanOrEqual(1);
  });

  it('9. accurately reports server-timing evidence provenance without fabricating raw headers', () => {
    const signals: HarvestedSignals = {
      url: 'https://edge-site.com',
      globals: {
        __cfRLUnblockHandlers: 1,
      },
      resources: [
        'https://static.cloudflareinsights.com/beacon.min.js',
      ],
      dom: [],
      meta: [],
      headers: {
        'server-timing': 'cf-ray (8e4a1b2c3d4e5f-FRA), cf-cache-status (HIT)',
      },
    };

    const result = evaluateSignals(signals);
    const cloudflare = result.technologies.find((t) => t.id === 'cloudflare');

    expect(cloudflare).toBeDefined();
    expect(cloudflare?.confidenceTier).toBe('high');
    expect(cloudflare?.confidenceScore).toBeGreaterThanOrEqual(80);

    const timingEv = cloudflare?.evidence.find((e) => e.source.includes('server-timing'));
    expect(timingEv).toBeDefined();
    expect(timingEv?.source).toBe('header: server-timing');
    expect(timingEv?.matchedValue).toContain('cf-ray');
    // Ensure no fake cf-ray raw header was fabricated
    expect(cloudflare?.evidence.some((e) => e.source === 'header: cf-ray')).toBe(false);
  });
});
