/**
 * React hook for managing SiteStack extension theme across Popup & Canvas.
 * Uses chrome.storage.local on Chrome and browser.storage.local on Firefox.
 */

import { useState, useEffect, useCallback } from 'react';
import { getExtensionApi } from './browser-api';
import {
  ThemeMode,
  EXTENSION_THEME_STORAGE_KEY,
  LEGACY_CANVAS_THEME_STORAGE_KEY,
  EXTENSION_THEME_CACHE_KEY,
  isValidThemeMode,
  getExtensionDefaultTheme,
  applyThemeToDocument,
  readExtensionThemeCache,
  writeExtensionThemeCache,
  readExtensionThemePreference,
  writeExtensionThemePreference,
} from './theme';

export interface UseExtensionThemeOptions {
  readonly cacheKey?: string;
}

export function useExtensionTheme(options?: UseExtensionThemeOptions) {
  const cacheKey = options?.cacheKey ?? EXTENSION_THEME_CACHE_KEY;

  const [theme, setTheme] = useState<ThemeMode>(() => {
    const cached = readExtensionThemeCache(cacheKey);
    if (cached) return cached;
    return getExtensionDefaultTheme();
  });

  // Apply theme to documentElement whenever theme state changes
  useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  // Hydrate from authoritative extension storage (chrome.storage.local / browser.storage.local)
  // and listen for cross-page storage changes (e.g. toggling in Popup updates open Canvas tab).
  useEffect(() => {
    let mounted = true;
    const api = getExtensionApi();

    if (api?.storage?.local) {
      readExtensionThemePreference()
        .then((stored) => {
          if (!mounted) return;
          if (stored) {
            setTheme(stored);
            writeExtensionThemeCache(stored, cacheKey);
            if (cacheKey !== LEGACY_CANVAS_THEME_STORAGE_KEY) {
              writeExtensionThemeCache(stored, LEGACY_CANVAS_THEME_STORAGE_KEY);
            }
          }
        })
        .catch(() => {});
    }

    const storageOnChanged = api?.storage?.onChanged;
    const handleStorageChange = (
      changes: Record<string, { newValue?: unknown }>,
      areaName: string
    ) => {
      if (areaName !== 'local') return;
      const nextVal =
        changes?.[EXTENSION_THEME_STORAGE_KEY]?.newValue ??
        changes?.[LEGACY_CANVAS_THEME_STORAGE_KEY]?.newValue;
      if (isValidThemeMode(nextVal)) {
        setTheme(nextVal);
        writeExtensionThemeCache(nextVal, cacheKey);
        if (cacheKey !== LEGACY_CANVAS_THEME_STORAGE_KEY) {
          writeExtensionThemeCache(nextVal, LEGACY_CANVAS_THEME_STORAGE_KEY);
        }
      }
    };

    if (storageOnChanged && typeof storageOnChanged.addListener === 'function') {
      storageOnChanged.addListener(handleStorageChange as never);
    }

    return () => {
      mounted = false;
      if (storageOnChanged && typeof storageOnChanged.removeListener === 'function') {
        storageOnChanged.removeListener(handleStorageChange as never);
      }
    };
  }, [cacheKey]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: ThemeMode = prev === 'dark' ? 'light' : 'dark';
      applyThemeToDocument(next);
      writeExtensionThemeCache(next, cacheKey);
      if (cacheKey !== LEGACY_CANVAS_THEME_STORAGE_KEY) {
        writeExtensionThemeCache(next, LEGACY_CANVAS_THEME_STORAGE_KEY);
      }
      void writeExtensionThemePreference(next);
      return next;
    });
  }, [cacheKey]);

  return {
    theme,
    setTheme,
    toggleTheme,
    isLight: theme === 'light',
    isDark: theme === 'dark',
  };
}
