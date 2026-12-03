/**
 * SiteStack Architecture Intelligence - Canvas Theme Hydration
 * Location: src/canvas/theme-hydration.ts
 *
 * Synchronous Zero-Flash Theme Initialization.
 * Runs in external module context before React DOM hydration.
 * Strictly adheres to Manifest V3 CSP (no inline scripts).
 */

export function hydrateCanvasTheme(): void {
  try {
    const savedTheme = localStorage.getItem('sitestack_canvas_theme');
    const prefersLight =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-color-scheme: light)').matches;

    if (savedTheme === 'light' || (!savedTheme && prefersLight)) {
      document.documentElement.classList.remove('dark');
      document.documentElement.classList.add('light');
    } else {
      document.documentElement.classList.add('dark');
      document.documentElement.classList.remove('light');
    }
  } catch {
    // Graceful fallback for restricted storage environments
  }
}

// Execute immediately upon module load
hydrateCanvasTheme();
