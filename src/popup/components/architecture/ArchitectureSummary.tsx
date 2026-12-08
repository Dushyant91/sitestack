/**
 * SiteStack Architecture Intelligence - Architecture Summary Banner
 * Location: src/popup/components/architecture/ArchitectureSummary.tsx
 */

import React from 'react';
import { Layers, ShieldCheck, GitFork, Link2 } from 'lucide-react';
import { ArchitectureSummaryProps } from './types';

export const ArchitectureSummary: React.FC<ArchitectureSummaryProps> = ({
  totalNodes,
  directlyObservedEdges,
  directEdges,
  verifiedEdges,
  inferredEdges = 0,
  coDetectionEdges = 0,
  totalDependencies,
  showTotalDependencies = false,
}) => {
  // Sanitize and guard input counts safely against missing or malformed inputs
  const safeInferred = Number.isFinite(inferredEdges) ? Math.max(0, inferredEdges) : 0;
  const safeCoDetection = Number.isFinite(coDetectionEdges) ? Math.max(0, coDetectionEdges) : 0;
  const safeNodes = Number.isFinite(totalNodes) ? Math.max(0, totalNodes) : 0;

  // Resolve directly observed count with strict backward-compatible precedence:
  // 1. Explicit direct metric (directlyObservedEdges or directEdges) takes absolute precedence
  // 2. Legacy verifiedEdges fallback: verifiedEdges minus safeInferred
  // 3. Fallback to 0 if all are absent or non-finite
  const rawDirect =
    directlyObservedEdges ??
    directEdges ??
    (verifiedEdges !== undefined && Number.isFinite(verifiedEdges)
      ? Math.max(0, verifiedEdges - safeInferred)
      : 0);

  const directCount = Number.isFinite(rawDirect) ? Math.max(0, rawDirect) : 0;
  const totalDeps = Number.isFinite(totalDependencies)
    ? Math.max(0, totalDependencies!)
    : directCount + safeInferred;

  return (
    <div
      role="region"
      aria-label={`Architecture Graph Summary: ${safeNodes} technologies, ${totalDeps} total dependencies (${directCount} direct, ${safeInferred} inferred), ${safeCoDetection} unverified associations`}
      className="px-3.5 py-2 bg-[var(--ss-bg-secondary)] border-b border-[var(--ss-border)] flex items-center justify-between text-xs shrink-0 select-none flex-wrap gap-y-1.5 transition-colors duration-200"
    >
      {/* Total Technologies */}
      <div className="flex items-center gap-1.5 shrink-0">
        <Layers className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
        <span className="text-zinc-600 dark:text-zinc-400 text-[11px] font-medium">Graph:</span>
        <span
          className="font-semibold font-mono text-[11px] text-indigo-700 bg-indigo-50 border-indigo-200 dark:text-indigo-300 dark:bg-indigo-500/15 border dark:border-indigo-500/25 px-1.5 py-0.5 rounded"
          title={`${safeNodes} detected technologies in the active architecture graph`}
          data-testid="summary-total-technologies"
        >
          {safeNodes} {safeNodes === 1 ? 'Technology' : 'Technologies'}
        </span>
      </div>

      {/* Connection Breakdown Metrics */}
      <div className="flex items-center gap-1.5 text-[10px] font-mono flex-wrap">
        {/* Optional Total Dependencies Badge */}
        {showTotalDependencies && totalDeps > 0 && (
          <span
            className="flex items-center gap-1 text-sky-700 bg-sky-50 border-sky-200 dark:text-sky-400 font-medium dark:bg-sky-500/10 px-1.5 py-0.5 rounded border dark:border-sky-500/20"
            title={`${totalDeps} total dependencies (${directCount} directly observed + ${safeInferred} inferred)`}
            data-testid="summary-total-dependencies"
          >
            <span>{totalDeps} Total Deps</span>
          </span>
        )}

        {/* Directly Observed Hard Dependencies */}
        {directCount > 0 ? (
          <span
            className="flex items-center gap-1 text-emerald-700 bg-emerald-50 border-emerald-200 dark:text-emerald-400 font-medium dark:bg-emerald-500/10 px-1.5 py-0.5 rounded border dark:border-emerald-500/20"
            title={`${directCount} directly observed dependency connections (supported by explicit direct evidence)`}
            data-testid="summary-direct-dependencies"
          >
            <ShieldCheck className="w-3 h-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <span>{directCount} Direct</span>
          </span>
        ) : (
          <span
            className="flex items-center gap-1 text-zinc-600 bg-zinc-100 border-zinc-200 dark:text-zinc-500 font-medium dark:bg-white/[0.02] px-1.5 py-0.5 rounded border dark:border-white/[0.05]"
            title="0 directly observed dependency connections"
            data-testid="summary-direct-dependencies-zero"
          >
            <ShieldCheck className="w-3 h-3 text-zinc-400 dark:text-zinc-500" aria-hidden="true" />
            <span>0 Direct</span>
          </span>
        )}

        {/* Inferred Dependencies */}
        {safeInferred > 0 && (
          <span
            className="flex items-center gap-1 text-violet-700 bg-violet-50 border-violet-200 dark:text-violet-300 font-medium dark:bg-violet-500/10 px-1.5 py-0.5 rounded border dark:border-violet-500/20"
            title={`${safeInferred} inferred dependencies (generated via inference rules with provenance)`}
            data-testid="summary-inferred-dependencies"
          >
            <GitFork className="w-3 h-3 text-violet-600 dark:text-violet-400" aria-hidden="true" />
            <span>{safeInferred} Inferred</span>
          </span>
        )}

        {/* Unverified Co-Detections */}
        {safeCoDetection > 0 && (
          <span
            className="flex items-center gap-1 text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-400/90 font-medium dark:bg-amber-500/10 px-1.5 py-0.5 rounded border dark:border-amber-500/20"
            title={`${safeCoDetection} unverified co-detection associations (co-occurring without linkage proof)`}
            data-testid="summary-unverified-associations"
          >
            <Link2 className="w-3 h-3 text-amber-600 dark:text-amber-400/80" aria-hidden="true" />
            <span>{safeCoDetection} Unverified</span>
          </span>
        )}
      </div>
    </div>
  );
};
