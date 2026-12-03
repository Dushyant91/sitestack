/**
 * SiteStack Architecture Intelligence - Overlay Stack & Escape Key Management
 * Location: src/popup/hooks/useEscapeKey.ts
 *
 * Implements a centralized, deterministic overlay stack for keyboard dismissal.
 *
 * STRICT INVARIANTS:
 * 1. Only the topmost active overlay/modal handler executes on an Escape keypress.
 * 2. Crucially prevents the default browser action (closing the Chrome extension popup)
 *    and stops event propagation to parent views.
 * 3. Never triggers multiple parent close handlers for the same keypress.
 * 4. Automatically restores stack order when overlays mount/unmount.
 * 5. Uses capture-phase listener so overlay stack handles Escape before unmanaged listeners.
 */

import { useEffect, useRef } from 'react';

export type EscapeCallback = (e: KeyboardEvent) => void;

interface EscapeHandlerRegistration {
  readonly id: string;
  readonly callbackRef: React.MutableRefObject<EscapeCallback>;
}

const escapeStack: EscapeHandlerRegistration[] = [];
let isCaptureListenerAttached = false;

function handleGlobalEscapeKey(e: KeyboardEvent) {
  if (e.key !== 'Escape') return;
  if (escapeStack.length === 0) return;

  // 1. Prevent Chrome extension popup from closing
  e.preventDefault();
  // 2. Stop propagation to lower DOM elements and parent listeners
  e.stopPropagation();
  e.stopImmediatePropagation?.();

  // 3. Dispatch strictly to the topmost active overlay handler
  const top = escapeStack[escapeStack.length - 1];
  if (top && top.callbackRef && typeof top.callbackRef.current === 'function') {
    top.callbackRef.current(e);
  }
}

function ensureCaptureListener() {
  if (typeof window === 'undefined' || isCaptureListenerAttached) return;

  window.addEventListener('keydown', handleGlobalEscapeKey, { capture: true });
  isCaptureListenerAttached = true;
}

/**
 * Hook to register an Escape key handler for a modal, drawer, or overlay view.
 *
 * @param callback The handler to execute when Escape is pressed while this overlay is on top.
 * @param enabled Whether this overlay is currently active and eligible to handle Escape (default: true).
 */
export function useEscapeKey(callback: EscapeCallback, enabled: boolean = true) {
  const callbackRef = useRef<EscapeCallback>(callback);
  callbackRef.current = callback;

  useEffect(() => {
    if (!enabled) return;

    ensureCaptureListener();

    const id = `esc_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    const reg: EscapeHandlerRegistration = {
      id,
      callbackRef,
    };

    escapeStack.push(reg);

    return () => {
      const idx = escapeStack.findIndex((item) => item.id === id);
      if (idx !== -1) {
        escapeStack.splice(idx, 1);
      }
    };
  }, [enabled]);
}

/**
 * Test utilities to query or reset overlay stack state
 */
export function getEscapeStackDepth(): number {
  return escapeStack.length;
}

export function clearEscapeStackForTesting(): void {
  escapeStack.length = 0;
}
