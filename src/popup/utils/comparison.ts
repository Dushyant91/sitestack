/**
 * SiteStack Architecture Intelligence - Deterministic Stack Comparison Engine
 * Location: src/popup/utils/comparison.ts
 *
 * Provides pure, deterministic comparison between two ScanResult snapshots.
 *
 * STRICT INVARIANTS:
 * 1. Matches technologies strictly by canonical technology ID (tech.id), never display name.
 * 2. Preserves each scan's original detection records without mutation or re-scoring.
 * 3. Never treats a confidence score difference as a technology presence difference.
 * 4. Never claims a version changed when one scan lacks a detectable version.
 * 5. Handles missing, empty, or malformed scan records safely without throwing.
 */

import {
  ScanResult,
  DetectedTechnology,
  TechCategory,
  ConfidenceTier,
} from '../../engine/types';
import { getDomainKey } from '../../extension/storage/history';

export type VersionDiffStatus =
  | 'identical'
  | 'different'
  | 'left_only'
  | 'right_only'
  | 'none_detected';

export interface CommonTechnologyDiff {
  id: string;
  name: string;
  category: TechCategory;
  leftTech: DetectedTechnology;
  rightTech: DetectedTechnology;
  leftVersion?: string;
  rightVersion?: string;
  versionStatus: VersionDiffStatus;
  /** True strictly when both scans expose a detectable version and the version strings differ */
  versionChanged: boolean;
  confidenceDiff: number; // leftScore - rightScore
  confidenceChanged: boolean;
  tierChanged: boolean;
  leftScore: number;
  rightScore: number;
  leftTier: ConfidenceTier;
  rightTier: ConfidenceTier;
  leftDetectionType: 'direct' | 'inferred';
  rightDetectionType: 'direct' | 'inferred';
  detectionTypeChanged: boolean;
}

export interface UniqueTechnologyDiff {
  id: string;
  name: string;
  category: TechCategory;
  technology: DetectedTechnology;
  side: 'left' | 'right';
  version?: string;
  confidenceScore: number;
  confidenceTier: ConfidenceTier;
  detectionType: 'direct' | 'inferred';
}

export interface CategoryComparisonDelta {
  category: TechCategory;
  commonCount: number;
  leftOnlyCount: number;
  rightOnlyCount: number;
}

export interface StackComparisonResult {
  leftDomain: string;
  rightDomain: string;
  leftUrl: string;
  rightUrl: string;
  leftTimestamp: number;
  rightTimestamp: number;
  leftScan: ScanResult;
  rightScan: ScanResult;

  // Aggregate Counts
  totalCommon: number;
  totalLeftOnly: number;
  totalRightOnly: number;
  totalVersionDifferences: number;

  // Comparison Collections
  common: CommonTechnologyDiff[];
  versionDifferences: CommonTechnologyDiff[];
  leftOnly: UniqueTechnologyDiff[];
  rightOnly: UniqueTechnologyDiff[];
  categoryDeltas: CategoryComparisonDelta[];
}

/**
 * Computes deterministic version comparison status between two optional versions.
 */
export function computeVersionDiffStatus(
  vLeft?: string,
  vRight?: string
): { status: VersionDiffStatus; changed: boolean } {
  const hasLeft = Boolean(vLeft && vLeft.trim().length > 0);
  const hasRight = Boolean(vRight && vRight.trim().length > 0);

  if (!hasLeft && !hasRight) {
    return { status: 'none_detected', changed: false };
  }

  if (hasLeft && !hasRight) {
    return { status: 'left_only', changed: false };
  }

  if (!hasLeft && hasRight) {
    return { status: 'right_only', changed: false };
  }

  // Both have versions
  if (vLeft!.trim() === vRight!.trim()) {
    return { status: 'identical', changed: false };
  }

  return { status: 'different', changed: true };
}

/**
 * Formats a human-readable description of the version status.
 */
export function formatVersionDiffLabel(
  status: VersionDiffStatus,
  vLeft?: string,
  vRight?: string,
  leftLabel = 'Scan A',
  rightLabel = 'Scan B'
): string {
  switch (status) {
    case 'identical':
      return `v${vLeft} (Identical)`;
    case 'different':
      return `v${vLeft} (${leftLabel}) vs v${vRight} (${rightLabel})`;
    case 'left_only':
      return `v${vLeft} (${leftLabel} only; undetected in ${rightLabel})`;
    case 'right_only':
      return `v${vRight} (${rightLabel} only; undetected in ${leftLabel})`;
    case 'none_detected':
    default:
      return 'Version undetected on both sides';
  }
}

/**
 * Sanitizes a scan result to ensure safe field access even if records are malformed.
 */
function safeScan(scan?: ScanResult | null): ScanResult {
  if (!scan || typeof scan !== 'object') {
    return {
      url: 'https://unknown',
      domain: 'unknown',
      timestamp: Date.now(),
      technologies: [],
      stats: { total: 0, high: 0, medium: 0, low: 0 },
      scanDurationMs: 0,
    };
  }

  const rawDomain =
    typeof scan.domain === 'string' && scan.domain.trim()
      ? scan.domain.trim()
      : typeof scan.url === 'string' && scan.url.trim()
      ? scan.url.trim()
      : 'unknown';

  const domain = getDomainKey(rawDomain);

  const url = typeof scan.url === 'string' && scan.url.trim() ? scan.url.trim() : `https://${domain}`;
  const timestamp = typeof scan.timestamp === 'number' && scan.timestamp > 0 ? scan.timestamp : Date.now();
  const technologies = Array.isArray(scan.technologies) ? scan.technologies.filter((t) => t && typeof t.id === 'string') : [];

  return {
    ...scan,
    domain,
    url,
    timestamp,
    technologies,
  };
}

/**
 * Pure, deterministic function to compare two SiteStack scan results.
 *
 * @param leftScan - The baseline / first scan (Scan A)
 * @param rightScan - The comparative / second scan (Scan B)
 * @returns Comprehensive StackComparisonResult
 */
export function compareStacks(
  leftInput?: ScanResult | null,
  rightInput?: ScanResult | null
): StackComparisonResult {
  const leftScan = safeScan(leftInput);
  const rightScan = safeScan(rightInput);

  // Map technologies by canonical tech ID (id)
  const leftMap = new Map<string, DetectedTechnology>();
  for (const tech of leftScan.technologies) {
    if (tech && tech.id) {
      leftMap.set(tech.id, tech);
    }
  }

  const rightMap = new Map<string, DetectedTechnology>();
  for (const tech of rightScan.technologies) {
    if (tech && tech.id) {
      rightMap.set(tech.id, tech);
    }
  }

  const common: CommonTechnologyDiff[] = [];
  const versionDifferences: CommonTechnologyDiff[] = [];
  const leftOnly: UniqueTechnologyDiff[] = [];
  const rightOnly: UniqueTechnologyDiff[] = [];

  // Track categories for deltas
  const categoryMap = new Map<TechCategory, { common: number; leftOnly: number; rightOnly: number }>();

  function bumpCategory(cat: TechCategory, side: 'common' | 'leftOnly' | 'rightOnly') {
    const existing = categoryMap.get(cat) || { common: 0, leftOnly: 0, rightOnly: 0 };
    existing[side]++;
    categoryMap.set(cat, existing);
  }

  // 1. Process all technologies from Left Scan
  for (const [id, leftTech] of leftMap.entries()) {
    const rightTech = rightMap.get(id);

    if (rightTech) {
      // Technology present in both scans
      const { status: versionStatus, changed: versionChanged } = computeVersionDiffStatus(
        leftTech.version,
        rightTech.version
      );

      const confidenceDiff = leftTech.confidenceScore - rightTech.confidenceScore;
      const confidenceChanged = leftTech.confidenceScore !== rightTech.confidenceScore;
      const tierChanged = leftTech.confidenceTier !== rightTech.confidenceTier;
      const detectionTypeChanged = leftTech.detectionType !== rightTech.detectionType;

      const diffItem: CommonTechnologyDiff = {
        id,
        name: leftTech.name || rightTech.name || id,
        category: leftTech.category || rightTech.category || 'library',
        leftTech,
        rightTech,
        leftVersion: leftTech.version,
        rightVersion: rightTech.version,
        versionStatus,
        versionChanged,
        confidenceDiff,
        confidenceChanged,
        tierChanged,
        leftScore: leftTech.confidenceScore,
        rightScore: rightTech.confidenceScore,
        leftTier: leftTech.confidenceTier,
        rightTier: rightTech.confidenceTier,
        leftDetectionType: leftTech.detectionType,
        rightDetectionType: rightTech.detectionType,
        detectionTypeChanged,
      };

      common.push(diffItem);
      bumpCategory(diffItem.category, 'common');

      if (versionChanged) {
        versionDifferences.push(diffItem);
      }
    } else {
      // Unique to Left Scan
      const uniqueItem: UniqueTechnologyDiff = {
        id,
        name: leftTech.name || id,
        category: leftTech.category || 'library',
        technology: leftTech,
        side: 'left',
        version: leftTech.version,
        confidenceScore: leftTech.confidenceScore,
        confidenceTier: leftTech.confidenceTier,
        detectionType: leftTech.detectionType,
      };

      leftOnly.push(uniqueItem);
      bumpCategory(uniqueItem.category, 'leftOnly');
    }
  }

  // 2. Process technologies present only in Right Scan
  for (const [id, rightTech] of rightMap.entries()) {
    if (!leftMap.has(id)) {
      const uniqueItem: UniqueTechnologyDiff = {
        id,
        name: rightTech.name || id,
        category: rightTech.category || 'library',
        technology: rightTech,
        side: 'right',
        version: rightTech.version,
        confidenceScore: rightTech.confidenceScore,
        confidenceTier: rightTech.confidenceTier,
        detectionType: rightTech.detectionType,
      };

      rightOnly.push(uniqueItem);
      bumpCategory(uniqueItem.category, 'rightOnly');
    }
  }

  // Sort results deterministically by category then name
  const sortDiff = (a: { category: string; name: string }, b: { category: string; name: string }) => {
    const catComp = a.category.localeCompare(b.category);
    if (catComp !== 0) return catComp;
    return a.name.localeCompare(b.name);
  };

  common.sort(sortDiff);
  versionDifferences.sort(sortDiff);
  leftOnly.sort(sortDiff);
  rightOnly.sort(sortDiff);

  const categoryDeltas: CategoryComparisonDelta[] = Array.from(categoryMap.entries())
    .map(([category, counts]) => ({
      category,
      commonCount: counts.common,
      leftOnlyCount: counts.leftOnly,
      rightOnlyCount: counts.rightOnly,
    }))
    .sort((a, b) => a.category.localeCompare(b.category));

  return {
    leftDomain: leftScan.domain,
    rightDomain: rightScan.domain,
    leftUrl: leftScan.url,
    rightUrl: rightScan.url,
    leftTimestamp: leftScan.timestamp,
    rightTimestamp: rightScan.timestamp,
    leftScan,
    rightScan,
    totalCommon: common.length,
    totalLeftOnly: leftOnly.length,
    totalRightOnly: rightOnly.length,
    totalVersionDifferences: versionDifferences.length,
    common,
    versionDifferences,
    leftOnly,
    rightOnly,
    categoryDeltas,
  };
}

/**
 * Formats a StackComparisonResult into a clean, GitHub-flavored Markdown report.
 */
export function formatStackComparisonMarkdown(diff: StackComparisonResult): string {
  const leftDate = new Date(diff.leftTimestamp).toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
  const rightDate = new Date(diff.rightTimestamp).toISOString().replace('T', ' ').slice(0, 19) + ' UTC';

  let md = `# SiteStack Technology Stack Comparison\n\n`;
  md += `- **Scan A**: \`${diff.leftDomain}\` (${diff.leftUrl}) — Scanned: ${leftDate} (${diff.leftScan.technologies.length} technologies)\n`;
  md += `- **Scan B**: \`${diff.rightDomain}\` (${diff.rightUrl}) — Scanned: ${rightDate} (${diff.rightScan.technologies.length} technologies)\n`;
  md += `- **Generated by**: SiteStack (100% Local-First Technology Intelligence)\n\n`;

  md += `## Executive Summary\n\n`;
  md += `| Metric | Count |\n`;
  md += `| :--- | :---: |\n`;
  md += `| Shared Technologies | ${diff.totalCommon} |\n`;
  md += `| Version Drift (Both Detected) | ${diff.totalVersionDifferences} |\n`;
  md += `| Unique to ${diff.leftDomain} | ${diff.totalLeftOnly} |\n`;
  md += `| Unique to ${diff.rightDomain} | ${diff.totalRightOnly} |\n\n`;

  if (diff.versionDifferences.length > 0) {
    md += `## Version Drift (${diff.totalVersionDifferences})\n\n`;
    md += `| Technology | Category | ${diff.leftDomain} | ${diff.rightDomain} |\n`;
    md += `| :--- | :--- | :--- | :--- |\n`;
    for (const v of diff.versionDifferences) {
      md += `| **${v.name}** | \`${v.category}\` | v${v.leftVersion} | v${v.rightVersion} |\n`;
    }
    md += `\n`;
  }

  md += `## Common Technologies (${diff.totalCommon})\n\n`;
  if (diff.common.length === 0) {
    md += `*No common technologies detected across these two scans.*\n\n`;
  } else {
    md += `| Technology | Category | ${diff.leftDomain} Version | ${diff.rightDomain} Version | Confidence (A vs B) |\n`;
    md += `| :--- | :--- | :--- | :--- | :--- |\n`;
    for (const c of diff.common) {
      const vL = c.leftVersion ? `v${c.leftVersion}` : '— (undetected)';
      const vR = c.rightVersion ? `v${c.rightVersion}` : '— (undetected)';
      const conf = `${c.leftScore}% ${c.leftTier.toUpperCase()} vs ${c.rightScore}% ${c.rightTier.toUpperCase()}`;
      md += `| **${c.name}** | \`${c.category}\` | ${vL} | ${vR} | ${conf} |\n`;
    }
    md += `\n`;
  }

  md += `## Unique to ${diff.leftDomain} (${diff.totalLeftOnly})\n\n`;
  if (diff.leftOnly.length === 0) {
    md += `*No technologies exclusive to ${diff.leftDomain}.*\n\n`;
  } else {
    md += `| Technology | Category | Version | Confidence | Type |\n`;
    md += `| :--- | :--- | :--- | :--- | :--- |\n`;
    for (const u of diff.leftOnly) {
      const v = u.version ? `v${u.version}` : '—';
      const conf = `${u.confidenceScore}% ${u.confidenceTier.toUpperCase()}`;
      const type = u.detectionType === 'inferred' ? 'Inferred' : 'Direct';
      md += `| **${u.name}** | \`${u.category}\` | ${v} | ${conf} | ${type} |\n`;
    }
    md += `\n`;
  }

  md += `## Unique to ${diff.rightDomain} (${diff.totalRightOnly})\n\n`;
  if (diff.rightOnly.length === 0) {
    md += `*No technologies exclusive to ${diff.rightDomain}.*\n\n`;
  } else {
    md += `| Technology | Category | Version | Confidence | Type |\n`;
    md += `| :--- | :--- | :--- | :--- | :--- |\n`;
    for (const u of diff.rightOnly) {
      const v = u.version ? `v${u.version}` : '—';
      const conf = `${u.confidenceScore}% ${u.confidenceTier.toUpperCase()}`;
      const type = u.detectionType === 'inferred' ? 'Inferred' : 'Direct';
      md += `| **${u.name}** | \`${u.category}\` | ${v} | ${conf} | ${type} |\n`;
    }
    md += `\n`;
  }

  return md;
}

/**
 * Downloads a StackComparisonResult as a clean, formatted Markdown file.
 */
export function downloadStackComparisonMarkdown(diff: StackComparisonResult): void {
  const md = formatStackComparisonMarkdown(diff);
  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8;' });
  const cleanA = diff.leftDomain.replace(/[^a-zA-Z0-9.-]/g, '_');
  const cleanB = diff.rightDomain.replace(/[^a-zA-Z0-9.-]/g, '_');
  const dateStr = new Date().toISOString().slice(0, 10);
  const filename = `sitestack-diff-${cleanA}-vs-${cleanB}-${dateStr}.md`;

  if (typeof document !== 'undefined') {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }
}

/**
 * Copies a StackComparisonResult formatted Markdown report to the user's clipboard.
 */
export async function copyStackComparisonMarkdown(diff: StackComparisonResult): Promise<boolean> {
  const md = formatStackComparisonMarkdown(diff);
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(md);
      return true;
    }
  } catch (err) {
    console.error('Clipboard copy failed:', err);
  }
  return false;
}

