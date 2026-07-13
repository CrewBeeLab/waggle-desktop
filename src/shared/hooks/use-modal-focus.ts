import { useCallback, useEffect, useRef, type KeyboardEvent, type RefObject } from 'react';

const focusableSelector = [
  'button:not([disabled])',
  'a[href]',
  'input:not([disabled])',
  'textarea:not([disabled])',
  'select:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

const focusableElements = (container: HTMLElement | null) => (
  container ? Array.from(container.querySelectorAll<HTMLElement>(focusableSelector)).filter((element) => !element.hidden) : []
);

export function useModalFocus<T extends HTMLElement>({
  open,
  onClose,
  initialFocusRef,
  selectInitialText = false,
  restoreFocusOnCloseRef,
}: {
  open: boolean;
  onClose: () => void;
  initialFocusRef?: RefObject<HTMLElement | null>;
  selectInitialText?: boolean;
  restoreFocusOnCloseRef?: RefObject<boolean>;
}) {
  const containerRef = useRef<T>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return undefined;
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusInitialTarget = () => {
      const target = initialFocusRef?.current ?? focusableElements(containerRef.current)[0] ?? containerRef.current;
      target?.focus({ preventScroll: true });
      if (selectInitialText && (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) {
        target.select();
      }
    };
    const initialTargetNeedsFocus = () => {
      const target = initialFocusRef?.current ?? focusableElements(containerRef.current)[0] ?? containerRef.current;
      const activeElement = document.activeElement;
      if (!containerRef.current?.contains(activeElement)) return true;
      if (!selectInitialText || activeElement !== target) return false;
      if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return false;
      return target.selectionStart !== 0 || target.selectionEnd !== target.value.length;
    };

    // Electron may throttle animation frames while its window is in the background.
    // Establish focus immediately, then recover from a controlled-input commit in
    // a microtask. The frame is only a final mount-time correction and never pulls
    // focus away from another control that the user reached inside the dialog.
    let active = true;
    focusInitialTarget();
    window.queueMicrotask(() => {
      if (active && initialTargetNeedsFocus()) focusInitialTarget();
    });
    const frame = window.requestAnimationFrame(() => {
      if (initialTargetNeedsFocus()) focusInitialTarget();
    });
    return () => {
      active = false;
      window.cancelAnimationFrame(frame);
      if (restoreFocusOnCloseRef?.current === false) return;
      const previous = previousFocusRef.current;
      const restorePreviousFocus = () => {
        if (previous?.isConnected) previous.focus({ preventScroll: true });
      };
      const focusNeedsRestoration = () => {
        const activeElement = document.activeElement;
        return !activeElement || activeElement === document.body || activeElement === document.documentElement || !activeElement.isConnected;
      };
      restorePreviousFocus();
      window.queueMicrotask(() => {
        if (focusNeedsRestoration()) restorePreviousFocus();
      });
      window.requestAnimationFrame(() => {
        if (focusNeedsRestoration()) restorePreviousFocus();
      });
    };
  }, [initialFocusRef, open, selectInitialText]);

  const onKeyDown = useCallback((event: KeyboardEvent<T>) => {
    if (event.key === 'Escape' && !event.defaultPrevented) {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusable = focusableElements(containerRef.current);
    if (focusable.length === 0) {
      event.preventDefault();
      containerRef.current?.focus();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }, [onClose]);

  return { containerRef, onKeyDown };
}
