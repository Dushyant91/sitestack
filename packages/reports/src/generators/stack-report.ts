/**
 * SiteStack Expansion v1 — Website Stack Report Generator
 * Location: packages/reports/src/generators/stack-report.ts
 *
 * Compiles a ScanSnapshot into an executive, publication-ready
 * Technology Stack Report conforming to ReportModel Schema v3.0.0.
 *
 * STRICT INVARIANTS:
 * 1. 100% self-contained HTML: zero external scripts, fonts, images, or CDN dependencies.
 * 2. Complete transparency: clearly distinguishes direct from inferred detections.
 * 3. Never implies missing version strings mean software is outdated.
 * 4. Never introduces subjective security, risk, or modernization scores.
 * 5. Explicitly notes non-exhaustive, client-signal scope.
 * 6. Never mutates input scan records.
 */

import {
  ScanSnapshot,
  ReportModel,
  ReportRedactionConfig,
  ReportSection,
} from '../../../contracts/src/types';
import { redactSnapshot, DEFAULT_REDACTION_CONFIG } from '../redaction';

export interface GenerateStackReportOptions {
  title?: string;
  author?: string;
  organization?: string;
  redaction?: Partial<ReportRedactionConfig>;
}

export function escapeHtml(str?: string | null): string {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * Builds a ReportModel and publication-ready HTML presentation for a website technology stack audit.
 */
export function generateStackReport(
  rawSnapshot: ScanSnapshot,
  options: GenerateStackReportOptions = {}
): { model: ReportModel; html: string } {
  const redactionConfig: ReportRedactionConfig = {
    ...DEFAULT_REDACTION_CONFIG,
    ...options.redaction,
  };

  const snapshot = redactSnapshot(rawSnapshot, redactionConfig);
  const now = Date.now();
  const reportId = `rep_stack_${snapshot.target.domain.replace(/[^a-z0-9]/g, '_')}_${now}`;
  const title =
    options.title ||
    `Technology Stack Report — ${snapshot.target.displayName || snapshot.target.domain}`;

  // Categorize technologies deterministically
  const categoriesMap = new Map<string, typeof snapshot.technologies>();
  for (const tech of snapshot.technologies) {
    const list = categoriesMap.get(tech.category) || [];
    list.push(tech);
    categoriesMap.set(tech.category, list);
  }

  const sections: ReportSection[] = [
    {
      id: 'sec_summary',
      title: 'Executive Summary',
      summary: `Identified ${snapshot.stats.total} total technologies on ${snapshot.target.domain} (${snapshot.stats.high} High confidence, ${snapshot.stats.medium} Medium confidence, ${snapshot.stats.inferred} Inferred architectural relationships).`,
    },
    {
      id: 'sec_technologies',
      title: 'Technology Inventory',
      summary: `Categorized across ${categoriesMap.size} distinct functional layers.`,
    },
    {
      id: 'sec_methodology',
      title: 'Methodology & Transparency',
      summary:
        'Client-accessible browser signal evaluation standards, version disclosures, and non-exhaustive scope boundaries.',
    },
  ];

  const model: ReportModel = {
    id: reportId,
    title,
    type: 'website_stack',
    generatedAt: now,
    author: options.author || 'SiteStack Automated Intelligence',
    organization: options.organization || 'SiteStack',
    target: snapshot.target,
    snapshot,
    redactionConfig,
    sections,
  };

  const html = renderStackReportHtml(model);
  return { model, html };
}

/**
 * Renders an executive, self-contained HTML document with zero external dependencies.
 */
export function renderStackReportHtml(report: ReportModel): string {
  const snapshot = report.snapshot!;
  const target = report.target;

  // Render technology categories
  const categoriesMap = new Map<string, typeof snapshot.technologies>();
  for (const tech of snapshot.technologies) {
    const list = categoriesMap.get(tech.category) || [];
    list.push(tech);
    categoriesMap.set(tech.category, list);
  }

  // Category breakdown list
  const categoryBreakdown = Array.from(categoriesMap.entries())
    .sort((a, b) => b[1].length - a[1].length)
    .map(
      ([cat, items]) =>
        `<span class="cat-pill">${escapeHtml(cat)}: <strong>${items.length}</strong></span>`
    )
    .join(' ');

  let categoriesHtml = '';
  for (const [category, techs] of Array.from(categoriesMap.entries()).sort((a, b) =>
    a[0].localeCompare(b[0])
  )) {
    const techCards = techs
      .map((t) => {
        const tierClass =
          t.confidenceTier === 'high'
            ? 'tier-high'
            : t.confidenceTier === 'medium'
            ? 'tier-medium'
            : 'tier-low';

        const detectionClass =
          t.detectionType === 'inferred' ? 'det-inferred' : 'det-direct';

        const detectionLabel =
          t.detectionType === 'inferred'
            ? `Inferred (Prerequisite of ${escapeHtml(t.parentDependency || 'Parent Framework')})`
            : 'Direct Observation';

        const versionHtml = t.version
          ? `<span class="version-badge font-mono">v${escapeHtml(t.version)}</span>`
          : `<span class="version-undetected font-mono">Undetected</span>`;

        const evidenceItems = (t.evidence || [])
          .map(
            (ev) => `
            <div class="evidence-row font-mono">
              <span class="evidence-type">${escapeHtml(ev.type)}</span>
              <span class="evidence-source">${escapeHtml(ev.source)}</span>
              ${
                ev.matchedValue && ev.matchedValue !== 'present'
                  ? `<span class="evidence-match font-bold">→ ${escapeHtml(ev.matchedValue)}</span>`
                  : ''
              }
              <span class="evidence-weight">+${ev.weight} pts</span>
            </div>
          `
          )
          .join('');

        return `
        <div class="tech-card">
          <div class="tech-header">
            <div>
              <h4 class="tech-title">
                ${escapeHtml(t.name)}
                ${versionHtml}
              </h4>
              <p class="tech-desc">${escapeHtml(t.description || '')}</p>
            </div>
            <div class="badges-group">
              <span class="badge ${tierClass}">
                ${escapeHtml(t.confidenceTier.toUpperCase())} • ${t.confidenceScore}%
              </span>
              <span class="badge ${detectionClass}">
                ${escapeHtml(detectionLabel)}
              </span>
            </div>
          </div>

          ${
            t.confidenceReason
              ? `<div class="confidence-reason"><em>${escapeHtml(t.confidenceReason)}</em></div>`
              : ''
          }

          ${
            t.evidence && t.evidence.length > 0
              ? `
            <div class="evidence-section">
              <div class="evidence-header">Verified Detection Signals (${t.evidence.length})</div>
              ${evidenceItems}
            </div>
          `
              : ''
          }
        </div>
      `;
      })
      .join('');

    categoriesHtml += `
      <section class="category-block">
        <h3 class="category-title">
          <span class="category-dot"></span>
          ${escapeHtml(category)} <span class="category-count">(${techs.length})</span>
        </h3>
        <div class="tech-grid">
          ${techCards}
        </div>
      </section>
    `;
  }

  const scanDateFormatted = new Date(snapshot.timestamp || report.generatedAt).toUTCString();

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(report.title)}</title>
  <style>
    /* ==========================================================================
       SiteStack Executive Technology Stack Report - Self-Contained Stylesheet
       Zero external scripts, zero external fonts, zero CDN dependencies.
       ========================================================================== */
    *, *::before, *::after {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }

    body {
      background-color: #f8fafc;
      color: #0f172a;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      font-size: 14px;
      line-height: 1.5;
      padding: 24px 16px;
      -webkit-font-smoothing: antialiased;
    }

    .font-mono {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
    }

    .font-bold {
      font-weight: 700;
    }

    .report-container {
      max-width: 1040px;
      margin: 0 auto;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      overflow: hidden;
      box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05), 0 2px 4px -2px rgba(0, 0, 0, 0.05);
    }

    /* Header */
    .report-header {
      background-color: #090a0f;
      color: #f8fafc;
      padding: 28px 32px;
    }

    .header-top {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      flex-wrap: wrap;
    }

    .report-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background: rgba(99, 102, 241, 0.15);
      border: 1px solid rgba(99, 102, 241, 0.3);
      color: #a5b4fc;
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      padding: 4px 10px;
      border-radius: 6px;
      margin-bottom: 8px;
    }

    .report-title {
      font-size: 24px;
      font-weight: 800;
      letter-spacing: -0.02em;
      color: #ffffff;
    }

    .report-target {
      font-size: 13px;
      color: #94a3b8;
      margin-top: 4px;
    }

    .report-target a {
      color: #818cf8;
      text-decoration: underline;
    }

    .btn-print {
      background: #4f46e5;
      color: #ffffff;
      border: 1px solid #6366f1;
      padding: 8px 16px;
      font-size: 12px;
      font-weight: 600;
      border-radius: 8px;
      cursor: pointer;
      transition: background 0.15s ease;
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }

    .btn-print:hover {
      background: #4338ca;
    }

    /* Metrics Bar */
    .metrics-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
      gap: 12px;
      margin-top: 24px;
      padding-top: 20px;
      border-top: 1px solid rgba(255, 255, 255, 0.1);
    }

    .metric-card {
      background: rgba(255, 255, 255, 0.04);
      border: 1px solid rgba(255, 255, 255, 0.07);
      border-radius: 8px;
      padding: 10px 14px;
    }

    .metric-label {
      font-size: 11px;
      color: #94a3b8;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }

    .metric-val {
      font-size: 20px;
      font-weight: 800;
      color: #ffffff;
      margin-top: 2px;
    }

    .metric-high { color: #34d399; }
    .metric-med { color: #fbbf24; }
    .metric-low { color: #94a3b8; }
    .metric-inf { color: #c084fc; }

    /* Metadata Bar */
    .metadata-bar {
      background: #f1f5f9;
      border-bottom: 1px solid #e2e8f0;
      padding: 10px 32px;
      font-size: 11px;
      color: #475569;
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 12px;
    }

    /* Main Content */
    .report-main {
      padding: 32px;
    }

    .section-title {
      font-size: 17px;
      font-weight: 800;
      color: #0f172a;
      margin-bottom: 12px;
      letter-spacing: -0.01em;
    }

    .summary-box {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 16px 20px;
      margin-bottom: 24px;
    }

    .summary-text {
      font-size: 13px;
      color: #334155;
      line-height: 1.6;
    }

    .breakdown-row {
      margin-top: 12px;
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    .cat-pill {
      font-size: 11px;
      font-family: ui-monospace, monospace;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 2px 8px;
      color: #334155;
    }

    /* Category Blocks & Tech Cards */
    .category-block {
      margin-bottom: 32px;
    }

    .category-title {
      font-size: 14px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: #1e293b;
      margin-bottom: 12px;
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .category-dot {
      width: 8px;
      height: 8px;
      background: #4f46e5;
      border-radius: 50%;
    }

    .category-count {
      font-size: 12px;
      font-weight: 500;
      color: #64748b;
    }

    .tech-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(440px, 1fr));
      gap: 14px;
    }

    .tech-card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 16px;
      box-shadow: 0 1px 3px 0 rgba(0, 0, 0, 0.03);
    }

    .tech-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 12px;
    }

    .tech-title {
      font-size: 15px;
      font-weight: 700;
      color: #0f172a;
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .version-badge {
      font-size: 11px;
      font-weight: 600;
      background: #f1f5f9;
      border: 1px solid #cbd5e1;
      padding: 1px 6px;
      border-radius: 4px;
      color: #334155;
    }

    .version-undetected {
      font-size: 10px;
      color: #94a3b8;
      font-style: italic;
    }

    .tech-desc {
      font-size: 12px;
      color: #64748b;
      margin-top: 4px;
      line-height: 1.4;
    }

    .badges-group {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 4px;
      flex-shrink: 0;
    }

    .badge {
      display: inline-block;
      font-size: 10px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.03em;
      padding: 2px 8px;
      border-radius: 6px;
      border: 1px solid transparent;
      white-space: nowrap;
    }

    .tier-high {
      background: #ecfdf5;
      color: #065f46;
      border-color: #a7f3d0;
    }

    .tier-medium {
      background: #fffbeb;
      color: #92400e;
      border-color: #fde68a;
    }

    .tier-low {
      background: #f8fafc;
      color: #475569;
      border-color: #e2e8f0;
    }

    .det-direct {
      background: #eff6ff;
      color: #1e40af;
      border-color: #bfdbfe;
    }

    .det-inferred {
      background: #f5f3ff;
      color: #5b21b6;
      border-color: #ddd6fe;
    }

    .confidence-reason {
      font-size: 11px;
      color: #64748b;
      margin-top: 8px;
      line-height: 1.4;
      background: #f8fafc;
      padding: 6px 10px;
      border-radius: 6px;
      border: 1px solid #f1f5f9;
    }

    .evidence-section {
      margin-top: 10px;
      padding-top: 8px;
      border-top: 1px solid #f1f5f9;
    }

    .evidence-header {
      font-size: 10px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: #94a3b8;
      margin-bottom: 6px;
    }

    .evidence-row {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 11px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      padding: 4px 8px;
      border-radius: 4px;
      margin-bottom: 4px;
      overflow: hidden;
    }

    .evidence-type {
      font-size: 9px;
      font-weight: 800;
      text-transform: uppercase;
      background: #e2e8f0;
      color: #334155;
      padding: 1px 5px;
      border-radius: 3px;
      flex-shrink: 0;
    }

    .evidence-source {
      color: #334155;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      flex: 1;
    }

    .evidence-match {
      color: #4f46e5;
      font-size: 10px;
      flex-shrink: 0;
    }

    .evidence-weight {
      color: #059669;
      font-weight: 700;
      font-size: 10px;
      flex-shrink: 0;
      margin-left: auto;
    }

    /* Transparency Section */
    .transparency-section {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 20px;
      margin-top: 32px;
    }

    .transparency-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
      gap: 16px;
      margin-top: 12px;
    }

    .transparency-item h5 {
      font-size: 12px;
      font-weight: 700;
      color: #1e293b;
      margin-bottom: 4px;
    }

    .transparency-item p {
      font-size: 11px;
      color: #64748b;
      line-height: 1.5;
    }

    /* Footer */
    .report-footer {
      background: #f8fafc;
      border-top: 1px solid #e2e8f0;
      padding: 20px;
      text-align: center;
      font-size: 11px;
      color: #64748b;
    }

    /* Print Styles */
    @media print {
      body {
        background: #ffffff !important;
        color: #000000 !important;
        padding: 0 !important;
        font-size: 10pt;
      }

      .no-print {
        display: none !important;
      }

      .report-container {
        border: none !important;
        box-shadow: none !important;
        max-width: 100% !important;
      }

      .report-header {
        background: #0f172a !important;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }

      .tech-card {
        page-break-inside: avoid;
        break-inside: avoid;
        box-shadow: none !important;
        border: 1px solid #cbd5e1 !important;
      }

      .category-block {
        page-break-inside: avoid;
        break-inside: avoid;
      }
    }
  </style>
</head>
<body>
  <div class="report-container">
    <!-- Header -->
    <header class="report-header">
      <div class="header-top">
        <div>
          <div class="report-pill">
            SiteStack Technology Audit Report
          </div>
          <h1 class="report-title">${escapeHtml(report.title)}</h1>
          <p class="report-target font-mono">
            Target Domain: <a href="${escapeHtml(target.canonicalUrl)}">${escapeHtml(target.domain)}</a>
          </p>
        </div>
        <div class="no-print">
          <button onclick="window.print()" class="btn-print">
            Print / Save as PDF
          </button>
        </div>
      </div>

      <!-- Metrics Bar -->
      <div class="metrics-grid">
        <div class="metric-card">
          <div class="metric-label">Total Detected</div>
          <div class="metric-val">${snapshot.stats.total}</div>
        </div>
        <div class="metric-card">
          <div class="metric-label">High Confidence</div>
          <div class="metric-val metric-high">${snapshot.stats.high}</div>
        </div>
        <div class="metric-card">
          <div class="metric-label">Medium Confidence</div>
          <div class="metric-val metric-med">${snapshot.stats.medium}</div>
        </div>
        <div class="metric-card">
          <div class="metric-label">Low Confidence</div>
          <div class="metric-val metric-low">${snapshot.stats.low}</div>
        </div>
        <div class="metric-card">
          <div class="metric-label">Inferred Architecture</div>
          <div class="metric-val metric-inf">${snapshot.stats.inferred}</div>
        </div>
      </div>
    </header>

    <!-- Metadata Details Bar -->
    <div class="metadata-bar font-mono">
      <div><strong>Scanned:</strong> ${escapeHtml(scanDateFormatted)}</div>
      <div><strong>Engine Latency:</strong> ${snapshot.timing.engineDurationMs}ms</div>
      <div><strong>Author:</strong> ${escapeHtml(report.author || 'SiteStack')}</div>
      <div><strong>Report ID:</strong> ${escapeHtml(report.id)}</div>
    </div>

    <!-- Content Sections -->
    <main class="report-main">
      <!-- 1. Executive Summary -->
      <div class="summary-box">
        <h2 class="section-title">Executive Summary</h2>
        <p class="summary-text">
          This report presents a factual, evidence-based inventory of client-accessible technologies observed on
          <strong class="font-bold">${escapeHtml(target.domain)}</strong> (${escapeHtml(target.canonicalUrl)}).
          Evaluations reflect corroboration across DOM elements, JavaScript runtime globals, network asset deliveries,
          and HTTP response headers against SiteStack's 80 verified canonical definitions.
        </p>

        ${
          categoriesMap.size > 0
            ? `<div class="breakdown-row">${categoryBreakdown}</div>`
            : ''
        }
      </div>

      <!-- 2. Detected Technology Layers -->
      <div>
        <h2 class="section-title">Technology Inventory</h2>
        ${categoriesHtml || '<p style="color: #64748b; font-style: italic; padding: 12px 0;">No technologies were detected on this page.</p>'}
      </div>

      <!-- 3. Transparency & Methodology -->
      <div class="transparency-section">
        <h2 class="section-title">Detection Methodology & Transparency</h2>
        <div class="transparency-grid">
          <div class="transparency-item">
            <h5>Direct vs. Inferred Detections</h5>
            <p>
              Technologies marked as <em>Direct</em> were observed directly through in-memory globals, DOM nodes, or network requests.
              Technologies marked as <em>Inferred</em> represent verified architectural prerequisites (e.g. React when Next.js is confirmed).
            </p>
          </div>
          <div class="transparency-item">
            <h5>Version Transparency</h5>
            <p>
              When a version is listed as <em>Undetected</em>, production client bundles do not expose a reliable version string.
              SiteStack avoids guessing and does not infer that missing version data indicates outdated software.
            </p>
          </div>
          <div class="transparency-item">
            <h5>Non-Exhaustive Scope</h5>
            <p>
              This report reflects client-accessible technologies evaluated against SiteStack's canonical catalog.
              It does not inspect private backend databases or unexposed cloud infrastructure, and should not be construed as an exhaustive inventory of all internal systems.
            </p>
          </div>
          <div class="transparency-item">
            <h5>Objective Factual Standards</h5>
            <p>
              All confidence tiers are derived deterministically from multi-class signal corroboration and calibrated ceilings.
              SiteStack does not compute subjective security, vulnerability, or modernization scores.
            </p>
          </div>
        </div>
      </div>
    </main>

    <!-- Footer -->
    <footer class="report-footer">
      Generated locally by SiteStack Technology Intelligence Engine • 100% Local-First Browser Execution • Zero Telemetry
    </footer>
  </div>
</body>
</html>`;
}
