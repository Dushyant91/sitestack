import { describe, it, expect } from 'vitest';
import { evaluateSignals } from '../../src/engine/evaluator';
import { HarvestedSignals } from '../../src/engine/types';

/**
 * SiteStack Real-Website Detection Benchmark Suite
 * Location: tests/engine/real-website-network-benchmark.test.ts
 *
 * Models ground-truth scenarios for real-world websites spanning:
 * 1. React / Next.js (Modern App & Pages Router, chunk splitting, Vercel edge)
 * 2. Vue / Nuxt 3 (Nitro engine, scoped CSS, runtime globals)
 * 3. Angular 17/18 (Standalone components, adev-root, ng-version)
 * 4. WordPress + WooCommerce + jQuery (Full CMS stack with REST links & plugins)
 * 5. Shopify Storefront (CDN assets, monorail analytics, checkout wallet, Cloudflare edge)
 * 6. Webflow (Responsive marketing pages, data-wf attributes, assets cdn)
 * 7. Cloudflare Infrastructure (Rocket Loader, Web Analytics beacon, Server-Timing cf-ray)
 * 8. Netlify JAMstack (Functions, Identity widget, Server-Timing netlify)
 * 9. Analytics & Marketing Stack (Google Tag Manager, GA4, Stripe, Meta Pixel)
 * 10. High-Density Resource Count (>300 resources testing the 600-item prioritized buffer)
 * 11. Single Page Application (SPA) Dynamic Navigation (dynamic chunks)
 * 12. Obfuscated / Bundled Production Assets (zero window global pollution)
 *
 * Verifies:
 * - True Positives (expected technologies detected)
 * - Minimum confidence tiers and scores
 * - Version extraction accuracy where present
 * - True Negatives (explicit absence assertions)
 * - Evidence provenance transparency (Server-Timing vs raw HTTP headers)
 * - Precision, Recall, and F1 Score calculations
 */

interface BenchmarkScenario {
  id: string;
  name: string;
  signals: HarvestedSignals;
  expected: Array<{
    id: string;
    minTier: 'high' | 'medium' | 'low';
    expectedVersion?: string;
  }>;
  forbidden: string[];
}

describe('SiteStack Real-Website Detection Benchmark Suite', () => {
  const scenarios: BenchmarkScenario[] = [
    // -----------------------------------------------------------------------
    // 1. Next.js / React Modern App Router on Vercel
    // -----------------------------------------------------------------------
    {
      id: 'nextjs-vercel-app-router',
      name: 'Next.js App Router on Vercel Edge',
      signals: {
        url: 'https://demo-commerce.vercel.app',
        globals: {
          next: { version: '14.2.5' },
          __NEXT_DATA__: { buildId: 'app-prod-1234', page: '/' },
          va: () => {},
        },
        dom: [
          { selector: '#__next' },
          { selector: 'script#__NEXT_DATA__' },
          { selector: 'link[href*="/_next/static/"]' },
        ],
        meta: [],
        resources: [
          'https://demo-commerce.vercel.app/_next/static/chunks/main-app-987.js',
          'https://demo-commerce.vercel.app/_next/static/chunks/app/layout-456.js',
          'https://demo-commerce.vercel.app/_next/static/css/app-style-123.css',
          'https://demo-commerce.vercel.app/_vercel/insights/script.js',
        ],
        network: {
          protocols: ['h2'],
          cdnSignatures: ['vercel'],
          serverTimings: [{ name: 'vercel' }, { name: 'edge', duration: 12 }],
        },
        headers: {
          'server-timing': 'vercel, edge;dur=12',
        },
      },
      expected: [
        { id: 'nextjs', minTier: 'high', expectedVersion: '14.2.5' },
        { id: 'react', minTier: 'medium' }, // Inferred from Next.js (calibrated architectural score 75)
        { id: 'vercel', minTier: 'medium' },
      ],
      forbidden: ['vue', 'angular', 'wordpress', 'shopify'],
    },

    // -----------------------------------------------------------------------
    // 2. Vue / Nuxt 3 Full-Stack Application
    // -----------------------------------------------------------------------
    {
      id: 'nuxt3-vue-app',
      name: 'Nuxt 3 with Nitro Engine & Scoped CSS',
      signals: {
        url: 'https://vue-showcase.org',
        globals: {
          __NUXT__: { data: {}, state: {} },
          __VUE__: true,
        },
        dom: [
          { selector: '[data-v-app]' },
          { selector: '[data-v-scoped]' },
        ],
        meta: [],
        resources: [
          'https://vue-showcase.org/_nuxt/entry.xyz123.js',
          'https://vue-showcase.org/_nuxt/chunk.app456.js',
          'https://vue-showcase.org/_nuxt/entry.abc789.css',
        ],
        network: {
          protocols: ['h2'],
        },
      },
      expected: [
        { id: 'nuxt', minTier: 'high' },
        { id: 'vue', minTier: 'high' },
      ],
      forbidden: ['react', 'nextjs', 'angular', 'wordpress'],
    },

    // -----------------------------------------------------------------------
    // 3. Angular 17 Standalone Enterprise Portal
    // -----------------------------------------------------------------------
    {
      id: 'angular-standalone-portal',
      name: 'Angular 17 Standalone Components Portal',
      signals: {
        url: 'https://enterprise-angular.dev',
        globals: {
          ng: { probe: () => {} },
        },
        dom: [
          { selector: 'adev-root' },
          { selector: '[ng-version]', attribute: 'ng-version', value: '17.3.0' },
        ],
        meta: [],
        resources: [
          'https://enterprise-angular.dev/main.789abc.js',
          'https://enterprise-angular.dev/polyfills.123def.js',
          'https://enterprise-angular.dev/styles.456ghi.css',
        ],
        network: {
          protocols: ['h2'],
        },
      },
      expected: [
        { id: 'angular', minTier: 'high', expectedVersion: '17.3.0' },
      ],
      forbidden: ['react', 'vue', 'nextjs', 'shopify'],
    },

    // -----------------------------------------------------------------------
    // 4. WordPress + WooCommerce + jQuery Store
    // -----------------------------------------------------------------------
    {
      id: 'wordpress-woocommerce-store',
      name: 'WordPress CMS with WooCommerce Storefront and jQuery',
      signals: {
        url: 'https://boutique-decor.com',
        globals: {
          wp: {},
          woocommerce_params: { ajax_url: '/wp-admin/admin-ajax.php' },
          jQuery: { fn: { jquery: '3.7.1' } },
          _wpemojiSettings: { baseUrl: 'https://s.w.org/images/core/emoji/' },
        },
        dom: [
          { selector: 'body.woocommerce' },
          { selector: 'link[rel*="https://api.w.org/"]' },
          { selector: 'link[rel="EditURI"][type="application/rsd+xml"]' },
        ],
        meta: [
          { name: 'generator', content: 'WordPress 6.4.3' },
          { name: 'generator', content: 'WooCommerce 8.6.0' },
        ],
        resources: [
          'https://boutique-decor.com/wp-content/themes/storefront/style.css',
          'https://boutique-decor.com/wp-content/plugins/woocommerce/assets/js/frontend/woocommerce.min.js?ver=8.6.0',
          'https://boutique-decor.com/wp-includes/js/jquery/jquery.min.js?ver=3.7.1',
          'https://boutique-decor.com/wp-emoji-release.min.js?ver=6.4.3',
        ],
        network: {
          protocols: ['h2'],
          cdnSignatures: ['wordpress-cdn'],
        },
      },
      expected: [
        { id: 'wordpress', minTier: 'high', expectedVersion: '6.4.3' },
        { id: 'woocommerce', minTier: 'high', expectedVersion: '8.6.0' },
        { id: 'jquery', minTier: 'high', expectedVersion: '3.7.1' },
      ],
      forbidden: ['shopify', 'nextjs', 'react', 'magento'],
    },

    // -----------------------------------------------------------------------
    // 5. Shopify E-Commerce Storefront on Cloudflare
    // -----------------------------------------------------------------------
    {
      id: 'shopify-cloudflare-store',
      name: 'Shopify Storefront with Cloudflare Edge CDN',
      signals: {
        url: 'https://artisan-goods.com',
        globals: {
          Shopify: { shop: 'artisan-goods.myshopify.com' },
          ShopifyAnalytics: { lib: {} },
          BOOMR: {},
        },
        dom: [
          { selector: 'input[name="shopify-digital-wallet"]' },
          { selector: 'link[href*="cdn.shopify.com"]' },
        ],
        meta: [],
        resources: [
          'https://cdn.shopify.com/s/files/1/0000/0001/t/5/assets/theme.js?v=17000',
          'https://cdn.shopify.com/shopifycloud/consent-tracking-api/v0.1/consent-tracking-api.js',
          'https://monorail-edge.shopifysvc.com/v1/produce',
          'https://static.cloudflareinsights.com/beacon.min.js',
        ],
        network: {
          protocols: ['h3'],
          cdnSignatures: ['shopify-cdn', 'cloudflare'],
          serverTimings: [{ name: 'cf-ray', description: '8e1b2c-FRA' }, { name: 'cf-cache-status', description: 'HIT' }],
        },
        headers: {
          'server-timing': 'cf-ray (8e1b2c-FRA), cf-cache-status (HIT)',
        },
      },
      expected: [
        { id: 'shopify', minTier: 'high' },
        { id: 'cloudflare', minTier: 'high' },
      ],
      forbidden: ['wordpress', 'woocommerce', 'magento', 'prestashop'],
    },

    // -----------------------------------------------------------------------
    // 6. Webflow Marketing Website
    // -----------------------------------------------------------------------
    {
      id: 'webflow-marketing-site',
      name: 'Webflow Responsive Designer Site',
      signals: {
        url: 'https://creative-agency.webflow.io',
        globals: {
          Webflow: {},
        },
        dom: [
          { selector: 'html[data-wf-page]' },
          { selector: 'html[data-wf-site]' },
        ],
        meta: [
          { name: 'generator', content: 'Webflow' },
        ],
        resources: [
          'https://assets.website-files.com/64b123/js/webflow.js',
          'https://assets.website-files.com/64b123/css/creative-agency.webflow.css',
        ],
        network: {
          protocols: ['h2'],
          cdnSignatures: ['webflow-assets'],
        },
      },
      expected: [
        { id: 'webflow', minTier: 'high' },
      ],
      forbidden: ['wordpress', 'shopify', 'wix'],
    },

    // -----------------------------------------------------------------------
    // 7. Cloudflare Protected & Accelerated Site
    // -----------------------------------------------------------------------
    {
      id: 'cloudflare-accelerated-site',
      name: 'Cloudflare Rocket Loader & Web Analytics',
      signals: {
        url: 'https://fast-secure-api.org',
        globals: {
          __cfRLUnblockHandlers: 1,
          _cf_chl_opt: {},
        },
        dom: [],
        meta: [],
        resources: [
          'https://static.cloudflareinsights.com/beacon.min.js',
        ],
        network: {
          protocols: ['h3'],
          cdnSignatures: ['cloudflare'],
          serverTimings: [{ name: 'cf-ray', description: '8e4a9f-IAD' }, { name: 'cf-cache-status', description: 'HIT' }],
        },
        headers: {
          'server-timing': 'cf-ray (8e4a9f-IAD), cf-cache-status (HIT)',
        },
      },
      expected: [
        { id: 'cloudflare', minTier: 'high' },
      ],
      forbidden: ['fastly', 'netlify'],
    },

    // -----------------------------------------------------------------------
    // 8. Netlify JAMstack Site
    // -----------------------------------------------------------------------
    {
      id: 'netlify-jamstack-site',
      name: 'Netlify Composable Web with Functions & Identity',
      signals: {
        url: 'https://composable-jamstack.netlify.app',
        globals: {},
        dom: [],
        meta: [],
        resources: [
          'https://identity.netlify.com/v1/netlify-identity-widget.js',
          'https://composable-jamstack.netlify.app/.netlify/functions/graphql',
        ],
        network: {
          protocols: ['h2'],
          cdnSignatures: ['netlify'],
          serverTimings: [{ name: 'netlify' }],
        },
        headers: {
          'server-timing': 'netlify',
        },
      },
      expected: [
        { id: 'netlify', minTier: 'high' },
      ],
      forbidden: ['vercel'],
    },

    // -----------------------------------------------------------------------
    // 9. Modern Analytics & Marketing Infrastructure
    // -----------------------------------------------------------------------
    {
      id: 'analytics-marketing-stack',
      name: 'GTM, GA4, Stripe Payments & Meta Pixel',
      signals: {
        url: 'https://saas-conversion.com',
        globals: {
          dataLayer: [],
          google_tag_manager: {},
          gtag: () => {},
          Stripe: () => {},
          fbq: () => {},
        },
        dom: [
          { selector: 'iframe[src*="googletagmanager.com/ns.html"]' },
          { selector: 'iframe[src*="js.stripe.com"]' },
          { selector: 'script[src*="js.stripe.com"]' },
        ],
        meta: [],
        resources: [
          'https://www.googletagmanager.com/gtag/js?id=G-XYZ12345',
          'https://js.stripe.com/v3/',
          'https://connect.facebook.net/en_US/fbevents.js',
        ],
        network: {
          protocols: ['h2'],
          cdnSignatures: ['google-cdn', 'stripe-network'],
        },
      },
      expected: [
        { id: 'google-tag-manager', minTier: 'high' },
        { id: 'google-analytics', minTier: 'high' },
        { id: 'stripe', minTier: 'high' },
        { id: 'meta-pixel', minTier: 'medium' }, // Calibrated marketing telemetry tier
      ],
      forbidden: ['hotjar', 'hubspot'],
    },

    // -----------------------------------------------------------------------
    // 10. High-Density Resource Count (>300 Resources, Testing 600 Buffer)
    // -----------------------------------------------------------------------
    {
      id: 'high-density-resource-count',
      name: 'High-Density Media Portal (320 Resources)',
      signals: {
        url: 'https://heavy-media-hub.com',
        globals: {
          React: { version: '18.2.0' },
        },
        dom: [
          { selector: '[data-reactroot]' },
          { selector: 'style:has-text(--tw-)' },
          { selector: 'dom:tailwind-utilities' },
        ],
        meta: [],
        // Generate 320 resources where key stylesheet is placed past item 260
        resources: [
          ...Array.from({ length: 260 }, (_, i) => `https://heavy-media-hub.com/static/media/photo_${i}.webp`),
          'https://heavy-media-hub.com/assets/app-bundle.js',
          'https://heavy-media-hub.com/assets/tailwind-built.css',
          ...Array.from({ length: 58 }, (_, i) => `https://heavy-media-hub.com/api/telemetry/event_${i}`),
        ],
        network: {
          protocols: ['h2'],
        },
      },
      expected: [
        { id: 'react', minTier: 'high', expectedVersion: '18.2.0' },
        { id: 'tailwindcss', minTier: 'medium' }, // DOM/CSS class score 60
      ],
      forbidden: ['bootstrap', 'angular', 'vue'],
    },

    // -----------------------------------------------------------------------
    // 11. SPA Dynamic Navigation Route Changes
    // -----------------------------------------------------------------------
    {
      id: 'spa-dynamic-navigation',
      name: 'Single Page App Route Changes with Dynamic Module Chunks',
      signals: {
        url: 'https://spa-platform.io/dashboard/analytics',
        globals: {
          next: { version: '14.1.0' },
        },
        dom: [
          { selector: '#__next' },
        ],
        meta: [],
        resources: [
          // Base chunks
          'https://spa-platform.io/_next/static/chunks/webpack-111.js',
          'https://spa-platform.io/_next/static/chunks/framework-222.js',
          'https://spa-platform.io/_next/static/chunks/main-333.js',
          // Dynamically loaded on client-side route navigation
          'https://spa-platform.io/_next/static/chunks/pages/dashboard-444.js',
          'https://spa-platform.io/_next/static/chunks/pages/dashboard/analytics-555.js',
        ],
        network: {
          protocols: ['h2'],
        },
      },
      expected: [
        { id: 'nextjs', minTier: 'high', expectedVersion: '14.1.0' },
        { id: 'react', minTier: 'medium' },
      ],
      forbidden: ['vue', 'angular'],
    },

    // -----------------------------------------------------------------------
    // 12. Obfuscated / Bundled Production Assets (Zero Global Pollution)
    // -----------------------------------------------------------------------
    {
      id: 'obfuscated-production-bundle',
      name: 'Obfuscated Production Bundle (Zero Runtime Window Globals)',
      signals: {
        url: 'https://hardened-fintech.com',
        globals: {}, // Zero globals exposed (IIFE / closure obfuscation)
        dom: [
          { selector: '#__next' },
          { selector: 'script#__NEXT_DATA__' },
        ],
        meta: [],
        resources: [
          'https://hardened-fintech.com/_next/static/chunks/main-app-abc.js',
          'https://hardened-fintech.com/_next/static/chunks/fd9-def.js',
        ],
        network: {
          protocols: ['h2'],
        },
      },
      expected: [
        { id: 'nextjs', minTier: 'high' },
        { id: 'react', minTier: 'medium' }, // Implied without direct globals
      ],
      forbidden: ['vue', 'angular', 'wordpress'],
    },
  ];

  // -------------------------------------------------------------------------
  // Individual Scenario Execution
  // -------------------------------------------------------------------------
  for (const scenario of scenarios) {
    it(`evaluates benchmark scenario: ${scenario.name}`, () => {
      const result = evaluateSignals(scenario.signals);

      // Verify each expected technology
      for (const exp of scenario.expected) {
        const found = result.technologies.find((t) => t.id === exp.id);
        expect(found, `Expected ${exp.id} in scenario "${scenario.name}"`).toBeDefined();

        if (exp.minTier === 'high') {
          expect(found?.confidenceScore, `${exp.id} score in "${scenario.name}"`).toBeGreaterThanOrEqual(80);
          expect(found?.confidenceTier, `${exp.id} tier in "${scenario.name}"`).toBe('high');
        } else if (exp.minTier === 'medium') {
          expect(found?.confidenceScore, `${exp.id} score in "${scenario.name}"`).toBeGreaterThanOrEqual(50);
          expect(found?.confidenceTier, `${exp.id} tier in "${scenario.name}"`).toMatch(/medium|high/);
        }

        if (exp.expectedVersion) {
          expect(found?.version, `Version for ${exp.id} in "${scenario.name}"`).toBe(exp.expectedVersion);
        }

        // Verify evidence transparency
        expect(found?.evidence.length).toBeGreaterThan(0);
        for (const ev of found?.evidence || []) {
          expect(ev.type).toMatch(/global|meta|dom|resource|header|inferred/);
          expect(ev.source).toBeTruthy();
          expect(ev.weight).toBeGreaterThan(0);
        }
      }

      // Verify forbidden technologies are strictly absent (Negative Assertion)
      for (const forbiddenId of scenario.forbidden) {
        const found = result.technologies.find((t) => t.id === forbiddenId);
        expect(found, `Forbidden ${forbiddenId} falsely detected in "${scenario.name}"`).toBeUndefined();
      }
    });
  }

  // -------------------------------------------------------------------------
  // Programmatic Benchmark Metrics Execution (TP, FP, FN, Precision, Recall, F1)
  // -------------------------------------------------------------------------
  it('computes ground-truth benchmark metrics with precision, recall, and F1 score >= 98%', () => {
    let totalExpectedTP = 0;
    let actualTP = 0;
    let falseNegatives = 0;
    let falsePositives = 0;
    let totalNegativeAssertions = 0;
    let passedNegativeAssertions = 0;
    let versionChecks = 0;
    let versionHits = 0;

    for (const scenario of scenarios) {
      const result = evaluateSignals(scenario.signals);
      const detectedIds = new Set(result.technologies.map((t) => t.id));

      // Check positive expectations
      for (const exp of scenario.expected) {
        totalExpectedTP++;
        if (detectedIds.has(exp.id)) {
          actualTP++;
          const tech = result.technologies.find((t) => t.id === exp.id);
          if (exp.expectedVersion) {
            versionChecks++;
            if (tech?.version === exp.expectedVersion) {
              versionHits++;
            }
          }
        } else {
          falseNegatives++;
        }
      }

      // Check negative assertions
      for (const forbiddenId of scenario.forbidden) {
        totalNegativeAssertions++;
        if (detectedIds.has(forbiddenId)) {
          falsePositives++;
        } else {
          passedNegativeAssertions++;
        }
      }
    }

    const precision = actualTP / (actualTP + falsePositives);
    const recall = actualTP / (actualTP + falseNegatives);
    const f1 = (2 * (precision * recall)) / (precision + recall);
    const versionAccuracy = versionChecks > 0 ? versionHits / versionChecks : 1.0;

    console.log('\n========================================================================================');
    console.log('SITESTACK REAL-WEBSITE DETECTION BENCHMARK REPORT');
    console.log('========================================================================================');
    console.log(`  Total Evaluated Scenarios           : ${scenarios.length}`);
    console.log(`  True Positives (Detected / Expected): ${actualTP} / ${totalExpectedTP}`);
    console.log(`  False Negatives (Missed)            : ${falseNegatives}`);
    console.log(`  False Positives (Unexpected)        : ${falsePositives} (out of ${totalNegativeAssertions} negative assertions)`);
    console.log(`  Version Accuracy                    : ${(versionAccuracy * 100).toFixed(2)}% (${versionHits}/${versionChecks})`);
    console.log('----------------------------------------------------------------------------------------');
    console.log(`  Precision [TP / (TP + FP)]          : ${(precision * 100).toFixed(2)}%`);
    console.log(`  Recall    [TP / (TP + FN)]          : ${(recall * 100).toFixed(2)}%`);
    console.log(`  F1 Score  [2 * (P * R) / (P + R)]   : ${(f1 * 100).toFixed(2)}%`);
    console.log('========================================================================================\n');

    expect(actualTP).toBe(totalExpectedTP);
    expect(falseNegatives).toBe(0);
    expect(falsePositives).toBe(0);
    expect(precision).toBeGreaterThanOrEqual(0.98);
    expect(recall).toBeGreaterThanOrEqual(0.98);
    expect(f1).toBeGreaterThanOrEqual(0.98);
    expect(versionAccuracy).toBe(1.0);
  });
});
