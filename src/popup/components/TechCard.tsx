import React, { useState } from 'react';
import { DetectedTechnology } from '../../engine/types';
import { TechIcon } from './TechIcon';
import { EvidenceDrawer } from './EvidenceDrawer';
import { ChevronDown, ChevronRight } from 'lucide-react';

interface TechCardProps {
  technology: DetectedTechnology;
  initiallyExpanded?: boolean;
  onInspectEvidence?: (technology: DetectedTechnology) => void;
  isSelected?: boolean;
}

export const TechCard: React.FC<TechCardProps> = ({
  technology,
  initiallyExpanded = false,
  onInspectEvidence,
  isSelected = false,
}) => {
  const [isExpanded, setIsExpanded] = useState<boolean>(initiallyExpanded);
  const usesDedicatedDetailView = typeof onInspectEvidence === 'function';

  // Confidence Tier styling
  const tierBadges = {
    high: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30',
    medium: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-400 dark:border-amber-500/30',
    low: 'bg-zinc-100 text-zinc-600 border-zinc-300 dark:bg-zinc-700/20 dark:text-zinc-400 dark:border-zinc-700/40',
  };

  const tierBadgeStyle = tierBadges[technology.confidenceTier] || tierBadges.medium;

  const handleActivate = () => {
    if (onInspectEvidence) {
      onInspectEvidence(technology);
    } else {
      setIsExpanded((prev) => !prev);
    }
  };

  return (
    <div
      className={`rounded-xl p-2.5 border transition-all duration-150 group ${
        isSelected
          ? 'border-indigo-500 bg-indigo-50/70 dark:border-indigo-500/50 dark:bg-indigo-950/20'
          : 'bg-[var(--ss-bg-card)] border-[var(--ss-border)] hover:border-indigo-400 dark:hover:border-indigo-500/35 hover:bg-[var(--ss-bg-card-hover)]'
      }`}
    >
      {/* Compact Card Row (Opens Dedicated Evidence Detail View or Inline Fallback) */}
      <div
        role="button"
        tabIndex={0}
        aria-expanded={usesDedicatedDetailView ? isSelected : isExpanded}
        onClick={handleActivate}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleActivate();
          }
        }}
        className="flex items-start justify-between cursor-pointer select-none gap-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        title={
          technology.isInferred
            ? `Inspect why ${technology.name} is inferred`
            : `View evidence details for ${technology.name}`
        }
      >
        {/* Left Column: Icon + Name + Version + Compact Description */}
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <TechIcon id={technology.id} name={technology.name} className="w-7 h-7 shrink-0 mt-0.5" />

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs font-bold text-zinc-900 dark:text-white group-hover:text-indigo-600 dark:group-hover:text-indigo-300 transition-colors">
                {technology.name}
              </span>

              {technology.version && (
                <span className="text-[9px] px-1.5 py-0.5 rounded font-mono font-medium bg-zinc-100 text-zinc-700 border border-zinc-200 dark:bg-white/[0.06] dark:text-zinc-300 dark:border-white/[0.1] shrink-0">
                  v{technology.version}
                </span>
              )}

              {technology.isInferred && (
                <span className="text-[8px] px-1.5 py-0.5 rounded font-mono uppercase font-bold bg-violet-100 text-violet-700 border border-violet-200 dark:bg-violet-500/20 dark:text-violet-300 dark:border-violet-500/30 shrink-0">
                  Inferred
                </span>
              )}

              {technology.dependentTechnologies && technology.dependentTechnologies.length > 0 && (
                <span className="text-[8px] px-1.5 py-0.5 rounded font-mono font-medium bg-violet-50 text-violet-700 border border-violet-200 dark:bg-white/[0.04] dark:text-violet-300 dark:border-violet-500/20 shrink-0">
                  Powers {technology.dependentTechnologies.join(', ')}
                </span>
              )}
            </div>

            <p className="text-[10px] text-zinc-600 dark:text-zinc-400 mt-0.5 leading-snug line-clamp-1">
              {technology.description}
            </p>
          </div>
        </div>

        {/* Right Column: Confidence Pill & Clear View Evidence CTA */}
        <div className="flex flex-col items-end gap-1 shrink-0 pt-0.5">
          {technology.isInferred ? (
            <span className="text-[9px] font-mono font-bold px-2 py-0.5 rounded border bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:border-violet-500/30 whitespace-nowrap">
              {technology.confidenceScore}% INFERRED
            </span>
          ) : (
            <span
              className={`text-[9px] font-mono font-bold px-2 py-0.5 rounded border whitespace-nowrap ${tierBadgeStyle}`}
            >
              {technology.confidenceScore}% {technology.confidenceTier.toUpperCase()}
            </span>
          )}

          <span className="text-[9px] font-mono text-zinc-500 dark:text-zinc-400 group-hover:text-indigo-600 dark:group-hover:text-indigo-300 transition-colors inline-flex items-center gap-0.5">
            <span>
              {!usesDedicatedDetailView && isExpanded
                ? 'Hide dossier'
                : technology.isInferred
                  ? 'Why Inferred'
                  : `View Evidence (${technology.evidence.length})`}
            </span>
            {usesDedicatedDetailView ? (
              <ChevronRight className="w-3 h-3 text-zinc-400 dark:text-zinc-500 group-hover:text-indigo-600 dark:group-hover:text-indigo-300 group-hover:translate-x-0.5 transition-all" />
            ) : (
              <ChevronDown
                className={`w-3 h-3 text-zinc-500 dark:text-zinc-400 transition-transform duration-200 ${
                  isExpanded ? 'rotate-180 text-zinc-800 dark:text-zinc-200' : 'group-hover:text-indigo-600 dark:group-hover:text-indigo-300'
                }`}
              />
            )}
          </span>
        </div>
      </div>

      {/* Inline Fallback Evidence Drawer (standalone rendering without dedicated detail view handler) */}
      {!usesDedicatedDetailView && isExpanded && (
        <EvidenceDrawer
          technologyId={technology.id}
          technologyName={technology.name}
          version={technology.version}
          evidence={technology.evidence}
          confidenceScore={technology.confidenceScore}
          isInferred={technology.isInferred}
          parentDependency={technology.parentDependency}
          dependentTechnologies={technology.dependentTechnologies}
          confidenceReason={technology.confidenceReason}
          website={technology.website}
        />
      )}
    </div>
  );
};
