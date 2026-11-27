import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import {
  buildStackTimelineForDomain,
  getAvailableTimelineDomains,
  computeTimelineTransition,
  extractDomainFromScan,
} from '../../src/popup/utils/timeline';
import { StackTimelineModal } from '../../src/popup/components/timeline/StackTimelineModal';
import { HistoryModal } from '../../src/popup/components/HistoryModal';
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
};

describe('SiteStack — Website Stack Timeline Suite', () => {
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
    timestamp = Date.now(),
    id?: string
  ): ScanResult => ({
    id: id || `${domain}_${timestamp}`,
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
    scanDurationMs: 4,
  });

  // =========================================================================
  // 1. Chronological Ordering
  // =========================================================================
  it('1. buildStackTimelineForDomain sorts scans in ascending chronological order regardless of input order', () => {
    const scan1 = createMockScan('example.com', [createMockTech('react', 'React')], 1000);
    const scan2 = createMockScan('example.com', [createMockTech('react', 'React')], 2000);
    const scan3 = createMockScan('example.com', [createMockTech('react', 'React')], 3000);

    // Provide in unordered sequence
    const timeline = buildStackTimelineForDomain([scan3, scan1, scan2], 'example.com');

    expect(timeline).not.toBeNull();
    expect(timeline?.totalScans).toBe(3);
    expect(timeline?.snapshots[0].timestamp).toBe(1000);
    expect(timeline?.snapshots[0].isBaseline).toBe(true);
    expect(timeline?.snapshots[1].timestamp).toBe(2000);
    expect(timeline?.snapshots[2].timestamp).toBe(3000);
  });

  // =========================================================================
  // 2. Domain Grouping
  // =========================================================================
  it('2. getAvailableTimelineDomains groups scans by normalized domain and counts accurately', () => {
    const s1 = createMockScan('site-a.com', [createMockTech('react', 'React')], 1000);
    const s2 = createMockScan('site-a.com', [createMockTech('react', 'React')], 2000);
    const s3 = createMockScan('site-b.com', [createMockTech('vue', 'Vue')], 1500);

    const domains = getAvailableTimelineDomains([s1, s2, s3]);
    expect(domains.length).toBe(2);

    // Multi-scan domains sorted first
    expect(domains[0].domain).toBe('site-a.com');
    expect(domains[0].scanCount).toBe(2);
    expect(domains[0].firstTimestamp).toBe(1000);
    expect(domains[0].latestTimestamp).toBe(2000);

    expect(domains[1].domain).toBe('site-b.com');
    expect(domains[1].scanCount).toBe(1);
  });

  // =========================================================================
  // 3. Technology Presence Changes (Added and No Longer Detected)
  // =========================================================================
  it('3. computeTimelineTransition identifies newly added and no longer detected technologies', () => {
    const scanA = createMockScan('mysite.org', [
      createMockTech('react', 'React'),
      createMockTech('tailwind', 'Tailwind CSS'),
    ]);
    const scanB = createMockScan('mysite.org', [
      createMockTech('react', 'React'),
      createMockTech('nextjs', 'Next.js'), // added
      // tailwind no longer detected
    ]);

    const delta = computeTimelineTransition(scanA, scanB);

    expect(delta.added.length).toBe(1);
    expect(delta.added[0].id).toBe('nextjs');

    expect(delta.noLongerDetected.length).toBe(1);
    expect(delta.noLongerDetected[0].id).toBe('tailwind');

    expect(delta.persistedCount).toBe(1); // react
    expect(delta.isIdenticalToPrevious).toBe(false);
  });

  // =========================================================================
  // 4. Version Differences between Scans
  // =========================================================================
  it('4. computeTimelineTransition detects version changes strictly when both scans expose versions', () => {
    const scanA = createMockScan('mysite.org', [
      createMockTech('nextjs', 'Next.js', 'framework', '14.1.0'),
    ]);
    const scanB = createMockScan('mysite.org', [
      createMockTech('nextjs', 'Next.js', 'framework', '14.2.3'),
    ]);

    const delta = computeTimelineTransition(scanA, scanB);

    expect(delta.versionChanges.length).toBe(1);
    expect(delta.versionChanges[0].id).toBe('nextjs');
    expect(delta.versionChanges[0].previousVersion).toBe('14.1.0');
    expect(delta.versionChanges[0].currentVersion).toBe('14.2.3');
  });

  // =========================================================================
  // 5. Missing Versions are NEVER Drift
  // =========================================================================
  it('5. Undetected version on one or both sides does not trigger version drift', () => {
    const scanA = createMockScan('mysite.org', [
      createMockTech('react', 'React', 'library', '18.2.0'),
      createMockTech('vue', 'Vue', 'library', undefined),
    ]);
    const scanB = createMockScan('mysite.org', [
      createMockTech('react', 'React', 'library', undefined), // missing on right
      createMockTech('vue', 'Vue', 'library', undefined), // missing on both
    ]);

    const delta = computeTimelineTransition(scanA, scanB);

    expect(delta.versionChanges.length).toBe(0);
    expect(delta.added.length).toBe(0);
    expect(delta.noLongerDetected.length).toBe(0);
    expect(delta.persistedCount).toBe(2);
  });

  // =========================================================================
  // 6. Confidence Changes Without Presence Changes
  // =========================================================================
  it('6. computeTimelineTransition tracks confidence and detection type changes as secondary records', () => {
    const scanA = createMockScan('mysite.org', [
      createMockTech('gtm', 'Google Tag Manager', 'tag-manager', undefined, 95, 'high', 'direct'),
    ]);
    const scanB = createMockScan('mysite.org', [
      createMockTech('gtm', 'Google Tag Manager', 'tag-manager', undefined, 60, 'medium', 'inferred'),
    ]);

    const delta = computeTimelineTransition(scanA, scanB);

    // GTM remains present in both
    expect(delta.added.length).toBe(0);
    expect(delta.noLongerDetected.length).toBe(0);
    expect(delta.persistedCount).toBe(1);

    // Captured in confidenceChanges
    expect(delta.confidenceChanges.length).toBe(1);
    expect(delta.confidenceChanges[0].previousScore).toBe(95);
    expect(delta.confidenceChanges[0].currentScore).toBe(60);
    expect(delta.confidenceChanges[0].previousTier).toBe('high');
    expect(delta.confidenceChanges[0].currentTier).toBe('medium');
    expect(delta.confidenceChanges[0].previousType).toBe('direct');
    expect(delta.confidenceChanges[0].currentType).toBe('inferred');
  });

  // =========================================================================
  // 7. Single-Scan Timeline
  // =========================================================================
  it('7. buildStackTimelineForDomain handles single-scan baseline gracefully', () => {
    const scan = createMockScan('single.com', [
      createMockTech('react', 'React'),
      createMockTech('tailwind', 'Tailwind CSS'),
    ]);

    const timeline = buildStackTimelineForDomain([scan], 'single.com');

    expect(timeline).not.toBeNull();
    expect(timeline?.totalScans).toBe(1);
    expect(timeline?.snapshots[0].isBaseline).toBe(true);
    expect(timeline?.snapshots[0].deltaFromPrevious).toBeUndefined();
    expect(timeline?.summary.totalUniqueTechnologiesObserved).toBe(2);
    expect(timeline?.summary.totalVersionChangesObserved).toBe(0);
    expect(timeline?.summary.netChange).toBe(0);
  });

  // =========================================================================
  // 8. Empty and Malformed History
  // =========================================================================
  it('8. Handles empty, null, and malformed scan inputs without throwing', () => {
    expect(buildStackTimelineForDomain([], 'example.com')).toBeNull();
    // @ts-expect-error testing invalid input
    expect(buildStackTimelineForDomain(null, 'example.com')).toBeNull();
    // @ts-expect-error testing malformed records
    expect(buildStackTimelineForDomain([null, undefined, {}], 'example.com')).toBeNull();

    expect(extractDomainFromScan({} as any)).toBe('unknown');
    expect(getAvailableTimelineDomains([])).toEqual([]);
  });

  // =========================================================================
  // 9. Stable and Idempotent Output
  // =========================================================================
  it('9. Output is completely deterministic and does not mutate input scans', () => {
    const scan1 = createMockScan('idempotent.com', [createMockTech('react', 'React', 'library', '18.2.0')], 1000);
    const scan2 = createMockScan('idempotent.com', [createMockTech('react', 'React', 'library', '18.3.0')], 2000);

    const snapshot1Before = JSON.stringify(scan1);
    const snapshot2Before = JSON.stringify(scan2);

    const res1 = buildStackTimelineForDomain([scan1, scan2], 'idempotent.com');
    const res2 = buildStackTimelineForDomain([scan1, scan2], 'idempotent.com');

    expect(JSON.stringify(res1)).toEqual(JSON.stringify(res2));

    // Scans were not mutated
    expect(JSON.stringify(scan1)).toBe(snapshot1Before);
    expect(JSON.stringify(scan2)).toBe(snapshot2Before);
  });

  // =========================================================================
  // 10. StackTimelineModal Component Rendering
  // =========================================================================
  it('10. StackTimelineModal displays chronological scan points, deltas, and inventory inspection', async () => {
    const scan1 = createMockScan('portal.com', [
      createMockTech('react', 'React', 'library', '18.2.0'),
    ], 1000);
    const scan2 = createMockScan('portal.com', [
      createMockTech('react', 'React', 'library', '18.3.1'), // version changed
      createMockTech('nextjs', 'Next.js', 'framework', '14.1.0'), // added
    ], 2000);

    const handleClose = vi.fn();
    const handleSelectScan = vi.fn();

    act(() => {
      root.render(
        <StackTimelineModal
          initialDomain="portal.com"
          allHistory={[scan1, scan2]}
          onClose={handleClose}
          onSelectScan={handleSelectScan}
        />
      );
    });

    expect(container.textContent).toContain('Stack Timeline');
    expect(container.textContent).toContain('portal.com');
    expect(container.textContent).toContain('Baseline');
    expect(container.textContent).toContain('Latest');
    expect(container.textContent).toContain('Added to detected stack');
    expect(container.textContent).toContain('Next.js');
    expect(container.textContent).toContain('Version difference');
    expect(container.textContent).toContain('18.2.0');
    expect(container.textContent).toContain('18.3.1');

    // Click on Inspect for scan 2
    const inspectButtons = Array.from(container.querySelectorAll('button')).filter((b) =>
      b.textContent?.includes('Inspect')
    );
    expect(inspectButtons.length).toBeGreaterThanOrEqual(1);

    act(() => {
      inspectButtons[inspectButtons.length - 1].click();
    });

    // Inventory drawer should now be open
    expect(container.textContent).toContain('Scan #2 Inventory');
    expect(container.textContent).toContain('2 technologies');
    expect(container.textContent).toContain('Load in Popup');

    // Test Load in Popup
    const loadBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Load in Popup')
    );
    expect(loadBtn).toBeDefined();

    act(() => {
      loadBtn?.click();
    });

    expect(handleSelectScan).toHaveBeenCalledWith(scan2);
    expect(handleClose).toHaveBeenCalled();

    cleanup();
  });

  // =========================================================================
  // 11. HistoryModal Timeline Launch Integration
  // =========================================================================
  it('11. HistoryModal renders Timeline button and opens StackTimelineModal on click', async () => {
    const scan1 = createMockScan('test-site.com', [createMockTech('react', 'React')], 1000);
    const scan2 = createMockScan('test-site.com', [createMockTech('react', 'React')], 2000);

    mockStorage.sitestack_history = [scan1, scan2];

    const handleClose = vi.fn();
    const handleSelectScan = vi.fn();

    act(() => {
      root.render(
        <HistoryModal
          onClose={handleClose}
          onSelectScan={handleSelectScan}
        />
      );
    });

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    // Toolbar Timeline button
    const timelineBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.getAttribute('aria-label') === 'View Stack Timeline'
    );
    expect(timelineBtn).toBeDefined();

    act(() => {
      timelineBtn?.click();
    });

    // StackTimelineModal should now be open
    expect(container.textContent).toContain('Stack Timeline');
    expect(container.textContent).toContain('test-site.com');

    cleanup();
  });

  // =========================================================================
  // 12. Deterministic Tie-Breaking on Identical Timestamps
  // =========================================================================
  it('12. buildStackTimelineForDomain stably tie-breaks scans with identical timestamps', () => {
    const scanZ = createMockScan('tiebreak.com', [createMockTech('vue', 'Vue')], 5000, 'scan_z');
    const scanA = createMockScan('tiebreak.com', [createMockTech('react', 'React')], 5000, 'scan_a');

    const timeline = buildStackTimelineForDomain([scanZ, scanA], 'tiebreak.com');

    expect(timeline).not.toBeNull();
    expect(timeline?.snapshots.length).toBe(2);
    // scan_a tie-breaks before scan_z
    expect(timeline?.snapshots[0].scan.id).toBe('scan_a');
    expect(timeline?.snapshots[1].scan.id).toBe('scan_z');
  });
});
