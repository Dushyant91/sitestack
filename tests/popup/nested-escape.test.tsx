import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import {
  useEscapeKey,
  clearEscapeStackForTesting,
  getEscapeStackDepth,
} from '../../src/popup/hooks/useEscapeKey';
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
  runtime: {
    getURL: vi.fn((path: string) => `chrome-extension://sitestack-mock/${path}`),
  },
  tabs: {
    create: vi.fn(async () => ({ id: 1 })),
  },
};

describe('SiteStack — Nested Escape-Key Overlay Stack Suite', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    clearEscapeStackForTesting();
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
    clearEscapeStackForTesting();
  };

  const createMockTech = (
    id: string,
    name: string,
    category: any = 'library',
    version?: string
  ): DetectedTechnology => ({
    id,
    name,
    category,
    version,
    confidenceScore: 100,
    confidenceTier: 'high',
    detectionType: 'direct',
    isInferred: false,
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
      high: technologies.length,
      medium: 0,
      low: 0,
    },
    scanDurationMs: 4,
  });

  const dispatchEscape = () => {
    const event = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(event);
    return event;
  };

  // =========================================================================
  // 1. Core useEscapeKey Stack Semantics
  // =========================================================================
  it('1. Topmost overlay receives Escape, calls preventDefault, and blocks parent handlers', () => {
    const bottomHandler = vi.fn();
    const middleHandler = vi.fn();
    const topHandler = vi.fn();

    const TestComponent = () => {
      useEscapeKey(bottomHandler);
      useEscapeKey(middleHandler);
      useEscapeKey(topHandler);
      return <div>Stacked Overlays</div>;
    };

    act(() => {
      root.render(<TestComponent />);
    });

    expect(getEscapeStackDepth()).toBe(3);

    // First Escape press
    const event1 = dispatchEscape();

    expect(event1.defaultPrevented).toBe(true);
    expect(topHandler).toHaveBeenCalledTimes(1);
    expect(middleHandler).not.toHaveBeenCalled();
    expect(bottomHandler).not.toHaveBeenCalled();

    cleanup();
  });

  // =========================================================================
  // 2. Scenario 1: Timeline open -> Escape closes Timeline, NOT History
  // =========================================================================
  it('2. Scenario 1: Escape closes Timeline, leaving History open; second Escape closes History', async () => {
    const scan1 = createMockScan('example.com', [createMockTech('react', 'React')], 1000);
    const scan2 = createMockScan('example.com', [createMockTech('react', 'React')], 2000);
    mockStorage.sitestack_history = [scan1, scan2];

    const handleCloseHistory = vi.fn();
    const handleSelectScan = vi.fn();

    act(() => {
      root.render(
        <HistoryModal
          onClose={handleCloseHistory}
          onSelectScan={handleSelectScan}
        />
      );
    });

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    // 1. Open Timeline from History
    const timelineBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.getAttribute('aria-label') === 'View Stack Timeline'
    );
    expect(timelineBtn).toBeDefined();

    act(() => {
      timelineBtn?.click();
    });

    // Timeline modal is now open
    expect(container.textContent).toContain('Stack Timeline');

    // 2. Press Escape once
    act(() => {
      dispatchEscape();
    });

    // Timeline must be closed!
    expect(container.textContent).not.toContain('Stack Timeline');
    // History must STILL be open!
    expect(container.textContent).toContain('Scan History');
    expect(handleCloseHistory).not.toHaveBeenCalled();

    // 3. Press Escape a second time
    act(() => {
      dispatchEscape();
    });

    // Now History close handler is called
    expect(handleCloseHistory).toHaveBeenCalledTimes(1);

    cleanup();
  });

  // =========================================================================
  // 3. Scenario 2: Timeline with Inventory Drawer Open
  // =========================================================================
  it('3. Scenario 2: First Escape closes ONLY inventory drawer; second Escape closes Timeline; third closes History', async () => {
    const scan1 = createMockScan('mysite.org', [createMockTech('react', 'React')], 1000);
    const scan2 = createMockScan('mysite.org', [createMockTech('react', 'React'), createMockTech('nextjs', 'Next.js')], 2000);
    mockStorage.sitestack_history = [scan1, scan2];

    const handleCloseHistory = vi.fn();
    const handleSelectScan = vi.fn();

    act(() => {
      root.render(
        <HistoryModal
          onClose={handleCloseHistory}
          onSelectScan={handleSelectScan}
        />
      );
    });

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    // Open Timeline
    const timelineBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.getAttribute('aria-label') === 'View Stack Timeline'
    );
    act(() => {
      timelineBtn?.click();
    });
    expect(container.textContent).toContain('Stack Timeline');

    // Open Inventory Drawer for Scan #2
    const inspectButtons = Array.from(container.querySelectorAll('button')).filter((b) =>
      b.textContent?.includes('Inspect')
    );
    expect(inspectButtons.length).toBeGreaterThanOrEqual(1);

    act(() => {
      inspectButtons[inspectButtons.length - 1].click();
    });

    // Verify Inventory Drawer is open
    expect(container.textContent).toContain('Scan #2 Inventory');

    // Press Escape #1 -> MUST CLOSE ONLY INVENTORY DRAWER
    act(() => {
      dispatchEscape();
    });

    expect(container.textContent).not.toContain('Scan #2 Inventory');
    expect(container.textContent).toContain('Stack Timeline');
    expect(container.textContent).toContain('Scan History');
    expect(handleCloseHistory).not.toHaveBeenCalled();

    // Press Escape #2 -> MUST CLOSE TIMELINE
    act(() => {
      dispatchEscape();
    });

    expect(container.textContent).not.toContain('Stack Timeline');
    expect(container.textContent).toContain('Scan History');
    expect(handleCloseHistory).not.toHaveBeenCalled();

    // Press Escape #3 -> MUST CLOSE HISTORY
    act(() => {
      dispatchEscape();
    });

    expect(handleCloseHistory).toHaveBeenCalledTimes(1);

    cleanup();
  });

  // =========================================================================
  // 4. Scenario 3: Timeline with Comparison Open
  // =========================================================================
  it('4. Scenario 3: First Escape closes ONLY Comparison; second Escape closes Timeline; third closes History', async () => {
    const scan1 = createMockScan('portal.com', [createMockTech('react', 'React')], 1000);
    const scan2 = createMockScan('portal.com', [createMockTech('react', 'React'), createMockTech('vue', 'Vue')], 2000);
    mockStorage.sitestack_history = [scan1, scan2];

    const handleCloseHistory = vi.fn();
    const handleSelectScan = vi.fn();

    act(() => {
      root.render(
        <HistoryModal
          onClose={handleCloseHistory}
          onSelectScan={handleSelectScan}
        />
      );
    });

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    // Open Timeline
    const timelineBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.getAttribute('aria-label') === 'View Stack Timeline'
    );
    act(() => {
      timelineBtn?.click();
    });
    expect(container.textContent).toContain('Stack Timeline');

    // Open Comparison from Timeline step
    const compareBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.getAttribute('aria-label')?.includes('Compare Scan #2 with previous')
    );
    expect(compareBtn).toBeDefined();

    act(() => {
      compareBtn?.click();
    });

    // Stack Comparison Modal is now open on top of Timeline
    expect(container.textContent).toContain('Stack Comparison');

    // Press Escape #1 -> MUST CLOSE ONLY COMPARISON
    act(() => {
      dispatchEscape();
    });

    expect(container.textContent).not.toContain('Stack Comparison');
    expect(container.textContent).toContain('Stack Timeline');
    expect(container.textContent).toContain('Scan History');
    expect(handleCloseHistory).not.toHaveBeenCalled();

    // Press Escape #2 -> MUST CLOSE TIMELINE
    act(() => {
      dispatchEscape();
    });

    expect(container.textContent).not.toContain('Stack Timeline');
    expect(container.textContent).toContain('Scan History');
    expect(handleCloseHistory).not.toHaveBeenCalled();

    // Press Escape #3 -> MUST CLOSE HISTORY
    act(() => {
      dispatchEscape();
    });

    expect(handleCloseHistory).toHaveBeenCalledTimes(1);

    cleanup();
  });

  // =========================================================================
  // 5. Invariant: One Escape keypress triggers strictly one layer
  // =========================================================================
  it('5. Invariant: A single Escape press never closes multiple nested layers simultaneously', () => {
    const layer1Close = vi.fn();
    const layer2Close = vi.fn();
    const layer3Close = vi.fn();

    const NestedStack = () => {
      useEscapeKey(layer1Close);
      useEscapeKey(layer2Close);
      useEscapeKey(layer3Close);
      return <div>Nested Layers</div>;
    };

    act(() => {
      root.render(<NestedStack />);
    });

    act(() => {
      dispatchEscape();
    });

    expect(layer3Close).toHaveBeenCalledTimes(1);
    expect(layer2Close).not.toHaveBeenCalled();
    expect(layer1Close).not.toHaveBeenCalled();

    cleanup();
  });
});
