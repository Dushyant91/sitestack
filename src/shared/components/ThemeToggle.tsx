/**
 * Shared Sun/Moon Icon Theme Toggle Component
 *
 * - Light Mode active -> displays Moon icon -> clicking switches to Dark Mode
 * - Dark Mode active -> displays Sun icon -> clicking switches to Light Mode
 */

import React from 'react';
import { Sun, Moon } from 'lucide-react';
import { ThemeMode } from '../theme';

export interface ThemeToggleProps {
  readonly theme: ThemeMode;
  readonly onToggle: () => void;
  readonly className?: string;
  readonly size?: 'sm' | 'md';
}

export const ThemeToggle: React.FC<ThemeToggleProps> = ({
  theme,
  onToggle,
  className = '',
  size = 'sm',
}) => {
  const isLight = theme === 'light';
  const label = isLight ? 'Switch to Dark Mode' : 'Switch to Light Mode';
  const dimensions = size === 'sm' ? 'w-7 h-7' : 'w-8 h-8';
  const iconSize = size === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4';

  return (
    <button
      type="button"
      onClick={onToggle}
      data-testid="theme-toggle-btn"
      aria-label={label}
      aria-pressed={theme === 'dark'}
      title={label}
      className={`${dimensions} inline-flex items-center justify-center rounded-lg border transition-colors duration-200 cursor-pointer shrink-0 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-none ${
        isLight
          ? 'bg-zinc-100 border-zinc-200 text-zinc-700 hover:text-zinc-900 hover:bg-zinc-200/80'
          : 'bg-white/[0.04] border-white/[0.08] text-amber-300 hover:text-white hover:bg-white/[0.08]'
      } ${className}`}
    >
      {isLight ? (
        <Moon className={iconSize} aria-hidden="true" />
      ) : (
        <Sun className={iconSize} aria-hidden="true" />
      )}
    </button>
  );
};
