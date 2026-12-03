import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { evaluateSignals } from '../../src/engine/evaluator';
import { HarvestedSignals } from '../../src/engine/types';
import { harvestIsolatedSignals } from '../../src/extension/content/isolated-probe';
import { harvestMainSignals } from '../../src/extension/content/main-probe';

function createSignals(partial: Partial<HarvestedSignals> & { url: string }): HarvestedSignals {
  return {
    meta: [],
    dom: [],
    globals: {},
    resources: [],
    ...partial,
  };
}

describe('SiteStack Batch 3 Targeted Accuracy Corrections', () => {
  const ORIGINAL_PERFORMANCE = globalThis.performance;

  beforeEach(() => {
    document.head.innerHTML = '';
    document.body.innerHTML = '';
    document.body.removeAttribute('data-sveltekit-preload-data');
    document.body.removeAttribute('data-sveltekit-preload-code');
    // @ts-expect-error Mock cleanup
    delete window.__SVELTE__;
    // @ts-expect-error Mock cleanup
    delete window.va;
    // @ts-expect-error Mock cleanup
    delete window.si;
    // @ts-expect-error Mock cleanup
    delete window.d3;
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.performance = ORIGINAL_PERFORMANCE;
  });

  // =========================================================================
  // P1: D3.JS ASSET FINGERPRINT BOUNDARY
  // =========================================================================
  describe('P1: D3.js Asset Fingerprint Boundary & Negative Controls', () => {
    it('detects legitimate D3.js script URLs scoped to Low confidence without runtime globals', () => {
      const validD3Urls = [
        'https://d3js.org/d3.v7.min.js',
        'https://cdnjs.cloudflare.com/ajax/libs/d3/7.8.5/d3.min.js',
        'https://unpkg.com/d3@7.8.5/dist/d3.js',
        'https://cdn.example.com/vendor/d3.v6.js?ver=6.7.0',
        'd3.min.js',
      ];

      for (const scriptUrl of validD3Urls) {
        const result = evaluateSignals(
          createSignals({
            url: 'https://viz.example.com',
            resources: [scriptUrl],
          })
        );
        const d3 = result.technologies.find((t) => t.id === 'd3');
        expect(d3, `Expected "${scriptUrl}" to match D3.js`).toBeDefined();
        expect(d3?.confidenceScore).toBe(45);
        expect(d3?.confidenceTier).toBe('low');
      }
    });

    it('does NOT match hashed bundles ending in coincidental d3.js suffix', () => {
      const hashedBundles = [
        'https://docusaurus.io/assets/js/main.8a91fd3.js',
        'https://docusaurus.io/assets/js/runtime~main.0e2c4d3.js',
        'https://example.com/_app/immutable/chunks/entry.f0d3.js',
        'https://example.com/assets/chunk-a1b2d3.js',
      ];

      for (const bundleUrl of hashedBundles) {
        const result = evaluateSignals(
          createSignals({
            url: 'https://docusaurus.io',
            resources: [bundleUrl],
          })
        );
        expect(
          result.technologies.some((t) => t.id === 'd3'),
          `Expected hashed bundle "${bundleUrl}" NOT to trigger D3.js`
        ).toBe(false);
      }
    });

    it('does NOT match similar filenames that are not standalone D3 bundles', () => {
      const similarNonD3 = [
        'https://example.com/assets/md3.js',
        'https://example.com/assets/vendor-d3.js',
        'https://example.com/assets/chart.d3.js',
        'https://example.com/assets/d3.js.map',
        'https://example.com/assets/d3.json',
        'https://example.com/assets/d3-geo.min.js',
      ];

      for (const url of similarNonD3) {
        const result = evaluateSignals(
          createSignals({
            url: 'https://example.com',
            resources: [url],
          })
        );
        expect(
          result.technologies.some((t) => t.id === 'd3'),
          `Expected non-D3 asset "${url}" NOT to trigger D3.js`
        ).toBe(false);
      }
    });

    it('does not add an unrequested d3 global probe to main-probe allowlist', () => {
      // @ts-expect-error Simulating page d3 global
      window.d3 = { version: '7.8.5' };
      const globals = harvestMainSignals();
      expect(globals).not.toHaveProperty('d3');
    });
  });

  // =========================================================================
  // P2: SVELTEKIT, SVELTE & DOCUSAURUS BOUNDED PROBE COLLECTION
  // =========================================================================
  describe('P2: SvelteKit & Docusaurus Probe Collection and Corroboration', () => {
    it('harvests SvelteKit and Svelte signals cleanly without leaking script contents or unrelated classes', () => {
      document.body.setAttribute('data-sveltekit-preload-data', 'hover');
      document.body.innerHTML = `
        <a href="/docs" data-sveltekit-preload-code>Docs</a>
        <div class="svelte-button non-svelte-marker">Ignore generic</div>
        <main class="layout-shell flex items-center svelte-1a2b3c custom-prop">App</main>
        <script type="application/json" data-sveltekit-fetched='{"url":"/api/user"}'>{"secretUserToken":"DO_NOT_COLLECT"}</script>
      `;

      // @ts-expect-error Mocking Svelte runtime marker with sensitive internal data
      window.__SVELTE__ = { v: new Set(), privateComponentState: 'SECRET_STATE' };

      vi.spyOn(performance, 'getEntriesByType').mockImplementation((type: string) => {
        if (type === 'resource') {
          return [
            { name: 'https://svelte.dev/_app/immutable/entry/start.js', initiatorType: 'script' },
            { name: 'https://svelte.dev/_app/immutable/entry/app.js', initiatorType: 'script' },
          ] as unknown as PerformanceResourceTiming[];
        }
        return [];
      });

      const isolated = harvestIsolatedSignals();
      const globals = harvestMainSignals();

      expect(isolated.dom).toContainEqual({
        selector: '[data-sveltekit-preload-data]',
        attribute: 'data-sveltekit-preload-data',
        value: 'hover',
      });
      expect(isolated.dom).toContainEqual({
        selector: '[data-sveltekit-preload-code]',
        attribute: 'data-sveltekit-preload-code',
        value: 'present',
      });
      expect(isolated.dom.some((d) => d.selector === 'script[data-sveltekit-fetched]')).toBe(true);
      expect(isolated.dom).toContainEqual({
        selector: '[class*="svelte-"]',
        attribute: 'class',
        value: 'svelte-1a2b3c',
      });

      expect(globals.__SVELTE__).toEqual({ active: true });
      const serialized = JSON.stringify({ isolated, globals });
      expect(serialized).not.toContain('DO_NOT_COLLECT');
      expect(serialized).not.toContain('SECRET_STATE');
      expect(serialized).not.toContain('layout-shell');

      const result = evaluateSignals(
        createSignals({
          url: 'https://svelte.dev',
          meta: isolated.meta,
          dom: isolated.dom,
          resources: isolated.resources,
          globals,
        })
      );

      const sveltekit = result.technologies.find((t) => t.id === 'sveltekit');
      expect(sveltekit).toBeDefined();
      expect(sveltekit?.confidenceTier).toBe('high');
      expect(sveltekit?.confidenceScore).toBeGreaterThanOrEqual(80);

      const svelte = result.technologies.find((t) => t.id === 'svelte');
      expect(svelte).toBeDefined();
      expect(svelte?.detectionType).toBe('direct');
      expect(svelte?.confidenceTier).toBe('high');
    });

    it('caps SvelteKit DOM-only selectors at 60 Medium without cross-class asset corroboration', () => {
      document.body.setAttribute('data-sveltekit-preload-data', 'hover');
      document.body.innerHTML = `
        <a href="/about" data-sveltekit-preload-code="eager">About</a>
        <script type="application/json" data-sveltekit-fetched="{}">{}</script>
      `;

      const isolated = harvestIsolatedSignals();
      const result = evaluateSignals(
        createSignals({
          url: 'https://dom-only-sveltekit.example.com',
          dom: isolated.dom,
        })
      );

      const sveltekit = result.technologies.find((t) => t.id === 'sveltekit');
      expect(sveltekit).toBeDefined();
      expect(sveltekit?.confidenceScore).toBe(60);
      expect(sveltekit?.confidenceTier).toBe('medium');
    });

    it('negative control: generic .svelte-* utility classes on unrelated page do NOT trigger Svelte or SvelteKit', () => {
      document.body.innerHTML = `
        <button class="svelte-button svelte-btn svelte-header">Click</button>
        <footer class="svelte-footer svelte-styles">Footer</footer>
      `;

      const isolated = harvestIsolatedSignals();
      const globals = harvestMainSignals();
      expect(isolated.dom.some((d) => d.selector === '[class*="svelte-"]')).toBe(false);

      const result = evaluateSignals(
        createSignals({
          url: 'https://generic-ui.example.com',
          dom: isolated.dom,
          globals,
        })
      );

      expect(result.technologies.some((t) => t.id === 'svelte')).toBe(false);
      expect(result.technologies.some((t) => t.id === 'sveltekit')).toBe(false);
    });

    it('harvests Docusaurus root container + fixed navbar and excludes coincidental *d3.js chunks', () => {
      document.head.innerHTML = '<meta name="generator" content="Docusaurus v4.0.0">';
      document.body.innerHTML = `
        <div id="__docusaurus">
          <nav class="navbar navbar--fixed-top">Docs</nav>
        </div>
      `;

      vi.spyOn(performance, 'getEntriesByType').mockImplementation((type: string) => {
        if (type === 'resource') {
          return [
            { name: 'https://docusaurus.io/assets/js/main.8a91fd3.js', initiatorType: 'script' },
          ] as unknown as PerformanceResourceTiming[];
        }
        return [];
      });

      const isolated = harvestIsolatedSignals();
      expect(isolated.dom.some((d) => d.selector === 'div#__docusaurus')).toBe(true);
      expect(isolated.dom.some((d) => d.selector === 'nav[class*="navbar--fixed-top"]')).toBe(true);

      const result = evaluateSignals(
        createSignals({
          url: 'https://docusaurus.io',
          meta: isolated.meta,
          dom: isolated.dom,
          resources: isolated.resources,
        })
      );

      const docusaurus = result.technologies.find((t) => t.id === 'docusaurus');
      expect(docusaurus).toBeDefined();
      expect(docusaurus?.version).toBe('4.0.0');
      expect(docusaurus?.confidenceTier).toBe('high');
      expect(docusaurus?.confidenceScore).toBeGreaterThanOrEqual(80);

      const react = result.technologies.find((t) => t.id === 'react');
      expect(react).toBeDefined();
      expect(react?.isInferred).toBe(true);

      expect(result.technologies.some((t) => t.id === 'd3')).toBe(false);
    });

    it('caps Docusaurus DOM-only signals at 60 Medium without generator meta corroboration and avoids false positives on generic sites', () => {
      document.body.innerHTML = `
        <div id="__docusaurus">
          <nav class="navbar navbar--fixed-top"></nav>
        </div>
      `;

      const domOnly = harvestIsolatedSignals();
      const domOnlyResult = evaluateSignals(
        createSignals({
          url: 'https://docs.example.com',
          dom: domOnly.dom,
        })
      );

      const docusaurus = domOnlyResult.technologies.find((t) => t.id === 'docusaurus');
      expect(docusaurus).toBeDefined();
      expect(docusaurus?.confidenceScore).toBe(60);
      expect(docusaurus?.confidenceTier).toBe('medium');

      // Generic page without Docusaurus markers
      document.body.innerHTML = '<div id="app"><nav class="top-nav"></nav></div>';
      const generic = harvestIsolatedSignals();
      expect(generic.dom.some((d) => d.selector === 'div#__docusaurus')).toBe(false);
      expect(generic.dom.some((d) => d.selector === 'nav[class*="navbar--fixed-top"]')).toBe(false);
    });
  });

  // =========================================================================
  // P3 (OPTION A): VERCEL MEDIUM TELEMETRY DISCLAIMER
  // =========================================================================
  describe('P3 Option A: Vercel Telemetry Medium Disclaimer & Calibration Contracts', () => {
    it('preserves 69 Medium on telemetry-only Vercel evidence while visibly stating telemetry does not confirm hosting', () => {
      // Matches live Batch 3 svelte.dev observation: va + si + /_vercel/insights/script.js
      const result = evaluateSignals(
        createSignals({
          url: 'https://svelte.dev',
          globals: {
            va: () => {},
            si: () => {},
          },
          resources: ['https://svelte.dev/_vercel/insights/script.js'],
        })
      );

      const vercel = result.technologies.find((t) => t.id === 'vercel');
      expect(vercel).toBeDefined();
      expect(vercel?.confidenceScore).toBe(69);
      expect(vercel?.confidenceTier).toBe('medium');
      expect(vercel?.confidenceReason).toContain('Medium confidence (Direct)');
      expect(vercel?.confidenceReason).toContain('telemetry signals without server hosting headers');
      expect(vercel?.confidenceReason).toContain(
        'Observed window.si / window.va indicates Vercel Speed Insights / Analytics telemetry, not confirmed Vercel deployment or cloud hosting.'
      );
      expect(vercel?.confidenceReason).not.toContain('confirm full installation');
    });

    it('does not label corroborated Vercel hosting headers as telemetry-only', () => {
      const headerOnly = evaluateSignals(
        createSignals({
          url: 'https://hosted-on-vercel.example.com',
          headers: {
            'x-vercel-id': 'iad1::abc123',
            server: 'Vercel',
          },
        })
      );

      const hostedVercel = headerOnly.technologies.find((t) => t.id === 'vercel');
      expect(hostedVercel).toBeDefined();
      expect(hostedVercel?.confidenceScore).toBe(60);
      expect(hostedVercel?.confidenceTier).toBe('medium');
      expect(hostedVercel?.confidenceReason).not.toContain('telemetry signals without server hosting headers');

      const headerPlusTelemetry = evaluateSignals(
        createSignals({
          url: 'https://vercel.com',
          globals: { va: () => {}, si: () => {} },
          resources: ['https://vercel.com/_vercel/insights/script.js'],
          headers: { 'x-vercel-id': 'iad1::xyz' },
        })
      );

      const mixedVercel = headerPlusTelemetry.technologies.find((t) => t.id === 'vercel');
      expect(mixedVercel).toBeDefined();
      expect(mixedVercel?.confidenceScore).toBe(69);
      expect(mixedVercel?.confidenceTier).toBe('medium');
      expect(mixedVercel?.confidenceReason).not.toContain('telemetry signals without server hosting headers');
    });

    it('preserves existing Cloudflare Web Analytics telemetry disclaimer intact', () => {
      const result = evaluateSignals(
        createSignals({
          url: 'https://cloudflare.com',
          resources: ['https://static.cloudflareinsights.com/beacon.min.js'],
        })
      );

      const cf = result.technologies.find((t) => t.id === 'cloudflare');
      expect(cf).toBeDefined();
      expect(cf?.confidenceScore).toBe(45);
      expect(cf?.confidenceTier).toBe('low');
      expect(cf?.confidenceReason).toContain(
        'Observed Cloudflare Web Analytics beacon script indicates client-side telemetry, not confirmed Cloudflare hosting or DNS infrastructure.'
      );
    });
  });
});
