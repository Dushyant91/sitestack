/**
 * SiteStack Architecture Intelligence - Visual Stack Diff Engine
 * Location: src/canvas/diff.ts
 *
 * Constructs a deterministic comparison architecture graph and diff metadata
 * mapping between two ScanResult snapshots for the full-screen canvas.
 *
 * STRICT INVARIANTS:
 * 1. Matches technologies strictly by canonical technology ID (tech.id).
 * 2. Visual states:
 *    - 'shared': technology exists in both scans.
 *    - 'left_only': technology exists only in scan A.
 *    - 'right_only': technology exists only in scan B.
 *    - version drift: both scans expose versions and version strings differ.
 * 3. Never treats a confidence score or detection type difference as uniqueness.
 * 4. Missing version information is NEVER presented as version drift.
 * 5. Reuses existing buildArchitectureGraph layout and ontology contracts.
 * 6. Completely pure and deterministic; never mutates input scan objects.
 */

import { ScanResult, DetectedTechnology, ConfidenceTier } from '../engine/types';
import { ArchitectureGraph } from '../engine/architecture/graph/types';
import { buildArchitectureGraph } from '../engine/architecture/graph';
import { compareStacks, StackComparisonResult } from '../popup/utils/comparison';
import { NodeDiffMeta } from './types';

export interface VisualDiffGraphResult {
  readonly graph: ArchitectureGraph;
  readonly diffResult: StackComparisonResult;
  readonly diffMetaMap: ReadonlyMap<string, NodeDiffMeta>;
  readonly stats: {
    readonly totalUniqueTechnologies: number;
    readonly sharedCount: number;
    readonly leftOnlyCount: number;
    readonly rightOnlyCount: number;
    readonly versionDriftCount: number;
  };
}

export function buildVisualDiffGraph(
  scanA: ScanResult,
  scanB: ScanResult
): VisualDiffGraphResult {
  const diffResult = compareStacks(scanA, scanB);
  const diffMetaMap = new Map<string, NodeDiffMeta>();
  const unifiedTechs: DetectedTechnology[] = [];

  // 1. Process common technologies
  for (const c of diffResult.common) {
    const meta: NodeDiffMeta = {
      id: c.id,
      name: c.name,
      category: c.category,
      diffStatus: 'shared',
      versionChanged: c.versionChanged,
      leftVersion: c.leftVersion,
      rightVersion: c.rightVersion,
      leftScore: c.leftScore,
      rightScore: c.rightScore,
      leftTier: c.leftTier,
      rightTier: c.rightTier,
      leftDetectionType: c.leftDetectionType,
      rightDetectionType: c.rightDetectionType,
      leftDomain: diffResult.leftDomain,
      rightDomain: diffResult.rightDomain,
    };
    diffMetaMap.set(c.id, meta);

    // Merge attributes for graph representation:
    // If version changed, represent as "leftVersion → rightVersion" or primary version
    const mergedVersion = c.versionChanged
      ? (c.leftVersion && c.rightVersion ? `${c.leftVersion} → ${c.rightVersion}` : c.leftVersion || c.rightVersion)
      : c.leftVersion || c.rightVersion || undefined;

    const higherScore = Math.max(c.leftScore, c.rightScore);
    const primaryTier: ConfidenceTier =
      c.leftTier === 'high' || c.rightTier === 'high'
        ? 'high'
        : c.leftTier === 'medium' || c.rightTier === 'medium'
        ? 'medium'
        : 'low';

    const primaryDetectionType: 'direct' | 'inferred' =
      c.leftDetectionType === 'direct' || c.rightDetectionType === 'direct'
        ? 'direct'
        : 'inferred';

    unifiedTechs.push({
      id: c.id,
      name: c.name,
      category: c.category,
      version: mergedVersion,
      confidenceScore: higherScore,
      confidenceTier: primaryTier,
      detectionType: primaryDetectionType,
      isInferred: primaryDetectionType === 'inferred',
      parentDependency: c.leftTech.parentDependency || c.rightTech.parentDependency,
      evidence: [...(c.leftTech.evidence || []), ...(c.rightTech.evidence || [])],
      website: c.leftTech.website || c.rightTech.website || '',
      icon: c.leftTech.icon || c.rightTech.icon || '',
      description: c.leftTech.description || c.rightTech.description || '',
      confidenceReason: c.versionChanged
        ? `Shared technology with version difference: ${c.leftVersion} (${diffResult.leftDomain}) vs ${c.rightVersion} (${diffResult.rightDomain}).`
        : `Shared technology detected on both ${diffResult.leftDomain} and ${diffResult.rightDomain}.`,
    });
  }

  // 2. Process Scan A only technologies
  for (const l of diffResult.leftOnly) {
    const meta: NodeDiffMeta = {
      id: l.id,
      name: l.name,
      category: l.category,
      diffStatus: 'left_only',
      versionChanged: false,
      leftVersion: l.version,
      rightVersion: undefined,
      leftScore: l.confidenceScore,
      rightScore: undefined,
      leftTier: l.confidenceTier,
      rightTier: undefined,
      leftDetectionType: l.detectionType,
      rightDetectionType: undefined,
      leftDomain: diffResult.leftDomain,
      rightDomain: diffResult.rightDomain,
    };
    diffMetaMap.set(l.id, meta);

    unifiedTechs.push({
      ...l.technology,
      confidenceReason: `Unique to ${diffResult.leftDomain}. Not observed on ${diffResult.rightDomain}.`,
    });
  }

  // 3. Process Scan B only technologies
  for (const r of diffResult.rightOnly) {
    const meta: NodeDiffMeta = {
      id: r.id,
      name: r.name,
      category: r.category,
      diffStatus: 'right_only',
      versionChanged: false,
      leftVersion: undefined,
      rightVersion: r.version,
      leftScore: undefined,
      rightScore: r.confidenceScore,
      leftTier: undefined,
      rightTier: r.confidenceTier,
      leftDetectionType: undefined,
      rightDetectionType: r.detectionType,
      leftDomain: diffResult.leftDomain,
      rightDomain: diffResult.rightDomain,
    };
    diffMetaMap.set(r.id, meta);

    unifiedTechs.push({
      ...r.technology,
      confidenceReason: `Unique to ${diffResult.rightDomain}. Not observed on ${diffResult.leftDomain}.`,
    });
  }

  // Build architecture graph deterministically
  const graph = buildArchitectureGraph({
    detectedTechnologies: unifiedTechs,
    url: `${diffResult.leftDomain} vs ${diffResult.rightDomain}`,
    domain: `${diffResult.leftDomain} vs ${diffResult.rightDomain}`,
    timestamp: Math.max(diffResult.leftTimestamp, diffResult.rightTimestamp),
  });

  const stats = {
    totalUniqueTechnologies: unifiedTechs.length,
    sharedCount: diffResult.totalCommon,
    leftOnlyCount: diffResult.totalLeftOnly,
    rightOnlyCount: diffResult.totalRightOnly,
    versionDriftCount: diffResult.totalVersionDifferences,
  };

  return {
    graph,
    diffResult,
    diffMetaMap,
    stats,
  };
}
