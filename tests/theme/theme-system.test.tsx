import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import {
  applyThemeToDocument,
  EXTENSION_THEME_CACHE_KEY,
  EXTENSION_THEME_STORAGE_KEY,
  LEGACY_CANVAS_THEME_STORAGE_KEY,
  readExtensionThemePreference,
  writeExtensionThemePreference,
} from '../../src/shared/theme';
import { hydratePopupTheme } from '../../src/popup/theme-hydration';
import { ThemeToggle } from '../../src/shared/components/ThemeToggle';
import { App as PopupApp } from '../../src/popup/App';
import { App as CanvasApp } from '../../src/canvas/App';
import {
  renderLandingPage,
  renderCatalogPage,
  renderCategoriesPage,
  renderDocsPage,
  renderPrivacyPolicyPage,
  renderTechnologyDetailPage,
  renderNotFoundPage,
} from '../../packages/web/src';
import { ScanResult } from '../../src/engine/types';

function makeSampleScan(): ScanResult {
  return {
    id: 'example.com_1750000000000',
    url: 'https://example.com/',
    domain: 'example.com',
    timestamp: 1750000000000,
    scanDurationMs: 2.1,
    technologies: [
      {
        id: 'react',
        name: 'React',
        category: 'library',
        version: '18.3.1',
        confidenceScore: 100,
        confidenceTier: 'high',
        detectionType: 'direct',
        isInferred: false,
        evidence: [{ type: 'global', source: 'window.React.version', weight: 60 }],
        website: 'https://react.dev',
        icon: '/tech-icons/react.svg',
        description: 'JavaScript UI library',
      },
    ],
    stats: { total: 1, high: 1, medium: 0, low: 0 },
  };
}

describe('SiteStack Project-Wide Light/Dark Theme System', () => {
  let container: HTMLDivElement;
  let root: Root;
  let originalChrome: unknown;
  let originalBrowser: unknown;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    originalChrome = (globalThis as unknown as { chrome?: unknown }).chrome;
    originalBrowser = (globalThis as unknown as { browser?: unknown }).browser;
    localStorage.clear();
    document.documentElement.className = '';
    delete document.documentElement.dataset.theme;
    document.documentElement.style.colorScheme = '';
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    (globalThis as unknown as { chrome?: unknown }).chrome = originalChrome;
    (globalThis as unknown as { browser?: unknown }).browser = originalBrowser;
    vi.restoreAllMocks();
  });

  describe('1. Shared Theme Tokens & Zero-Flash Hydration', () => {
    it('applies light and dark document classes, dataset, and colorScheme consistently', () => {
      applyThemeToDocument('light');
      expect(document.documentElement.classList.contains('light')).toBe(true);
      expect(document.documentElement.classList.contains('dark')).toBe(false);
      expect(document.documentElement.dataset.theme).toBe('light');
      expect(document.documentElement.style.colorScheme).toBe('light');

      applyThemeToDocument('dark');
      expect(document.documentElement.classList.contains('dark')).toBe(true);
      expect(document.documentElement.classList.contains('light')).toBe(false);
      expect(document.documentElement.dataset.theme).toBe('dark');
      expect(document.documentElement.style.colorScheme).toBe('dark');
    });

    it('hydratePopupTheme restores cached extension theme and defaults safely', () => {
      hydratePopupTheme();
      expect(document.documentElement.classList.contains('dark')).toBe(true);

      localStorage.setItem(EXTENSION_THEME_CACHE_KEY, 'light');
      hydratePopupTheme();
      expect(document.documentElement.classList.contains('light')).toBe(true);
      expect(document.documentElement.classList.contains('dark')).toBe(false);
    });
  });

  describe('2. Sun/Moon ThemeToggle Component', () => {
    it('shows Moon in Light Mode and Sun in Dark Mode with accessible tooltips', () => {
      const onToggle = vi.fn();

      act(() => {
        root.render(<ThemeToggle theme="light" onToggle={onToggle} />);
      });
      const lightBtn = container.querySelector('[data-testid="theme-toggle-btn"]') as HTMLButtonElement;
      expect(lightBtn).toBeTruthy();
      expect(lightBtn.getAttribute('aria-label')).toBe('Switch to Dark Mode');
      expect(lightBtn.getAttribute('title')).toBe('Switch to Dark Mode');
      expect(lightBtn.getAttribute('aria-pressed')).toBe('false');
      expect(lightBtn.querySelector('svg.lucide-moon')).toBeTruthy();
      expect(lightBtn.querySelector('svg.lucide-sun')).toBeNull();

      act(() => {
        lightBtn.click();
      });
      expect(onToggle).toHaveBeenCalledTimes(1);

      act(() => {
        root.render(<ThemeToggle theme="dark" onToggle={onToggle} />);
      });
      const darkBtn = container.querySelector('[data-testid="theme-toggle-btn"]') as HTMLButtonElement;
      expect(darkBtn.getAttribute('aria-label')).toBe('Switch to Light Mode');
      expect(darkBtn.getAttribute('title')).toBe('Switch to Light Mode');
      expect(darkBtn.getAttribute('aria-pressed')).toBe('true');
      expect(darkBtn.querySelector('svg.lucide-sun')).toBeTruthy();
      expect(darkBtn.querySelector('svg.lucide-moon')).toBeNull();
    });
  });

  describe('3. Chrome Extension Persistence & Popup/Canvas Sync (chrome.storage.local)', () => {
    function createMockChrome(initialStorage: Record<string, unknown> = {}) {
      const store = { ...initialStorage };
      const listeners: Array<(changes: Record<string, { newValue?: unknown }>, area: string) => void> = [];

      const chromeMock = {
        runtime: {
          sendMessage: vi.fn((msg, cb) => {
            if (msg.type === 'MSG_GET_TAB_STATUS') {
              cb({ type: 'MSG_TAB_STATUS', isScanned: false, url: msg.url });
            }
          }),
          lastError: undefined,
          getURL: vi.fn((p: string) => `chrome-extension://sitestack-chrome/${p}`),
        },
        tabs: {
          query: vi.fn().mockResolvedValue([{ id: 1, url: 'https://example.com/' }]),
          onUpdated: { addListener: vi.fn(), removeListener: vi.fn() },
          onActivated: { addListener: vi.fn(), removeListener: vi.fn() },
          create: vi.fn(async () => ({ id: 2 })),
        },
        storage: {
          local: {
            get: vi.fn(async (keys?: string | string[] | null) => {
              if (!keys) return { ...store };
              if (typeof keys === 'string') return { [keys]: store[keys] };
              const res: Record<string, unknown> = {};
              for (const k of keys) res[k] = store[k];
              return res;
            }),
            set: vi.fn(async (items: Record<string, unknown>) => {
              const changes: Record<string, { oldValue?: unknown; newValue?: unknown }> = {};
              for (const [k, v] of Object.entries(items)) {
                changes[k] = { oldValue: store[k], newValue: v };
                store[k] = v;
              }
              listeners.forEach((fn) => fn(changes, 'local'));
            }),
            remove: vi.fn(async (keys: string | string[]) => {
              const arr = Array.isArray(keys) ? keys : [keys];
              for (const k of arr) delete store[k];
            }),
          },
          onChanged: {
            addListener: vi.fn((fn) => listeners.push(fn)),
            removeListener: vi.fn((fn) => {
              const idx = listeners.indexOf(fn);
              if (idx >= 0) listeners.splice(idx, 1);
            }),
          },
        },
      };

      return { chromeMock, store };
    }

    it('restores Chrome theme from chrome.storage.local and persists toggle across Popup and Canvas', async () => {
      const { chromeMock, store } = createMockChrome({
        [EXTENSION_THEME_STORAGE_KEY]: 'light',
      });
      (globalThis as unknown as { browser?: unknown }).browser = undefined;
      (globalThis as unknown as { chrome?: unknown }).chrome = chromeMock;

      await act(async () => {
        root.render(<PopupApp />);
      });

      // Restored Light Mode from chrome.storage.local -> shows Moon icon
      expect(document.documentElement.classList.contains('light')).toBe(true);
      const popupToggle = container.querySelector('[data-testid="theme-toggle-btn"]') as HTMLButtonElement;
      expect(popupToggle.getAttribute('aria-label')).toBe('Switch to Dark Mode');

      // Toggle Popup to Dark Mode
      await act(async () => {
        popupToggle.click();
      });
      expect(document.documentElement.classList.contains('dark')).toBe(true);
      expect(store[EXTENSION_THEME_STORAGE_KEY]).toBe('dark');
      expect(store[LEGACY_CANVAS_THEME_STORAGE_KEY]).toBe('dark');

      // Re-open Canvas -> inherits Chrome Dark Mode preference
      await act(async () => {
        root.render(<CanvasApp initialScanResult={makeSampleScan()} />);
      });
      expect(document.documentElement.classList.contains('dark')).toBe(true);

      const canvasToggle = container.querySelector('[data-testid="theme-toggle-btn"]') as HTMLButtonElement;
      expect(canvasToggle.getAttribute('aria-label')).toBe('Switch to Light Mode');

      // Toggle Canvas back to Light Mode -> updates chrome.storage.local for all Chrome pages
      await act(async () => {
        canvasToggle.click();
      });
      expect(document.documentElement.classList.contains('light')).toBe(true);
      expect(store[EXTENSION_THEME_STORAGE_KEY]).toBe('light');
    });
  });

  describe('4. Firefox Extension Persistence (browser.storage.local)', () => {
    it('uses Promise-based browser.storage.local when chrome is unavailable', async () => {
      const firefoxStore: Record<string, unknown> = {
        [EXTENSION_THEME_STORAGE_KEY]: 'light',
      };
      (globalThis as unknown as { chrome?: unknown }).chrome = undefined;
      (globalThis as unknown as { browser?: unknown }).browser = {
        runtime: {
          sendMessage: vi.fn(async (msg: { type: string }) => ({
            type: 'MSG_TAB_STATUS',
            isScanned: false,
            url: (msg as { url?: string }).url,
          })),
          getURL: vi.fn((p: string) => `moz-extension://sitestack-firefox/${p}`),
        },
        tabs: {
          query: vi.fn(async () => [{ id: 7, url: 'https://mozilla.org/' }]),
          onUpdated: { addListener: vi.fn(), removeListener: vi.fn() },
          onActivated: { addListener: vi.fn(), removeListener: vi.fn() },
          create: vi.fn(async () => ({ id: 8 })),
        },
        storage: {
          local: {
            get: vi.fn(async (keys: string[]) => {
              const res: Record<string, unknown> = {};
              for (const k of keys) res[k] = firefoxStore[k];
              return res;
            }),
            set: vi.fn(async (items: Record<string, unknown>) => {
              Object.assign(firefoxStore, items);
            }),
            remove: vi.fn(async (keys: string[]) => {
              for (const k of keys) delete firefoxStore[k];
            }),
          },
        },
      };

      await act(async () => {
        root.render(<PopupApp />);
      });
      expect(document.documentElement.classList.contains('light')).toBe(true);

      const toggleBtn = container.querySelector('[data-testid="theme-toggle-btn"]') as HTMLButtonElement;
      await act(async () => {
        toggleBtn.click();
      });
      expect(document.documentElement.classList.contains('dark')).toBe(true);
      expect(firefoxStore[EXTENSION_THEME_STORAGE_KEY]).toBe('dark');

      // Verify Canvas on Firefox reads the same Firefox preference
      await act(async () => {
        root.render(<CanvasApp initialScanResult={makeSampleScan()} />);
      });
      expect(document.documentElement.classList.contains('dark')).toBe(true);
    });
  });

  describe('5. Website Theme Hydration, Toggle & All Routes Coverage', () => {
    it('renders zero-flash hydration script and Lucide Sun/Moon toggles on every website route', () => {
      const pages = [
        renderLandingPage(),
        renderCatalogPage(),
        renderCategoriesPage(),
        renderDocsPage(),
        renderPrivacyPolicyPage(),
        renderTechnologyDetailPage('react'),
        renderNotFoundPage(),
      ];

      for (const html of pages) {
        expect(html).toContain("localStorage.getItem('sitestack_theme')");
        expect(html).toContain('id="theme-toggle"');
        expect(html).toContain('id="mobile-theme-toggle"');
        expect(html).toContain('id="theme-toggle-dark-icon"');
        expect(html).toContain('id="theme-toggle-light-icon"');
        expect(html).toContain("localStorage.setItem('sitestack_theme', nextTheme)");
      }
    });

    it('restores Website theme from localStorage and toggles cleanly on click', () => {
      localStorage.setItem('sitestack_theme', 'dark');
      const html = renderLandingPage();
      const parser = new DOMParser();
      const doc = parser.parseFromString(html, 'text/html');

      // Simulate <head> inline hydration execution on a fresh document
      const headScript = doc.head.querySelector('script:not([type="application/ld+json"])')?.textContent || '';
      const bodyScripts = Array.from(doc.body.querySelectorAll('script'));
      const layoutScript = bodyScripts[0]?.textContent || '';

      // Apply to real jsdom document for event binding verification
      document.body.innerHTML = doc.body.innerHTML;
      new Function(headScript)();
      expect(document.documentElement.classList.contains('dark')).toBe(true);

      new Function(layoutScript)();
      const desktopToggle = document.getElementById('theme-toggle') as HTMLButtonElement;
      expect(desktopToggle.getAttribute('aria-label')).toBe('Switch to Light Mode');
      expect(desktopToggle.getAttribute('title')).toBe('Switch to Light Mode');

      // Click Sun -> switches Website to Light Mode and updates localStorage
      desktopToggle.click();
      expect(document.documentElement.classList.contains('dark')).toBe(false);
      expect(document.documentElement.classList.contains('light')).toBe(true);
      expect(localStorage.getItem('sitestack_theme')).toBe('light');
      expect(desktopToggle.getAttribute('aria-label')).toBe('Switch to Dark Mode');
      expect(desktopToggle.getAttribute('title')).toBe('Switch to Dark Mode');

      document.body.innerHTML = '';
      document.body.appendChild(container);
    });
  });

  describe('6. Cross-Platform Theme Preference Independence', () => {
    it('keeps Chrome, Firefox, and Website theme preferences completely isolated', async () => {
      const chromeStore: Record<string, unknown> = { [EXTENSION_THEME_STORAGE_KEY]: 'dark' };
      const firefoxStore: Record<string, unknown> = { [EXTENSION_THEME_STORAGE_KEY]: 'light' };

      // Website sets its own preference in localStorage
      localStorage.setItem('sitestack_theme', 'dark');

      // 1. Chrome environment reads/writes chrome.storage.local only
      (globalThis as unknown as { browser?: unknown }).browser = undefined;
      (globalThis as unknown as { chrome?: unknown }).chrome = {
        storage: {
          local: {
            get: vi.fn(async (keys: string[]) => {
              const res: Record<string, unknown> = {};
              for (const k of keys) res[k] = chromeStore[k];
              return res;
            }),
            set: vi.fn(async (items: Record<string, unknown>) => Object.assign(chromeStore, items)),
          },
        },
      };

      expect(await readExtensionThemePreference()).toBe('dark');
      await writeExtensionThemePreference('light');
      expect(chromeStore[EXTENSION_THEME_STORAGE_KEY]).toBe('light');
      // Website localStorage and Firefox store remain untouched
      expect(localStorage.getItem('sitestack_theme')).toBe('dark');
      expect(firefoxStore[EXTENSION_THEME_STORAGE_KEY]).toBe('light');

      // 2. Firefox environment reads/writes browser.storage.local only
      (globalThis as unknown as { chrome?: unknown }).chrome = undefined;
      (globalThis as unknown as { browser?: unknown }).browser = {
        storage: {
          local: {
            get: vi.fn(async (keys: string[]) => {
              const res: Record<string, unknown> = {};
              for (const k of keys) res[k] = firefoxStore[k];
              return res;
            }),
            set: vi.fn(async (items: Record<string, unknown>) => Object.assign(firefoxStore, items)),
          },
        },
      };

      expect(await readExtensionThemePreference()).toBe('light');
      await writeExtensionThemePreference('dark');
      expect(firefoxStore[EXTENSION_THEME_STORAGE_KEY]).toBe('dark');
      // Chrome store remains 'light' and Website localStorage remains 'dark'
      expect(chromeStore[EXTENSION_THEME_STORAGE_KEY]).toBe('light');
      expect(localStorage.getItem('sitestack_theme')).toBe('dark');
    });
  });
});
