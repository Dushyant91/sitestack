/**
 * SiteStack Architecture Flow - Node Card Component
 * Location: src/popup/components/architecture/ArchitectureNodeCard.tsx
 */

import React from 'react';
import { TechIcon } from '../TechIcon';
import { ArchitectureNodeCardProps } from './types';
import { ArchitectureSemanticRole } from '../../../engine/architecture/types';

const ROLE_LABELS: Record<ArchitectureSemanticRole, string> = {
  runtime: 'Runtime',
  platform: 'Platform',
  framework: 'Framework',
  library: 'Library',
  cms: 'CMS',
  ecommerce: 'Ecommerce',
  payment: 'Payments',
  analytics: 'Analytics',
  marketing: 'Marketing',
  hosting: 'Hosting',
  styling: 'Styling',
  infrastructure: 'Infra',
  hosted_platform: 'Hosted CMS',
};

const ROLE_STYLES: Record<ArchitectureSemanticRole, string> = {
  runtime: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/20',
  platform: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/10 dark:text-sky-300 dark:border-sky-500/20',
  framework: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/10 dark:text-indigo-300 dark:border-indigo-500/20',
  library: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/10 dark:text-blue-300 dark:border-blue-500/20',
  cms: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/20',
  ecommerce: 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-500/10 dark:text-purple-300 dark:border-purple-500/20',
  payment: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:border-rose-500/20',
  analytics: 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-500/10 dark:text-orange-300 dark:border-orange-500/20',
  marketing: 'bg-pink-50 text-pink-700 border-pink-200 dark:bg-pink-500/10 dark:text-pink-300 dark:border-pink-500/20',
  hosting: 'bg-cyan-50 text-cyan-700 border-cyan-200 dark:bg-cyan-500/10 dark:text-cyan-300 dark:border-cyan-500/20',
  styling: 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-500/10 dark:text-teal-300 dark:border-teal-500/20',
  infrastructure: 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-500/10 dark:text-slate-300 dark:border-slate-500/20',
  hosted_platform: 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200 dark:bg-fuchsia-500/10 dark:text-fuchsia-300 dark:border-fuchsia-500/20',
};

export const ArchitectureNodeCard: React.FC<ArchitectureNodeCardProps> = ({
  node,
  isSelected = false,
  onClick,
  onKeyDown,
  showRoleBadge = true,
  showTierBadge = true,
  compact = false,
  className = '',
}) => {
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (onKeyDown) {
      onKeyDown(e);
      return;
    }
    if ((e.key === 'Enter' || e.key === ' ') && onClick) {
      e.preventDefault();
      onClick();
    }
  };

  // Confidence styling
  const confidenceBadge = node.isInferred ? (
    <span className="text-[8px] font-mono font-bold px-1.5 py-0.5 rounded border bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:border-violet-500/30 whitespace-nowrap">
      {node.confidenceScore}% INFERRED
    </span>
  ) : (
    <span
      className={`text-[8px] font-mono font-bold px-1.5 py-0.5 rounded border whitespace-nowrap ${
        node.confidenceTier === 'high'
          ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30'
          : node.confidenceTier === 'medium'
            ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-400 dark:border-amber-500/30'
            : 'bg-zinc-100 text-zinc-600 border-zinc-300 dark:bg-zinc-700/20 dark:text-zinc-400 dark:border-zinc-700/40'
      }`}
    >
      {node.confidenceScore}% {node.confidenceTier.toUpperCase()}
    </span>
  );

  // Topological Tier Badge (Foundation vs Dependent Framework vs Independent)
  const tierBadge = () => {
    if (!showTierBadge) return null;
    if (node.dependencyClusterId > 0) {
      if (node.topologicalRank === 0) {
        return (
          <span
            className="text-[8px] px-1.5 py-0.5 rounded font-mono font-semibold bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 border dark:border-emerald-500/25 shrink-0"
            title="Stack Foundation: Base prerequisite at topological rank 0 of this dependency hierarchy"
          >
            Foundation
          </span>
        );
      }
      return (
        <span
          className="text-[8px] px-1.5 py-0.5 rounded font-mono font-semibold bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 border dark:border-indigo-500/25 shrink-0"
          title={`Dependent: Technology at topological rank ${node.topologicalRank} in this dependency hierarchy`}
        >
          Dependent (Rank {node.topologicalRank})
        </span>
      );
    }
    return (
      <span
        className="text-[8px] px-1.5 py-0.5 rounded font-mono font-medium bg-zinc-100 text-zinc-600 border-zinc-200 dark:bg-white/[0.04] dark:text-zinc-400 border dark:border-white/[0.07] shrink-0"
        title="Independent: Technology with no verified hard dependencies on this page"
      >
        Independent
      </span>
    );
  };

  const roleStyle = ROLE_STYLES[node.primaryRole] || ROLE_STYLES.library;
  const roleLabel = ROLE_LABELS[node.primaryRole] || node.primaryRole;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={handleKeyDown}
      aria-label={`${node.name}, ${node.category}, confidence ${node.confidenceScore}%, ${node.isInferred ? 'inferred' : 'direct'}`}
      className={`rounded-xl p-2.5 transition-all duration-150 cursor-pointer select-none text-left border relative outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/80 ${
        isSelected
          ? 'bg-indigo-50/80 border-indigo-500 dark:bg-indigo-950/30 dark:border-indigo-500/50 shadow-md shadow-indigo-500/10 ring-1 ring-indigo-500/30'
          : node.isInferred
            ? 'bg-violet-50/70 border-dashed border-violet-300 hover:border-violet-400 hover:bg-violet-50 dark:bg-violet-950/15 dark:border-violet-500/30 dark:hover:border-violet-500/50 dark:hover:bg-violet-950/25'
            : 'bg-[var(--ss-bg-card)] border-[var(--ss-border)] hover:border-indigo-300 dark:hover:border-white/[0.16] hover:bg-[var(--ss-bg-card-hover)]'
      } ${className}`}
    >
      <div className="flex items-start justify-between gap-2">
        {/* Left: Icon + Tech Details */}
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <TechIcon id={node.id} name={node.name} className={`${compact ? 'w-6 h-6' : 'w-7 h-7'} shrink-0 mt-0.5`} />

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span
                className="text-xs font-bold text-zinc-900 dark:text-white truncate max-w-[170px]"
                title={node.name}
              >
                {node.name}
              </span>

              {node.version && (
                <span className="text-[8px] px-1.5 py-0.5 rounded font-mono font-medium bg-zinc-100 text-zinc-700 border-zinc-200 dark:bg-white/[0.06] dark:text-zinc-300 border dark:border-white/[0.1] shrink-0">
                  v{node.version}
                </span>
              )}

              {tierBadge()}

              {showRoleBadge && (
                <span
                  className={`text-[8px] px-1.5 py-0.5 rounded font-mono font-medium border shrink-0 ${roleStyle}`}
                >
                  {roleLabel}
                </span>
              )}
            </div>

            {!compact && node.description && (
              <p className="text-[10px] text-zinc-600 dark:text-zinc-400 mt-1 leading-relaxed line-clamp-1">
                {node.description}
              </p>
            )}
          </div>
        </div>

        {/* Right: Confidence Badge */}
        <div className="shrink-0 pt-0.5">
          {confidenceBadge}
        </div>
      </div>
    </div>
  );
};
