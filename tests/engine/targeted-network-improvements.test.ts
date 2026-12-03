import { describe, it, expect } from 'vitest';
import { evaluateSignals } from '../../src/engine/evaluator';
import {
  evaluateNormalizedEvidence,
  compileProbeExecutionPlan,
  CANONICAL_TECHNOLOGY_DEFINITIONS,
  matchHarvestedSignalsToNormalizedEvidence,
} from '../../src/engine/schema';
import { HarvestedSignals } from '../../src/engine/types';

function createSignals(partial: Partial<HarvestedSignals> & { url: string }): HarvestedSignals {
  return {
    meta: [],
    dom: [],
    globals: {},
    resources: [],
    ...partial,
  };
}

describe('Targeted Network Detection Coverage Improvements', () => {
  const plan = compileProbeExecutionPlan(CANONICAL_TECHNOLOGY_DEFINITIONS);

  // =========================================================================
  // 1. NEXT.JS APP ROUTER IMPROVEMENTS
  // =========================================================================
  describe('Next.js App Router: Immutable Chunks & Float Stylesheets', () => {
    it('detects Next.js on modern App Router sites using immutable chunk paths', () => {
      const signals = createSignals({
        url: 'https://nextjs.org',
        dom: [
          { selector: 'link[href*="/_next/static/"]' },
          { selector: 'link[data-precedence="next"]' },
        ],
        resources: [
          'https://nextjs.org/_next/static/immutable/chunks/app-layout-7a8b9c.js',
          'https://nextjs.org/_next/static/immutable/chunks/page-1d2e3f.js',
          'https://nextjs.org/_next/static/immutable/css/main.css',
        ],
      });

      const result = evaluateSignals(signals);
      const nextjs = result.technologies.find((t) => t.id === 'nextjs');

      expect(nextjs).toBeDefined();
      expect(nextjs?.category).toBe('framework');
      expect(nextjs?.detectionType).toBe('direct');
      // Cross-corroboration between DOM and Resources produces High confidence
      expect(nextjs?.confidenceTier).toBe('high');
      expect(nextjs?.confidenceScore).toBeGreaterThanOrEqual(80);

      // Verify React architectural implication
      const react = result.technologies.find((t) => t.id === 'react');
      expect(react).toBeDefined();
      expect(react?.detectionType).toBe('inferred');
      expect(react?.confidenceTier).toBe('medium');
      expect(react?.confidenceScore).toBe(75);

      // Verify schema v2.0 evaluator produces matching detection
      const normalized = matchHarvestedSignalsToNormalizedEvidence(plan, signals);
      const schemaResult = evaluateNormalizedEvidence(normalized);
      const schemaNext = schemaResult.technologies.find((t) => t.id === 'nextjs');
      expect(schemaNext).toBeDefined();
    });

    it('preserves detection for legacy Pages Router sites with #__next and standard chunks', () => {
      const signals = createSignals({
        url: 'https://legacy-pages.example.com',
        globals: {
          __NEXT_DATA__: { buildId: 'test-build', page: '/' },
        },
        dom: [
          { selector: '#__next' },
          { selector: 'script#__NEXT_DATA__' },
        ],
        resources: [
          'https://legacy-pages.example.com/_next/static/chunks/main-abc123.js',
          'https://legacy-pages.example.com/_next/static/chunks/webpack-def456.js',
        ],
      });

      const result = evaluateSignals(signals);
      const nextjs = result.technologies.find((t) => t.id === 'nextjs');

      expect(nextjs).toBeDefined();
      expect(nextjs?.confidenceTier).toBe('high');
      expect(nextjs?.confidenceScore).toBeGreaterThanOrEqual(80);
      expect(nextjs?.evidence.some((e) => e.type === 'global')).toBe(true);
      expect(nextjs?.evidence.some((e) => e.type === 'dom')).toBe(true);
      expect(nextjs?.evidence.some((e) => e.type === 'resource')).toBe(true);
    });

    it('negative control: does not falsely trigger on unrelated paths containing _next', () => {
      const signals = createSignals({
        url: 'https://news-portal.com',
        resources: [
          'https://news-portal.com/api/get_next_page.json',
          'https://news-portal.com/assets/_next_generation/bundle.js',
          'https://news-portal.com/scripts/what_next.js',
          'https://news-portal.com/static/chunks/generic.js',
        ],
        dom: [],
      });

      const result = evaluateSignals(signals);
      expect(result.technologies.some((t) => t.id === 'nextjs')).toBe(false);

      const normalized = matchHarvestedSignalsToNormalizedEvidence(plan, signals);
      const schemaResult = evaluateNormalizedEvidence(normalized);
      expect(schemaResult.technologies.some((t) => t.id === 'nextjs')).toBe(false);
    });

    it('negative control: does not falsely trigger on standard HTML links without Next.js markers', () => {
      const signals = createSignals({
        url: 'https://vanilla-blog.com',
        dom: [
          { selector: '[data-reactroot]' }, // Vanilla React without Next.js
        ],
        resources: [
          'https://vanilla-blog.com/bundle.js',
        ],
      });

      const result = evaluateSignals(signals);
      expect(result.technologies.some((t) => t.id === 'nextjs')).toBe(false);
      expect(result.technologies.some((t) => t.id === 'react')).toBe(true);
    });

    it('preserves transparent missing-version handling for production App Router builds', () => {
      const signals = createSignals({
        url: 'https://nextjs.org',
        resources: [
          'https://nextjs.org/_next/static/immutable/chunks/main-app.js',
        ],
        dom: [
          { selector: 'link[href*="/_next/static/"]' },
        ],
      });

      const result = evaluateSignals(signals);
      const nextjs = result.technologies.find((t) => t.id === 'nextjs');
      expect(nextjs?.version).toBeUndefined();
      expect(nextjs?.confidenceReason).toContain(
        'Next.js detected. The production build does not expose a reliable framework version'
      );
    });
  });

  // =========================================================================
  // 2. WOOCOMMERCE MARKETING PAGES IMPROVEMENTS
  // =========================================================================
  describe('WooCommerce Marketing Pages: body.woocommerce-js & body.woocommerce-active', () => {
    it('detects WooCommerce on marketing homepages with body.woocommerce-js and plugin assets', () => {
      const signals = createSignals({
        url: 'https://woocommerce.com',
        dom: [
          { selector: 'body.woocommerce-js' },
          { selector: 'body.woocommerce-active' },
          { selector: 'link[rel*="https://api.w.org/"]' },
        ],
        resources: [
          'https://woocommerce.com/wp-content/plugins/woocommerce/assets/js/frontend/add-to-cart.min.js',
          'https://woocommerce.com/wp-content/themes/woo/style.css',
        ],
      });

      const result = evaluateSignals(signals);
      const woo = result.technologies.find((t) => t.id === 'woocommerce');

      expect(woo).toBeDefined();
      expect(woo?.category).toBe('ecommerce');
      expect(woo?.detectionType).toBe('direct');
      // Cross-corroboration between marketing DOM classes and plugin assets produces High confidence
      expect(woo?.confidenceTier).toBe('high');
      expect(woo?.confidenceScore).toBeGreaterThanOrEqual(80);

      // WordPress foundation is also directly detected
      const wp = result.technologies.find((t) => t.id === 'wordpress');
      expect(wp).toBeDefined();
      expect(wp?.category).toBe('cms');

      // Verify schema v2.0
      const normalized = matchHarvestedSignalsToNormalizedEvidence(plan, signals);
      const schemaResult = evaluateNormalizedEvidence(normalized);
      const schemaWoo = schemaResult.technologies.find((t) => t.id === 'woocommerce');
      expect(schemaWoo).toBeDefined();
    });

    it('detects WooCommerce on custom theme landing pages with body.woocommerce-active and woocommerce_params', () => {
      const signals = createSignals({
        url: 'https://artisan-shop.com',
        globals: {
          woocommerce_params: { ajax_url: '/wp-admin/admin-ajax.php' },
        },
        dom: [
          { selector: 'body.woocommerce-active' },
        ],
      });

      const result = evaluateSignals(signals);
      const woo = result.technologies.find((t) => t.id === 'woocommerce');

      expect(woo).toBeDefined();
      expect(woo?.confidenceTier).toBe('high');
      expect(woo?.confidenceScore).toBeGreaterThanOrEqual(80);
      expect(woo?.evidence.some((e) => e.source === 'body.woocommerce-active')).toBe(true);
    });

    it('preserves existing storefront detection on body.woocommerce and body.woocommerce-page', () => {
      const signals = createSignals({
        url: 'https://store.example.com/shop',
        dom: [
          { selector: 'body.woocommerce' },
          { selector: 'body.woocommerce-page' },
          { selector: '.woocommerce' },
        ],
        resources: [
          'https://store.example.com/wp-content/plugins/woocommerce/assets/js/frontend/woocommerce.min.js?ver=8.9.1',
        ],
      });

      const result = evaluateSignals(signals);
      const woo = result.technologies.find((t) => t.id === 'woocommerce');

      expect(woo).toBeDefined();
      expect(woo?.confidenceTier).toBe('high');
      expect(woo?.version).toBe('8.9.1');
    });

    it('negative control: generic WordPress site with jQuery does NOT trigger WooCommerce', () => {
      const signals = createSignals({
        url: 'https://simple-blog.org',
        globals: {
          wp: {},
          jQuery: {},
        },
        dom: [
          { selector: 'link[rel*="https://api.w.org/"]' },
          { selector: 'script[src*="jquery"]' },
        ],
        resources: [
          'https://simple-blog.org/wp-content/themes/twentytwentyfour/style.css',
          'https://simple-blog.org/wp-includes/js/jquery/jquery.min.js',
        ],
      });

      const result = evaluateSignals(signals);
      expect(result.technologies.some((t) => t.id === 'wordpress')).toBe(true);
      expect(result.technologies.some((t) => t.id === 'jquery')).toBe(true);
      expect(result.technologies.some((t) => t.id === 'woocommerce')).toBe(false);

      const normalized = matchHarvestedSignalsToNormalizedEvidence(plan, signals);
      const schemaResult = evaluateNormalizedEvidence(normalized);
      expect(schemaResult.technologies.some((t) => t.id === 'woocommerce')).toBe(false);
    });

    it('negative control: body.active or unrelated active class does not match body.woocommerce-active', () => {
      const signals = createSignals({
        url: 'https://generic-cms.com',
        dom: [
          { selector: 'body.active' },
          { selector: '.js-active' },
        ],
      });

      const result = evaluateSignals(signals);
      expect(result.technologies.some((t) => t.id === 'woocommerce')).toBe(false);
    });
  });

  // =========================================================================
  // 3. SHOPIFY FIRST-PARTY PROXY PATTERNS
  // =========================================================================
  describe('Shopify First-Party Proxies & Telemetry', () => {
    it('detects Shopify supporting signals from same-origin proxy routes', () => {
      const signals = createSignals({
        url: 'https://www.allbirds.com',
        globals: {
          Shopify: { shop: 'allbirds.myshopify.com' },
        },
        meta: [
          { name: 'shopify-digital-wallet', content: '/11044168/digital_wallets/dialog' },
        ],
        resources: [
          'https://www.allbirds.com/.well-known/shopify/monorail/unstable/produce_batch',
          'https://www.allbirds.com/cdn/shopifycloud/storefront/standard-actions.js',
          'https://cdn.shopify.com/s/files/1/1104/4168/assets/theme.js',
        ],
      });

      const result = evaluateSignals(signals);
      const shopify = result.technologies.find((t) => t.id === 'shopify');

      expect(shopify).toBeDefined();
      expect(shopify?.category).toBe('ecommerce');
      expect(shopify?.confidenceTier).toBe('high');
      expect(shopify?.confidenceScore).toBe(100);

      // Verify the new supporting evidence matched
      const wellKnownEv = shopify?.evidence.find((e) =>
        e.source.includes('.well-known/shopify') || e.matchedValue?.includes('.well-known/shopify')
      );
      expect(wellKnownEv).toBeDefined();

      const shopifycloudEv = shopify?.evidence.find((e) =>
        e.source.includes('shopifycloud') || e.matchedValue?.includes('shopifycloud')
      );
      expect(shopifycloudEv).toBeDefined();
    });

    it('deduplicates multiple batch requests to .well-known/shopify/ without stacking duplicate full weights', () => {
      const signals = createSignals({
        url: 'https://storefront.example.com',
        resources: [
          'https://storefront.example.com/.well-known/shopify/monorail/unstable/produce_batch?seq=1',
          'https://storefront.example.com/.well-known/shopify/monorail/unstable/produce_batch?seq=2',
          'https://storefront.example.com/.well-known/shopify/monorail/unstable/produce_batch?seq=3',
          'https://storefront.example.com/.well-known/shopify/monorail/unstable/produce_batch?seq=4',
        ],
      });

      const result = evaluateSignals(signals);
      const shopify = result.technologies.find((t) => t.id === 'shopify');

      expect(shopify).toBeDefined();
      // Single resource signal class without globals or DOM is strictly capped below High confidence
      expect(shopify?.confidenceTier).not.toBe('high');
      expect(shopify?.confidenceScore).toBeLessThanOrEqual(60);

      // Verify evidence list has only one primary match for the same signal definition
      const wellKnownMatches = shopify?.evidence.filter((e) =>
        e.matchedValue?.includes('.well-known/shopify')
      );
      expect(wellKnownMatches?.length).toBe(1);
    });

    it('does not infer Shopify hosting or Cloudflare hosting from a single ambiguous CDN path alone', () => {
      const signals = createSignals({
        url: 'https://third-party-blog.com',
        resources: [
          'https://third-party-blog.com/cdn/shopifycloud/some-public-widget.js',
        ],
      });

      const result = evaluateSignals(signals);
      const shopify = result.technologies.find((t) => t.id === 'shopify');
      expect(shopify?.confidenceTier).toBe('low');
      expect(shopify?.confidenceScore).toBeLessThanOrEqual(30);

      // Cloudflare must NOT be detected because no Cloudflare headers or globals are present
      expect(result.technologies.some((t) => t.id === 'cloudflare')).toBe(false);
      // Vercel must NOT be detected
      expect(result.technologies.some((t) => t.id === 'vercel')).toBe(false);
    });

    it('preserves existing Shopify theme version extraction when present', () => {
      const signals = createSignals({
        url: 'https://theme-store.com',
        globals: {
          Shopify: {
            theme: {
              version: '15.2.0',
            },
          },
        },
        meta: [
          { name: 'shopify-digital-wallet', content: '' },
        ],
      });

      const result = evaluateSignals(signals);
      const shopify = result.technologies.find((t) => t.id === 'shopify');
      expect(shopify?.version).toBe('15.2.0');
    });
  });
});
