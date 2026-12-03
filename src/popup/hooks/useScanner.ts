import { useState, useEffect, useCallback, useRef } from 'react';
import { ScanResult } from '../../engine/types';
import {
  ExtensionRequestMessage,
  ExtensionResponseMessage,
  ScanError,
  validateScannableUrl,
} from '../../shared/messages';
import { normalizeScanUrl } from '../../shared/url';

export interface UseScannerReturn {
  result: ScanResult | null;
  isLoading: boolean;
  error: ScanError | null;
  isCached: boolean;
  isScanned: boolean;
  activeUrl: string;
  activeDomain: string;
  triggerScan: (forceFresh?: boolean) => Promise<void>;
  clearActiveScan: () => void;
  refreshTabStatus: () => Promise<void>;
}

export function useScanner(): UseScannerReturn {
  const [result, setResult] = useState<ScanResult | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isScanned, setIsScanned] = useState<boolean>(false);
  const [error, setError] = useState<ScanError | null>(null);
  const [isCached, setIsCached] = useState<boolean>(false);
  const [activeUrl, setActiveUrl] = useState<string>('');
  const [activeDomain, setActiveDomain] = useState<string>('');
  const latestRequestIdRef = useRef<number>(0);
  const activeTabIdRef = useRef<number | null>(null);

  /**
   * Read-only tab status query: Checks if the active tab has already been scanned
   * for its current URL. NEVER initiates probe injection or automated scanning.
   */
  const checkTabStatus = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    // Development Environment Fallback (when previewed directly in a browser tab)
    if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) {
      setTimeout(() => {
        setIsLoading(false);
        setActiveDomain('example.com');
        setActiveUrl('https://example.com');
        setIsScanned(false);
      }, 100);
      return;
    }

    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab || typeof tab.id !== 'number') {
        activeTabIdRef.current = null;
        setResult(null);
        setIsScanned(false);
        setIsCached(false);
        setIsLoading(false);
        setError({
          code: 'TAB_NOT_FOUND',
          message: 'No active browser tab found to inspect.',
        });
        return;
      }

      activeTabIdRef.current = tab.id;
      const rawUrl = tab.url || tab.pendingUrl || '';

      // Check for restricted / unsupported browser pages
      const urlValidation = validateScannableUrl(rawUrl);
      if (!urlValidation.scannable) {
        setResult(null);
        setIsScanned(false);
        setIsCached(false);
        setIsLoading(false);
        setActiveUrl(rawUrl);
        if (rawUrl) {
          try {
            const parsed = new URL(rawUrl);
            setActiveDomain(parsed.hostname || rawUrl);
          } catch {
            setActiveDomain(rawUrl);
          }
        } else {
          setActiveDomain('Browser Page');
        }

        setError({
          code: urlValidation.code || 'RESTRICTED_URL',
          message: urlValidation.message || 'Browser internal and system pages cannot be analyzed. SiteStack inspects regular websites (HTTP/HTTPS), not browser-internal pages.',
          url: rawUrl,
        });
        return;
      }

      setActiveUrl(rawUrl);
      try {
        const parsed = new URL(rawUrl);
        setActiveDomain(parsed.hostname);
      } catch {
        setActiveDomain(rawUrl);
      }

      const message: ExtensionRequestMessage = {
        type: 'MSG_GET_TAB_STATUS',
        tabId: tab.id,
        url: rawUrl,
      };

      chrome.runtime.sendMessage(message, (response: ExtensionResponseMessage) => {
        setIsLoading(false);
        if (chrome.runtime.lastError) {
          setError({
            code: 'INJECTION_FAILED',
            message: chrome.runtime.lastError.message || 'Service worker connection failed.',
          });
          return;
        }

        if (!response) {
          setError({
            code: 'INJECTION_FAILED',
            message: 'No response received from detection service worker.',
          });
          return;
        }

        if (response.type === 'MSG_TAB_STATUS') {
          if (response.isScanned && response.result) {
            setResult(response.result);
            setIsScanned(true);
            const age = Date.now() - response.result.timestamp;
            setIsCached(age > 5000);
          } else {
            setResult(null);
            setIsScanned(false);
            setIsCached(false);
          }
        } else if (response.type === 'MSG_SCAN_ERROR') {
          setError(response.error);
          setIsScanned(false);
        }
      });
    } catch (err) {
      setIsLoading(false);
      setError({
        code: 'EVALUATION_ERROR',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }, []);

  /**
   * Explicit user-triggered scan execution: Called ONLY when the user clicks Scan/Rescan.
   */
  const executeScan = useCallback(async (forceFresh = true) => {
    setIsLoading(true);
    setError(null);

    // Development Environment Fallback
    if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) {
      setTimeout(() => {
        setIsLoading(false);
        setActiveDomain('example.com');
        setActiveUrl('https://example.com');
        setIsScanned(true);
      }, 500);
      return;
    }

    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab || typeof tab.id !== 'number') {
        activeTabIdRef.current = null;
        setResult(null);
        setIsScanned(false);
        setIsCached(false);
        setIsLoading(false);
        setError({
          code: 'TAB_NOT_FOUND',
          message: 'No active browser tab found to inspect.',
        });
        return;
      }

      activeTabIdRef.current = tab.id;
      const rawUrl = tab.url || tab.pendingUrl || '';

      // Check for restricted / unsupported browser pages
      const urlValidation = validateScannableUrl(rawUrl);
      if (!urlValidation.scannable) {
        setResult(null);
        setIsScanned(false);
        setIsCached(false);
        setIsLoading(false);
        setActiveUrl(rawUrl);
        if (rawUrl) {
          try {
            const parsed = new URL(rawUrl);
            setActiveDomain(parsed.hostname || rawUrl);
          } catch {
            setActiveDomain(rawUrl);
          }
        } else {
          setActiveDomain('Browser Page');
        }

        setError({
          code: urlValidation.code || 'RESTRICTED_URL',
          message: urlValidation.message || 'Browser internal and system pages cannot be analyzed. SiteStack inspects regular websites (HTTP/HTTPS), not browser-internal pages.',
          url: rawUrl,
        });
        return;
      }

      setActiveUrl(rawUrl);
      try {
        const parsed = new URL(rawUrl);
        setActiveDomain(parsed.hostname);
      } catch {
        setActiveDomain(rawUrl);
      }

      const requestId = ++latestRequestIdRef.current;

      const message: ExtensionRequestMessage = {
        type: 'MSG_START_SCAN',
        tabId: tab.id,
        url: rawUrl,
        forceFresh,
      };

      chrome.runtime.sendMessage(message, async (response: ExtensionResponseMessage) => {
        // D4 Guard 1: Verify response belongs to the latest scan request
        if (requestId !== latestRequestIdRef.current) {
          return;
        }

        setIsLoading(false);
        if (chrome.runtime.lastError) {
          setError({
            code: 'INJECTION_FAILED',
            message: chrome.runtime.lastError.message || 'Service worker connection failed.',
          });
          return;
        }

        if (!response) {
          setError({
            code: 'INJECTION_FAILED',
            message: 'No response received from detection service worker.',
          });
          return;
        }

        if (response.type === 'MSG_SCAN_SUCCESS') {
          // D4 Guard 2: Verify active tab ID and URL still match the scanned result
          try {
            const [currentTab] = await chrome.tabs.query({ active: true, currentWindow: true });
            if (
              !currentTab ||
              currentTab.id !== tab.id ||
              !currentTab.url ||
              normalizeScanUrl(currentTab.url) !== normalizeScanUrl(response.result.url)
            ) {
              // Active tab navigated away or changed while scan was in-flight -> discard stale UI update
              setResult(null);
              setIsScanned(false);
              return;
            }
          } catch {
            setResult(null);
            setIsScanned(false);
            return;
          }

          setResult(response.result);
          setIsScanned(true);
          const age = Date.now() - response.result.timestamp;
          setIsCached(!forceFresh && age > 5000);
        } else if (response.type === 'MSG_SCAN_ERROR') {
          setError(response.error);
        }
      });
    } catch (err) {
      setIsLoading(false);
      setError({
        code: 'EVALUATION_ERROR',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }, []);

  const clearActiveScan = useCallback(() => {
    setResult(null);
    setIsScanned(false);
    setIsCached(false);
  }, []);

  // Popup mount: ONLY query read-only tab status, NEVER trigger automated scan!
  useEffect(() => {
    checkTabStatus();
  }, [checkTabStatus]);

  // Stay synchronized if the inspected tab changes SPA route, reloads, or switches while popup is mounted
  useEffect(() => {
    if (typeof chrome === 'undefined' || !chrome.tabs) return;

    const handleTabUpdated = (
      tabId: number,
      changeInfo: { status?: string; url?: string }
    ) => {
      if (activeTabIdRef.current !== null && tabId !== activeTabIdRef.current) return;
      if (changeInfo.status === 'loading') {
        // Document reload / full navigation: clear stale scan immediately before re-checking
        setResult(null);
        setIsScanned(false);
        setIsCached(false);
      }
      if (changeInfo.status === 'complete' || typeof changeInfo.url === 'string') {
        checkTabStatus();
      }
    };

    const handleTabActivated = () => {
      checkTabStatus();
    };

    chrome.tabs.onUpdated?.addListener?.(handleTabUpdated);
    chrome.tabs.onActivated?.addListener?.(handleTabActivated);

    return () => {
      chrome.tabs.onUpdated?.removeListener?.(handleTabUpdated);
      chrome.tabs.onActivated?.removeListener?.(handleTabActivated);
    };
  }, [checkTabStatus]);

  return {
    result,
    isLoading,
    error,
    isCached,
    isScanned,
    activeUrl,
    activeDomain,
    triggerScan: executeScan,
    clearActiveScan,
    refreshTabStatus: checkTabStatus,
  };
}
