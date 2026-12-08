/**
 * SiteStack Architecture Intelligence - Stack Comparison View
 * Location: src/popup/components/diff/StackComparisonModal.tsx
 *
 * Polished, space-efficient modal displaying the deterministic comparison
 * between two SiteStack scan results within the 390x560px popup layout.
 */

import React, { useState, useMemo } from 'react';
import {
  X,
  ArrowLeftRight,
  Copy,
  Check,
  Download,
  AlertTriangle,
  Search,
  Maximize2,
} from 'lucide-react';
import { ScanResult } from '../../../engine/types';
import {
  compareStacks,
  downloadStackComparisonMarkdown,
  copyStackComparisonMarkdown,
} from '../../utils/comparison';
import { createCanvasDiffLaunchRecord } from '../../../canvas/transfer';
import { formatRelativeTime } from '../../utils/formatters';
import { TechIcon } from '../TechIcon';
import { useEscapeKey } from '../../hooks/useEscapeKey';
import { getExtensionApi } from '../../../shared/browser-api';

export interface StackComparisonModalProps {
  scanA: ScanResult;
  scanB: ScanResult;
  onClose: () => void;
}

type DiffFilterTab = 'all' | 'drift' | 'common' | 'left' | 'right';

export const StackComparisonModal: React.FC<StackComparisonModalProps> = ({
  scanA,
  scanB,
  onClose,
}) => {
  // Centralized overlay stack Escape handler for StackComparisonModal
  useEscapeKey(() => {
    onClose();
  });

  const [activeTab, setActiveTab] = useState<DiffFilterTab>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [copyFeedback, setCopyFeedback] = useState<boolean>(false);
  const [downloadFeedback, setDownloadFeedback] = useState<string | null>(null);

  // Deterministic comparison calculation
  const diffResult = useMemo(() => {
    return compareStacks(scanA, scanB);
  }, [scanA, scanB]);

  // Filter items by search query
  const filteredData = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();

    const matchesSearch = (name: string, category: string, id: string) => {
      if (!q) return true;
      return (
        name.toLowerCase().includes(q) ||
        category.toLowerCase().includes(q) ||
        id.toLowerCase().includes(q)
      );
    };

    const common = diffResult.common.filter((c) =>
      matchesSearch(c.name, c.category, c.id)
    );
    const versionDiffs = diffResult.versionDifferences.filter((v) =>
      matchesSearch(v.name, v.category, v.id)
    );
    const leftOnly = diffResult.leftOnly.filter((l) =>
      matchesSearch(l.name, l.category, l.id)
    );
    const rightOnly = diffResult.rightOnly.filter((r) =>
      matchesSearch(r.name, r.category, r.id)
    );

    return {
      common,
      versionDiffs,
      leftOnly,
      rightOnly,
    };
  }, [diffResult, searchQuery]);

  // Handle Markdown copy
  const handleCopy = async () => {
    const success = await copyStackComparisonMarkdown(diffResult);
    if (success) {
      setCopyFeedback(true);
      setTimeout(() => setCopyFeedback(false), 2000);
    }
  };

  // Handle Markdown download
  const handleDownload = () => {
    downloadStackComparisonMarkdown(diffResult);
    setDownloadFeedback('Downloaded MD');
    setTimeout(() => setDownloadFeedback(null), 2000);
  };

  // Launch Visual Stack Diff in full-screen Architecture Canvas
  const handleOpenVisualDiff = async () => {
    try {
      const extApi = getExtensionApi();
      const diffLaunchId = await createCanvasDiffLaunchRecord(scanA, scanB);
      const canvasUrl = extApi?.runtime?.getURL
        ? extApi.runtime.getURL(`canvas.html?diffId=${encodeURIComponent(diffLaunchId)}`)
        : `canvas.html?diffId=${encodeURIComponent(diffLaunchId)}`;

      if (extApi?.tabs?.create) {
        await extApi.tabs.create({ url: canvasUrl });
      } else if (typeof window !== 'undefined') {
        window.open(canvasUrl, '_blank');
      }
    } catch (err) {
      console.error('Failed to launch Visual Diff in Canvas:', err);
    }
  };

  // Confidence Tier styling helper
  const getTierBadge = (_score: number, tier: string) => {
    if (tier === 'high') {
      return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30';
    }
    if (tier === 'medium') {
      return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-400 dark:border-amber-500/30';
    }
    return 'bg-zinc-100 text-zinc-600 border-zinc-300 dark:bg-zinc-700/20 dark:text-zinc-400 dark:border-zinc-700/40';
  };

  return (
    <div className="absolute inset-0 z-50 bg-[var(--ss-bg-primary)] text-[var(--ss-text-primary)] flex flex-col animate-in fade-in duration-150 font-sans select-none transition-colors duration-200">
      {/* 1. Header Row */}
      <div className="px-3 py-2 bg-[var(--ss-bg-secondary)] border-b border-[var(--ss-border)] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-1.5 min-w-0 pr-2">
          <ArrowLeftRight className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
          <h2 className="text-xs font-bold text-zinc-900 dark:text-white truncate">Stack Comparison</h2>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={handleCopy}
            title="Copy comparison summary as Markdown"
            className="px-2 py-1 rounded bg-white hover:bg-zinc-100 text-zinc-700 hover:text-zinc-900 border-zinc-200 dark:bg-white/[0.04] dark:hover:bg-white/[0.08] dark:text-zinc-300 dark:hover:text-white border dark:border-white/[0.08] text-[10px] font-mono flex items-center gap-1 transition-all active:scale-95"
          >
            {copyFeedback ? (
              <>
                <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                <span className="text-emerald-600 dark:text-emerald-400">Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
                <span>Copy MD</span>
              </>
            )}
          </button>

          <button
            onClick={handleDownload}
            title="Download comparison report as Markdown file"
            className="px-2 py-1 rounded bg-white hover:bg-zinc-100 text-zinc-700 hover:text-zinc-900 border-zinc-200 dark:bg-white/[0.04] dark:hover:bg-white/[0.08] dark:text-zinc-300 dark:hover:text-white border dark:border-white/[0.08] text-[10px] font-mono flex items-center gap-1 transition-all active:scale-95"
          >
            <Download className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
            <span>MD</span>
          </button>

          <button
            onClick={handleOpenVisualDiff}
            title="Open Visual Stack Diff in full-screen Architecture Canvas"
            aria-label="Open Visual Diff in Architecture Canvas"
            className="px-2 py-1 rounded bg-indigo-50 hover:bg-indigo-100 text-indigo-700 hover:text-indigo-900 border-indigo-200 dark:bg-indigo-500/15 dark:hover:bg-indigo-500/25 dark:text-indigo-300 dark:hover:text-indigo-200 border dark:border-indigo-500/30 text-[10px] font-mono flex items-center gap-1 transition-all active:scale-95"
          >
            <Maximize2 className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
            <span>Visual Diff</span>
          </button>

          <button
            onClick={onClose}
            title="Close comparison"
            className="p-1 rounded text-zinc-500 hover:text-zinc-900 hover:bg-zinc-200 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-zinc-800 transition-colors ml-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 2. Compared Sites Banner */}
      <div className="px-3 py-2 bg-[var(--ss-bg-surface)] border-b border-[var(--ss-border)] shrink-0 space-y-1">
        <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
          {/* Left Domain */}
          <div className="p-1.5 rounded-lg bg-indigo-50 border border-indigo-200 dark:bg-indigo-950/20 dark:border-indigo-500/25 min-w-0">
            <div className="flex items-center justify-between gap-1 mb-0.5">
              <span className="text-[9px] uppercase tracking-wider text-indigo-700 dark:text-indigo-400 font-bold">
                Scan A
              </span>
              <span className="text-[8px] text-zinc-500 truncate">
                {formatRelativeTime(diffResult.leftTimestamp)}
              </span>
            </div>
            <div className="font-bold text-zinc-900 dark:text-white truncate" title={diffResult.leftDomain}>
              {diffResult.leftDomain}
            </div>
            <div className="text-[9px] text-zinc-600 dark:text-zinc-400 mt-0.5">
              {diffResult.leftScan.technologies.length} tech{diffResult.leftScan.technologies.length === 1 ? '' : 's'}
            </div>
          </div>

          {/* Right Domain */}
          <div className="p-1.5 rounded-lg bg-violet-50 border border-violet-200 dark:bg-violet-950/20 dark:border-violet-500/25 min-w-0">
            <div className="flex items-center justify-between gap-1 mb-0.5">
              <span className="text-[9px] uppercase tracking-wider text-violet-700 dark:text-violet-400 font-bold">
                Scan B
              </span>
              <span className="text-[8px] text-zinc-500 truncate">
                {formatRelativeTime(diffResult.rightTimestamp)}
              </span>
            </div>
            <div className="font-bold text-zinc-900 dark:text-white truncate" title={diffResult.rightDomain}>
              {diffResult.rightDomain}
            </div>
            <div className="text-[9px] text-zinc-600 dark:text-zinc-400 mt-0.5">
              {diffResult.rightScan.technologies.length} tech{diffResult.rightScan.technologies.length === 1 ? '' : 's'}
            </div>
          </div>
        </div>

        {downloadFeedback && (
          <div className="text-[9px] text-emerald-700 dark:text-emerald-400 font-mono text-center pt-0.5 animate-in fade-in">
            ✓ {downloadFeedback}
          </div>
        )}
      </div>

      {/* 3. Search Bar */}
      <div className="px-3 py-1.5 bg-[var(--ss-bg-primary)] border-b border-[var(--ss-border)] shrink-0">
        <div className="relative">
          <Search className="w-3 h-3 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search compared technologies..."
            className="w-full pl-7 pr-6 py-1 bg-[var(--ss-bg-input)] border border-[var(--ss-border)] rounded-md text-[10px] text-zinc-900 dark:text-zinc-200 placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none focus:border-indigo-500 dark:focus:border-indigo-500/70 font-mono"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200 text-[10px]"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {/* 4. Filter Pills Bar */}
      <div className="px-2.5 py-1.5 bg-[var(--ss-bg-secondary)] border-b border-[var(--ss-border)] flex items-center gap-1 overflow-x-auto no-scrollbar shrink-0 text-[10px] font-mono">
        <button
          onClick={() => setActiveTab('all')}
          className={`px-2 py-0.5 rounded-full whitespace-nowrap transition-all ${
            activeTab === 'all'
              ? 'bg-indigo-600 text-white font-bold'
              : 'bg-zinc-200/70 text-zinc-700 hover:text-zinc-950 dark:bg-white/[0.04] dark:text-zinc-400 dark:hover:text-zinc-200'
          }`}
        >
          All
        </button>

        {diffResult.totalVersionDifferences > 0 && (
          <button
            onClick={() => setActiveTab('drift')}
            className={`px-2 py-0.5 rounded-full whitespace-nowrap transition-all flex items-center gap-1 ${
              activeTab === 'drift'
                ? 'bg-amber-100 text-amber-800 border-amber-400 dark:bg-amber-500/25 dark:text-amber-300 border dark:border-amber-500/50 font-bold'
                : 'bg-amber-50 text-amber-700 border-amber-200 hover:text-amber-900 dark:bg-amber-500/10 dark:text-amber-400/80 border dark:border-amber-500/20 dark:hover:text-amber-300'
            }`}
          >
            <span>Drift</span>
            <span className="text-[9px] px-1 rounded-full bg-amber-500/20">
              {diffResult.totalVersionDifferences}
            </span>
          </button>
        )}

        <button
          onClick={() => setActiveTab('common')}
          className={`px-2 py-0.5 rounded-full whitespace-nowrap transition-all flex items-center gap-1 ${
            activeTab === 'common'
              ? 'bg-emerald-100 text-emerald-800 border-emerald-400 dark:bg-emerald-500/25 dark:text-emerald-300 border dark:border-emerald-500/50 font-bold'
              : 'bg-zinc-200/70 text-zinc-700 hover:text-zinc-950 dark:bg-white/[0.04] dark:text-zinc-400 dark:hover:text-zinc-200'
          }`}
        >
          <span>Shared</span>
          <span className="text-[9px] px-1 rounded-full bg-zinc-300/70 dark:bg-white/[0.06]">
            {diffResult.totalCommon}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('left')}
          className={`px-2 py-0.5 rounded-full whitespace-nowrap transition-all flex items-center gap-1 ${
            activeTab === 'left'
              ? 'bg-indigo-100 text-indigo-800 border-indigo-400 dark:bg-indigo-500/25 dark:text-indigo-300 border dark:border-indigo-500/50 font-bold'
              : 'bg-zinc-200/70 text-zinc-700 hover:text-zinc-950 dark:bg-white/[0.04] dark:text-zinc-400 dark:hover:text-zinc-200'
          }`}
        >
          <span>A Only</span>
          <span className="text-[9px] px-1 rounded-full bg-zinc-300/70 dark:bg-white/[0.06]">
            {diffResult.totalLeftOnly}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('right')}
          className={`px-2 py-0.5 rounded-full whitespace-nowrap transition-all flex items-center gap-1 ${
            activeTab === 'right'
              ? 'bg-violet-100 text-violet-800 border-violet-400 dark:bg-violet-500/25 dark:text-violet-300 border dark:border-violet-500/50 font-bold'
              : 'bg-zinc-200/70 text-zinc-700 hover:text-zinc-950 dark:bg-white/[0.04] dark:text-zinc-400 dark:hover:text-zinc-200'
          }`}
        >
          <span>B Only</span>
          <span className="text-[9px] px-1 rounded-full bg-zinc-300/70 dark:bg-white/[0.06]">
            {diffResult.totalRightOnly}
          </span>
        </button>
      </div>

      {/* 5. Scrollable Content Area */}
      <div className="flex-1 overflow-y-auto px-3 py-2 space-y-3 font-sans">
        {/* Zero state if search produced nothing */}
        {filteredData.common.length === 0 &&
          filteredData.leftOnly.length === 0 &&
          filteredData.rightOnly.length === 0 && (
            <div className="text-center py-12 text-zinc-500 text-xs font-mono">
              No technologies match &ldquo;{searchQuery}&rdquo;
            </div>
          )}

        {/* SECTION A: Version Drift (if activeTab is 'all' or 'drift') */}
        {(activeTab === 'all' || activeTab === 'drift') &&
          filteredData.versionDiffs.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-amber-700 dark:text-amber-400 font-bold">
                <span className="flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                  Version Drift ({filteredData.versionDiffs.length})
                </span>
                <span className="text-[9px] text-zinc-500 lowercase">
                  detected in both; versions differ
                </span>
              </div>

              <div className="space-y-1">
                {filteredData.versionDiffs.map((item) => (
                  <div
                    key={`drift-${item.id}`}
                    className="p-2 rounded-lg bg-amber-50 border-amber-200 dark:bg-amber-500/[0.04] border dark:border-amber-500/25 space-y-1"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <TechIcon id={item.id} name={item.name} className="w-4 h-4 shrink-0" />
                        <span className="text-xs font-bold text-zinc-900 dark:text-white">{item.name}</span>
                        <span className="text-[9px] px-1 rounded bg-zinc-200/70 text-zinc-600 dark:bg-white/[0.06] dark:text-zinc-400 uppercase font-mono">
                          {item.category}
                        </span>
                      </div>
                      <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-500/15 dark:text-amber-300 border dark:border-amber-500/30 font-bold">
                        Mismatch
                      </span>
                    </div>

                    {/* Side-by-Side Version Grid */}
                    <div className="grid grid-cols-2 gap-1.5 text-[10px] font-mono pt-1 border-t border-amber-200 dark:border-amber-500/15">
                      <div className="bg-white/80 dark:bg-black/30 p-1 rounded border border-amber-200/70 dark:border-transparent">
                        <span className="text-zinc-500 block text-[8px] uppercase">
                          {diffResult.leftDomain}
                        </span>
                        <span className="text-indigo-700 dark:text-indigo-300 font-bold">v{item.leftVersion}</span>
                      </div>
                      <div className="bg-white/80 dark:bg-black/30 p-1 rounded border border-amber-200/70 dark:border-transparent">
                        <span className="text-zinc-500 block text-[8px] uppercase">
                          {diffResult.rightDomain}
                        </span>
                        <span className="text-violet-700 dark:text-violet-300 font-bold">v{item.rightVersion}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

        {/* SECTION B: Common Technologies (if activeTab is 'all' or 'common') */}
        {(activeTab === 'all' || activeTab === 'common') && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-emerald-700 dark:text-emerald-400 font-bold">
              <span>Shared Technologies ({filteredData.common.length})</span>
              <span className="text-[9px] text-zinc-500 lowercase">present in both</span>
            </div>

            {filteredData.common.length === 0 ? (
              <div className="p-3 text-center text-zinc-500 text-[11px] bg-zinc-50 border-zinc-200 dark:bg-white/[0.015] rounded-lg border dark:border-white/[0.05]">
                No shared technologies found
              </div>
            ) : (
              <div className="space-y-1">
                {filteredData.common.map((item) => (
                  <div
                    key={`common-${item.id}`}
                    className="p-2 rounded-lg bg-[var(--ss-bg-card)] border border-[var(--ss-border)] space-y-1.5"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <TechIcon id={item.id} name={item.name} className="w-4 h-4 shrink-0" />
                        <span className="text-xs font-bold text-zinc-900 dark:text-white">{item.name}</span>
                        <span className="text-[8px] px-1 rounded bg-zinc-100 text-zinc-600 dark:bg-white/[0.05] dark:text-zinc-400 uppercase font-mono">
                          {item.category}
                        </span>
                      </div>

                      {item.versionChanged ? (
                        <span className="text-[8px] font-mono px-1.5 py-0.2 rounded bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 border dark:border-amber-500/25">
                          Diff Version
                        </span>
                      ) : (
                        <span className="text-[8px] font-mono px-1.5 py-0.2 rounded bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 border dark:border-emerald-500/20">
                          Match
                        </span>
                      )}
                    </div>

                    {/* Versions & Scores Row */}
                    <div className="grid grid-cols-2 gap-1.5 text-[9px] font-mono bg-zinc-50 border-zinc-200 dark:bg-black/40 p-1.5 rounded border dark:border-white/[0.03]">
                      <div>
                        <div className="text-zinc-500 text-[8px] truncate">
                          A: {diffResult.leftDomain}
                        </div>
                        <div className="flex items-center justify-between mt-0.5">
                          <span className="text-zinc-800 dark:text-zinc-300 font-semibold truncate">
                            {item.leftVersion ? `v${item.leftVersion}` : '— (undetected)'}
                          </span>
                          <span
                            className={`px-1 py-0.2 rounded text-[8px] border ${getTierBadge(
                              item.leftScore,
                              item.leftTier
                            )}`}
                          >
                            {item.leftScore}%
                          </span>
                        </div>
                      </div>

                      <div className="border-l border-zinc-200 dark:border-white/[0.08] pl-1.5">
                        <div className="text-zinc-500 text-[8px] truncate">
                          B: {diffResult.rightDomain}
                        </div>
                        <div className="flex items-center justify-between mt-0.5">
                          <span className="text-zinc-800 dark:text-zinc-300 font-semibold truncate">
                            {item.rightVersion ? `v${item.rightVersion}` : '— (undetected)'}
                          </span>
                          <span
                            className={`px-1 py-0.2 rounded text-[8px] border ${getTierBadge(
                              item.rightScore,
                              item.rightTier
                            )}`}
                          >
                            {item.rightScore}%
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* SECTION C: Unique to Left Scan (if activeTab is 'all' or 'left') */}
        {(activeTab === 'all' || activeTab === 'left') && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-indigo-700 dark:text-indigo-400 font-bold">
              <span>Unique to {diffResult.leftDomain} ({filteredData.leftOnly.length})</span>
              <span className="text-[9px] text-zinc-500 lowercase">Scan A only</span>
            </div>

            {filteredData.leftOnly.length === 0 ? (
              <div className="p-3 text-center text-zinc-500 text-[11px] bg-zinc-50 border-zinc-200 dark:bg-white/[0.015] rounded-lg border dark:border-white/[0.05]">
                No technologies unique to {diffResult.leftDomain}
              </div>
            ) : (
              <div className="space-y-1">
                {filteredData.leftOnly.map((item) => (
                  <div
                    key={`left-${item.id}`}
                    className="p-2 rounded-lg bg-indigo-50/60 border-indigo-200 dark:bg-indigo-950/15 border dark:border-indigo-500/20 flex items-center justify-between"
                  >
                    <div className="flex items-center gap-2 min-w-0 pr-2">
                      <TechIcon id={item.id} name={item.name} className="w-5 h-5 shrink-0" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-bold text-zinc-900 dark:text-white truncate">{item.name}</span>
                          {item.version && (
                            <span className="text-[8px] px-1 py-0.2 rounded font-mono bg-zinc-200/70 text-zinc-700 dark:bg-white/[0.06] dark:text-zinc-300">
                              v{item.version}
                            </span>
                          )}
                          {item.detectionType === 'inferred' && (
                            <span className="text-[8px] px-1 py-0.2 rounded font-mono bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300">
                              Inferred
                            </span>
                          )}
                        </div>
                        <span className="text-[9px] text-zinc-600 dark:text-zinc-400 uppercase font-mono block">
                          {item.category}
                        </span>
                      </div>
                    </div>

                    <span
                      className={`text-[8px] font-mono font-bold px-1.5 py-0.5 rounded border shrink-0 ${getTierBadge(
                        item.confidenceScore,
                        item.confidenceTier
                      )}`}
                    >
                      {item.confidenceScore}% {item.confidenceTier.toUpperCase()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* SECTION D: Unique to Right Scan (if activeTab is 'all' or 'right') */}
        {(activeTab === 'all' || activeTab === 'right') && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-violet-700 dark:text-violet-400 font-bold">
              <span>Unique to {diffResult.rightDomain} ({filteredData.rightOnly.length})</span>
              <span className="text-[9px] text-zinc-500 lowercase">Scan B only</span>
            </div>

            {filteredData.rightOnly.length === 0 ? (
              <div className="p-3 text-center text-zinc-500 text-[11px] bg-zinc-50 border-zinc-200 dark:bg-white/[0.015] rounded-lg border dark:border-white/[0.05]">
                No technologies unique to {diffResult.rightDomain}
              </div>
            ) : (
              <div className="space-y-1">
                {filteredData.rightOnly.map((item) => (
                  <div
                    key={`right-${item.id}`}
                    className="p-2 rounded-lg bg-violet-50/60 border-violet-200 dark:bg-violet-950/15 border dark:border-violet-500/20 flex items-center justify-between"
                  >
                    <div className="flex items-center gap-2 min-w-0 pr-2">
                      <TechIcon id={item.id} name={item.name} className="w-5 h-5 shrink-0" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-bold text-zinc-900 dark:text-white truncate">{item.name}</span>
                          {item.version && (
                            <span className="text-[8px] px-1 py-0.2 rounded font-mono bg-zinc-200/70 text-zinc-700 dark:bg-white/[0.06] dark:text-zinc-300">
                              v{item.version}
                            </span>
                          )}
                          {item.detectionType === 'inferred' && (
                            <span className="text-[8px] px-1 py-0.2 rounded font-mono bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300">
                              Inferred
                            </span>
                          )}
                        </div>
                        <span className="text-[9px] text-zinc-600 dark:text-zinc-400 uppercase font-mono block">
                          {item.category}
                        </span>
                      </div>
                    </div>

                    <span
                      className={`text-[8px] font-mono font-bold px-1.5 py-0.5 rounded border shrink-0 ${getTierBadge(
                        item.confidenceScore,
                        item.confidenceTier
                      )}`}
                    >
                      {item.confidenceScore}% {item.confidenceTier.toUpperCase()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 6. Bottom Status Footer */}
      <div className="px-3 py-1.5 bg-[var(--ss-bg-secondary)] border-t border-[var(--ss-border)] flex items-center justify-between text-[9px] text-zinc-500 dark:text-zinc-400 font-mono shrink-0">
        <span>Deterministic $O(N)$ canonical diff</span>
        <span>Zero cloud dependencies</span>
      </div>
    </div>
  );
};
