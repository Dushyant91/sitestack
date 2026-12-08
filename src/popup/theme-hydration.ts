/**
 * SiteStack Popup - Synchronous Zero-Flash Theme Hydration
 *
 * Runs in external module context before React DOM hydration.
 * Strictly adheres to Manifest V3 CSP (no inline scripts).
 */

import {
  EXTENSION_THEME_CACHE_KEY,
  applyThemeToDocument,
  getExtensionDefaultTheme,
  readExtensionThemeCache,
} from '../shared/theme';

export function hydratePopupTheme(): void {
  try {
    const cached = readExtensionThemeCache(EXTENSION_THEME_CACHE_KEY);
    const initialTheme = cached ?? getExtensionDefaultTheme();
    applyThemeToDocument(initialTheme);
  } catch {
    // Graceful fallback for restricted storage environments
  }
}

hydratePopupTheme();
