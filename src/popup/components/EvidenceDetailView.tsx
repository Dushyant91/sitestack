import React, { useEffect, useMemo, useRef } from 'react';
import { ArrowLeft, X, ShieldCheck, GitFork, ArrowUpRight, Flag } from 'lucide-react';
import { DetectedTechnology } from '../../engine/types';
import { TechIcon } from './TechIcon';
import { EvidenceDrawer } from './EvidenceDrawer';
import { useEscapeKey } from '../hooks/useEscapeKey';

interface EvidenceDetailViewProps {
  technology: DetectedTechnology;
  onClose: () => void;
}

export const EvidenceDetailView: React.FC<EvidenceDetailViewProps> = ({
  technology,
  onClose,
}) => {
  const backBtnRef = useRef<HTMLButtonElement>(null);

  useEscapeKey(() => {
    onClose();
  });

  useEffect(() => {
    const prevFocused = document.activeElement as HTMLElement | null;
    backBtnRef.current?.focus();
    return () => {
      prevFocused?.focus?.();
    };
  }, []);

  const distinctClassCount = useMemo(() => {
    const classes = new Set<string>();
    for (const ev of technology.evidence) {
      if (ev.type !== 'inferred') {
        classes.add(ev.type);
      }
    }
    return classes.size;
  }, [technology.evidence]);

  const directSignalCount = useMemo(
    () => technology.evidence.filter((ev) => ev.type !== 'inferred').length,
    [technology.evidence]
  );

  const tierBadges = {
    high: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/35',
    medium: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/35',
    low: 'bg-zinc-100 text-zinc-700 border-zinc-300 dark:bg-zinc-700/30 dark:text-zinc-300 dark:border-zinc-600/45',
  };
  const tierBadgeStyle = tierBadges[technology.confidenceTier] || tierBadges.medium;

  const feedbackTitle = technology.isInferred
    ? `Detection+Feedback:+${encodeURIComponent(technology.id || 'inferred')}`
    : `Detection+Report:+${encodeURIComponent(technology.name || technology.id || 'unknown')}`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${technology.name} evidence dossier`}
      data-testid="evidence-detail-view"
      className="absolute inset-0 z-40 bg-[var(--ss-bg-primary)] text-[var(--ss-text-primary)] flex flex-col animate-in fade-in duration-150 transition-colors duration-200"
    >
      {/* Top Navigation Bar */}
      <div className="px-3.5 py-2.5 bg-[var(--ss-bg-secondary)] border-b border-[var(--ss-border)] flex items-center justify-between shrink-0 select-none">
        <button
          ref={backBtnRef}
          type="button"
          onClick={onClose}
          className="min-h-[28px] px-2.5 py-1 rounded-md bg-white hover:bg-zinc-100 border border-zinc-200 text-zinc-800 hover:text-zinc-950 dark:bg-white/[0.05] dark:hover:bg-white/[0.1] dark:border-white/[0.08] dark:text-zinc-200 dark:hover:text-white text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-none cursor-pointer"
          aria-label="Back to results"
        >
          <ArrowLeft className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
          <span>Back to Results</span>
        </button>

        <div className="flex items-center gap-2">
          {technology.isInferred ? (
            <span className="inline-flex items-center gap-1 text-[10px] font-mono font-semibold text-violet-700 bg-violet-50 border border-violet-200 dark:text-violet-300 dark:bg-violet-500/15 dark:border-violet-500/30 px-2 py-0.5 rounded">
              <GitFork className="w-3 h-3 text-violet-600 dark:text-violet-400" />
              Inferred Technology
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-[10px] font-mono font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 dark:text-emerald-300 dark:bg-emerald-500/10 dark:border-emerald-500/30 px-2 py-0.5 rounded">
              <ShieldCheck className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
              Direct Evidence
            </span>
          )}

          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-zinc-500 hover:text-zinc-900 hover:bg-zinc-200/70 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/[0.08] transition-colors focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-none cursor-pointer"
            title="Close evidence dossier (Esc)"
            aria-label="Close evidence dossier"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Scrollable Dedicated Dossier Content */}
      <div
        data-testid="evidence-detail-scroll"
        className="flex-1 overflow-y-auto px-3.5 py-3 space-y-3 min-h-0"
      >
        {/* Prominent Technology & Confidence Header */}
        <div className="p-3 rounded-xl bg-[var(--ss-bg-card)] border border-[var(--ss-border)] space-y-2">
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex items-start gap-2.5 min-w-0 flex-1">
              <TechIcon id={technology.id} name={technology.name} className="w-8 h-8 shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <h2 className="text-sm font-bold text-zinc-900 dark:text-white leading-tight">
                    {technology.name}
                  </h2>
                  {technology.version && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded font-mono font-medium bg-zinc-100 text-zinc-700 border border-zinc-200 dark:bg-white/[0.07] dark:text-zinc-200 dark:border-white/[0.1]">
                      v{technology.version}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5 mt-1 text-[10px] font-mono text-zinc-600 dark:text-zinc-400">
                  <span className="capitalize">{technology.category}</span>
                  <span>·</span>
                  {technology.isInferred ? (
                    <span className="text-violet-700 dark:text-violet-300">
                      {directSignalCount > 0
                        ? `${directSignalCount} supporting ${directSignalCount === 1 ? 'signal' : 'signals'}`
                        : 'Architectural prerequisite'}
                    </span>
                  ) : (
                    <span className="text-indigo-700 dark:text-indigo-300">
                      {technology.evidence.length} {technology.evidence.length === 1 ? 'signal' : 'signals'} ({distinctClassCount}{' '}
                      {distinctClassCount === 1 ? 'class' : 'classes'})
                    </span>
                  )}
                </div>
              </div>
            </div>

            {technology.isInferred ? (
              <span className="text-[10px] font-mono font-bold px-2.5 py-1 rounded-md border bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:border-violet-500/35 shrink-0 whitespace-nowrap">
                {technology.confidenceScore}% INFERRED
              </span>
            ) : (
              <span
                className={`text-[10px] font-mono font-bold px-2.5 py-1 rounded-md border shrink-0 whitespace-nowrap ${tierBadgeStyle}`}
              >
                {technology.confidenceScore}% {technology.confidenceTier.toUpperCase()}
              </span>
            )}
          </div>

          {technology.description && (
            <p className="text-[11px] text-zinc-600 dark:text-zinc-400 leading-relaxed">
              {technology.description}
            </p>
          )}
        </div>

        {/* Evidence Content */}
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
          variant="detail"
        />
      </div>

      {/* Bottom Reference & Misdetection Footer */}
      <div className="px-3.5 py-2 bg-[var(--ss-bg-secondary)] border-t border-[var(--ss-border)] flex items-center justify-between text-[10px] font-sans shrink-0 select-none">
        {technology.website ? (
          <a
            href={technology.website}
            target="_blank"
            rel="noopener noreferrer"
            className="text-indigo-600 hover:text-indigo-500 dark:text-indigo-400 dark:hover:text-indigo-300 flex items-center gap-1 transition-colors font-medium"
          >
            <span>Official Documentation</span>
            <ArrowUpRight className="w-3 h-3" />
          </a>
        ) : (
          <span className="text-zinc-500">Verified Catalog Rule</span>
        )}

        <a
          href={`https://github.com/Dushyant91/sitestack/issues/new?title=${feedbackTitle}&labels=detection-feedback`}
          target="_blank"
          rel="noopener noreferrer"
          className="text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200 flex items-center gap-1 transition-colors"
          title="Privately report an incorrect detection on GitHub without sharing page content"
        >
          <Flag className="w-3 h-3" />
          <span>Report Misdetection</span>
        </a>
      </div>
    </div>
  );
};
