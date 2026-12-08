/**
 * SiteStack Shared Theme Utilities
 *
 * Manages DOM theme class application and platform-isolated extension storage
 * (chrome.storage.local on Chrome, browser.storage.local on Firefox via browser-api).
 * Never shares stored preferences with the SiteStack website's localStorage.
 */

import { getExtensionApi, storageLocalGet, storageLocalSet } from './browser-api';

export type ThemeMode = 'dark' | 'light';

/** Canonical extension storage key shared across popup, canvas, and extension pages. */
export const EXTENSION_THEME_STORAGE_KEY = 'sitestack_theme';

/** Legacy canvas storage key maintained for backward compatibility. */
export const LEGACY_CANVAS_THEME_STORAGE_KEY = 'sitestack_canvas_theme';

/** Extension-origin fast-paint cache key (isolated from website's localStorage key). */
export const EXTENSION_THEME_CACHE_KEY = 'sitestack_ext_theme_cache';

export function isValidThemeMode(value: unknown): value is ThemeMode {
  return value === 'dark' || value === 'light';
}

/**
 * Resolves default theme for extension contexts from system color-scheme preference.
 * Defaults to 'dark' when system preference is dark or unavailable.
 */
export function getExtensionDefaultTheme(): ThemeMode {
  try {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-color-scheme: light)').matches
    ) {
      return 'light';
    }
  } catch {
    // Graceful fallback in restricted environments
  }
  return 'dark';
}

/**
 * Applies the selected theme immediately to documentElement.
 */
export function applyThemeToDocument(theme: ThemeMode): void {
  if (typeof document === 'undefined' || !document.documentElement) return;
  const root = document.documentElement;
  if (theme === 'dark') {
    root.classList.add('dark');
    root.classList.remove('light');
  } else {
    root.classList.remove('dark');
    root.classList.add('light');
  }
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
}

/**
 * Reads the fast-paint hint stored strictly within the extension's own origin.
 */
export function readExtensionThemeCache(cacheKey = EXTENSION_THEME_CACHE_KEY): ThemeMode | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const val = localStorage.getItem(cacheKey);
    return isValidThemeMode(val) ? val : null;
  } catch {
    return null;
  }
}

/**
 * Updates the fast-paint hint stored within the extension's own origin.
 */
export function writeExtensionThemeCache(
  theme: ThemeMode,
  cacheKey = EXTENSION_THEME_CACHE_KEY
): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(cacheKey, theme);
  } catch {
    // Graceful fallback for restricted storage environments
  }
}

/**
 * Reads the authoritative extension theme preference from chrome.storage.local (Chrome)
 * or browser.storage.local (Firefox).
 */
export async function readExtensionThemePreference(): Promise<ThemeMode | null> {
  const api = getExtensionApi();
  if (!api?.storage?.local) return null;

  try {
    const res = await storageLocalGet([
      EXTENSION_THEME_STORAGE_KEY,
      LEGACY_CANVAS_THEME_STORAGE_KEY,
    ]);
    if (isValidThemeMode(res?.[EXTENSION_THEME_STORAGE_KEY])) {
      return res[EXTENSION_THEME_STORAGE_KEY];
    }
    if (isValidThemeMode(res?.[LEGACY_CANVAS_THEME_STORAGE_KEY])) {
      return res[LEGACY_CANVAS_THEME_STORAGE_KEY];
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

/**
 * Persists the extension theme preference in chrome.storage.local (Chrome)
 * or browser.storage.local (Firefox).
 */
export async function writeExtensionThemePreference(theme: ThemeMode): Promise<void> {
  const api = getExtensionApi();
  if (!api?.storage?.local) return;

  try {
    await storageLocalSet({
      [EXTENSION_THEME_STORAGE_KEY]: theme,
      [LEGACY_CANVAS_THEME_STORAGE_KEY]: theme,
    });
  } catch {
    // Ignore storage write errors
  }
}
