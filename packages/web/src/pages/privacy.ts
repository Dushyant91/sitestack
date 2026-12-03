/**
 * SiteStack Public Web Platform — Dedicated Privacy Policy Page
 *
 * Derived directly from docs/PRIVACY.md to accurately disclose SiteStack's
 * strictly local execution model, Manifest V3 permissions, signal scope, URL
 * sanitization, and browser-local storage boundaries.
 */

import { renderLayout } from '../templates/layout';

export function renderPrivacyPolicyPage(): string {
  const siteUrl =
    process.env.SITE_URL ||
    (process.env.CF_PAGES_URL ? process.env.CF_PAGES_URL.replace(/\/$/, '') : 'https://sitestack.pages.dev');

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: 'SiteStack Privacy Policy',
    url: `${siteUrl}/privacy-policy/`,
    description:
      'Official Privacy Policy for the SiteStack Chrome Extension: 100% local execution, minimal Manifest V3 permissions, multi-layer URL sanitization, and zero telemetry.',
  };

  const bodyHtml = `
  <section class="py-12 bg-gradient-to-b from-slate-50 to-slate-100/80 dark:from-slate-900 dark:to-slate-950 border-b border-slate-200 dark:border-slate-800 transition-colors duration-200">
    <div class="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300 text-xs font-semibold uppercase tracking-wider mb-4">
        Zero Telemetry • 100% Local Execution
      </div>
      <h1 class="text-3xl sm:text-5xl font-black text-slate-950 dark:text-white tracking-tight">
        SiteStack Privacy Policy
      </h1>
      <p class="text-slate-600 dark:text-slate-300 mt-3 text-base leading-relaxed">
        SiteStack – Discover Website Technologies is built on a strictly local, zero-transmission privacy architecture. Know what is powering any website without compromising your browsing privacy.
      </p>
      <div class="mt-4 flex flex-wrap items-center gap-3 text-xs font-mono text-slate-500 dark:text-slate-400">
        <span>Applies to: SiteStack Chrome Extension (Manifest V3)</span>
        <span aria-hidden="true">•</span>
        <span>Permissions: activeTab, scripting, storage</span>
      </div>
    </div>
  </section>

  <section class="py-12 bg-white dark:bg-slate-950 transition-colors duration-200">
    <div class="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">

      <!-- Quick Contents -->
      <nav class="p-6 bg-slate-50 dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800" aria-label="Privacy policy sections">
        <h2 class="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-3 font-mono">Policy Sections</h2>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
          <a href="#core-principles" class="hover:text-indigo-600 dark:hover:text-indigo-400 flex items-center gap-1.5">
            <span class="text-indigo-600 dark:text-indigo-400 font-mono">01.</span> Core Privacy Principles
          </a>
          <a href="#permissions" class="hover:text-indigo-600 dark:hover:text-indigo-400 flex items-center gap-1.5">
            <span class="text-indigo-600 dark:text-indigo-400 font-mono">02.</span> Manifest V3 Permissions
          </a>
          <a href="#signal-scope" class="hover:text-indigo-600 dark:hover:text-indigo-400 flex items-center gap-1.5">
            <span class="text-indigo-600 dark:text-indigo-400 font-mono">03.</span> Signal Harvesting Scope &amp; Boundaries
          </a>
          <a href="#url-sanitization" class="hover:text-indigo-600 dark:hover:text-indigo-400 flex items-center gap-1.5">
            <span class="text-indigo-600 dark:text-indigo-400 font-mono">04.</span> Multi-Layer URL Sanitization
          </a>
          <a href="#local-storage" class="hover:text-indigo-600 dark:hover:text-indigo-400 flex items-center gap-1.5">
            <span class="text-indigo-600 dark:text-indigo-400 font-mono">05.</span> Local Data Storage, History &amp; Exports
          </a>
          <a href="#contact" class="hover:text-indigo-600 dark:hover:text-indigo-400 flex items-center gap-1.5">
            <span class="text-indigo-600 dark:text-indigo-400 font-mono">06.</span> User Control &amp; Contact
          </a>
        </div>
      </nav>

      <!-- Section 1: Core Principles -->
      <article id="core-principles" class="space-y-4">
        <h2 class="text-2xl font-extrabold text-slate-950 dark:text-white flex items-center gap-2">
          <span class="text-indigo-600 dark:text-indigo-400 font-mono">01.</span> Core Principles
        </h2>
        <p class="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          SiteStack operates under a strict set of privacy guarantees verified across its extension service worker, content probes, and user interface:
        </p>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div class="p-4 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1.5">
            <h3 class="text-sm font-bold text-slate-900 dark:text-white">100% Local Execution</h3>
            <p class="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              All profiling, signal harvesting, detection evaluation, history caching, and export generation occur exclusively within your browser&apos;s local sandbox.
            </p>
          </div>
          <div class="p-4 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1.5">
            <h3 class="text-sm font-bold text-slate-900 dark:text-white">Zero Application Network Requests</h3>
            <p class="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Extension background scripts, probes, and UI components make zero calls to <code>fetch()</code>, <code>XMLHttpRequest</code>, <code>WebSocket</code>, or <code>navigator.sendBeacon()</code>.
            </p>
          </div>
          <div class="p-4 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1.5">
            <h3 class="text-sm font-bold text-slate-900 dark:text-white">Zero Backend or Telemetry</h3>
            <p class="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              SiteStack operates with zero backend APIs, proxy servers, cloud databases, crash reporters, analytics SDKs, or usage telemetry.
            </p>
          </div>
          <div class="p-4 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1.5">
            <h3 class="text-sm font-bold text-slate-900 dark:text-white">Zero Remote Code &amp; Air-Gapped UI</h3>
            <p class="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              All JavaScript is packaged locally under Manifest V3 (<code>script-src &apos;self&apos;</code>). Detection runs offline, popup UI uses local system fonts with zero external font requests, and Vite&apos;s inert <code>modulepreload</code> helper only resolves local extension chunks.
            </p>
          </div>
        </div>
      </article>

      <!-- Section 2: Manifest V3 Permissions -->
      <article id="permissions" class="space-y-4 pt-8 border-t border-slate-200 dark:border-slate-800">
        <h2 class="text-2xl font-extrabold text-slate-950 dark:text-white flex items-center gap-2">
          <span class="text-indigo-600 dark:text-indigo-400 font-mono">02.</span> Manifest V3 Permissions
        </h2>
        <p class="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          SiteStack requests only the minimal permissions necessary to inspect the active tab upon explicit user invocation:
        </p>

        <div class="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
          <table class="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-xs text-left">
            <thead class="bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 font-semibold">
              <tr>
                <th scope="col" class="px-4 py-3 font-mono">Permission</th>
                <th scope="col" class="px-4 py-3">Scope &amp; Purpose</th>
                <th scope="col" class="px-4 py-3">Privacy Boundary</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-200 dark:divide-slate-800 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300">
              <tr>
                <td class="px-4 py-3 font-mono font-bold text-indigo-600 dark:text-indigo-400 whitespace-nowrap">activeTab</td>
                <td class="px-4 py-3">Grants temporary access to the currently focused browser tab when the extension icon is invoked.</td>
                <td class="px-4 py-3">Inactive tabs, background tabs, and browser history remain inaccessible. Broad host permissions (<code>&lt;all_urls&gt;</code>) are completely omitted.</td>
              </tr>
              <tr>
                <td class="px-4 py-3 font-mono font-bold text-indigo-600 dark:text-indigo-400 whitespace-nowrap">scripting</td>
                <td class="px-4 py-3">Injects passive, read-only probing routines into the active tab via <code>chrome.scripting.executeScript</code>.</td>
                <td class="px-4 py-3">Probes run briefly in-memory to collect technical signals, do not alter page behavior, and do not install persistent listeners or observers.</td>
              </tr>
              <tr>
                <td class="px-4 py-3 font-mono font-bold text-indigo-600 dark:text-indigo-400 whitespace-nowrap">storage</td>
                <td class="px-4 py-3">Saves recent scan summaries locally in <code>chrome.storage.local</code> and caches active tab scans in <code>chrome.storage.session</code>.</td>
                <td class="px-4 py-3">Data stays solely on your local device. It is never synced to external servers (<code>chrome.storage.sync</code> is not used).</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="p-5 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
          <h3 class="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200 font-mono">Permissions SiteStack Does NOT Request</h3>
          <ul class="space-y-1.5 text-xs text-slate-600 dark:text-slate-400 list-disc list-inside">
            <li><code>webRequest</code> / <code>webRequestBlocking</code> — never intercepts, inspects, or blocks raw network traffic.</li>
            <li><code>cookies</code> — never reads, writes, or inspects browser cookies.</li>
            <li><code>history</code> — never accesses your browser navigation history.</li>
            <li><code>tabs</code> &amp; <code>&lt;all_urls&gt;</code> — broad tab querying and ambient access to websites you visit are omitted.</li>
          </ul>
        </div>
      </article>

      <!-- Section 3: Signal Harvesting Scope & Boundaries -->
      <article id="signal-scope" class="space-y-4 pt-8 border-t border-slate-200 dark:border-slate-800">
        <h2 class="text-2xl font-extrabold text-slate-950 dark:text-white flex items-center gap-2">
          <span class="text-indigo-600 dark:text-indigo-400 font-mono">03.</span> Signal Harvesting Scope &amp; Boundaries
        </h2>
        <p class="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          When you trigger a scan on an active HTTP/HTTPS website, SiteStack gathers bounded structural signals solely in-memory to identify technologies in its 80-technology catalog:
        </p>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div class="p-5 bg-emerald-50/50 dark:bg-emerald-950/20 rounded-xl border border-emerald-200 dark:border-emerald-900/60 space-y-2.5">
            <h3 class="text-sm font-bold text-emerald-800 dark:text-emerald-300">What SiteStack Inspects</h3>
            <ul class="space-y-2 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              <li><strong>Window Globals Allowlist (95 Properties):</strong> Read-only checks against a static allowlist spanning frameworks, CMS, libraries, analytics, marketing, payments, and infra—returning strictly bounded presence or version values (never app state or PII).</li>
              <li><strong>Structural DOM Selectors (93 Selectors):</strong> Static framework mount points and tags (e.g., <code>#__next</code>, <code>[ng-version]</code>, <code>div#__docusaurus</code>); wallet container presence check never reads input values or form state.</li>
              <li><strong>Targeted Style &amp; Class Inspection:</strong> CSS custom property markers (<code>--tw-</code>), bounded first-30-element Tailwind utility class checks, and scoped Svelte/Vue attributes.</li>
              <li><strong>Meta Tags &amp; Active Tab URL:</strong> Standard <code>&lt;meta&gt;</code> generator/framework tags and <code>location.href</code> solely to validate HTTP/HTTPS scope and show domain/route context.</li>
              <li><strong>ResourceTiming &amp; Same-Origin Server-Timing:</strong> Browser Performance API script/stylesheet/beacon URLs (bounded up to 600 prioritized entries) and same-origin <code>serverTiming</code> tokens; cross-origin timing entries are discarded.</li>
            </ul>
          </div>

          <div class="p-5 bg-rose-50/40 dark:bg-rose-950/20 rounded-xl border border-rose-200 dark:border-rose-900/60 space-y-2.5">
            <h3 class="text-sm font-bold text-rose-800 dark:text-rose-300">What SiteStack NEVER Inspects</h3>
            <ul class="space-y-2 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              <li><strong>Form Fields &amp; User Inputs:</strong> Never reads <code>&lt;input&gt;</code> values, <code>&lt;textarea&gt;</code> contents, <code>&lt;select&gt;</code> selections, or content-editable elements.</li>
              <li><strong>Credentials &amp; Secrets:</strong> Never captures passwords, API keys, bearer tokens, or session credentials.</li>
              <li><strong>Personal Information:</strong> Never queries or stores names, email addresses, phone numbers, or physical addresses.</li>
              <li><strong>Website Client Storage:</strong> Never reads visited sites&apos; <code>localStorage</code>, <code>sessionStorage</code>, <code>document.cookie</code>, or <code>indexedDB</code>.</li>
              <li><strong>Raw HTTP Payloads:</strong> Never intercepts HTTP request/response headers, POST bodies, or WebSocket frames via <code>webRequest</code>.</li>
            </ul>
          </div>
        </div>
      </article>

      <!-- Section 4: Multi-Layer URL Sanitization -->
      <article id="url-sanitization" class="space-y-4 pt-8 border-t border-slate-200 dark:border-slate-800">
        <h2 class="text-2xl font-extrabold text-slate-950 dark:text-white flex items-center gap-2">
          <span class="text-indigo-600 dark:text-indigo-400 font-mono">04.</span> Multi-Layer URL Sanitization
        </h2>
        <p class="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          To prevent sensitive parameters from being stored or exported in scan summaries or resource evidence, SiteStack strips sensitive URL components across evaluation, storage, and exports:
        </p>
        <ul class="space-y-2 text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 list-disc list-inside leading-relaxed">
          <li><strong>Authentication &amp; Secrets:</strong> Strips <code>token</code>, <code>access_token</code>, <code>auth</code>, <code>key</code>, <code>api_key</code>, <code>secret</code>, <code>password</code>, <code>hash</code>, <code>signature</code>, and <code>sig</code> parameters.</li>
          <li><strong>Sessions &amp; Identity:</strong> Strips parameters matching <code>session</code>, <code>session_id</code>, <code>sid</code>, <code>user_id</code>, <code>uid</code>, <code>account</code>, or <code>email</code>.</li>
          <li><strong>Marketing &amp; Tracking Parameters:</strong> Removes <code>utm_*</code>, <code>fbclid</code>, <code>gclid</code>, <code>gclsrc</code>, <code>dclid</code>, <code>msclkid</code>, <code>twclid</code>, <code>yclid</code>, <code>mc_cid</code>, <code>mc_eid</code>, <code>_ga</code>, <code>_gl</code>, <code>ref</code>, and <code>ref_url</code>.</li>
          <li><strong>Hash Fragments &amp; Safe Query Allowlist:</strong> Strips all <code>#...</code> fragments and generic <code>v</code> query parameters; retains only validated numeric <code>ver</code> version strings and standard public analytics IDs (<code>G-</code>, <code>GTM-</code>, <code>UA-</code>).</li>
        </ul>
      </article>

      <!-- Section 5: Local Data Storage & Exports -->
      <article id="local-storage" class="space-y-4 pt-8 border-t border-slate-200 dark:border-slate-800">
        <h2 class="text-2xl font-extrabold text-slate-950 dark:text-white flex items-center gap-2">
          <span class="text-indigo-600 dark:text-indigo-400 font-mono">05.</span> Local Data Storage, History &amp; Exports
        </h2>
        <div class="space-y-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          <div class="p-4 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
            <strong>Persistent Local History (<code>chrome.storage.local</code>):</strong> Scan summaries are stored locally inside your Chrome extension profile under <code>sitestack_history</code> using a 50-scan LRU cap. Opening the full-screen Architecture Canvas or Stack Diff stores temporary local launch payloads (<code>sitestack_canvas_transfer_*</code> / <code>sitestack_canvas_diff_*</code>, capped at 20 records with a 15-minute expiration TTL).
          </div>
          <div class="p-4 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
            <strong>Ephemeral Tab Session Cache (<code>chrome.storage.session</code>):</strong> Active tab scan bindings (<code>sitestack_tab_scans</code>) live in ephemeral session storage only and clear automatically when the browser closes or when a tab reloads or navigates to another route.
          </div>
          <div class="p-4 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
            <strong>Manual Exports &amp; External Links Only:</strong> Scan results and evidence never leave your browser automatically. Files are written to your computer only when you manually export JSON, CSV, standalone HTML reports, SVG topologies, or Canvas PNG images. Pre-filled GitHub misdetection/feedback links include at most the detected technology name or identifier—never visited URLs or page contents.
          </div>
        </div>
      </article>

      <!-- Section 6: User Control & Contact -->
      <article id="contact" class="space-y-4 pt-8 border-t border-slate-200 dark:border-slate-800">
        <h2 class="text-2xl font-extrabold text-slate-950 dark:text-white flex items-center gap-2">
          <span class="text-indigo-600 dark:text-indigo-400 font-mono">06.</span> User Control &amp; Contact
        </h2>
        <p class="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          You can inspect, compare, export, or delete any single scan or clear your entire scan history at any time directly inside the SiteStack popup, or uninstall the extension to remove all browser-local storage immediately.
        </p>
        <p class="text-xs text-slate-600 dark:text-slate-400">
          Questions or privacy reports can be submitted via the public issue tracker at
          <a href="https://github.com/Dushyant91/sitestack/issues" target="_blank" rel="noopener noreferrer" class="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline">github.com/Dushyant91/sitestack/issues</a>.
        </p>
      </article>

    </div>
  </section>`;

  return renderLayout({
    title: 'Privacy Policy',
    description:
      'Official Privacy Policy for SiteStack Chrome Extension: 100% local execution, minimal activeTab/scripting/storage permissions, URL sanitization, and zero telemetry.',
    currentPath: '/privacy-policy/',
    bodyHtml,
    jsonLd,
  });
}
