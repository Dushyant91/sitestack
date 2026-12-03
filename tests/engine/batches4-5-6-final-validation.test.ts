import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { evaluateSignals } from '../../src/engine/evaluator';
import { classifyVersionMaturity } from '../../src/engine/version';
import { HarvestedSignals } from '../../src/engine/types';
import { harvestIsolatedSignals } from '../../src/extension/content/isolated-probe';
import { harvestMainSignals } from '../../src/extension/content/main-probe';
import { deriveSameOriginServerTimingHeader } from '../../src/extension/background/service-worker';

function createSignals(partial: Partial<HarvestedSignals> & { url: string }): HarvestedSignals {
  return {
    meta: [],
    dom: [],
    globals: {},
    resources: [],
    ...partial,
  };
}

describe('SiteStack Final Validation Cycle — Batches 4, 5 & 6', () => {
  const ORIGINAL_PERFORMANCE = globalThis.performance;

  const ALL_TEST_GLOBALS = [
    'Alpine',
    'htmx',
    '___gatsby',
    '__remixContext',
    '__remixManifest',
    'qc',
    '_$HY',
    '__SOLID_DEVTOOLS_GLOBAL_HOOK__',
    '__PREACT_DEVTOOLS__',
    'litHtmlVersions',
    'litElementVersions',
    'Ember',
    'Em',
    'Drupal',
    'drupalSettings',
    'Static',
    'Y',
    'Joomla',
    'storyblok',
    'Mage',
    'BCData',
    'stencilBootstrap',
    'prestashop',
    'Snipcart',
    'paypal',
    'Klarna',
    'asyncKlarnaElements',
    'mixpanel',
    'amplitude',
    'posthog',
    '__SENTRY__',
    'Sentry',
    'analytics',
    'DD_RUM',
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
    '_cf_chl_opt',
    'Clerk',
    'grecaptcha',
    '__REACT_DEVTOOLS_GLOBAL_HOOK__',
    'React',
    '__NEXT_DATA__',
  ];

  beforeEach(() => {
    document.head.innerHTML = '';
    document.body.innerHTML = '';
    document.documentElement.removeAttribute('data-authenticated-account');
    for (const key of ALL_TEST_GLOBALS) {
      // @ts-expect-error Dynamic test window cleanup
      delete window[key];
    }
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.performance = ORIGINAL_PERFORMANCE;
  });

  // =========================================================================
  // BATCH 4: PRIORITY UNTESTED COVERAGE & BOUNDED PROBE COLLECTION
  // =========================================================================
  describe('Batch 4: Untested Priority Categories & Sanitized Probe Collection', () => {
    it('astro.build-like scan harvests link[href*="/_astro/"], generator meta, and resources cleanly', () => {
      document.head.innerHTML = `
        <meta name="generator" content="Astro v7.4.13">
        <link rel="stylesheet" href="/_astro/tailwind.QfH26gv7.css">
      `;
      vi.spyOn(performance, 'getEntriesByType').mockImplementation((type: string) => {
        if (type === 'resource') {
          return [
            { name: 'https://astro.build/_astro/page.tougUCvb.js', initiatorType: 'script' },
          ] as unknown as PerformanceResourceTiming[];
        }
        return [];
      });

      const isolated = harvestIsolatedSignals();
      expect(isolated.dom.some((d) => d.selector === 'link[href*="/_astro/"]')).toBe(true);

      const result = evaluateSignals(
        createSignals({
          url: 'https://astro.build/',
          meta: isolated.meta,
          dom: isolated.dom,
          resources: isolated.resources,
        })
      );

      const astro = result.technologies.find((t) => t.id === 'astro');
      expect(astro).toBeDefined();
      expect(astro?.version).toBe('7.4.13');
      expect(astro?.confidenceTier).toBe('high');
      expect(astro?.confidenceScore).toBeGreaterThanOrEqual(80);
    });

    it('gohugo.io-like scan harvests Hugo generator DOM selector and Alpine.js runtime without leaking page data', () => {
      document.head.innerHTML = `<meta name="generator" content="Hugo 0.171.0">`;
      document.body.innerHTML = `<div x-data="{ userSecret: 'DO_NOT_COPY' }">Menu</div>`;
      // @ts-expect-error Mock Alpine global
      window.Alpine = { version: '3.14.0', internalStore: { secretToken: 'SHOULD_NOT_LEAK' } };

      const isolated = harvestIsolatedSignals();
      const globals = harvestMainSignals();

      expect(isolated.dom.some((d) => d.selector === 'meta[name="generator"][content*="Hugo"]')).toBe(true);
      expect(isolated.dom.some((d) => d.selector === '[x-data]')).toBe(true);
      expect(JSON.stringify({ isolated, globals })).not.toContain('DO_NOT_COPY');
      expect(JSON.stringify({ isolated, globals })).not.toContain('SHOULD_NOT_LEAK');

      const result = evaluateSignals(
        createSignals({
          url: 'https://gohugo.io/',
          meta: isolated.meta,
          dom: isolated.dom,
          globals,
        })
      );

      const hugo = result.technologies.find((t) => t.id === 'hugo');
      const alpine = result.technologies.find((t) => t.id === 'alpinejs');
      expect(hugo).toBeDefined();
      expect(hugo?.version).toBe('0.171.0');
      expect(hugo?.confidenceTier).toBe('high');
      expect(alpine).toBeDefined();
      expect(alpine?.confidenceTier).toBe('high');
    });

    it('Qwik & Lit probes harvest q:version attribute and sanitized version arrays accurately', () => {
      document.body.innerHTML = `<div q:container="paused" q:key="abc" q:version="1.5.0"></div>`;
      // @ts-expect-error Mock Qwik and Lit globals
      window.qc = { privateRouterState: 'SECRET_QWIK' };
      // @ts-expect-error Mock Lit version array
      window.litHtmlVersions = ['3.1.2'];

      vi.spyOn(performance, 'getEntriesByType').mockImplementation((type: string) => {
        if (type === 'resource') {
          return [
            { name: 'https://qwik.dev/build/q-c2b4e6a8.js', initiatorType: 'script' },
            { name: 'https://cdn.jsdelivr.net/npm/lit@3.1.2/index.js', initiatorType: 'script' },
          ] as unknown as PerformanceResourceTiming[];
        }
        return [];
      });

      const isolated = harvestIsolatedSignals();
      const globals = harvestMainSignals();

      expect(isolated.dom).toContainEqual({
        selector: '[q\\:version]',
        attribute: 'q:version',
        value: '1.5.0',
      });
      expect(globals.litHtmlVersions).toEqual(['3.1.2']);
      expect(JSON.stringify(globals)).not.toContain('SECRET_QWIK');

      const result = evaluateSignals(
        createSignals({
          url: 'https://qwik.dev',
          dom: isolated.dom,
          resources: isolated.resources,
          globals,
        })
      );

      const qwik = result.technologies.find((t) => t.id === 'qwik');
      const lit = result.technologies.find((t) => t.id === 'lit');
      expect(qwik?.version).toBe('1.5.0');
      expect(qwik?.confidenceTier).toBe('high');
      expect(lit?.version).toBe('3.1.2');
      expect(lit?.confidenceTier).toBe('high');
    });

    it('harvests untested UI, CMS, Analytics, Ecommerce, Payment & Auth signals cleanly without PII leakage', () => {
      document.head.innerHTML = `
        <style data-emotion="css"></style>
        <style data-styled="active" data-styled-version="6.1.0"></style>
      `;
      document.body.innerHTML = `
        <div id="__next">
          <button class="MuiButton-root chakra-button">CTA</button>
          <div class="MuiBox-root">Box</div>
          <svg class="lucide"></svg>
          <pre class="language-ts"><code class="language-ts hljs">const a = 1;</code></pre>
          <div class="swiper"><div class="swiper-wrapper"><div class="swiper-slide"></div></div></div>
          <div class="cl-rootBox" data-clerk-component="SignIn"></div>
          <div class="g-recaptcha"></div>
          <div id="snipcart"></div>
          <div class="paypal-button"></div>
          <klarna-placement></klarna-placement>
          <div id="ghost-portal-root"></div>
          <div hx-get="/api" hx-target="#out"></div>
        </div>
      `;

      // @ts-expect-error Mocking sanitized globals with nested sensitive data that MUST NOT be collected
      window.drupalSettings = { userToken: 'DRUPAL_SECRET', path: { baseUrl: '/' } };
      // @ts-expect-error Mock Sentry
      window.__SENTRY__ = { hub: { clientSecret: 'SENTRY_DSN_SECRET' } };
      // @ts-expect-error Mock Sentry version
      window.Sentry = { SDK_VERSION: '8.12.0' };
      // @ts-expect-error Mock Clerk
      window.Clerk = { version: '5.1.0', session: { jwt: 'CLERK_JWT_SECRET' } };
      // @ts-expect-error Mock DD_RUM
      window.DD_RUM = { version: '5.20.0' };
      // @ts-expect-error Mock Chart
      window.Chart = { version: '4.4.1' };
      // @ts-expect-error Mock GSAP
      window.gsap = { version: '3.12.5' };
      // @ts-expect-error Mock THREE
      window.THREE = { REVISION: '169' };
      // @ts-expect-error Mock FontAwesome
      window.FontAwesome = { version: '6.5.1' };
      // @ts-expect-error Mock hljs
      window.hljs = { versionString: '11.9.0' };
      // @ts-expect-error Mock Segment analytics
      window.analytics = { VERSION: '4.1.0', methods: ['track'], userSecret: 'SEG_SECRET' };
      // @ts-expect-error Mock PostHog
      window.posthog = { config: { token: 'PH_SECRET' } };
      // @ts-expect-error Mock Mixpanel
      window.mixpanel = { config: { token: 'MP_SECRET' } };
      // @ts-expect-error Mock Amplitude
      window.amplitude = { config: { apiKey: 'AMP_SECRET' } };

      const isolated = harvestIsolatedSignals();
      const globals = harvestMainSignals();
      const serialized = JSON.stringify({ isolated, globals });

      for (const secret of [
        'DRUPAL_SECRET',
        'SENTRY_DSN_SECRET',
        'CLERK_JWT_SECRET',
        'SEG_SECRET',
        'PH_SECRET',
        'MP_SECRET',
        'AMP_SECRET',
      ]) {
        expect(serialized).not.toContain(secret);
      }

      expect(isolated.dom.some((d) => d.selector === '[class*="MuiButton-root"]')).toBe(true);
      expect(isolated.dom.some((d) => d.selector === 'style[data-emotion]')).toBe(true);
      expect(isolated.dom.some((d) => d.selector === 'style[data-styled]')).toBe(true);
      expect(isolated.dom.some((d) => d.selector === 'svg.lucide')).toBe(true);
      expect(isolated.dom.some((d) => d.selector === 'code.hljs')).toBe(true);
      expect(isolated.dom.some((d) => d.selector === '.swiper, .swiper-container')).toBe(true);
      expect(isolated.dom.some((d) => d.selector === 'div.cl-rootBox')).toBe(true);
      expect(isolated.dom.some((d) => d.selector === '.g-recaptcha')).toBe(true);
      expect(isolated.dom.some((d) => d.selector === '#snipcart')).toBe(true);
      expect(isolated.dom.some((d) => d.selector === '.paypal-button, .paypal-buttons-context-iframe')).toBe(true);
      expect(isolated.dom.some((d) => d.selector === 'klarna-placement, [data-key="klarna-placement"]')).toBe(true);
      expect(isolated.dom.some((d) => d.selector === '#ghost-portal-root')).toBe(true);
      expect(isolated.dom.some((d) => d.selector === '[hx-get]')).toBe(true);

      expect(globals.Sentry).toEqual({ SDK_VERSION: '8.12.0' });
      expect(globals.Clerk).toEqual({ version: '5.1.0' });
      expect(globals.DD_RUM).toEqual({ version: '5.20.0' });
      expect(globals.Chart).toEqual({ version: '4.4.1' });
      expect(globals.gsap).toEqual({ version: '3.12.5' });
      expect(globals.THREE).toEqual({ REVISION: '169' });
      expect(globals.FontAwesome).toEqual({ version: '6.5.1' });
      expect(globals.hljs).toEqual({ versionString: '11.9.0' });
      expect(globals.analytics).toEqual({ VERSION: '4.1.0', methods: true });
    });

    it('negative control: generic window._, window.Y, window.Static, window.analytics, and unsupported Zola generator cause ZERO false detections', () => {
      document.head.innerHTML = `<meta name="generator" content="Zola v.TODO">`;
      // @ts-expect-error Unrelated globals sharing short names
      window._ = (key: string) => key;
      // @ts-expect-error Custom non-Squarespace Y object
      window.Y = { customModule: true };
      // @ts-expect-error Custom Static object without SQUARESPACE_CONTEXT
      window.Static = { version: 1 };
      // @ts-expect-error Custom non-Segment analytics helper
      window.analytics = { init: () => {} };

      const isolated = harvestIsolatedSignals();
      const globals = harvestMainSignals();

      expect(globals).not.toHaveProperty('_');
      expect(globals).not.toHaveProperty('Y');
      expect(globals).not.toHaveProperty('Static');
      expect(globals).not.toHaveProperty('analytics');

      const result = evaluateSignals(
        createSignals({
          url: 'https://htmx.org/',
          meta: isolated.meta,
          dom: isolated.dom,
          globals,
        })
      );

      expect(result.technologies).toEqual([]);
    });
  });

  // =========================================================================
  // BATCH 5: CROSS-SITE CONSISTENCY & INFERENCE INTEGRITY
  // =========================================================================
  describe('Batch 5: Cross-Site Consistency, Non-Downgrade Inference & Provenance', () => {
    it('mui.com-style Next.js High + MUI Medium preserves React at 75 Inferred (never downgraded to 50 by MUI)', () => {
      document.body.innerHTML = `
        <div id="__next">
          <button class="MuiButton-root">Get Started</button>
          <div class="MuiBox-root">Layout</div>
        </div>
      `;
      document.head.innerHTML = `<style data-emotion="css"></style>`;

      vi.spyOn(performance, 'getEntriesByType').mockImplementation((type: string) => {
        if (type === 'resource') {
          return [
            { name: 'https://mui.com/_next/static/chunks/main.js', initiatorType: 'script' },
          ] as unknown as PerformanceResourceTiming[];
        }
        return [];
      });

      const isolated = harvestIsolatedSignals();
      const result = evaluateSignals(
        createSignals({
          url: 'https://mui.com/',
          dom: isolated.dom,
          resources: isolated.resources,
          // Simulate React DevTools extension injected in Chrome
          globals: { __REACT_DEVTOOLS_GLOBAL_HOOK__: { active: true } },
        })
      );

      const nextjs = result.technologies.find((t) => t.id === 'nextjs');
      const mui = result.technologies.find((t) => t.id === 'mui');
      const emotion = result.technologies.find((t) => t.id === 'emotion');
      const react = result.technologies.find((t) => t.id === 'react');

      expect(nextjs?.confidenceTier).toBe('high');
      expect(mui).toBeDefined();
      expect(mui?.confidenceScore).toBe(60);
      expect(mui?.confidenceTier).toBe('medium');
      expect(emotion).toBeDefined();
      expect(emotion?.confidenceScore).toBe(60);

      // CRITICAL: React stays at Next.js High parent calibration (75), NOT overwritten down to 50 by MUI!
      expect(react).toBeDefined();
      expect(react?.isInferred).toBe(true);
      expect(react?.confidenceScore).toBe(75);
      expect(react?.parentDependency).toBe('Next.js');
    });

    it('Gatsby + React DevTools hook stays consistent with Next.js (keeps React inferred at 75 without false direct override)', () => {
      const result = evaluateSignals(
        createSignals({
          url: 'https://gatsby-site.example.com',
          globals: {
            ___gatsby: {},
            __REACT_DEVTOOLS_GLOBAL_HOOK__: { active: true },
          },
          dom: [{ selector: 'div#___gatsby' }],
          resources: ['https://gatsby-site.example.com/component---src-pages-index.js'],
        })
      );

      const gatsby = result.technologies.find((t) => t.id === 'gatsby');
      const react = result.technologies.find((t) => t.id === 'react');
      expect(gatsby?.confidenceTier).toBe('high');
      expect(react?.detectionType).toBe('inferred');
      expect(react?.confidenceScore).toBe(75);
      expect(react?.parentDependency).toBe('Gatsby');
    });

    it('produces identical scores for equivalent Hugo + Alpine evidence across distinct domains and inner pages', () => {
      const scanPageA = evaluateSignals(
        createSignals({
          url: 'https://gohugo.io/',
          meta: [{ name: 'generator', content: 'Hugo 0.145.0' }],
          dom: [
            { selector: 'meta[name="generator"][content*="Hugo"]' },
            { selector: '[x-data]' },
          ],
          globals: { Alpine: { active: true } },
        })
      );

      const scanPageB = evaluateSignals(
        createSignals({
          url: 'https://ghost.org/docs/getting-started',
          meta: [{ name: 'generator', content: 'Hugo 0.145.0' }],
          dom: [
            { selector: 'meta[name="generator"][content*="Hugo"]' },
            { selector: '[x-data]' },
          ],
          globals: { Alpine: { active: true } },
        })
      );

      expect(scanPageA.technologies.map((t) => [t.id, t.confidenceScore, t.version])).toEqual(
        scanPageB.technologies.map((t) => [t.id, t.confidenceScore, t.version])
      );
    });

    it('enforces same-origin Server-Timing attribution across inner pages and ignores third-party CDN Server-Timing', () => {
      const { headerValue } = deriveSameOriginServerTimingHeader(
        [
          { name: 'vercel', sourceUrl: 'https://thirdparty.vercel.app/embed.js', entryType: 'resource' },
          { name: 'cf-ray', description: 'abc123', sourceUrl: 'https://cdn.example-partner.net/lib.js', entryType: 'resource' },
        ],
        'https://shop.example.com/products/widget'
      );

      expect(headerValue).toBe('');
    });
  });

  // =========================================================================
  // BATCH 6: EDGE CASES, RESOURCE BOUNDARIES & CONFIDENCE CALIBRATION
  // =========================================================================
  describe('Batch 6: Resource Boundaries, CDN Non-Ownership & Version Maturity', () => {
    it('rejects generic or coincidental filenames across all newly anchored resource regexes', () => {
      const falsePositiveResources = [
        'https://example.com/assets/remember.js',
        'https://example.com/assets/november.min.js',
        'https://example.com/assets/team-member.js',
        'https://example.com/assets/flowchart.js',
        'https://example.com/assets/orgchart.min.js',
        'https://example.com/assets/pie-chart.js',
        'https://example.com/assets/app-bootstrap.js',
        'https://example.com/assets/worker-bootstrap.min.js',
        'https://example.com/assets/bootstrap.min.css.map',
        'https://example.com/assets/search-highlight.js',
        'https://example.com/assets/syntax-highlight.min.js',
        'https://example.com/assets/antiprism.js',
        'https://example.com/assets/blueprism.min.js',
        'https://example.com/assets/stepthree.js',
        'https://example.com/assets/part-three.min.js',
        'https://example.com/assets/my-gsap.js',
        'https://example.com/assets/gsap.min.js.map',
        'https://example.com/assets/react-lodash.js',
        'https://example.com/assets/lodash.min.js.map',
        'https://example.com/assets/custom-swiper.js',
        'https://example.com/assets/swiper-bundle.min.js.map',
        'https://example.com/assets/not-woocommerce.js',
        'https://example.com/assets/not-jquery.js',
        'https://example.com/assets/jquery-3.7.1.min.js.map',
      ];

      const result = evaluateSignals(
        createSignals({
          url: 'https://clean-custom-app.example.com',
          resources: falsePositiveResources,
        })
      );

      expect(result.technologies).toEqual([]);
    });

    it('continues matching authentic CDN/vendor resource filenames accurately', () => {
      const authenticCases: Array<{ id: string; url: string; minScore: number }> = [
        { id: 'ember', url: 'https://ember-enterprise.net/assets/ember.min.js', minScore: 40 },
        { id: 'chartjs', url: 'https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js', minScore: 50 },
        { id: 'bootstrap', url: 'https://cdn.jsdelivr.net/npm/bootstrap@5.3.2/dist/css/bootstrap.min.css', minScore: 35 },
        { id: 'highlightjs', url: 'https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/highlight.min.js', minScore: 45 },
        { id: 'prismjs', url: 'https://cdnjs.cloudflare.com/ajax/libs/prism/1.29.0/prism.min.js', minScore: 50 },
        { id: 'threejs', url: 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js', minScore: 45 },
        { id: 'gsap', url: 'https://cdnjs.cloudflare.com/ajax/libs/gsap/3.12.5/gsap.min.js', minScore: 45 },
        { id: 'lodash', url: 'https://cdnjs.cloudflare.com/ajax/libs/lodash.js/4.17.21/lodash.min.js', minScore: 50 },
        { id: 'swiper', url: 'https://cdn.jsdelivr.net/npm/swiper@11/swiper-bundle.min.js', minScore: 45 },
        { id: 'jquery', url: 'https://example.com/wp-includes/js/jquery/jquery.min.js?ver=3.7.1', minScore: 35 },
      ];

      for (const tc of authenticCases) {
        const res = evaluateSignals(createSignals({ url: 'https://app.example.com', resources: [tc.url] }));
        const found = res.technologies.find((t) => t.id === tc.id);
        expect(found, `Expected authentic bundle "${tc.url}" to match "${tc.id}"`).toBeDefined();
        expect(found!.confidenceScore).toBeGreaterThanOrEqual(tc.minScore);
      }
    });

    it('surfaces non-ownership scope disclaimers for Sanity and Contentful CDN assets capped at 49 Low', () => {
      const sanityRes = evaluateSignals(
        createSignals({
          url: 'https://marketing.example.com',
          resources: ['https://cdn.sanity.io/images/proj123/production/banner.webp'],
        })
      );
      const sanity = sanityRes.technologies.find((t) => t.id === 'sanity');
      expect(sanity?.confidenceScore).toBe(45);
      expect(sanity?.confidenceTier).toBe('low');
      expect(sanity?.confidenceReason).toContain('cdn.sanity.io indicates asset hosting via Sanity Content Lake');

      const contentfulRes = evaluateSignals(
        createSignals({
          url: 'https://marketing.example.com',
          resources: [
            'https://images.ctfassets.net/space123/asset456/hero.png',
            'https://cdn.jsdelivr.net/npm/contentful@10.0.0/dist/contentful.browser.min.js',
          ],
        })
      );
      const contentful = contentfulRes.technologies.find((t) => t.id === 'contentful');
      expect(contentful?.confidenceScore).toBe(49);
      expect(contentful?.confidenceTier).toBe('low');
      expect(contentful?.confidenceReason).toContain('ctfassets.net indicates media asset delivery from Contentful space');
    });

    it('preserves telemetry-only scoping and prevents same-class inflation across analytics & UI rules', () => {
      // Telemetry beacons only -> Low confidence
      const telemetryOnly = evaluateSignals(
        createSignals({
          url: 'https://app.example.com',
          resources: [
            'https://api-js.mixpanel.com/track',
            'https://api2.amplitude.com/2/httpapi',
          ],
        })
      );
      expect(telemetryOnly.technologies.find((t) => t.id === 'mixpanel')?.confidenceScore).toBe(45);
      expect(telemetryOnly.technologies.find((t) => t.id === 'amplitude')?.confidenceScore).toBe(45);

      // Multiple Emotion DOM signals stay in 1 class -> capped at 60 Medium, never High
      const emotionDomOnly = evaluateSignals(
        createSignals({
          url: 'https://styled-app.example.com',
          dom: [{ selector: 'style[data-emotion]' }, { selector: 'style[data-emotion-css]' }],
        })
      );
      const emotion = emotionDomOnly.technologies.find((t) => t.id === 'emotion');
      expect(emotion?.confidenceScore).toBe(60);
      expect(emotion?.confidenceTier).toBe('medium');

      // Version maturity distinctions preserved (SemVer 2.0 build metadata after '+' stays stable)
      expect(classifyVersionMaturity('22.3.0+sha-ab65736')).toBe('stable');
      expect(classifyVersionMaturity('22.3.0-rc.1+sha-ab65736')).toBe('prerelease');
      expect(classifyVersionMaturity('7.3-alpha-65836')).toBe('prerelease');
      expect(classifyVersionMaturity('11.5.0-dev.20261201')).toBe('development');
    });
  });
});
