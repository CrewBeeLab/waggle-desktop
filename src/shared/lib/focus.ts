export function focusWithPaintFallback(
  resolveTarget: () => HTMLElement | null | undefined,
  fallbackDelayMs = 80,
) {
  let focusApplied = false;
  const applyFocus = () => {
    if (focusApplied) return;
    const target = resolveTarget();
    if (!target?.isConnected) return;
    focusApplied = true;
    target.focus({ preventScroll: true });
  };
  const frame = requestAnimationFrame(applyFocus);
  const timer = window.setTimeout(applyFocus, fallbackDelayMs);
  return () => {
    cancelAnimationFrame(frame);
    window.clearTimeout(timer);
  };
}
