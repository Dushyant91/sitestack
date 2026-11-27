import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import {
  compareStacks,
  computeVersionDiffStatus,
  formatVersionDiffLabel,
  formatStackComparisonMarkdown,
} from '../../src/popup/utils/comparison';
import { StackComparisonModal } from '../../src/popup/components/diff/StackComparisonModal';
import { HistoryModal } from '../../src/popup/components/HistoryModal';
import { ScanResult, DetectedTechnology } from '../../src/engine/types';

// Mock chrome.storage.local for HistoryModal
const mockStorage: Record<string, any> = {};
(globalThis as any).chrome = {
  storage: {
    local: {
      get: vi.fn(async (keys?: unknown, callback?: (res: any) => void) => {
        let res: Record<string, any> = {};
        if (typeof keys === 'string') {
          res = { [keys]: mockStorage[keys] };
        } else if (Array.isArray(keys)) {
          for (const k of keys) res[k] = mockStorage[k];
        } else {
          res = { ...mockStorage };
        }
        if (typeof callback === 'function') {
          callback(res);
        }
        return res;
      }),
      set: vi.fn(async (items: Record<string, any>, callback?: () => void) => {
        Object.assign(mockStorage, items);
        if (typeof callback === 'function') {
          callback();
        }
      }),
    },
  },
  runtime: {
    getURL: vi.fn((path: string) => `chrome-extension://sitestack-mock/${path}`),
  },
  tabs: {
    create: vi.fn(async (createProperties: { url: string }) => ({ id: 101, ...createProperties })),
  },
};

describe('SiteStack — Stack Comparison & Migration Diff Suite', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  const cleanup = () => {
    act(() => {
      root.unmount();
    });
    container.remove();
  };

  const createMockTech = (
    id: string,
    name: string,
    category: any = 'library',
    version?: string,
    confidenceScore = 100,
    confidenceTier: any = 'high',
    detectionType: 'direct' | 'inferred' = 'direct'
  ): DetectedTechnology => ({
    id,
    name,
    category,
    version,
    confidenceScore,
    confidenceTier,
    detectionType,
    isInferred: detectionType === 'inferred',
    evidence: [],
    website: `https://${id}.org`,
    icon: `/icons/${id}.svg`,
    description: `${name} description`,
  });

  const createMockScan = (
    domain: string,
    technologies: DetectedTechnology[],
    timestamp = Date.now()
  ): ScanResult => ({
    id: `${domain}_${timestamp}`,
    url: `https://${domain}`,
    domain,
    timestamp,
    technologies,
    stats: {
      total: technologies.length,
      high: technologies.filter((t) => t.confidenceTier === 'high').length,
      medium: technologies.filter((t) => t.confidenceTier === 'medium').length,
      low: technologies.filter((t) => t.confidenceTier === 'low').length,
    },
    scanDurationMs: 3,
  });

  // =========================================================================
  // 1. Identical Stacks
  // =========================================================================
  it('1. Identical stacks report 100% common, 0 unique, and 0 version drift', () => {
    const techList = [
      createMockTech('react', 'React', 'library', '18.2.0'),
      createMockTech('tailwindcss', 'Tailwind CSS', 'styling', '3.4.1'),
    ];

    const scanA = createMockScan('site-a.com', techList, 1000);
    const scanB = createMockScan('site-b.com', techList, 2000);

    const diff = compareStacks(scanA, scanB);

    expect(diff.totalCommon).toBe(2);
    expect(diff.totalLeftOnly).toBe(0);
    expect(diff.totalRightOnly).toBe(0);
    expect(diff.totalVersionDifferences).toBe(0);
    expect(diff.common.every((c) => c.versionChanged === false)).toBe(true);
    expect(diff.common.every((c) => c.versionStatus === 'identical')).toBe(true);
  });

  // =========================================================================
  // 2. Completely Disjoint Stacks
  // =========================================================================
  it('2. Completely different stacks report 0 common and all unique', () => {
    const scanA = createMockScan('jamstack.dev', [
      createMockTech('nextjs', 'Next.js', 'framework', '14.2.0'),
      createMockTech('vercel', 'Vercel', 'infrastructure'),
    ]);

    const scanB = createMockScan('classic-cms.org', [
      createMockTech('wordpress', 'WordPress', 'cms', '6.5.2'),
      createMockTech('jquery', 'jQuery', 'library', '3.7.1'),
      createMockTech('apache', 'Apache', 'infrastructure'),
    ]);

    const diff = compareStacks(scanA, scanB);

    expect(diff.totalCommon).toBe(0);
    expect(diff.totalVersionDifferences).toBe(0);
    expect(diff.totalLeftOnly).toBe(2);
    expect(diff.totalRightOnly).toBe(3);
    expect(diff.leftOnly.map((t) => t.id)).toEqual(['nextjs', 'vercel']);
    expect(diff.rightOnly.map((t) => t.id)).toEqual(['wordpress', 'apache', 'jquery']);
  });

  // =========================================================================
  // 3. Common and Unique Technologies Mixed
  // =========================================================================
  it('3. Mixed stacks accurately partition shared and unique technologies', () => {
    const scanA = createMockScan('store-v1.com', [
      createMockTech('shopify', 'Shopify', 'ecommerce'),
      createMockTech('react', 'React', 'library', '18.2.0'),
      createMockTech('google-analytics', 'GA4', 'analytics'),
    ]);

    const scanB = createMockScan('store-v2.com', [
      createMockTech('shopify', 'Shopify', 'ecommerce'),
      createMockTech('react', 'React', 'library', '18.2.0'),
      createMockTech('meta-pixel', 'Meta Pixel', 'marketing'),
    ]);

    const diff = compareStacks(scanA, scanB);

    expect(diff.totalCommon).toBe(2);
    expect(diff.common.map((c) => c.id)).toEqual(['shopify', 'react']);
    expect(diff.totalLeftOnly).toBe(1);
    expect(diff.leftOnly[0].id).toBe('google-analytics');
    expect(diff.totalRightOnly).toBe(1);
    expect(diff.rightOnly[0].id).toBe('meta-pixel');
  });

  // =========================================================================
  // 4. Version Mismatch (Drift)
  // =========================================================================
  it('4. Version mismatch flags versionChanged = true only when both expose different versions', () => {
    const scanA = createMockScan('staging.app', [
      createMockTech('react', 'React', 'library', '18.2.0'),
      createMockTech('nextjs', 'Next.js', 'framework', '14.0.1'),
    ]);

    const scanB = createMockScan('prod.app', [
      createMockTech('react', 'React', 'library', '18.3.1'),
      createMockTech('nextjs', 'Next.js', 'framework', '14.0.1'),
    ]);

    const diff = compareStacks(scanA, scanB);

    expect(diff.totalCommon).toBe(2);
    expect(diff.totalVersionDifferences).toBe(1);
    expect(diff.versionDifferences[0].id).toBe('react');
    expect(diff.versionDifferences[0].versionChanged).toBe(true);
    expect(diff.versionDifferences[0].leftVersion).toBe('18.2.0');
    expect(diff.versionDifferences[0].rightVersion).toBe('18.3.1');

    const nextjs = diff.common.find((c) => c.id === 'nextjs');
    expect(nextjs?.versionChanged).toBe(false);
    expect(nextjs?.versionStatus).toBe('identical');
  });

  // =========================================================================
  // 5. Missing Version on One Side (Does NOT Claim Version Changed)
  // =========================================================================
  it('5. Missing version on one side does not claim versionChanged = true', () => {
    const scanA = createMockScan('client.com', [
      createMockTech('tailwindcss', 'Tailwind CSS', 'styling', undefined),
      createMockTech('react', 'React', 'library', '18.2.0'),
    ]);

    const scanB = createMockScan('competitor.com', [
      createMockTech('tailwindcss', 'Tailwind CSS', 'styling', '3.4.1'),
      createMockTech('react', 'React', 'library', undefined),
    ]);

    const diff = compareStacks(scanA, scanB);

    expect(diff.totalCommon).toBe(2);
    // Neither should be flagged as versionChanged because one side lacked a detectable version
    expect(diff.totalVersionDifferences).toBe(0);

    const tw = diff.common.find((c) => c.id === 'tailwindcss');
    expect(tw?.versionStatus).toBe('right_only');
    expect(tw?.versionChanged).toBe(false);

    const react = diff.common.find((c) => c.id === 'react');
    expect(react?.versionStatus).toBe('left_only');
    expect(react?.versionChanged).toBe(false);
  });

  // =========================================================================
  // 6. Missing Version on Both Sides
  // =========================================================================
  it('6. Missing version on both sides reports none_detected and versionChanged = false', () => {
    const status = computeVersionDiffStatus(undefined, undefined);
    expect(status.status).toBe('none_detected');
    expect(status.changed).toBe(false);

    const label = formatVersionDiffLabel(status.status);
    expect(label).toBe('Version undetected on both sides');
  });

  // =========================================================================
  // 7. Confidence Differences Without Presence Differences
  // =========================================================================
  it('7. Confidence differences do not alter presence or common status', () => {
    const scanA = createMockScan('site-a.com', [
      createMockTech('google-tag-manager', 'GTM', 'marketing', undefined, 69, 'medium'),
    ]);

    const scanB = createMockScan('site-b.com', [
      createMockTech('google-tag-manager', 'GTM', 'marketing', undefined, 100, 'high'),
    ]);

    const diff = compareStacks(scanA, scanB);

    expect(diff.totalCommon).toBe(1);
    expect(diff.totalLeftOnly).toBe(0);
    expect(diff.totalRightOnly).toBe(0);

    const gtm = diff.common[0];
    expect(gtm.confidenceChanged).toBe(true);
    expect(gtm.tierChanged).toBe(true);
    expect(gtm.confidenceDiff).toBe(-31);
    expect(gtm.leftScore).toBe(69);
    expect(gtm.rightScore).toBe(100);
    expect(gtm.leftTier).toBe('medium');
    expect(gtm.rightTier).toBe('high');
  });

  // =========================================================================
  // 8. Direct vs Inferred Information Preserved
  // =========================================================================
  it('8. Direct vs inferred detection types are preserved and flagged when changed', () => {
    // Site A has Next.js which inferred React
    const scanA = createMockScan('next-site.com', [
      createMockTech('react', 'React', 'library', undefined, 75, 'medium', 'inferred'),
    ]);

    // Site B directly bundles React
    const scanB = createMockScan('cra-site.com', [
      createMockTech('react', 'React', 'library', '18.2.0', 100, 'high', 'direct'),
    ]);

    const diff = compareStacks(scanA, scanB);

    const react = diff.common[0];
    expect(react.detectionTypeChanged).toBe(true);
    expect(react.leftDetectionType).toBe('inferred');
    expect(react.rightDetectionType).toBe('direct');
  });

  // =========================================================================
  // 9. Empty or Malformed Scan Records Handled Safely
  // =========================================================================
  it('9. Gracefully handles null, undefined, or malformed scan records without throwing', () => {
    expect(() => compareStacks(null, null)).not.toThrow();
    expect(() => compareStacks(undefined, undefined)).not.toThrow();

    const diff = compareStacks(null, {
      domain: 'valid.com',
      url: 'https://valid.com',
      timestamp: 12345,
      technologies: [createMockTech('react', 'React')],
      stats: { total: 1, high: 1, medium: 0, low: 0 },
      scanDurationMs: 2,
    });

    expect(diff.totalCommon).toBe(0);
    expect(diff.totalLeftOnly).toBe(0);
    expect(diff.totalRightOnly).toBe(1);
    expect(diff.rightOnly[0].id).toBe('react');
    expect(diff.leftDomain).toBe('unknown');
  });

  // =========================================================================
  // 10. Canonical Tech ID Matching
  // =========================================================================
  it('10. Matches technologies strictly by canonical ID even if names or casing vary', () => {
    const scanA = createMockScan('site-a.com', [
      createMockTech('google-analytics', 'Google Analytics 4'),
    ]);

    const scanB = createMockScan('site-b.com', [
      createMockTech('google-analytics', 'GA4 Universal / App'),
    ]);

    const diff = compareStacks(scanA, scanB);

    expect(diff.totalCommon).toBe(1);
    expect(diff.common[0].id).toBe('google-analytics');
    expect(diff.totalLeftOnly).toBe(0);
    expect(diff.totalRightOnly).toBe(0);
  });

  // =========================================================================
  // 11. Markdown Export Formatting
  // =========================================================================
  it('11. formatStackComparisonMarkdown produces clean, well-structured GitHub Markdown', () => {
    const scanA = createMockScan('staging.dev', [
      createMockTech('nextjs', 'Next.js', 'framework', '14.1.0'),
      createMockTech('react', 'React', 'library', '18.2.0'),
    ], 1700000000000);

    const scanB = createMockScan('prod.live', [
      createMockTech('react', 'React', 'library', '18.3.0'),
      createMockTech('wordpress', 'WordPress', 'cms', '6.5.0'),
    ], 1700001000000);

    const diff = compareStacks(scanA, scanB);
    const md = formatStackComparisonMarkdown(diff);

    expect(md).toContain('# SiteStack Technology Stack Comparison');
    expect(md).toContain('- **Scan A**: `staging.dev`');
    expect(md).toContain('- **Scan B**: `prod.live`');
    expect(md).toContain('## Executive Summary');
    expect(md).toContain('| Shared Technologies | 1 |');
    expect(md).toContain('| Version Drift (Both Detected) | 1 |');
    expect(md).toContain('## Version Drift (1)');
    expect(md).toContain('v18.2.0');
    expect(md).toContain('v18.3.0');
    expect(md).toContain('## Unique to staging.dev (1)');
    expect(md).toContain('Next.js');
    expect(md).toContain('## Unique to prod.live (1)');
    expect(md).toContain('WordPress');
  });

  // =========================================================================
  // 12. StackComparisonModal UI Render
  // =========================================================================
  it('12. StackComparisonModal renders domains, summary pills, and switches tabs', () => {
    const scanA = createMockScan('domain-a.com', [
      createMockTech('react', 'React', 'library', '18.2.0'),
      createMockTech('nextjs', 'Next.js', 'framework', '14.2.0'),
    ]);

    const scanB = createMockScan('domain-b.com', [
      createMockTech('react', 'React', 'library', '18.3.0'),
      createMockTech('wordpress', 'WordPress', 'cms', '6.5.0'),
    ]);

    const handleClose = vi.fn();

    act(() => {
      root.render(
        <StackComparisonModal
          scanA={scanA}
          scanB={scanB}
          onClose={handleClose}
        />
      );
    });

    expect(container.textContent).toContain('Stack Comparison');
    expect(container.textContent).toContain('domain-a.com');
    expect(container.textContent).toContain('domain-b.com');
    expect(container.textContent).toContain('Version Drift');

    // Click on "A Only" tab
    const aOnlyTab = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('A Only')
    );
    expect(aOnlyTab).toBeDefined();

    act(() => {
      aOnlyTab?.click();
    });

    expect(container.textContent).toContain('Unique to domain-a.com');
    expect(container.textContent).toContain('Next.js');

    cleanup();
  });

  // =========================================================================
  // 13. HistoryModal Selection & Compare Action Integration
  // =========================================================================
  it('13. HistoryModal enables Compare (2) button only when exactly two scans are selected', async () => {
    const scan1 = createMockScan('alpha.com', [createMockTech('react', 'React')]);
    const scan2 = createMockScan('beta.com', [createMockTech('vue', 'Vue')]);
    const scan3 = createMockScan('gamma.com', [createMockTech('angular', 'Angular')]);

    // Populate mock storage
    mockStorage.sitestack_history = [scan1, scan2, scan3];

    const handleSelectScan = vi.fn();
    const handleClose = vi.fn();

    act(() => {
      root.render(
        <HistoryModal
          onClose={handleClose}
          onSelectScan={handleSelectScan}
        />
      );
    });

    // Wait for history items to load
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    // Compare button should be present
    const compareBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Compare (2)')
    );
    expect(compareBtn).toBeDefined();
    expect(compareBtn?.hasAttribute('disabled')).toBe(true);

    // Find row checkboxes (specifically title="Select for export")
    const checkboxes = Array.from(container.querySelectorAll<HTMLButtonElement>('button[title*="for export"]'));
    expect(checkboxes.length).toBeGreaterThanOrEqual(3);

    // Select first scan
    act(() => {
      checkboxes[0].click();
    });

    // Still disabled with 1 selected
    expect(compareBtn?.hasAttribute('disabled')).toBe(true);
    expect(container.textContent).toContain('1 Selected');

    // Select second scan
    act(() => {
      checkboxes[1].click();
    });

    // Now exactly 2 selected -> Compare button enabled!
    expect(container.textContent).toContain('2 Selected');
    expect(compareBtn?.hasAttribute('disabled')).toBe(false);

    // Test Clear button
    const clearBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Clear')
    );
    expect(clearBtn).toBeDefined();

    act(() => {
      clearBtn?.click();
    });

    expect(container.textContent).toContain('Select All');
    expect(compareBtn?.hasAttribute('disabled')).toBe(true);

    // Select 2 again and click Compare
    act(() => {
      checkboxes[0].click();
      checkboxes[1].click();
    });

    expect(compareBtn?.hasAttribute('disabled')).toBe(false);

    act(() => {
      compareBtn?.click();
    });

    // Comparison modal should now be visible!
    expect(container.textContent).toContain('Stack Comparison');
    expect(container.textContent).toContain('alpha.com');
    expect(container.textContent).toContain('beta.com');

    cleanup();
  });

  // =========================================================================
  // 14. Visual Diff Launch from StackComparisonModal
  // =========================================================================
  it('14. StackComparisonModal provides Visual Diff action that launches Architecture Canvas with diff record', async () => {
    const scanA = createMockScan('prod.org', [
      createMockTech('react', 'React', 'library', '18.2.0'),
    ]);
    const scanB = createMockScan('beta.org', [
      createMockTech('react', 'React', 'library', '18.3.1'),
    ]);

    const handleClose = vi.fn();

    act(() => {
      root.render(
        <StackComparisonModal
          scanA={scanA}
          scanB={scanB}
          onClose={handleClose}
        />
      );
    });

    // Visual Diff button should exist with appropriate attributes
    const visualDiffBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Visual Diff')
    );
    expect(visualDiffBtn).toBeDefined();
    expect(visualDiffBtn?.getAttribute('aria-label')).toBe('Open Visual Diff in Architecture Canvas');

    // Click Visual Diff
    await act(async () => {
      visualDiffBtn?.click();
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    // Should create a canvas diff transfer record in storage
    const diffKeys = Object.keys(mockStorage).filter((k) => k.startsWith('sitestack_canvas_diff_'));
    expect(diffKeys.length).toBeGreaterThanOrEqual(1);

    // Should call chrome.tabs.create with canvas.html?diffId=...
    expect((globalThis as any).chrome.tabs.create).toHaveBeenCalledWith(
      expect.objectContaining({
        url: expect.stringContaining('canvas.html?diffId='),
      })
    );

    cleanup();
  });

  // =========================================================================
  // 15. Domain Normalization in compareStacks
  // =========================================================================
  it('15. compareStacks normalizes raw full URLs in domain fields to clean hostnames', () => {
    const scanA = createMockScan('https://Store.EXAMPLE.com/shop?cat=1', [createMockTech('react', 'React')]);
    const scanB = createMockScan('https://STORE.example.com/checkout', [createMockTech('react', 'React')]);

    const diff = compareStacks(scanA, scanB);

    expect(diff.leftDomain).toBe('store.example.com');
    expect(diff.rightDomain).toBe('store.example.com');
  });
});
