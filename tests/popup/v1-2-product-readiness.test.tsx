import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { App } from '../../src/popup/App';
import { MetricsBanner } from '../../src/popup/components/MetricsBanner';
import { TechCard } from '../../src/popup/components/TechCard';
import { HistoryModal } from '../../src/popup/components/HistoryModal';
import { useScanner } from '../../src/popup/hooks/useScanner';
import { formatRoutePath } from '../../src/popup/utils/formatters';
import {
  saveScanToStorage,
  getScanHistory,
  STORAGE_KEY_HISTORY,
} from '../../src/extension/storage/history';
import { DetectedTechnology, ScanResult } from '../../src/engine/types';

function makeTech(overrides: Partial<DetectedTechnology> = {}): DetectedTechnology {
  return {
    id: 'nextjs',
    name: 'Next.js',
    category: 'framework',
    confidenceScore: 100,
    confidenceTier: 'high',
    detectionType: 'direct',
    isInferred: false,
    evidence: [
      { type: 'global', source: 'window.__next_f', weight: 60 },
      { type: 'dom', source: 'div#__next', weight: 40 },
    ],
    website: 'https://nextjs.org',
    icon: '/tech-icons/frameworks/nextjs.svg',
    description: 'React Framework',
    ...overrides,
  };
}

function makeScan(
  url: string,
  domain: string,
  technologies: DetectedTechnology[],
  timestamp: number
): ScanResult {
  return {
    id: `${domain}_${timestamp}`,
    url,
    domain,
    timestamp,
    scanDurationMs: 1.5,
    technologies,
    stats: {
      total: technologies.length,
      high: technologies.filter((t) => t.confidenceTier === 'high').length,
      medium: technologies.filter((t) => t.confidenceTier === 'medium').length,
      low: technologies.filter((t) => t.confidenceTier === 'low').length,
    },
  };
}

describe('SiteStack v1.2 — Product Readiness, SPA Navigation & Discoverability QA', () => {
  let container: HTMLDivElement;
  let root: Root;
  let mockLocalStorage: Record<string, unknown>;
  let tabUpdatedListeners: Array<(tabId: number, changeInfo: { status?: string; url?: string }) => void>;
  let tabActivatedListeners: Array<(info: { tabId: number }) => void>;
  let mockTabsQuery: ReturnType<typeof vi.fn>;
  let mockSendMessage: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    mockLocalStorage = {};
    tabUpdatedListeners = [];
    tabActivatedListeners = [];
    mockTabsQuery = vi.fn().mockResolvedValue([{ id: 101, url: 'https://app.example.com/' }]);
    mockSendMessage = vi.fn((msg, cb) => {
      if (msg.type === 'MSG_GET_TAB_STATUS') {
        cb({ type: 'MSG_TAB_STATUS', isScanned: false, url: msg.url });
      }
    });

    globalThis.chrome = {
      runtime: {
        sendMessage: mockSendMessage,
        lastError: undefined,
        getURL: vi.fn((p: string) => `chrome-extension://sitestack/${p}`),
      },
      tabs: {
        query: mockTabsQuery,
        onUpdated: {
          addListener: vi.fn((fn) => tabUpdatedListeners.push(fn)),
          removeListener: vi.fn((fn) => {
            tabUpdatedListeners = tabUpdatedListeners.filter((l) => l !== fn);
          }),
        },
        onActivated: {
          addListener: vi.fn((fn) => tabActivatedListeners.push(fn)),
          removeListener: vi.fn((fn) => {
            tabActivatedListeners = tabActivatedListeners.filter((l) => l !== fn);
          }),
        },
        create: vi.fn(async () => ({ id: 102 })),
      },
      storage: {
        local: {
          get: vi.fn(async (keys?: unknown) => {
            if (typeof keys === 'string') return { [keys]: mockLocalStorage[keys] };
            return { ...mockLocalStorage };
          }),
          set: vi.fn(async (items: Record<string, unknown>) => {
            Object.assign(mockLocalStorage, items);
          }),
          remove: vi.fn(async (key: string) => {
            delete mockLocalStorage[key];
          }),
        },
      },
    } as unknown as typeof chrome;
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    vi.restoreAllMocks();
  });

  it('1. SPA history deduplication preserves distinct routes within 60s while deduplicating same-route rescans', async () => {
    const t0 = 1750000000000;
    const homeScan = makeScan('https://app.example.com/', 'app.example.com', [makeTech()], t0);
    const checkoutScan = makeScan(
      'https://app.example.com/checkout',
      'app.example.com',
      [
        makeTech(),
        makeTech({
          id: 'stripe',
          name: 'Stripe',
          category: 'payment',
          confidenceScore: 95,
        }),
      ],
      t0 + 15000 // Within 60s on a new SPA route
    );
    const checkoutQuickRescan = makeScan(
      'https://app.example.com/checkout',
      'app.example.com',
      checkoutScan.technologies,
      t0 + 20000 // Accidental quick rescan on the SAME route
    );

    await saveScanToStorage(homeScan);
    await saveScanToStorage(checkoutScan);
    await saveScanToStorage(checkoutQuickRescan);

    const history = await getScanHistory();
    expect(history.length).toBe(2);
    expect(history[0].url).toBe('https://app.example.com/checkout');
    expect(history[0].timestamp).toBe(t0 + 20000);
    expect(history[1].url).toBe('https://app.example.com/');
  });

  it('2. formatRoutePath sanitizes sensitive parameters and hides root path cleanly', () => {
    expect(formatRoutePath('https://app.example.com/')).toBe('');
    expect(formatRoutePath('https://app.example.com')).toBe('');
    expect(formatRoutePath('https://app.example.com/pricing#plans')).toBe('/pricing');
    expect(
      formatRoutePath('https://app.example.com/checkout?token=secret123&ver=2.1.0')
    ).toBe('/checkout?ver=2.1.0');
  });

  it('3. useScanner updates route state and invalidates stale results on live SPA navigation without auto-scanning', async () => {
    const initialScan = makeScan('https://app.example.com/', 'app.example.com', [makeTech()], Date.now());
    mockSendMessage.mockImplementation((msg, cb) => {
      if (msg.type === 'MSG_GET_TAB_STATUS') {
        if (msg.url === 'https://app.example.com/') {
          cb({ type: 'MSG_TAB_STATUS', isScanned: true, result: initialScan, url: msg.url });
        } else {
          cb({ type: 'MSG_TAB_STATUS', isScanned: false, url: msg.url });
        }
      }
    });

    let hookState: ReturnType<typeof useScanner> | undefined;
    const Harness = () => {
      hookState = useScanner();
      return <div>{hookState.activeUrl}</div>;
    };

    await act(async () => {
      root.render(<Harness />);
    });

    expect(hookState?.isScanned).toBe(true);
    expect(hookState?.result?.url).toBe('https://app.example.com/');

    // Simulate soft SPA route navigation (pushState -> tabs.onUpdated with changeInfo.url)
    mockTabsQuery.mockResolvedValue([{ id: 101, url: 'https://app.example.com/checkout' }]);
    await act(async () => {
      tabUpdatedListeners.forEach((fn) =>
        fn(101, { url: 'https://app.example.com/checkout' })
      );
    });

    expect(hookState?.activeUrl).toBe('https://app.example.com/checkout');
    expect(hookState?.isScanned).toBe(false);
    expect(hookState?.result).toBeNull();

    // Ensure navigation never triggered MSG_START_SCAN automatically
    const autoScanCalls = mockSendMessage.mock.calls.filter((c) => c[0]?.type === 'MSG_START_SCAN');
    expect(autoScanCalls.length).toBe(0);
  });

  it('4. App displays sanitized SPA route path, resets vanished category filters on rescan, and exposes EmptyState Rescan', async () => {
    const scanWithAnalytics = makeScan(
      'https://app.example.com/pricing',
      'app.example.com',
      [
        makeTech(),
        makeTech({ id: 'gtm', name: 'Google Tag Manager', category: 'analytics' }),
      ],
      Date.now()
    );
    const emptyScanAfterRescan = makeScan(
      'https://app.example.com/pricing',
      'app.example.com',
      [],
      Date.now() + 1000
    );

    mockTabsQuery.mockResolvedValue([{ id: 101, url: 'https://app.example.com/pricing' }]);
    mockSendMessage.mockImplementation((msg, cb) => {
      if (msg.type === 'MSG_GET_TAB_STATUS') {
        cb({ type: 'MSG_TAB_STATUS', isScanned: true, result: scanWithAnalytics, url: msg.url });
      } else if (msg.type === 'MSG_START_SCAN') {
        cb({ type: 'MSG_SCAN_SUCCESS', result: emptyScanAfterRescan });
      }
    });

    await act(async () => {
      root.render(<App />);
    });

    // Header shows domain + non-root SPA route path
    expect(container.textContent).toContain('app.example.com');
    expect(container.textContent).toContain('/pricing');

    // Select Analytics category filter
    const analyticsTab = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Analytics (1)')
    );
    expect(analyticsTab).toBeDefined();
    await act(async () => {
      analyticsTab?.click();
    });
    expect(container.textContent).toContain('Google Tag Manager');
    expect(container.textContent).not.toContain('Next.js');

    // Trigger rescan returning 0 detections -> renders empty-tech state with inline Rescan CTA
    const rescanBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Rescan')
    );
    await act(async () => {
      rescanBtn?.click();
    });

    expect(container.textContent).toContain('No Supported Technologies Detected');
    expect(container.textContent).not.toContain('No Matching Technologies');
  });

  it('5. MetricsBanner surfaces Low confidence pill and TechCard provides keyboard-accessible signal cues', () => {
    act(() => {
      root.render(
        <MetricsBanner
          stats={{ total: 3, high: 1, medium: 1, low: 1 }}
          inferredCount={1}
        />
      );
    });

    expect(container.textContent).toContain('1 High');
    expect(container.textContent).toContain('1 Med');
    expect(container.textContent).toContain('1 Low');
    expect(container.textContent).toContain('1 Inferred');

    const cloudflareLow = makeTech({
      id: 'cloudflare',
      name: 'Cloudflare',
      category: 'infrastructure',
      confidenceScore: 45,
      confidenceTier: 'low',
      confidenceReason:
        'Low confidence (Direct): Observed Cloudflare Web Analytics beacon script, not confirmed hosting.',
      evidence: [
        { type: 'resource', source: 'https://static.cloudflareinsights.com/beacon.min.js', weight: 45 },
      ],
    });

    act(() => {
      root.render(<TechCard technology={cloudflareLow} />);
    });

    const toggleEl = container.querySelector('[role="button"]') as HTMLElement;
    expect(toggleEl).toBeTruthy();
    expect(toggleEl.getAttribute('aria-expanded')).toBe('false');
    expect(container.textContent).toContain('View Evidence (1)');

    act(() => {
      toggleEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });

    expect(toggleEl.getAttribute('aria-expanded')).toBe('true');
    expect(container.textContent).toContain('Hide dossier');
    expect(container.textContent).toContain('not confirmed hosting');
  });

  it('6. HistoryModal distinguishes multi-route SPA scans on the same domain cleanly', async () => {
    const t0 = 1750000000000;
    mockLocalStorage[STORAGE_KEY_HISTORY] = [
      makeScan('https://app.example.com/checkout', 'app.example.com', [makeTech()], t0 + 10000),
      makeScan('https://app.example.com/', 'app.example.com', [makeTech()], t0),
    ];

    await act(async () => {
      root.render(
        <HistoryModal
          onClose={vi.fn()}
          onSelectScan={vi.fn()}
        />
      );
    });

    expect(container.textContent).toContain('app.example.com');
    expect(container.textContent).toContain('/checkout');
  });

  it('7. Popup header and footer display v1.2 consistently', async () => {
    await act(async () => {
      root.render(<App />);
    });

    const header = container.querySelector('header');
    const footer = container.querySelector('footer');
    expect(header?.textContent).toContain('v1.2');
    expect(footer?.textContent).toContain('v1.2');
    expect(container.textContent).not.toContain('v1.1');
  });

  it('8. Clicking a compact card opens dedicated scrollable EvidenceDetailView with grouped signals and closes via Back or Escape', async () => {
    const directNext = makeTech({
      id: 'nextjs',
      name: 'Next.js',
      version: '16.4.6',
      confidenceScore: 100,
      confidenceTier: 'high',
      confidenceReason:
        'High confidence (Direct): Corroborated across 3 independent signal classes (global, dom, resource).',
      dependentTechnologies: ['React'],
      evidence: [
        { type: 'global', source: 'window.__next_f', matchedValue: 'rscStream: true', weight: 55 },
        { type: 'dom', source: 'div#__next', matchedValue: 'present', weight: 35 },
        {
          type: 'resource',
          source: 'https://example.com/_next/static/chunks/main-app.js',
          matchedValue: '/_next/static/chunks/',
          weight: 35,
        },
        {
          type: 'resource',
          source: 'https://example.com/_next/static/chunks/webpack.js',
          weight: 35,
        },
      ],
    });
    const inferredReact = makeTech({
      id: 'react',
      name: 'React',
      category: 'library',
      confidenceScore: 75,
      confidenceTier: 'medium',
      detectionType: 'inferred',
      isInferred: true,
      parentDependency: 'Next.js',
      confidenceReason:
        'Architectural dependency: Inferred with medium confidence (75 pts) because Next.js requires React.',
      evidence: [{ type: 'inferred', source: 'Architectural dependency of Next.js', weight: 75 }],
      website: 'https://react.dev',
    });

    const scan = makeScan('https://example.com/', 'example.com', [directNext, inferredReact], Date.now());
    mockTabsQuery.mockResolvedValue([{ id: 101, url: 'https://example.com/' }]);
    mockSendMessage.mockImplementation((msg, cb) => {
      if (msg.type === 'MSG_GET_TAB_STATUS') {
        cb({ type: 'MSG_TAB_STATUS', isScanned: true, result: scan, url: msg.url });
      }
    });

    await act(async () => {
      root.render(<App />);
    });

    // Cards are compact initially; dedicated dossier overlay is closed
    expect(container.querySelector('[data-testid="evidence-detail-view"]')).toBeNull();
    expect(container.textContent).toContain('View Evidence (4)');
    expect(container.textContent).toContain('Why Inferred');

    // Open Next.js dossier
    const nextCardTrigger = Array.from(container.querySelectorAll('[role="button"]')).find((el) =>
      el.textContent?.includes('Next.js')
    ) as HTMLElement;
    await act(async () => {
      nextCardTrigger.click();
    });

    const detailView = container.querySelector('[data-testid="evidence-detail-view"]') as HTMLElement;
    expect(detailView).toBeTruthy();
    expect(detailView.textContent).toContain('Next.js');
    expect(detailView.textContent).toContain('v16.4.6');
    expect(detailView.textContent).toContain('100% HIGH');
    expect(detailView.textContent).toContain('Direct Evidence');
    expect(detailView.textContent).toContain('4 signals (3 classes)');
    expect(detailView.textContent).toContain('Detection Analysis');
    expect(detailView.textContent).toContain('Runtime Globals (1)');
    expect(detailView.textContent).toContain('DOM Elements & Selectors (1)');
    expect(detailView.textContent).toContain('Network & Resources (2)');
    expect(detailView.textContent).toContain('https://example.com/_next/static/chunks/webpack.js');

    // Verify dedicated scroll container exists
    const scrollArea = container.querySelector('[data-testid="evidence-detail-scroll"]') as HTMLElement;
    expect(scrollArea.className).toContain('overflow-y-auto');

    // Close via Back button
    const backBtn = detailView.querySelector('button[aria-label="Back to results"]') as HTMLElement;
    await act(async () => {
      backBtn.click();
    });
    expect(container.querySelector('[data-testid="evidence-detail-view"]')).toBeNull();

    // Open Inferred React dossier and verify Escape closes only the dossier overlay
    const reactCardTrigger = Array.from(container.querySelectorAll('[role="button"]')).find((el) =>
      el.textContent?.includes('Why Inferred')
    ) as HTMLElement;
    await act(async () => {
      reactCardTrigger.click();
    });

    const inferredView = container.querySelector('[data-testid="evidence-detail-view"]') as HTMLElement;
    expect(inferredView).toBeTruthy();
    expect(inferredView.textContent).toContain('Inferred Technology');
    expect(inferredView.textContent).toContain('75% INFERRED');
    expect(inferredView.textContent).toContain('Inferred from Next.js');

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(container.querySelector('[data-testid="evidence-detail-view"]')).toBeNull();
  });
});
