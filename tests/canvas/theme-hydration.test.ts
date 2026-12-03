import { describe, it, expect, beforeEach, vi } from 'vitest';
import { hydrateCanvasTheme } from '../../src/canvas/theme-hydration';

describe('Canvas Theme Hydration — Manifest V3 CSP Compliance', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.className = '';
  });

  it('hydrates dark theme by default when no preference is saved', () => {
    hydrateCanvasTheme();
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.classList.contains('light')).toBe(false);
  });

  it('hydrates light theme when sitestack_canvas_theme is set to light in localStorage', () => {
    localStorage.setItem('sitestack_canvas_theme', 'light');
    hydrateCanvasTheme();
    expect(document.documentElement.classList.contains('light')).toBe(true);
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('hydrates dark theme when sitestack_canvas_theme is set to dark in localStorage', () => {
    localStorage.setItem('sitestack_canvas_theme', 'dark');
    hydrateCanvasTheme();
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.classList.contains('light')).toBe(false);
  });

  it('respects prefers-color-scheme: light when no saved theme exists', () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('light'),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    hydrateCanvasTheme();
    expect(document.documentElement.classList.contains('light')).toBe(true);

    window.matchMedia = originalMatchMedia;
  });

  it('safely handles localStorage exceptions without throwing', () => {
    const originalGetItem = localStorage.getItem;
    localStorage.getItem = vi.fn(() => {
      throw new Error('SecurityError: Access is denied');
    });

    expect(() => hydrateCanvasTheme()).not.toThrow();

    localStorage.getItem = originalGetItem;
  });
});
