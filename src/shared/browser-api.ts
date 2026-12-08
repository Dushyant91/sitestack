/**
 * Minimal cross-browser WebExtension API compatibility helper.
 * Supports Chromium (`chrome.*`) and Firefox (`browser.*` / `chrome.*`)
 * without changing existing behavior or requiring external polyfills.
 */

export type ExtensionApi = typeof chrome;

/**
 * Resolves the active browser extension API namespace (`chrome` or `browser`).
 * Checks `chrome` first to preserve existing Chromium behavior and test mocks,
 * falling back to `browser` when `chrome` is unavailable.
 */
export function getExtensionApi(): ExtensionApi | undefined {
  if (typeof globalThis === 'undefined') return undefined;
  const g = globalThis as unknown as {
    chrome?: ExtensionApi;
    browser?: ExtensionApi;
  };
  if (typeof g.chrome !== 'undefined' && g.chrome) {
    return g.chrome;
  }
  if (typeof g.browser !== 'undefined' && g.browser) {
    return g.browser;
  }
  return undefined;
}

/**
 * Returns true when running in an environment exposing only `browser.*` (Promise-based)
 * without `chrome.*`.
 */
function isBrowserNamespaceOnly(): boolean {
  if (typeof globalThis === 'undefined') return false;
  const g = globalThis as unknown as {
    chrome?: ExtensionApi;
    browser?: ExtensionApi;
  };
  return typeof g.chrome === 'undefined' && typeof g.browser !== 'undefined' && Boolean(g.browser);
}

/**
 * Invokes a WebExtension storage method cleanly across Promise-based (`browser.*` / MV3 `chrome.*`)
 * and callback-based (`chrome.*` mocks) implementations.
 */
function callStorageMethod<T>(
  api: ExtensionApi,
  method: (...args: unknown[]) => unknown,
  arg: unknown,
  defaultResult: T
): Promise<T> {
  if (isBrowserNamespaceOnly()) {
    return Promise.resolve(method(arg) as Promise<T>).then((res) =>
      res === undefined ? defaultResult : res
    );
  }

  return new Promise<T>((resolve, reject) => {
    let settled = false;
    try {
      // If method explicitly expects 2 parameters (key, callback), pass callback directly
      if (method.length >= 2) {
        method(arg, (result: T) => {
          if (settled) return;
          settled = true;
          const lastError = api.runtime?.lastError;
          if (lastError) {
            reject(new Error(lastError.message));
          } else {
            resolve(result === undefined ? defaultResult : result);
          }
        });
        return;
      }

      const ret = method(arg);
      if (ret && typeof (ret as Promise<T>).then === 'function') {
        (ret as Promise<T>).then(
          (res) => {
            if (settled) return;
            settled = true;
            resolve(res === undefined ? defaultResult : res);
          },
          (err) => {
            if (settled) return;
            settled = true;
            reject(err);
          }
        );
      } else {
        // Fallback for variadic callback mocks (e.g. vi.fn((...args) => ...))
        method(arg, (result: T) => {
          if (settled) return;
          settled = true;
          const lastError = api.runtime?.lastError;
          if (lastError) {
            reject(new Error(lastError.message));
          } else {
            resolve(result === undefined ? defaultResult : result);
          }
        });
      }
    } catch (err) {
      if (!settled) {
        settled = true;
        reject(err);
      }
    }
  });
}

/**
 * Sends a runtime message using callback-style `chrome.runtime.sendMessage` when
 * available or Promise-based `browser.runtime.sendMessage` fallback.
 */
export function sendExtensionMessage<TReq, TRes>(message: TReq): Promise<TRes> {
  const api = getExtensionApi();
  if (!api?.runtime?.sendMessage) {
    return Promise.reject(new Error('Extension runtime messaging is unavailable.'));
  }

  if (isBrowserNamespaceOnly()) {
    return Promise.resolve(
      (api.runtime.sendMessage as unknown as (msg: TReq) => Promise<TRes>)(message)
    );
  }

  return new Promise<TRes>((resolve, reject) => {
    try {
      api.runtime.sendMessage(message, (response: TRes) => {
        const lastError = api.runtime?.lastError;
        if (lastError) {
          reject(new Error(lastError.message || 'Service worker connection failed.'));
          return;
        }
        resolve(response);
      });
    } catch (err) {
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
}

export function storageLocalGet(
  keys: string | string[] | null
): Promise<Record<string, unknown>> {
  const api = getExtensionApi();
  const local = api?.storage?.local;
  if (!api || !local?.get) return Promise.resolve({});
  return callStorageMethod<Record<string, unknown>>(
    api,
    local.get.bind(local) as (...args: unknown[]) => unknown,
    keys,
    {}
  );
}

export function storageLocalSet(items: Record<string, unknown>): Promise<void> {
  const api = getExtensionApi();
  const local = api?.storage?.local;
  if (!api || !local?.set) return Promise.resolve();
  return callStorageMethod<void>(
    api,
    local.set.bind(local) as (...args: unknown[]) => unknown,
    items,
    undefined
  );
}

export function storageLocalRemove(keys: string | string[]): Promise<void> {
  const api = getExtensionApi();
  const local = api?.storage?.local;
  if (!api || !local?.remove) return Promise.resolve();
  return callStorageMethod<void>(
    api,
    local.remove.bind(local) as (...args: unknown[]) => unknown,
    keys,
    undefined
  );
}
