import React from 'react';

interface CategoryNavProps {
  activeCategory: string;
  onSelectCategory: (category: string) => void;
  categoryCounts: Record<string, number>;
  totalCount: number;
}

const CATEGORY_LABELS: Record<string, string> = {
  cms: 'CMS',
  framework: 'Frameworks',
  library: 'Libraries',
  analytics: 'Analytics',
  marketing: 'Marketing',
  ecommerce: 'Ecommerce',
  payment: 'Payments',
  infrastructure: 'Cloud & Hosting',
};

export const CategoryNav: React.FC<CategoryNavProps> = ({
  activeCategory,
  onSelectCategory,
  categoryCounts,
  totalCount,
}) => {
  // Get list of categories that have at least 1 detection
  const populatedCategories = Object.keys(categoryCounts).filter(
    (cat) => categoryCounts[cat] > 0
  );

  return (
    <div className="px-3 py-1.5 flex items-center gap-1.5 overflow-x-auto text-[11px] scrollbar-none border-b border-[var(--ss-border)] shrink-0 select-none transition-colors duration-200">
      <button
        onClick={() => onSelectCategory('all')}
        className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap transition-all text-[11px] active:scale-95 ${
          activeCategory === 'all'
            ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/30'
            : 'bg-zinc-100 text-zinc-600 hover:text-zinc-900 hover:bg-zinc-200 border border-zinc-200 dark:bg-white/[0.04] dark:text-zinc-400 dark:hover:text-zinc-200 dark:hover:bg-white/[0.08] dark:border-white/[0.05]'
        }`}
      >
        All ({totalCount})
      </button>

      {populatedCategories.map((cat) => {
        const count = categoryCounts[cat];
        const label = CATEGORY_LABELS[cat] || cat;
        const isActive = activeCategory === cat;

        return (
          <button
            key={cat}
            onClick={() => onSelectCategory(cat)}
            className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap transition-all text-[11px] active:scale-95 ${
              isActive
                ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/30'
                : 'bg-zinc-100 text-zinc-600 hover:text-zinc-900 hover:bg-zinc-200 border border-zinc-200 dark:bg-white/[0.04] dark:text-zinc-400 dark:hover:text-zinc-200 dark:hover:bg-white/[0.08] dark:border-white/[0.05]'
            }`}
          >
            {label} ({count})
          </button>
        );
      })}
    </div>
  );
};
