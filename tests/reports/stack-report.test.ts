import { describe, it, expect } from 'vitest';
import { generateStackReport } from '../../packages/reports/src/generators/stack-report';
import { migrateToScanSnapshot } from '../../packages/contracts/src/migration';
import { ScanSnapshot } from '../../packages/contracts/src/types';
import { ScanResult } from '../../src/engine/types';

describe('Executive Stack Report MVP (packages/reports)', () => {
  const sampleSnapshot: ScanSnapshot = {
    schemaVersion: '3.0.0',
    id: 'snap_test_123',
    timestamp: 1700000000000,
    scope: 'single_page',
    relationships: [],
    target: {
      id: 'site_example_com',
      domain: 'example.com',
      rootDomain: 'example.com',
      displayName: 'Example Site',
      canonicalUrl: 'https://example.com/blog',
      firstSeenTimestamp: 1690000000000,
      lastScannedTimestamp: 1700000000000,
    },
    technologies: [
      {
        id: 'nextjs',
        name: 'Next.js',
        category: 'framework',
        version: '14.2.3',
        confidenceScore: 98,
        confidenceTier: 'high',
        detectionType: 'direct',
        confidenceReason: 'Verified by window.__NEXT_DATA__ and production static asset paths.',
        evidence: [
          {
            type: 'global',
            source: 'window.__NEXT_DATA__',
            matchedValue: 'present',
            weight: 60,
          },
          {
            type: 'resource',
            source: '/_next/static/chunks/main.js',
            matchedValue: '/_next/static/',
            weight: 38,
          },
        ],
        website: 'https://nextjs.org',
        icon: '',
        description: 'React Framework for Production',
      },
      {
        id: 'react',
        name: 'React',
        category: 'library',
        version: '18.3.1',
        confidenceScore: 85,
        confidenceTier: 'high',
        detectionType: 'inferred',
        parentDependency: 'Next.js',
        confidenceReason: 'Inferred dependency of Next.js',
        evidence: [
          {
            type: 'inferred',
            source: 'Inferred dependency of Next.js',
            weight: 85,
          },
        ],
        website: 'https://react.dev',
        icon: '',
        description: 'UI Component Library',
      },
      {
        id: 'tailwind',
        name: 'Tailwind CSS',
        category: 'framework',
        version: undefined, // Undetected version
        confidenceScore: 50,
        confidenceTier: 'medium',
        detectionType: 'direct',
        confidenceReason: 'CSS utility classes observed in DOM',
        evidence: [
          {
            type: 'dom',
            source: 'div.flex.items-center.justify-between',
            weight: 50,
          },
        ],
        website: 'https://tailwindcss.com',
        icon: '',
        description: 'Utility-first CSS framework',
      },
    ],
    stats: {
      total: 3,
      high: 2,
      medium: 1,
      low: 0,
      inferred: 1,
    },
    timing: {
      engineDurationMs: 1.25,
      totalDurationMs: 8.5,
    },
    metadata: {
      sanitizedUrl: 'https://example.com/blog',
      extensionVersion: '1.1.2',
    },
  };

  it('generates a valid ReportModel and HTML document from a ScanSnapshot', () => {
    const { model, html } = generateStackReport(sampleSnapshot, {
      author: 'Audit Consultant',
      organization: 'Tech Audits LLC',
    });

    expect(model.id).toMatch(/^rep_stack_example_com_\d+$/);
    expect(model.title).toBe('Technology Stack Report — Example Site');
    expect(model.type).toBe('website_stack');
    expect(model.author).toBe('Audit Consultant');
    expect(model.organization).toBe('Tech Audits LLC');
    expect(model.target.domain).toBe('example.com');
    expect(model.sections).toHaveLength(3);

    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('<html lang="en">');
    expect(html).toContain('Technology Stack Report — Example Site');
    expect(html).toContain('</html>');
  });

  it('generates an executive summary with domain, URL, timestamp, total count, and category breakdown', () => {
    const { html } = generateStackReport(sampleSnapshot);

    // Domain & URL
    expect(html).toContain('example.com');
    expect(html).toContain('https://example.com/blog');

    // Metrics grid
    expect(html).toContain('<div class="metric-label">Total Detected</div>');
    expect(html).toContain('<div class="metric-val">3</div>');
    expect(html).toContain('<div class="metric-label">High Confidence</div>');
    expect(html).toContain('<div class="metric-val metric-high">2</div>');
    expect(html).toContain('<div class="metric-label">Medium Confidence</div>');
    expect(html).toContain('<div class="metric-val metric-med">1</div>');
    expect(html).toContain('<div class="metric-label">Inferred Architecture</div>');
    expect(html).toContain('<div class="metric-val metric-inf">1</div>');

    // Category breakdown pills
    expect(html).toContain('framework: <strong>2</strong>');
    expect(html).toContain('library: <strong>1</strong>');

    // High level factual summary
    expect(html).toContain('80 verified canonical definitions');
    expect(html).toContain('Engine Latency:</strong> 1.25ms');
  });

  it('generates a technology inventory distinguishing direct from inferred detections', () => {
    const { html } = generateStackReport(sampleSnapshot);

    // Next.js - Direct
    expect(html).toContain('Next.js');
    expect(html).toContain('Direct Observation');
    expect(html).toContain('HIGH • 98%');
    expect(html).toContain('window.__NEXT_DATA__');

    // React - Inferred
    expect(html).toContain('React');
    expect(html).toContain('Inferred (Prerequisite of Next.js)');
    expect(html).toContain('HIGH • 85%');
    expect(html).toContain('Inferred dependency of Next.js');

    // Tailwind - Medium
    expect(html).toContain('Tailwind CSS');
    expect(html).toContain('MEDIUM • 50%');
  });

  it('handles version transparency properly (detected versions vs. undetected explanation)', () => {
    const { html } = generateStackReport(sampleSnapshot);

    // Detected versions
    expect(html).toContain('v14.2.3');
    expect(html).toContain('v18.3.1');

    // Undetected version badge
    expect(html).toContain('Undetected');

    // Methodology disclaimers
    expect(html).toContain('Version Transparency');
    expect(html).toContain('SiteStack avoids guessing and does not infer that missing version data indicates outdated software');
  });

  it('guarantees 100% self-contained, zero-external-dependency HTML output with print styles', () => {
    const { html } = generateStackReport(sampleSnapshot);

    // Strict invariant: NO external network calls, CDN scripts, or external font stylesheets
    expect(html).not.toMatch(/<script[^>]+src=/i);
    expect(html).not.toMatch(/<link[^>]+rel=["']stylesheet["']/i);
    expect(html).not.toContain('cdn.tailwindcss.com');
    expect(html).not.toContain('fonts.googleapis.com');
    expect(html).not.toMatch(/<img[^>]+src=["']http/i);

    // Embedded stylesheet with print styles
    expect(html).toContain('<style>');
    expect(html).toContain('@media print');
    expect(html).toContain('.no-print');
    expect(html).toContain('window.print()');
    expect(html).toContain('Print / Save as PDF');
  });

  it('articulates all required transparency and non-exhaustive scope principles without subjective scores', () => {
    const { html } = generateStackReport(sampleSnapshot);

    expect(html).toContain('Detection Methodology & Transparency');

    // 1. Direct vs Inferred
    expect(html).toContain('Direct vs. Inferred Detections');
    expect(html).toContain('verified architectural prerequisites');

    // 2. Version Transparency
    expect(html).toContain('Version Transparency');

    // 3. Non-Exhaustive Scope
    expect(html).toContain('Non-Exhaustive Scope');
    expect(html).toContain('does not inspect private backend databases');

    // 4. Objective Factual Standards (zero subjective security/risk/grade scores)
    expect(html).toContain('Objective Factual Standards');
    expect(html).toContain('SiteStack does not compute subjective security, vulnerability, or modernization scores');

    // Ensure no subjective rating words exist in the report output
    expect(html).not.toContain('Security Rating');
    expect(html).not.toContain('Vulnerability Grade');
    expect(html).not.toContain('Modernization Score');
  });

  it('seamlessly works with migrated legacy ScanResult objects', () => {
    const legacyScan: ScanResult = {
      url: 'https://wordpress.org/news',
      domain: 'wordpress.org',
      timestamp: 1700500000000,
      technologies: [
        {
          id: 'wordpress',
          name: 'WordPress',
          category: 'cms',
          version: '6.4.2',
          confidenceScore: 100,
          confidenceTier: 'high',
          detectionType: 'direct',
          isInferred: false,
          evidence: [
            { type: 'meta', source: 'generator', matchedValue: 'WordPress 6.4.2', weight: 50 },
            { type: 'dom', source: 'link#wp-block-library-css', weight: 30 },
          ],
          website: 'https://wordpress.org',
          icon: '',
          description: 'Open-source Content Management System',
        },
      ],
      stats: { total: 1, high: 1, medium: 0, low: 0 },
      engineEvaluationDurationMs: 0.8,
      scanDurationMs: 0.8,
    };

    const snapshot = migrateToScanSnapshot(legacyScan);
    const { model, html } = generateStackReport(snapshot);

    expect(model.target.domain).toBe('wordpress.org');
    expect(model.snapshot?.technologies).toHaveLength(1);
    expect(html).toContain('WordPress');
    expect(html).toContain('v6.4.2');
    expect(html).toContain('cms <span class="category-count">(1)</span>');
    expect(html).toContain('HIGH • 100%');
  });

  it('handles empty technology inventory gracefully without errors', () => {
    const emptySnapshot: ScanSnapshot = {
      ...sampleSnapshot,
      technologies: [],
      stats: { total: 0, high: 0, medium: 0, low: 0, inferred: 0 },
    };

    const { model, html } = generateStackReport(emptySnapshot);

    expect(model.snapshot?.technologies).toHaveLength(0);
    expect(html).toContain('No technologies were detected on this page.');
    expect(html).toContain('<div class="metric-val">0</div>');
  });

  it('properly escapes HTML special characters to prevent XSS injection', () => {
    const maliciousSnapshot: ScanSnapshot = {
      ...sampleSnapshot,
      target: {
        ...sampleSnapshot.target,
        domain: 'malicious.com<script>alert("domain")</script>',
        displayName: 'Malicious <img src=x onerror=alert(1)>',
        canonicalUrl: 'https://malicious.com/?q=<test>&val="quote"',
      },
      technologies: [
        {
          id: 'xss-tech',
          name: 'Tech <script>alert("name")</script>',
          category: 'cms',
          version: '<script>1.0</script>',
          confidenceScore: 90,
          confidenceTier: 'high',
          detectionType: 'direct',
          confidenceReason: 'Injected test script',
          website: 'https://example.com',
          icon: '',
          description: 'Injected <b>bold</b> description',
          evidence: [
            {
              type: 'global',
              source: 'window["<xss>"]',
              matchedValue: '<malicious_value>',
              weight: 50,
            },
          ],
        },
      ],
    };

    const { html } = generateStackReport(maliciousSnapshot);

    expect(html).not.toContain('<script>alert("domain")</script>');
    expect(html).not.toContain('<script>alert("name")</script>');
    expect(html).not.toContain('<script>1.0</script>');
    expect(html).not.toContain('<img src=x onerror=alert(1)>');

    expect(html).toContain('&lt;script&gt;alert(&quot;domain&quot;)&lt;/script&gt;');
    expect(html).toContain('&lt;script&gt;alert(&quot;name&quot;)&lt;/script&gt;');
    expect(html).toContain('&lt;script&gt;1.0&lt;/script&gt;');
  });

  it('does not mutate the input snapshot object', () => {
    const snapshotCopy = JSON.parse(JSON.stringify(sampleSnapshot));
    generateStackReport(sampleSnapshot, {
      title: 'Custom Title',
      redaction: { maskQueryTokens: true },
    });

    expect(sampleSnapshot).toEqual(snapshotCopy);
  });
});
