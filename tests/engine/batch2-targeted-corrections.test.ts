import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { evaluateSignals } from '../../src/engine/evaluator';
import { HarvestedSignals, ScanResult } from '../../src/engine/types';
import { harvestIsolatedSignals } from '../../src/extension/content/isolated-probe';
import { harvestMainSignals } from '../../src/extension/content/main-probe';
import { harvestNetworkSignals } from '../../src/extension/content/network-probe';
import {
  deriveSameOriginServerTimingHeader,
  enrichServerTimingProvenance,
} from '../../src/extension/background/service-worker';

function createSignals(partial: Partial<HarvestedSignals> & { url: string }): HarvestedSignals {
  return {
    meta: [],
    dom: [],
    globals: {},
    resources: [],
    ...partial,
  };
}

describe('SiteStack Batch 2 Targeted Accuracy Corrections', () => {
  const ORIGINAL_PERFORMANCE = globalThis.performance;

  beforeEach(() => {
    document.head.innerHTML = '';
    document.body.innerHTML = '';
    document.documentElement.removeAttribute('data-n-head');
    // @ts-expect-error Mock cleanup
    delete window.__NUXT__;
    // @ts-expect-error Mock cleanup
    delete window.__VUE__;
    // @ts-expect-error Mock cleanup
    delete window.va;
    // @ts-expect-error Mock cleanup
    delete window.si;
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.performance = ORIGINAL_PERFORMANCE;
  });

  // =========================================================================
  // PART 1: VERCEL SERVER-TIMING ATTRIBUTION & ORIGIN PROVENANCE
  // =========================================================================
  describe('Part 1: Vercel Server-Timing Attribution & Origin Scoping', () => {
    it('does NOT detect Vercel from generic edge Server-Timing tokens', () => {
      const genericEdgeValues = [
        'edge',
        'edge (12ms)',
        'edge;dur=15',
        'cdn-edge, cache (HIT)',
        'origin-edge (us-east-1)',
        'amz-edge, miss',
        'not-vercel',
      ];

      for (const timing of genericEdgeValues) {
        const result = evaluateSignals(
          createSignals({
            url: 'https://example-store.com',
            headers: {
              'server-timing': timing,
            },
          })
        );
        expect(
          result.technologies.some((t) => t.id === 'vercel'),
          `Expected "${timing}" not to detect Vercel`
        ).toBe(false);
      }
    });

    it('Amazon-like negative control with generic edge Server-Timing produces zero Vercel detections', () => {
      const result = evaluateSignals(
        createSignals({
          url: 'https://www.amazon.com',
          resources: [
            'https://m.media-amazon.com/images/I/sprite.js',
            'https://images-na.ssl-images-amazon.com/images/G/01/app.js',
          ],
          headers: {
            'server-timing': 'edge (iad), origin-latency',
          },
        })
      );

      expect(result.technologies.some((t) => t.id === 'vercel')).toBe(false);
      expect(result.technologies.some((t) => t.id === 'react')).toBe(false);
    });

    it('HubSpot-like scenario with generic edge timing and Cloudflare Web Analytics excludes Vercel and scopes Cloudflare to telemetry', () => {
      const result = evaluateSignals(
        createSignals({
          url: 'https://www.hubspot.com',
          globals: {
            _hsq: [],
            HubSpotConversations: {},
          },
          resources: [
            'https://static.cloudflareinsights.com/beacon.min.js',
            'https://js.hs-scripts.com/12345.js',
          ],
          headers: {
            'server-timing': 'edge, cdn-cache (HIT)',
          },
        })
      );

      expect(result.technologies.some((t) => t.id === 'vercel')).toBe(false);

      const cloudflare = result.technologies.find((t) => t.id === 'cloudflare');
      expect(cloudflare).toBeDefined();
      expect(cloudflare?.confidenceScore).toBe(45);
      expect(cloudflare?.confidenceTier).toBe('low');
      expect(cloudflare?.confidenceReason).toContain('telemetry');
    });

    it('filters out cross-origin subresource Server-Timing entries before evaluation', () => {
      const { headerValue, entries } = deriveSameOriginServerTimingHeader(
        [
          {
            name: 'edge',
            description: 'cdn',
            sourceUrl: 'https://www.amazon.com/',
            entryType: 'navigation',
          },
          {
            name: 'vercel',
            description: 'third-party-widget',
            sourceUrl: 'https://third-party-widget.vercel.app/embed.js',
            entryType: 'resource',
          },
          {
            name: 'cf-ray',
            description: '999abc',
            sourceUrl: 'https://static.external-cdn.net/script.js',
            entryType: 'resource',
          },
        ],
        'https://www.amazon.com/'
      );

      expect(headerValue).toBe('edge (cdn)');
      expect(entries).toHaveLength(1);
      expect(entries[0]).toEqual({
        token: 'edge (cdn)',
        entryType: 'navigation',
        pathname: '/',
      });

      const scanResult = evaluateSignals(
        createSignals({
          url: 'https://www.amazon.com/',
          headers: { 'server-timing': headerValue },
        })
      );
      expect(scanResult.technologies.some((t) => t.id === 'vercel')).toBe(false);
      expect(scanResult.technologies.some((t) => t.id === 'cloudflare')).toBe(false);
    });

    it('detects Vercel from genuinely distinctive same-origin Vercel Server-Timing and preserves provenance without fabricating headers', () => {
      vi.spyOn(performance, 'getEntriesByType').mockImplementation((type: string) => {
        if (type === 'resource') {
          return [
            {
              name: 'https://my-vercel-app.com/_next/static/chunks/app.js?token=secret123',
              initiatorType: 'script',
              serverTiming: [
                { name: 'vercel-cache', description: 'HIT', duration: 2 },
              ],
            },
          ] as unknown as PerformanceResourceTiming[];
        }
        if (type === 'navigation') {
          return [
            {
              name: 'https://my-vercel-app.com/',
              nextHopProtocol: 'h2',
              serverTiming: [],
            },
          ] as unknown as PerformanceNavigationTiming[];
        }
        return [];
      });

      const netPayload = harvestNetworkSignals();
      const { headerValue, entries } = deriveSameOriginServerTimingHeader(
        netPayload.serverTimings,
        'https://my-vercel-app.com/'
      );

      expect(headerValue).toBe('vercel-cache (HIT)');
      expect(entries[0].entryType).toBe('resource');
      expect(entries[0].pathname).toBe('/_next/static/chunks/app.js');

      const scanResult: ScanResult = evaluateSignals(
        createSignals({
          url: 'https://my-vercel-app.com/',
          headers: { 'server-timing': headerValue },
        })
      );
      enrichServerTimingProvenance(scanResult, entries);

      const vercel = scanResult.technologies.find((t) => t.id === 'vercel');
      expect(vercel).toBeDefined();
      expect(vercel?.confidenceScore).toBe(60);
      expect(vercel?.confidenceTier).toBe('medium');

      const headerEv = vercel?.evidence.find((e) => e.type === 'header');
      expect(headerEv?.source).toBe('header: server-timing');
      expect(headerEv?.source).not.toContain('x-vercel-id');
      expect(headerEv?.matchedValue).toContain('vercel-cache (HIT)');
      expect(headerEv?.matchedValue).toContain('PerformanceResourceTiming /_next/static/chunks/app.js');
      // Privacy check: no full URL or query parameters inside header matchedValue
      expect(headerEv?.matchedValue).not.toContain('https://');
      expect(headerEv?.matchedValue).not.toContain('secret123');
      expect(headerEv?.matchedValue).not.toContain('?');
    });

    it('preserves Vercel deduplication and 69 Medium ceiling even when both telemetry and Server-Timing match', () => {
      const { headerValue, entries } = deriveSameOriginServerTimingHeader(
        [
          { name: 'vercel', sourceUrl: 'https://app.vercel.app/', entryType: 'navigation' },
          { name: 'vercel', sourceUrl: 'https://app.vercel.app/a.js', entryType: 'resource' },
          { name: 'vercel', sourceUrl: 'https://app.vercel.app/b.js', entryType: 'resource' },
        ],
        'https://app.vercel.app/'
      );

      // Duplicate identical Server-Timing tokens are deduplicated
      expect(headerValue).toBe('vercel');
      expect(entries).toHaveLength(1);

      const result = evaluateSignals(
        createSignals({
          url: 'https://app.vercel.app/',
          globals: { va: () => {}, si: () => {} },
          resources: ['https://app.vercel.app/_vercel/insights/script.js'],
          headers: { 'server-timing': headerValue },
        })
      );

      const vercel = result.technologies.find((t) => t.id === 'vercel');
      expect(vercel).toBeDefined();
      expect(vercel?.confidenceScore).toBeLessThanOrEqual(69);
      expect(vercel?.confidenceTier).toBe('medium');
    });

    it('suppresses Vercel hosting detection when ONLY telemetry globals (window.si + window.va) are present without /_vercel/ assets or headers', () => {
      const result = evaluateSignals(
        createSignals({
          url: 'https://nuxt.com',
          globals: { si: () => {}, va: () => {} },
        })
      );

      expect(result.technologies.find((t) => t.id === 'vercel')).toBeUndefined();
    });

    it('preserves Cloudflare Web Analytics beacon on HubSpot at 45 Low with explicit non-hosting telemetry disclaimer', () => {
      const result = evaluateSignals(
        createSignals({
          url: 'https://www.hubspot.com',
          resources: ['https://static.cloudflareinsights.com/beacon.min.js'],
        })
      );

      const cf = result.technologies.find((t) => t.id === 'cloudflare');
      expect(cf).toBeDefined();
      expect(cf?.confidenceScore).toBe(45);
      expect(cf?.confidenceTier).toBe('low');
      expect(cf?.confidenceReason).toContain('indicates client-side telemetry, not confirmed Cloudflare hosting or DNS infrastructure');
    });
  });

  // =========================================================================
  // PART 2: NUXT EVIDENCE COLLECTION & CORROBORATION
  // =========================================================================
  describe('Part 2: Nuxt Probe Collection, Corroboration & Negative Controls', () => {
    it('harvests __NUXT__ (sanitized without page data) and Nuxt DOM markers via live probes', () => {
      document.documentElement.setAttribute('data-n-head', '1');
      document.body.innerHTML = `
        <div id="__nuxt">
          <div data-v-abc123="">Nuxt Content</div>
        </div>
        <script type="application/json" id="__NUXT_DATA__">[{"secretUserEmail":"alice@example.com"}]</script>
      `;

      // @ts-expect-error Mocking Nuxt runtime global with sensitive nested page state
      window.__NUXT__ = {
        serverRendered: true,
        config: { public: {} },
        data: { privateSecret: 'DO_NOT_COLLECT' },
        state: { userToken: 'SECRET_SESSION' },
      };

      vi.spyOn(performance, 'getEntriesByType').mockImplementation((type: string) => {
        if (type === 'resource') {
          return [
            { name: 'https://nuxt.com/_nuxt/entry.abc123.js', initiatorType: 'script' },
            { name: 'https://nuxt.com/_nuxt/chunk.def456.css', initiatorType: 'css' },
          ] as unknown as PerformanceResourceTiming[];
        }
        return [];
      });

      const isolated = harvestIsolatedSignals();
      const globals = harvestMainSignals();

      // Bounded & sanitized main-world output: no user/page payload copied
      expect(globals.__NUXT__).toEqual({
        detected: true,
        serverRendered: true,
        hasConfig: true,
      });
      expect(JSON.stringify(globals)).not.toContain('DO_NOT_COLLECT');
      expect(JSON.stringify(globals)).not.toContain('SECRET_SESSION');

      // DOM markers captured without innerHTML/textContent leakage
      expect(isolated.dom.some((d) => d.selector === '#__nuxt')).toBe(true);
      expect(isolated.dom.some((d) => d.selector === 'script#__NUXT_DATA__')).toBe(true);
      expect(isolated.dom.some((d) => d.selector === 'html[data-n-head]')).toBe(true);
      expect(JSON.stringify(isolated)).not.toContain('alice@example.com');

      const result = evaluateSignals(
        createSignals({
          url: 'https://nuxt.com',
          meta: isolated.meta,
          dom: isolated.dom,
          resources: isolated.resources,
          globals,
        })
      );

      const nuxt = result.technologies.find((t) => t.id === 'nuxt');
      expect(nuxt).toBeDefined();
      expect(nuxt?.detectionType).toBe('direct');
      expect(nuxt?.confidenceTier).toBe('high');
      expect(nuxt?.confidenceScore).toBeGreaterThanOrEqual(80);
      // No fabricated Nuxt version when unexposed
      expect(nuxt?.version).toBeUndefined();

      // Vue.js inferred when no direct Vue globals/assets are present
      const vue = result.technologies.find((t) => t.id === 'vue');
      expect(vue).toBeDefined();
      expect(vue?.detectionType).toBe('inferred');
      expect(vue?.id).not.toBe(nuxt?.id);
    });

    it('overlapping Nuxt DOM selectors alone do NOT stack to High confidence (capped at 60 Medium)', () => {
      document.documentElement.setAttribute('data-n-head', '1');
      document.body.innerHTML = `
        <div id="__nuxt"></div>
        <script type="application/json" id="__NUXT_DATA__">[]</script>
      `;

      const isolated = harvestIsolatedSignals();
      const result = evaluateSignals(
        createSignals({
          url: 'https://partial-nuxt.example.com',
          dom: isolated.dom,
        })
      );

      const nuxt = result.technologies.find((t) => t.id === 'nuxt');
      expect(nuxt).toBeDefined();
      // Single DOM signal class -> capped at 60 Medium despite 3 DOM selectors
      expect(nuxt?.confidenceScore).toBe(60);
      expect(nuxt?.confidenceTier).toBe('medium');
    });

    it('partial Nuxt asset-only signal remains 35 Low (does not inflate confidence)', () => {
      const result = evaluateSignals(
        createSignals({
          url: 'https://nuxt-asset-only.example.com',
          resources: [
            'https://nuxt-asset-only.example.com/_nuxt/entry.js',
            'https://nuxt-asset-only.example.com/_nuxt/chunk1.js',
          ],
        })
      );

      const nuxt = result.technologies.find((t) => t.id === 'nuxt');
      expect(nuxt).toBeDefined();
      expect(nuxt?.confidenceScore).toBe(35);
      expect(nuxt?.confidenceTier).toBe('low');
    });

    it('keeps Vue.js and Nuxt attribution distinct on non-Nuxt Vue sites (e.g., vuejs.org / VitePress)', () => {
      document.head.innerHTML = '<meta name="generator" content="VitePress v2.0.0-alpha.17">';
      document.body.innerHTML = '<div id="app" data-v-app=""></div>';
      // @ts-expect-error Mocking Vue global
      window.__VUE__ = true;

      const isolated = harvestIsolatedSignals();
      const globals = harvestMainSignals();

      const result = evaluateSignals(
        createSignals({
          url: 'https://vuejs.org',
          meta: isolated.meta,
          dom: isolated.dom,
          globals,
        })
      );

      expect(result.technologies.some((t) => t.id === 'vue')).toBe(true);
      expect(result.technologies.some((t) => t.id === 'vitepress')).toBe(true);
      expect(result.technologies.some((t) => t.id === 'nuxt')).toBe(false);
    });

    it('negative control: unrelated nuxt-looking DOM IDs or paths do NOT trigger Nuxt', () => {
      document.body.innerHTML = '<div id="nuxt-box">Promo</div>';

      const isolated = harvestIsolatedSignals();
      expect(isolated.dom.some((d) => d.selector === '#__nuxt')).toBe(false);

      const result = evaluateSignals(
        createSignals({
          url: 'https://generic-blog.com',
          dom: [...isolated.dom, { selector: 'div#nuxt-box' }],
          resources: [
            'https://generic-blog.com/images/my_nuxt_tutorial.png',
            'https://generic-blog.com/assets/nuxt-comparison.js',
          ],
        })
      );

      expect(result.technologies.some((t) => t.id === 'nuxt')).toBe(false);
    });
  });

  // =========================================================================
  // PART 3: NETLIFY OBSERVABLE SIGNALS & NEGATIVE CONTROLS
  // =========================================================================
  describe('Part 3: Netlify Observable Signals, Provenance & Negative Controls', () => {
    it('detects Netlify from distinctive same-origin Server-Timing without fabricating x-nf-request-id', () => {
      const { headerValue, entries } = deriveSameOriginServerTimingHeader(
        [{ name: 'netlify', description: 'edge', sourceUrl: 'https://jamstack.example.com/', entryType: 'navigation' }],
        'https://jamstack.example.com/'
      );

      const result = evaluateSignals(
        createSignals({
          url: 'https://jamstack.example.com/',
          headers: { 'server-timing': headerValue },
        })
      );
      enrichServerTimingProvenance(result, entries);

      const netlify = result.technologies.find((t) => t.id === 'netlify');
      expect(netlify).toBeDefined();
      expect(netlify?.confidenceScore).toBe(60);
      expect(netlify?.confidenceTier).toBe('medium');

      const headerEv = netlify?.evidence.find((e) => e.type === 'header');
      expect(headerEv?.source).toBe('header: server-timing');
      expect(headerEv?.source).not.toContain('x-nf-request-id');
      expect(headerEv?.matchedValue).toContain('netlify (edge)');
    });

    it('excludes cross-origin Netlify Server-Timing entries from attributing Netlify to the root page', () => {
      const { headerValue } = deriveSameOriginServerTimingHeader(
        [
          {
            name: 'netlify',
            sourceUrl: 'https://widget.netlify.app/widget.js',
            entryType: 'resource',
          },
        ],
        'https://independent-site.com/'
      );

      expect(headerValue).toBe('');
      const result = evaluateSignals(
        createSignals({
          url: 'https://independent-site.com/',
        })
      );
      expect(result.technologies.some((t) => t.id === 'netlify')).toBe(false);
    });

    it('negative control: Astro + HubSpot + GTM + GA4 without observable Netlify signals does NOT fabricate Netlify', () => {
      const result = evaluateSignals(
        createSignals({
          url: 'https://www.netlify.com',
          meta: [{ name: 'generator', content: 'Astro v7.3.8' }],
          globals: {
            _hsq: [],
            google_tag_manager: {},
          },
          resources: [
            'https://js.hs-scripts.com/123.js',
            'https://www.googletagmanager.com/gtm.js?id=GTM-XYZ',
            'https://www.google-analytics.com/g/collect',
          ],
        })
      );

      expect(result.technologies.some((t) => t.id === 'astro')).toBe(true);
      expect(result.technologies.some((t) => t.id === 'hubspot')).toBe(true);
      expect(result.technologies.some((t) => t.id === 'netlify')).toBe(false);
    });

    it('negative control: unrelated domains or strings containing netlify do NOT trigger Netlify', () => {
      const result = evaluateSignals(
        createSignals({
          url: 'https://netlify-guide.example.com',
          resources: ['https://netlify-guide.example.com/assets/netlify-review.js'],
          headers: { 'server-timing': 'not-netlify' },
        })
      );

      expect(result.technologies.some((t) => t.id === 'netlify')).toBe(false);
    });
  });
});
