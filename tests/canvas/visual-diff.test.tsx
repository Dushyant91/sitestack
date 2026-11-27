import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { buildVisualDiffGraph } from '../../src/canvas/diff';
import {
  createCanvasDiffLaunchRecord,
  getCanvasDiffLaunchRecord,
  validateCanvasDiffTransferPayload,
  pruneExpiredLaunchRecords,
  CANVAS_DIFF_TRANSFER_PREFIX,
} from '../../src/canvas/transfer';
import { App } from '../../src/canvas/App';
import { CanvasHeader } from '../../src/canvas/components/CanvasHeader';
import { CanvasInspector } from '../../src/canvas/components/CanvasInspector';
import { ScanResult, DetectedTechnology } from '../../src/engine/types';

// Mock chrome.storage.local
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
        } else if (keys === null || keys === undefined) {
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
      remove: vi.fn(async (keys: string | string[], callback?: () => void) => {
        const keyArr = Array.isArray(keys) ? keys : [keys];
        for (const k of keyArr) delete mockStorage[k];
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
    create: vi.fn(async () => ({ id: 1 })),
  },
};

describe('SiteStack Architecture Canvas — Visual Stack Diff Suite', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    for (const key of Object.keys(mockStorage)) {
      delete mockStorage[key];
    }
    vi.clearAllMocks();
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
    scanDurationMs: 5,
  });

  // =========================================================================
  // 1. Identical Scans Comparison
  // =========================================================================
  it('1. buildVisualDiffGraph marks all technologies as shared with 0 drift on identical scans', () => {
    const techReact = createMockTech('react', 'React', 'library', '18.2.0');
    const techNext = createMockTech('nextjs', 'Next.js', 'framework', '14.1.0');

    const scanA = createMockScan('example.com', [techReact, techNext], 1000);
    const scanB = createMockScan('example.com', [techReact, techNext], 2000);

    const diffGraph = buildVisualDiffGraph(scanA, scanB);

    expect(diffGraph.stats.sharedCount).toBe(2);
    expect(diffGraph.stats.leftOnlyCount).toBe(0);
    expect(diffGraph.stats.rightOnlyCount).toBe(0);
    expect(diffGraph.stats.versionDriftCount).toBe(0);
    expect(diffGraph.stats.totalUniqueTechnologies).toBe(2);

    expect(diffGraph.graph.nodes.length).toBe(2);
    for (const node of diffGraph.graph.nodes) {
      const meta = diffGraph.diffMetaMap.get(node.id);
      expect(meta).toBeDefined();
      expect(meta?.diffStatus).toBe('shared');
      expect(meta?.versionChanged).toBe(false);
    }
  });

  // =========================================================================
  // 2. Completely Disjoint Scans Comparison
  // =========================================================================
  it('2. buildVisualDiffGraph marks all technologies as left_only or right_only on disjoint scans', () => {
    const scanA = createMockScan('site-a.com', [
      createMockTech('react', 'React', 'library', '18.2.0'),
      createMockTech('nextjs', 'Next.js', 'framework', '14.1.0'),
    ]);
    const scanB = createMockScan('site-b.com', [
      createMockTech('vue', 'Vue', 'library', '3.4.0'),
      createMockTech('nuxt', 'Nuxt', 'framework', '3.10.0'),
    ]);

    const diffGraph = buildVisualDiffGraph(scanA, scanB);

    expect(diffGraph.stats.sharedCount).toBe(0);
    expect(diffGraph.stats.leftOnlyCount).toBe(2);
    expect(diffGraph.stats.rightOnlyCount).toBe(2);
    expect(diffGraph.stats.versionDriftCount).toBe(0);
    expect(diffGraph.stats.totalUniqueTechnologies).toBe(4);

    expect(diffGraph.diffMetaMap.get('react')?.diffStatus).toBe('left_only');
    expect(diffGraph.diffMetaMap.get('nextjs')?.diffStatus).toBe('left_only');
    expect(diffGraph.diffMetaMap.get('vue')?.diffStatus).toBe('right_only');
    expect(diffGraph.diffMetaMap.get('nuxt')?.diffStatus).toBe('right_only');
  });

  // =========================================================================
  // 3. Shared and Unique Technologies
  // =========================================================================
  it('3. buildVisualDiffGraph handles mixed shared, A-only, and B-only technologies correctly', () => {
    const scanA = createMockScan('alpha.org', [
      createMockTech('react', 'React', 'library', '18.2.0'),
      createMockTech('tailwind', 'Tailwind CSS', 'library'),
      createMockTech('vercel', 'Vercel', 'hosting'),
    ]);
    const scanB = createMockScan('beta.org', [
      createMockTech('react', 'React', 'library', '18.2.0'),
      createMockTech('tailwind', 'Tailwind CSS', 'library'),
      createMockTech('cloudflare', 'Cloudflare', 'hosting'),
    ]);

    const diffGraph = buildVisualDiffGraph(scanA, scanB);

    expect(diffGraph.stats.sharedCount).toBe(2);
    expect(diffGraph.stats.leftOnlyCount).toBe(1); // vercel
    expect(diffGraph.stats.rightOnlyCount).toBe(1); // cloudflare
    expect(diffGraph.stats.versionDriftCount).toBe(0);
    expect(diffGraph.stats.totalUniqueTechnologies).toBe(4);

    expect(diffGraph.diffMetaMap.get('react')?.diffStatus).toBe('shared');
    expect(diffGraph.diffMetaMap.get('tailwind')?.diffStatus).toBe('shared');
    expect(diffGraph.diffMetaMap.get('vercel')?.diffStatus).toBe('left_only');
    expect(diffGraph.diffMetaMap.get('cloudflare')?.diffStatus).toBe('right_only');
  });

  // =========================================================================
  // 4. Version Drift Detection
  // =========================================================================
  it('4. buildVisualDiffGraph flags version drift when both scans have differing version strings', () => {
    const scanA = createMockScan('prod.com', [
      createMockTech('nextjs', 'Next.js', 'framework', '14.1.0'),
    ]);
    const scanB = createMockScan('staging.com', [
      createMockTech('nextjs', 'Next.js', 'framework', '14.2.3'),
    ]);

    const diffGraph = buildVisualDiffGraph(scanA, scanB);

    expect(diffGraph.stats.sharedCount).toBe(1);
    expect(diffGraph.stats.versionDriftCount).toBe(1);

    const meta = diffGraph.diffMetaMap.get('nextjs');
    expect(meta).toBeDefined();
    expect(meta?.diffStatus).toBe('shared');
    expect(meta?.versionChanged).toBe(true);
    expect(meta?.leftVersion).toBe('14.1.0');
    expect(meta?.rightVersion).toBe('14.2.3');

    // Node representation should format the transition
    const nextNode = diffGraph.graph.nodes.find((n) => n.id === 'nextjs');
    expect(nextNode?.version).toContain('14.1.0 → 14.2.3');
  });

  // =========================================================================
  // 5. Missing Version Information is NEVER Drift
  // =========================================================================
  it('5. Missing version on one or both sides is NOT treated as version drift', () => {
    const scanA = createMockScan('v1.com', [
      createMockTech('react', 'React', 'library', '18.2.0'),
      createMockTech('lodash', 'Lodash', 'library', undefined),
    ]);
    const scanB = createMockScan('v2.com', [
      createMockTech('react', 'React', 'library', undefined), // missing version on right
      createMockTech('lodash', 'Lodash', 'library', undefined), // missing on both
    ]);

    const diffGraph = buildVisualDiffGraph(scanA, scanB);

    expect(diffGraph.stats.sharedCount).toBe(2);
    expect(diffGraph.stats.versionDriftCount).toBe(0);

    const reactMeta = diffGraph.diffMetaMap.get('react');
    expect(reactMeta?.diffStatus).toBe('shared');
    expect(reactMeta?.versionChanged).toBe(false);
    expect(reactMeta?.leftVersion).toBe('18.2.0');
    expect(reactMeta?.rightVersion).toBeUndefined();

    const lodashMeta = diffGraph.diffMetaMap.get('lodash');
    expect(lodashMeta?.diffStatus).toBe('shared');
    expect(lodashMeta?.versionChanged).toBe(false);
  });

  // =========================================================================
  // 6. Confidence Differences do NOT imply Uniqueness
  // =========================================================================
  it('6. Technologies with different confidence scores or tiers remain shared', () => {
    const scanA = createMockScan('site-a.com', [
      createMockTech('gtm', 'Google Tag Manager', 'tag-manager', undefined, 95, 'high', 'direct'),
    ]);
    const scanB = createMockScan('site-b.com', [
      createMockTech('gtm', 'Google Tag Manager', 'tag-manager', undefined, 55, 'medium', 'inferred'),
    ]);

    const diffGraph = buildVisualDiffGraph(scanA, scanB);

    expect(diffGraph.stats.sharedCount).toBe(1);
    expect(diffGraph.stats.leftOnlyCount).toBe(0);
    expect(diffGraph.stats.rightOnlyCount).toBe(0);

    const gtmMeta = diffGraph.diffMetaMap.get('gtm');
    expect(gtmMeta?.diffStatus).toBe('shared');
    expect(gtmMeta?.leftScore).toBe(95);
    expect(gtmMeta?.rightScore).toBe(55);
    expect(gtmMeta?.leftTier).toBe('high');
    expect(gtmMeta?.rightTier).toBe('medium');
    expect(gtmMeta?.leftDetectionType).toBe('direct');
    expect(gtmMeta?.rightDetectionType).toBe('inferred');
  });

  // =========================================================================
  // 7. Empty Scans
  // =========================================================================
  it('7. buildVisualDiffGraph gracefully handles empty scans', () => {
    const emptyScanA = createMockScan('empty-a.com', []);
    const emptyScanB = createMockScan('empty-b.com', []);

    const diffGraph = buildVisualDiffGraph(emptyScanA, emptyScanB);

    expect(diffGraph.stats.totalUniqueTechnologies).toBe(0);
    expect(diffGraph.stats.sharedCount).toBe(0);
    expect(diffGraph.stats.leftOnlyCount).toBe(0);
    expect(diffGraph.stats.rightOnlyCount).toBe(0);
    expect(diffGraph.stats.versionDriftCount).toBe(0);
    expect(diffGraph.graph.nodes).toHaveLength(0);
  });

  // =========================================================================
  // 8. Canvas Transfer Protocol for Diff Records
  // =========================================================================
  it('8. createCanvasDiffLaunchRecord creates valid bounded records and retrieves them', async () => {
    const scanA = createMockScan('transfer-a.com', [createMockTech('react', 'React')]);
    const scanB = createMockScan('transfer-b.com', [createMockTech('vue', 'Vue')]);

    const diffLaunchId = await createCanvasDiffLaunchRecord(scanA, scanB);
    expect(diffLaunchId).toBeTruthy();
    expect(mockStorage[`${CANVAS_DIFF_TRANSFER_PREFIX}${diffLaunchId}`]).toBeDefined();

    const retrieved = await getCanvasDiffLaunchRecord(diffLaunchId);
    expect(retrieved).not.toBeNull();
    expect(retrieved?.scanA.domain).toBe('transfer-a.com');
    expect(retrieved?.scanB.domain).toBe('transfer-b.com');

    // Validation helper
    expect(validateCanvasDiffTransferPayload(retrieved)).not.toBeNull();
    expect(validateCanvasDiffTransferPayload(null)).toBeNull();
    expect(validateCanvasDiffTransferPayload({ invalid: true })).toBeNull();
  });

  it('9. pruneExpiredLaunchRecords removes expired diff records', async () => {
    const expiredPayload = {
      schemaVersion: '1.0.0',
      diffLaunchId: 'expired_123',
      createdAt: Date.now() - 3600000,
      expiresAt: Date.now() - 1000, // already expired
      scanA: createMockScan('old-a.com', []),
      scanB: createMockScan('old-b.com', []),
    };

    mockStorage[`${CANVAS_DIFF_TRANSFER_PREFIX}expired_123`] = expiredPayload;

    const prunedCount = await pruneExpiredLaunchRecords();
    expect(prunedCount).toBe(1);
    expect(mockStorage[`${CANVAS_DIFF_TRANSFER_PREFIX}expired_123`]).toBeUndefined();
  });

  // =========================================================================
  // 10. CanvasHeader Component in Diff Mode
  // =========================================================================
  it('10. CanvasHeader displays both domains, timestamps, and diff filter controls', () => {
    const onDiffFilterChange = vi.fn();

    act(() => {
      root.render(
        <CanvasHeader
          graph={null}
          domain="site-a.com vs site-b.com"
          url="https://site-a.com vs https://site-b.com"
          timestamp={Date.now()}
          searchQuery=""
          onSearchChange={() => {}}
          viewport={{ panX: 0, panY: 0, zoom: 1 }}
          onZoomIn={() => {}}
          onZoomOut={() => {}}
          onZoomReset={() => {}}
          onFitToScreen={() => {}}
          theme="dark"
          onToggleTheme={() => {}}
          isComparisonMode={true}
          domainA="site-a.com"
          domainB="site-b.com"
          timestampA={1700000000000}
          timestampB={1700050000000}
          diffStats={{
            totalUniqueTechnologies: 4,
            sharedCount: 2,
            leftOnlyCount: 1,
            rightOnlyCount: 1,
            versionDriftCount: 1,
          }}
          diffFilter="all"
          onDiffFilterChange={onDiffFilterChange}
        />
      );
    });

    expect(container.textContent).toContain('DIFF');
    expect(container.textContent).toContain('site-a.com');
    expect(container.textContent).toContain('site-b.com');
    expect(container.textContent).toContain('VS');

    // Diff filter buttons in header
    const sharedFilterBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Shared (2)')
    );
    expect(sharedFilterBtn).toBeDefined();

    act(() => {
      sharedFilterBtn?.click();
    });
    expect(onDiffFilterChange).toHaveBeenCalledWith('shared');

    const driftFilterBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Drift (1)')
    );
    expect(driftFilterBtn).toBeDefined();

    act(() => {
      driftFilterBtn?.click();
    });
    expect(onDiffFilterChange).toHaveBeenCalledWith('drift');

    cleanup();
  });

  // =========================================================================
  // 11. CanvasInspector Component in Diff Mode
  // =========================================================================
  it('11. CanvasInspector renders comparison dossier card with side-by-side details', () => {
    const scanA = createMockScan('store-v1.com', [
      createMockTech('shopify', 'Shopify', 'ecommerce', '2023-10', 98, 'high', 'direct'),
    ]);
    const scanB = createMockScan('store-v2.com', [
      createMockTech('shopify', 'Shopify', 'ecommerce', '2024-04', 92, 'high', 'direct'),
    ]);

    const diffGraph = buildVisualDiffGraph(scanA, scanB);
    const shopifyNode = diffGraph.graph.nodes[0];
    const diffMeta = diffGraph.diffMetaMap.get('shopify')!;

    act(() => {
      root.render(
        <CanvasInspector
          node={shopifyNode}
          graph={diffGraph.graph}
          theme="dark"
          onClose={() => {}}
          onSelectRelatedNode={() => {}}
          diffMeta={diffMeta}
        />
      );
    });

    expect(container.textContent).toContain('VERSION DRIFT');
    expect(container.textContent).toContain('store-v1.com');
    expect(container.textContent).toContain('store-v2.com');
    expect(container.textContent).toContain('2023-10');
    expect(container.textContent).toContain('2024-04');
    expect(container.textContent).toContain('98% (high)');
    expect(container.textContent).toContain('92% (high)');

    cleanup();
  });

  // =========================================================================
  // 12. Full Canvas App Component Hydration with initialComparisonScans
  // =========================================================================
  it('12. Canvas App renders full visual diff environment when initialComparisonScans is provided', async () => {
    const scanA = createMockScan('app-prod.com', [
      createMockTech('react', 'React', 'library', '18.2.0'),
      createMockTech('nextjs', 'Next.js', 'framework', '14.1.0'),
      createMockTech('tailwind', 'Tailwind CSS', 'library'),
    ]);
    const scanB = createMockScan('app-stage.com', [
      createMockTech('react', 'React', 'library', '18.3.1'), // drift
      createMockTech('nextjs', 'Next.js', 'framework', '14.1.0'), // shared
      createMockTech('chakra', 'Chakra UI', 'library'), // stage only
    ]);

    act(() => {
      root.render(
        <App
          initialComparisonScans={{
            scanA,
            scanB,
          }}
        />
      );
    });

    // Verify header rendered in comparison mode
    expect(container.textContent).toContain('DIFF');
    expect(container.textContent).toContain('app-prod.com');
    expect(container.textContent).toContain('app-stage.com');

    // Verify HUD Legend exists
    const hudLegend = container.querySelector('[data-testid="canvas-diff-legend"]');
    expect(hudLegend).not.toBeNull();
    expect(hudLegend?.textContent).toContain('Stack Diff Legend');
    expect(hudLegend?.textContent).toContain('Shared');
    expect(hudLegend?.textContent).toContain('Drift');
    expect(hudLegend?.textContent).toContain('A Only');
    expect(hudLegend?.textContent).toContain('B Only');

    // Verify Sidebar Stack Diff Filters
    expect(container.textContent).toContain('Stack Diff Filters');

    // Click on node in graph to verify inspector open
    const reactNodeG = container.querySelector('[data-testid="canvas-node-react"]');
    expect(reactNodeG).not.toBeNull();

    act(() => {
      reactNodeG?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    // Inspector should now be visible with comparison dossier
    expect(container.textContent).toContain('VERSION DRIFT');
    expect(container.textContent).toContain('app-prod.com');
    expect(container.textContent).toContain('app-stage.com');

    cleanup();
  });

  // =========================================================================
  // 13. CanvasInspector accurately displays 0% confidence without labeling it Absent
  // =========================================================================
  it('13. CanvasInspector correctly renders 0% confidence score and does not label it Absent', () => {
    const scanA = createMockScan('site-a.com', [
      createMockTech('custom-tech', 'Custom Tech', 'library', undefined, 0, 'low', 'direct'),
    ]);
    const scanB = createMockScan('site-b.com', [
      createMockTech('custom-tech', 'Custom Tech', 'library', undefined, 10, 'low', 'direct'),
    ]);

    const diffGraph = buildVisualDiffGraph(scanA, scanB);
    const node = diffGraph.graph.nodes[0];
    const diffMeta = diffGraph.diffMetaMap.get('custom-tech')!;

    act(() => {
      root.render(
        <CanvasInspector
          node={node}
          graph={diffGraph.graph}
          theme="dark"
          onClose={() => {}}
          onSelectRelatedNode={() => {}}
          diffMeta={diffMeta}
        />
      );
    });

    expect(container.textContent).toContain('0% (low)');
    expect(container.textContent).not.toContain('Absent');

    cleanup();
  });
});
