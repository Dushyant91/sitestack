/**
 * SiteStack Architecture Intelligence - Website Stack Timeline Engine
 * Location: src/popup/utils/timeline.ts
 *
 * Implements pure, deterministic chronological stack timeline analysis
 * across saved scan history for a given website domain.
 *
 * STRICT INVARIANTS:
 * 1. Groups scans strictly by normalized website domain.
 * 2. Orders scans strictly in ascending chronological order by timestamp.
 * 3. Matches technologies strictly by canonical technology ID (tech.id).
 * 4. Tracks version changes ONLY when both adjacent scans expose detectable versions.
 * 5. Absence of a technology in a scan is labeled 'not detected in that scan';
 *    NEVER claims a technology was definitively removed or uninstalled.
 * 6. Preserves direct/inferred detection types and confidence scores as historical records.
 * 7. Never mutates input scan objects. Pure and idempotent.
 * 8. Never produces subjective health scores, outdatedness claims, or automated recommendations.
 */

import {
  ScanResult,
  DetectedTechnology,
  TechCategory,
  ConfidenceTier,
} from '../../engine/types';
import { getDomainKey } from '../../extension/storage/history';

export interface AddedTechnologyDelta {
  readonly id: string;
  readonly name: string;
  readonly category: TechCategory;
  readonly version?: string;
  readonly confidenceScore: number;
  readonly confidenceTier: ConfidenceTier;
  readonly detectionType: 'direct' | 'inferred';
}

export interface NoLongerDetectedDelta {
  readonly id: string;
  readonly name: string;
  readonly category: TechCategory;
  readonly lastDetectedVersion?: string;
  readonly lastConfidenceScore: number;
  readonly lastConfidenceTier: ConfidenceTier;
  readonly lastDetectionType: 'direct' | 'inferred';
}

export interface VersionChangeDelta {
  readonly id: string;
  readonly name: string;
  readonly category: TechCategory;
  readonly previousVersion: string;
  readonly currentVersion: string;
}

export interface ConfidenceChangeDelta {
  readonly id: string;
  readonly name: string;
  readonly category: TechCategory;
  readonly previousScore: number;
  readonly currentScore: number;
  readonly previousTier: ConfidenceTier;
  readonly currentTier: ConfidenceTier;
  readonly previousType: 'direct' | 'inferred';
  readonly currentType: 'direct' | 'inferred';
}

export interface TimelineTransitionDelta {
  /** Technologies detected in current scan that were not detected in the immediately preceding scan */
  readonly added: readonly AddedTechnologyDelta[];
  /** Technologies detected in preceding scan that were not detected in current scan */
  readonly noLongerDetected: readonly NoLongerDetectedDelta[];
  /** Technologies detected in both scans where both expose versions and version strings differ */
  readonly versionChanges: readonly VersionChangeDelta[];
  /** Technologies detected in both scans where confidence score, tier, or detection type changed */
  readonly confidenceChanges: readonly ConfidenceChangeDelta[];
  /** Number of technologies detected in both scans with unchanged presence */
  readonly persistedCount: number;
  /** True if there were zero presence changes and zero version changes */
  readonly isIdenticalToPrevious: boolean;
}

export interface TimelineSnapshotPoint {
  readonly index: number;
  readonly scan: ScanResult;
  readonly timestamp: number;
  readonly totalTechnologies: number;
  readonly isBaseline: boolean;
  readonly deltaFromPrevious?: TimelineTransitionDelta;
}

export interface TechnologyHistoryPoint {
  readonly scanId: string;
  readonly timestamp: number;
  readonly detected: boolean;
  readonly version?: string;
  readonly confidenceScore?: number;
  readonly confidenceTier?: ConfidenceTier;
  readonly detectionType?: 'direct' | 'inferred';
}

export interface TechnologyTimelineEntry {
  readonly id: string;
  readonly name: string;
  readonly category: TechCategory;
  readonly firstSeenTimestamp: number;
  readonly lastSeenTimestamp: number;
  readonly totalDetections: number;
  readonly isCurrentlyDetected: boolean;
  readonly currentVersion?: string;
  readonly history: readonly TechnologyHistoryPoint[];
}

export interface DomainStackTimeline {
  readonly domain: string;
  readonly canonicalUrl: string;
  readonly firstScanTimestamp: number;
  readonly lastScanTimestamp: number;
  readonly totalScans: number;
  /** Chronologically sorted scan snapshots (index 0 is oldest, index N-1 is newest) */
  readonly snapshots: readonly TimelineSnapshotPoint[];
  /** Catalog of all distinct technologies ever observed on this domain */
  readonly technologies: readonly TechnologyTimelineEntry[];
  readonly summary: {
    readonly totalUniqueTechnologiesObserved: number;
    readonly totalVersionChangesObserved: number;
    readonly currentlyDetectedCount: number;
    readonly netChange: number;
  };
}

export interface AvailableTimelineDomain {
  readonly domain: string;
  readonly scanCount: number;
  readonly firstTimestamp: number;
  readonly latestTimestamp: number;
  readonly latestTechCount: number;
}

/**
 * Extracts and sanitizes domain key from a scan result.
 */
export function extractDomainFromScan(scan: ScanResult): string {
  if (!scan) return 'unknown';
  if (scan.domain && typeof scan.domain === 'string') {
    return getDomainKey(scan.domain);
  }
  if (scan.url && typeof scan.url === 'string') {
    return getDomainKey(scan.url);
  }
  return 'unknown';
}

/**
 * Returns a summary list of all available domains in history that have scans.
 */
export function getAvailableTimelineDomains(
  history: readonly ScanResult[]
): AvailableTimelineDomain[] {
  if (!Array.isArray(history) || history.length === 0) return [];

  const groups = new Map<string, ScanResult[]>();

  for (const scan of history) {
    if (!scan || typeof scan !== 'object') continue;
    const domain = extractDomainFromScan(scan);
    if (!domain || domain === 'unknown') continue;

    const list = groups.get(domain) || [];
    list.push(scan);
    groups.set(domain, list);
  }

  const result: AvailableTimelineDomain[] = [];

  for (const [domain, scans] of groups.entries()) {
    // Sort scans chronologically ascending
    const sorted = [...scans].sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
    const first = sorted[0];
    const latest = sorted[sorted.length - 1];

    result.push({
      domain,
      scanCount: sorted.length,
      firstTimestamp: first?.timestamp || 0,
      latestTimestamp: latest?.timestamp || 0,
      latestTechCount: Array.isArray(latest?.technologies) ? latest.technologies.length : 0,
    });
  }

  // Sort domains: domains with multiple scans first, then by latest timestamp descending
  return result.sort((a, b) => {
    if (a.scanCount > 1 && b.scanCount <= 1) return -1;
    if (b.scanCount > 1 && a.scanCount <= 1) return 1;
    return b.latestTimestamp - a.latestTimestamp;
  });
}

/**
 * Computes transition delta between two chronologically adjacent scans (from previous to current).
 */
export function computeTimelineTransition(
  prevScan: ScanResult,
  currScan: ScanResult
): TimelineTransitionDelta {
  const prevTechs = Array.isArray(prevScan?.technologies) ? prevScan.technologies : [];
  const currTechs = Array.isArray(currScan?.technologies) ? currScan.technologies : [];

  const prevMap = new Map<string, DetectedTechnology>();
  for (const t of prevTechs) {
    if (t && typeof t.id === 'string') {
      prevMap.set(t.id, t);
    }
  }

  const currMap = new Map<string, DetectedTechnology>();
  for (const t of currTechs) {
    if (t && typeof t.id === 'string') {
      currMap.set(t.id, t);
    }
  }

  const added: AddedTechnologyDelta[] = [];
  const noLongerDetected: NoLongerDetectedDelta[] = [];
  const versionChanges: VersionChangeDelta[] = [];
  const confidenceChanges: ConfidenceChangeDelta[] = [];
  let persistedCount = 0;

  // 1. Check newly added technologies
  for (const [id, curr] of currMap.entries()) {
    if (!prevMap.has(id)) {
      added.push({
        id,
        name: curr.name || id,
        category: curr.category,
        version: curr.version,
        confidenceScore: curr.confidenceScore ?? 100,
        confidenceTier: curr.confidenceTier || 'high',
        detectionType: curr.detectionType === 'inferred' ? 'inferred' : 'direct',
      });
    } else {
      persistedCount++;
      const prev = prevMap.get(id)!;

      // 2. Check version changes strictly when BOTH expose versions
      const prevVer = prev.version?.trim();
      const currVer = curr.version?.trim();
      if (prevVer && currVer && prevVer !== currVer) {
        versionChanges.push({
          id,
          name: curr.name || prev.name || id,
          category: curr.category || prev.category,
          previousVersion: prevVer,
          currentVersion: currVer,
        });
      }

      // 3. Check confidence or detection type changes
      const prevScore = prev.confidenceScore ?? 100;
      const currScore = curr.confidenceScore ?? 100;
      const prevTier = prev.confidenceTier || 'high';
      const currTier = curr.confidenceTier || 'high';
      const prevType: 'direct' | 'inferred' = prev.detectionType === 'inferred' ? 'inferred' : 'direct';
      const currType: 'direct' | 'inferred' = curr.detectionType === 'inferred' ? 'inferred' : 'direct';

      if (prevScore !== currScore || prevTier !== currTier || prevType !== currType) {
        confidenceChanges.push({
          id,
          name: curr.name || prev.name || id,
          category: curr.category || prev.category,
          previousScore: prevScore,
          currentScore: currScore,
          previousTier: prevTier,
          currentTier: currTier,
          previousType: prevType,
          currentType: currType,
        });
      }
    }
  }

  // 4. Check technologies that were in previous scan but not in current scan
  for (const [id, prev] of prevMap.entries()) {
    if (!currMap.has(id)) {
      noLongerDetected.push({
        id,
        name: prev.name || id,
        category: prev.category,
        lastDetectedVersion: prev.version,
        lastConfidenceScore: prev.confidenceScore ?? 100,
        lastConfidenceTier: prev.confidenceTier || 'high',
        lastDetectionType: prev.detectionType === 'inferred' ? 'inferred' : 'direct',
      });
    }
  }

  // Sort lists deterministically by technology name
  added.sort((a, b) => a.name.localeCompare(b.name));
  noLongerDetected.sort((a, b) => a.name.localeCompare(b.name));
  versionChanges.sort((a, b) => a.name.localeCompare(b.name));
  confidenceChanges.sort((a, b) => a.name.localeCompare(b.name));

  const isIdenticalToPrevious =
    added.length === 0 &&
    noLongerDetected.length === 0 &&
    versionChanges.length === 0;

  return {
    added,
    noLongerDetected,
    versionChanges,
    confidenceChanges,
    persistedCount,
    isIdenticalToPrevious,
  };
}

/**
 * Builds a deterministic chronological Stack Timeline for a specific website domain.
 */
export function buildStackTimelineForDomain(
  history: readonly ScanResult[],
  targetDomain?: string
): DomainStackTimeline | null {
  if (!Array.isArray(history) || history.length === 0) return null;

  // Filter scans for target domain (or pick the domain of the first scan if not specified)
  const normalizedTarget = targetDomain ? getDomainKey(targetDomain) : null;

  const validScans = history.filter((scan) => {
    if (!scan || typeof scan !== 'object') return false;
    const d = extractDomainFromScan(scan);
    if (!d || d === 'unknown') return false;
    if (normalizedTarget) {
      return d === normalizedTarget;
    }
    return true;
  });

  if (validScans.length === 0) return null;

  // If targetDomain was not provided, determine the domain from the first matched scan
  const domain = normalizedTarget || extractDomainFromScan(validScans[0]);

  // Filter strictly by resolved domain
  const domainScans = validScans.filter((s) => extractDomainFromScan(s) === domain);
  if (domainScans.length === 0) return null;

  // Deduplicate identical scans if any (same scan id or identical timestamp and technologies)
  const seenIds = new Set<string>();
  const uniqueScans: ScanResult[] = [];
  for (const s of domainScans) {
    const key = String(s.id || s.timestamp);
    if (!seenIds.has(key)) {
      seenIds.add(key);
      uniqueScans.push(s);
    }
  }

  // Sort strictly in chronological ascending order (oldest to newest) with deterministic tie-breaking
  uniqueScans.sort((a, b) => {
    const timeDiff = (a.timestamp || 0) - (b.timestamp || 0);
    if (timeDiff !== 0) return timeDiff;
    return String(a.id || '').localeCompare(String(b.id || ''));
  });

  const snapshots: TimelineSnapshotPoint[] = [];
  let totalVersionChangesObserved = 0;

  for (let i = 0; i < uniqueScans.length; i++) {
    const scan = uniqueScans[i];
    const techCount = Array.isArray(scan.technologies) ? scan.technologies.length : 0;

    if (i === 0) {
      // Baseline snapshot
      snapshots.push({
        index: 0,
        scan,
        timestamp: scan.timestamp || 0,
        totalTechnologies: techCount,
        isBaseline: true,
      });
    } else {
      const prevScan = uniqueScans[i - 1];
      const delta = computeTimelineTransition(prevScan, scan);
      totalVersionChangesObserved += delta.versionChanges.length;

      snapshots.push({
        index: i,
        scan,
        timestamp: scan.timestamp || 0,
        totalTechnologies: techCount,
        isBaseline: false,
        deltaFromPrevious: delta,
      });
    }
  }

  // 3. Aggregate full technology presence across all snapshots
  const techMap = new Map<
    string,
    {
      id: string;
      name: string;
      category: TechCategory;
      firstSeen: number;
      lastSeen: number;
      detections: number;
      currentVer?: string;
      history: TechnologyHistoryPoint[];
    }
  >();

  for (const snap of snapshots) {
    const scanTechs = Array.isArray(snap.scan.technologies) ? snap.scan.technologies : [];
    const scanTechMap = new Map<string, DetectedTechnology>();
    for (const t of scanTechs) {
      if (t?.id) scanTechMap.set(t.id, t);
    }

    // Register all techs present in this scan
    for (const [id, t] of scanTechMap.entries()) {
      const existing = techMap.get(id);
      if (!existing) {
        techMap.set(id, {
          id,
          name: t.name || id,
          category: t.category,
          firstSeen: snap.timestamp,
          lastSeen: snap.timestamp,
          detections: 1,
          currentVer: t.version,
          history: [
            {
              scanId: String(snap.scan.id || snap.timestamp),
              timestamp: snap.timestamp,
              detected: true,
              version: t.version,
              confidenceScore: t.confidenceScore,
              confidenceTier: t.confidenceTier,
              detectionType: t.detectionType === 'inferred' ? 'inferred' : 'direct',
            },
          ],
        });
      } else {
        existing.lastSeen = snap.timestamp;
        existing.detections += 1;
        existing.currentVer = t.version || existing.currentVer;
        existing.history.push({
          scanId: String(snap.scan.id || snap.timestamp),
          timestamp: snap.timestamp,
          detected: true,
          version: t.version,
          confidenceScore: t.confidenceScore,
          confidenceTier: t.confidenceTier,
          detectionType: t.detectionType === 'inferred' ? 'inferred' : 'direct',
        });
      }
    }

    // Record 'detected: false' for techs known from other scans that are absent in this scan
    for (const [id, entry] of techMap.entries()) {
      if (!scanTechMap.has(id)) {
        // Add absent history record only if not already recorded for this scan
        const alreadyRecorded = entry.history.some(
          (h) => h.scanId === String(snap.scan.id || snap.timestamp)
        );
        if (!alreadyRecorded) {
          entry.history.push({
            scanId: String(snap.scan.id || snap.timestamp),
            timestamp: snap.timestamp,
            detected: false,
          });
        }
      }
    }
  }

  const latestScan = snapshots[snapshots.length - 1];
  const firstScan = snapshots[0];
  const latestTechIds = new Set(
    (Array.isArray(latestScan?.scan?.technologies) ? latestScan.scan.technologies : [])
      .map((t) => t?.id)
      .filter(Boolean)
  );

  const technologies: TechnologyTimelineEntry[] = Array.from(techMap.values())
    .map((entry) => ({
      id: entry.id,
      name: entry.name,
      category: entry.category,
      firstSeenTimestamp: entry.firstSeen,
      lastSeenTimestamp: entry.lastSeen,
      totalDetections: entry.detections,
      isCurrentlyDetected: latestTechIds.has(entry.id),
      currentVersion: entry.currentVer,
      history: entry.history.sort((a, b) => a.timestamp - b.timestamp),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const firstTechCount = firstScan.totalTechnologies;
  const latestTechCount = latestScan.totalTechnologies;

  return {
    domain,
    canonicalUrl: latestScan.scan.url || `https://${domain}`,
    firstScanTimestamp: firstScan.timestamp,
    lastScanTimestamp: latestScan.timestamp,
    totalScans: snapshots.length,
    snapshots,
    technologies,
    summary: {
      totalUniqueTechnologiesObserved: technologies.length,
      totalVersionChangesObserved,
      currentlyDetectedCount: latestTechCount,
      netChange: latestTechCount - firstTechCount,
    },
  };
}
