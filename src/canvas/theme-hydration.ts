/**
 * SiteStack Architecture Intelligence - Canvas Theme Hydration
 * Location: src/canvas/theme-hydration.ts
 *
 * Synchronous Zero-Flash Theme Initialization.
 * Runs in external module context before React DOM hydration.
 * Strictly adheres to Manifest V3 CSP (no inline scripts).
 */

import {
  EXTENSION_THEME_CACHE_KEY,
  LEGACY_CANVAS_THEME_STORAGE_KEY,
  applyThemeToDocument,
  getExtensionDefaultTheme,
  readExtensionThemeCache,
} from '../shared/theme';

export function hydrateCanvasTheme(): void {
  try {
    const savedTheme =
      readExtensionThemeCache(LEGACY_CANVAS_THEME_STORAGE_KEY) ??
      readExtensionThemeCache(EXTENSION_THEME_CACHE_KEY);
    const initialTheme = savedTheme ?? getExtensionDefaultTheme();
    applyThemeToDocument(initialTheme);
  } catch {
    // Graceful fallback for restricted storage environments
  }
}

// Execute immediately upon module load
hydrateCanvasTheme();
