import { evaluateSignals } from '../../engine/evaluator';
import { DEFINITIONS_BY_ID } from '../../engine/schema/definitions';
import { HarvestedSignals, ScanResult } from '../../engine/types';
import {
  ExtensionRequestMessage,
  ExtensionResponseMessage,
  validateScannableUrl,
  ScanError,
} from '../../shared/messages';
import { getExtensionApi } from '../../shared/browser-api';
import { harvestIsolatedSignals, IsolatedProbePayload } from '../content/isolated-probe';
import { harvestMainSignals } from '../content/main-probe';
import { harvestNetworkSignals, NetworkProbePayload } from '../content/network-probe';
import {
  saveScanToStorage,
  getCachedScan,
  getTabScan,
  setTabScan,
  invalidateTabScan,
  invalidateTabScanIfUrlChanged,
  cleanupLegacyLocalTabScans,
  normalizeScanUrl,
} from '../storage/history';

export interface ServerTimingInput {
  name: string;
  description?: string;
  duration?: number;
  sourceUrl?: string;
  entryType?: 'navigation' | 'resource';
}

export interface DerivedServerTimingEntry {
  token: string;
  entryType: 'navigation' | 'resource';
  pathname: string;
}

/**
 * Derives a same-origin `server-timing` header string from Performance API entries.
 * Cross-origin PerformanceResourceTiming entries are excluded to prevent third-party
 * CDNs or widgets from misattributing hosting infrastructure to the scanned site.
 */
export function deriveSameOriginServerTimingHeader(
  serverTimings: ServerTimingInput[] | undefined,
  pageUrl: string
): { headerValue: string; entries: DerivedServerTimingEntry[] } {
  if (!Array.isArray(serverTimings) || serverTimings.length === 0) {
    return { headerValue: '', entries: [] };
  }

  let pageOrigin = '';
  try {
    pageOrigin = new URL(pageUrl).origin;
  } catch {
    return { headerValue: '', entries: [] };
  }

  // Order main-document navigation entries before same-origin resource entries
  const ordered = [...serverTimings].sort((a, b) => {
    const aNav = a.entryType === 'navigation' || a.sourceUrl === pageUrl ? 0 : 1;
    const bNav = b.entryType === 'navigation' || b.sourceUrl === pageUrl ? 0 : 1;
    return aNav - bNav;
  });

  const seenTokens = new Set<string>();
  const entries: DerivedServerTimingEntry[] = [];

  for (const st of ordered) {
    if (!st || !st.name) continue;

    let entryPathname = '/';
    if (st.sourceUrl) {
      try {
        const parsed = new URL(st.sourceUrl, pageOrigin);
        if (parsed.origin !== pageOrigin) {
          continue;
        }
        entryPathname = parsed.pathname || '/';
      } catch {
        continue;
      }
    } else if (st.entryType === 'resource') {
      continue;
    }

    const desc = st.description ? ` (${st.description})` : '';
    const token = `${st.name}${desc}`;
    if (seenTokens.has(token)) continue;
    seenTokens.add(token);

    const resolvedType: 'navigation' | 'resource' =
      st.entryType === 'navigation'
        ? 'navigation'
        : st.entryType === 'resource'
          ? 'resource'
          : st.sourceUrl && st.sourceUrl !== pageUrl
            ? 'resource'
            : 'navigation';

    entries.push({
      token,
      entryType: resolvedType,
      pathname: entryPathname,
    });
  }

  return {
    headerValue: entries.map((e) => e.token).join(', '),
    entries,
  };
}

/**
 * Annotates `header: server-timing` evidence with its exact Performance API source
 * (`PerformanceNavigationTiming` or same-origin `PerformanceResourceTiming` path)
 * without fabricating raw HTTP headers or exposing full URLs/query parameters.
 */
export function enrichServerTimingProvenance(
  scanResult: ScanResult,
  entries: DerivedServerTimingEntry[]
): void {
  if (!entries || entries.length === 0) return;

  for (const tech of scanResult.technologies) {
    const def = DEFINITIONS_BY_ID.get(tech.id);
    const serverTimingFp = def?.fingerprints.find(
      (f): f is Extract<typeof f, { kind: 'header' }> =>
        f.kind === 'header' && f.headerName?.toLowerCase() === 'server-timing'
    );
    let fpRegex: RegExp | undefined;
    if (serverTimingFp?.regex) {
      try {
        fpRegex = new RegExp(serverTimingFp.regex.pattern, serverTimingFp.regex.flags);
      } catch {
        fpRegex = undefined;
      }
    }

    for (const ev of tech.evidence) {
      if (ev.type === 'header' && ev.source === 'header: server-timing') {
        const matchedEntry =
          (fpRegex ? entries.find((e) => fpRegex.test(e.token)) : undefined) || entries[0];
        if (!matchedEntry) continue;

        const provenance =
          matchedEntry.entryType === 'resource'
            ? `PerformanceResourceTiming ${matchedEntry.pathname}`
            : 'PerformanceNavigationTiming';
        ev.matchedValue = `${matchedEntry.token} (${provenance})`.slice(0, 110);
      }
    }
  }
}

/**
 * Tracks tabs currently being scanned to avoid race conditions
 */
const activeScanTabs = new Set<number>();

/**
 * Orchestrates a complete website technology scan on the specified tab
 */
export async function performTabScan(
  tabId: number,
  tabUrl: string,
  forceFresh = false
): Promise<ScanResult> {
  const safeTabUrl = normalizeScanUrl(tabUrl) || tabUrl.split('#')[0].split('?')[0];

  // Pre-validate URL: never attempt script injection on restricted/unsupported pages
  const urlValidation = validateScannableUrl(tabUrl);
  if (!urlValidation.scannable) {
    const error: ScanError = {
      code: urlValidation.code || 'RESTRICTED_URL',
      message: urlValidation.message || 'Browser internal and system pages cannot be analyzed. SiteStack inspects regular websites (HTTP/HTTPS), not browser-internal pages.',
      url: safeTabUrl,
    };
    throw error;
  }

  const extApi = getExtensionApi();
  if (!extApi?.scripting?.executeScript) {
    const error: ScanError = {
      code: 'INJECTION_FAILED',
      message: 'Extension scripting API is unavailable in this browser context.',
      url: safeTabUrl,
    };
    throw error;
  }

  // Check tab-specific session cache first if not forced fresh
  if (!forceFresh) {
    const cached = await getTabScan(tabId, safeTabUrl);
    if (cached) {
      return cached;
    }
  }

  // Prevent concurrent scans on identical tab
  if (activeScanTabs.has(tabId)) {
    // Wait briefly if scan is already in progress
    await new Promise((resolve) => setTimeout(resolve, 300));
    const cached = await getTabScan(tabId, safeTabUrl);
    if (cached) return cached;
  }

  activeScanTabs.add(tabId);

  try {
    // 1. Execute Isolated World Probe (DOM & ResourceTiming)
    let isolatedPayload: IsolatedProbePayload;
    try {
      const isolatedResults = await extApi.scripting.executeScript({
        target: { tabId },
        func: harvestIsolatedSignals,
      });

      if (isolatedResults && isolatedResults[0]?.result) {
        isolatedPayload = isolatedResults[0].result as IsolatedProbePayload;
      } else {
        throw new Error('No probe result returned from active tab.');
      }
    } catch (isolatedErr) {
      const errStr = String(isolatedErr);

      // Check if error indicates a browser-generated error document or error frame (Chrome, Edge, Brave, Firefox)
      if (
        errStr.includes('chrome-error://') ||
        errStr.includes('edge-error://') ||
        errStr.includes('brave-error://') ||
        errStr.includes('about:neterror') ||
        errStr.includes('about:certerror') ||
        errStr.includes('error document') ||
        errStr.includes('Cannot access a chrome-error') ||
        errStr.includes('Cannot access contents of url "chrome-error')
      ) {
        const error: ScanError = {
          code: 'PAGE_UNAVAILABLE',
          message: 'Website cannot be reached or failed to load. Check your network connection or the website address.',
          url: safeTabUrl,
        };
        throw error;
      }

      // Check if tab was closed or invalid
      if (errStr.includes('No tab with id') || errStr.includes('tab was closed') || errStr.includes('Invalid tab ID')) {
        const error: ScanError = {
          code: 'TAB_NOT_FOUND',
          message: 'The tab was closed or could not be found.',
          url: safeTabUrl,
        };
        throw error;
      }

      // Check if error indicates a restricted browser URL or security policy restriction
      if (
        errStr.includes('Cannot access contents of the page') ||
        errStr.includes('ExtensionsSettings policy') ||
        errStr.includes('cannot be scripted') ||
        errStr.includes('Missing host permission') ||
        errStr.includes('chrome://') ||
        errStr.includes('brave://') ||
        errStr.includes('edge://') ||
        errStr.includes('moz-extension://') ||
        errStr.includes('addons.mozilla.org')
      ) {
        const error: ScanError = {
          code: 'RESTRICTED_URL',
          message: 'Browser internal and system pages cannot be analyzed. SiteStack inspects regular websites (HTTP/HTTPS), not browser-internal pages.',
          url: safeTabUrl,
        };
        throw error;
      }

      console.warn('[SiteStack ServiceWorker] Isolated-world probe notice:', isolatedErr);
      const error: ScanError = {
        code: 'INJECTION_FAILED',
        message: 'Failed to inspect website. Ensure page is fully loaded and retry.',
        url: safeTabUrl,
      };
      throw error;
    }

    // Check if probe inside page identified a browser error page
    if (isolatedPayload.isErrorPage) {
      const error: ScanError = {
        code: 'PAGE_UNAVAILABLE',
        message: `Website cannot be reached (${isolatedPayload.errorCode || 'Connection Error'}). Check your network connection or the website address.`,
        url: safeTabUrl,
      };
      throw error;
    }

    // 2. Execute MAIN World Probe (Window Globals Allowlist)
    let globalSignals: Record<string, unknown> = {};
    try {
      const mainResults = await extApi.scripting.executeScript({
        target: { tabId },
        world: 'MAIN',
        func: harvestMainSignals,
      });

      if (mainResults && mainResults[0]?.result) {
        globalSignals = mainResults[0].result as Record<string, unknown>;
      }
    } catch (mainErr) {
      // MAIN world injection might fail on some strict pages; fallback gracefully
      console.warn('[SiteStack ServiceWorker] MAIN-world probe notice:', mainErr);
    }

    // 3. Execute Network Layer Probe (Prioritized Resources, Server-Timing, Protocols, Script/Link Metadata)
    let networkPayload: NetworkProbePayload | null = null;
    try {
      const networkResults = await extApi.scripting.executeScript({
        target: { tabId },
        func: harvestNetworkSignals,
      });

      if (networkResults && networkResults[0]?.result) {
        networkPayload = networkResults[0].result as NetworkProbePayload;
      }
    } catch (netErr) {
      console.warn('[SiteStack ServiceWorker] Network-layer probe notice:', netErr);
    }

    // 4. Extract same-origin Server-Timing from Performance entries without fabricating raw HTTP headers
    // Preserves evidence integrity: accurately report 'server-timing' as the header name observed via Performance API
    const resolvedPageUrl = isolatedPayload.url || safeTabUrl;
    const derivedHeaders: Record<string, string> = {};
    const serverTimings = networkPayload?.serverTimings || isolatedPayload.serverTimings;
    const { headerValue: sameOriginServerTiming, entries: sameOriginTimingEntries } =
      deriveSameOriginServerTimingHeader(serverTimings, resolvedPageUrl);
    if (sameOriginServerTiming) {
      derivedHeaders['server-timing'] = sameOriginServerTiming;
    }

    // 5. Assemble Harvested Signals
    const combinedResources = networkPayload?.resources && networkPayload.resources.length > 0
      ? networkPayload.resources
      : (isolatedPayload.resources || []);

    const combinedSignals: HarvestedSignals = {
      url: resolvedPageUrl,
      meta: isolatedPayload.meta || [],
      dom: isolatedPayload.dom || [],
      resources: combinedResources,
      globals: globalSignals,
      headers: Object.keys(derivedHeaders).length > 0 ? derivedHeaders : undefined,
      network: networkPayload || (isolatedPayload.serverTimings || isolatedPayload.protocols ? {
        serverTimings: isolatedPayload.serverTimings,
        protocols: isolatedPayload.protocols,
      } : undefined),
    };

    // 6. Run Pure Detection Engine
    const scanResult = evaluateSignals(combinedSignals);
    enrichServerTimingProvenance(scanResult, sameOriginTimingEntries);

    // 5. Persist to Local History Storage
    await saveScanToStorage(scanResult);

    // 6. Verify tab is still on the scanned URL before saving tab association (D3 Guard)
    try {
      if (extApi.tabs?.get) {
        const liveTab = await extApi.tabs.get(tabId);
        if (
          liveTab?.url &&
          normalizeScanUrl(liveTab.url) === normalizeScanUrl(tabUrl)
        ) {
          await setTabScan(tabId, safeTabUrl, scanResult);
        } else {
          // Tab navigated away during active probe -> do NOT associate with tab!
          await invalidateTabScan(tabId);
        }
      } else {
        await setTabScan(tabId, safeTabUrl, scanResult);
      }
    } catch {
      // Tab was closed or lookup failed -> safely invalidate
      await invalidateTabScan(tabId);
    }

    return scanResult;
  } finally {
    activeScanTabs.delete(tabId);
  }
}

/**
 * Resolves active tab and handles scan requests
 */
async function handleScanMessage(
  request: ExtensionRequestMessage
): Promise<ExtensionResponseMessage> {
  const extApi = getExtensionApi();
  let targetTabId = request.tabId;
  let targetUrl = request.url;

  // If tab info wasn't provided, query currently active tab
  if (!targetTabId || !targetUrl) {
    if (!extApi?.tabs?.query) {
      return {
        type: 'MSG_SCAN_ERROR',
        error: {
          code: 'TAB_NOT_FOUND',
          message: 'Could not detect an active browser tab.',
        },
      };
    }
    const [activeTab] = await extApi.tabs.query({ active: true, currentWindow: true });
    if (!activeTab || typeof activeTab.id !== 'number') {
      return {
        type: 'MSG_SCAN_ERROR',
        error: {
          code: 'TAB_NOT_FOUND',
          message: 'Could not detect an active browser tab.',
        },
      };
    }
    targetTabId = activeTab.id;
    targetUrl = activeTab.url || activeTab.pendingUrl || '';
  }

  const safeTargetUrl = normalizeScanUrl(targetUrl) || targetUrl.split('#')[0].split('?')[0];

  // Validate URL scheme & security restrictions
  const urlValidation = validateScannableUrl(targetUrl);
  if (!urlValidation.scannable) {
    return {
      type: 'MSG_SCAN_ERROR',
      error: {
        code: urlValidation.code || 'RESTRICTED_URL',
        message: urlValidation.message || 'Browser internal and system pages cannot be analyzed. SiteStack inspects regular websites (HTTP/HTTPS), not browser-internal pages.',
        url: safeTargetUrl,
      },
    };
  }

  // Handle Read-Only Tab Status Query (Does NOT trigger any scanning)
  if (request.type === 'MSG_GET_TAB_STATUS') {
    const tabScan = await getTabScan(targetTabId, safeTargetUrl);
    if (tabScan) {
      return {
        type: 'MSG_TAB_STATUS',
        isScanned: true,
        result: tabScan,
        url: safeTargetUrl,
      };
    }
    return {
      type: 'MSG_TAB_STATUS',
      isScanned: false,
      url: safeTargetUrl,
    };
  }

  // Handle Cache-only Request
  if (request.type === 'MSG_GET_CACHED_SCAN') {
    const cached = await getCachedScan(safeTargetUrl);
    if (cached) {
      return {
        type: 'MSG_SCAN_SUCCESS',
        result: cached,
      };
    }
  }

  // Execute Fresh Scan
  try {
    const forceFresh = request.type === 'MSG_START_SCAN' ? Boolean(request.forceFresh) : false;
    const result = await performTabScan(targetTabId, targetUrl, forceFresh);
    return {
      type: 'MSG_SCAN_SUCCESS',
      result,
    };
  } catch (err) {
    if (typeof err === 'object' && err !== null && 'code' in err && 'message' in err) {
      return {
        type: 'MSG_SCAN_ERROR',
        error: err as ScanError,
      };
    }
    console.error('[SiteStack ServiceWorker] Scan execution error:', err);
    return {
      type: 'MSG_SCAN_ERROR',
      error: {
        code: 'INJECTION_FAILED',
        message:
          err instanceof Error
            ? err.message
            : 'Failed to inspect website. Ensure page is fully loaded and retry.',
        url: safeTargetUrl,
      },
    };
  }
}

// Background Message Listener
const backgroundExtApi = getExtensionApi();
if (backgroundExtApi?.runtime?.onMessage) {
  backgroundExtApi.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (
      message?.type === 'MSG_START_SCAN' ||
      message?.type === 'MSG_GET_CACHED_SCAN' ||
      message?.type === 'MSG_GET_TAB_STATUS'
    ) {
      handleScanMessage(message as ExtensionRequestMessage)
        .then((response) => sendResponse(response))
        .catch((err) => {
          sendResponse({
            type: 'MSG_SCAN_ERROR',
            error: {
              code: 'EVALUATION_ERROR',
              message: String(err),
            },
          });
        });
      return true; // Keep channel open for async response
    }
  });
}

// Invalidate tab scan when navigation or same-URL reload occurs in a tab (D2 Guard)
if (backgroundExtApi?.tabs?.onUpdated) {
  backgroundExtApi.tabs.onUpdated.addListener((tabId, changeInfo) => {
    if (changeInfo.status === 'loading') {
      // Same-URL reload, Back/Forward, or new navigation start: invalidate immediately
      invalidateTabScan(tabId).catch(() => {});
    } else if (changeInfo.url) {
      invalidateTabScanIfUrlChanged(tabId, changeInfo.url).catch(() => {});
    }
  });
}

// Invalidate tab scan when a tab is closed
if (backgroundExtApi?.tabs?.onRemoved) {
  backgroundExtApi.tabs.onRemoved.addListener((tabId) => {
    invalidateTabScan(tabId).catch(() => {});
  });
}

// Clean up any legacy local-storage tab associations
cleanupLegacyLocalTabScans().catch(() => {});
