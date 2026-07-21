import { useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Activity, TriangleAlert } from 'lucide-react';
import type { DesktopExitRequest, WaggleDesktopAPI } from '@/electron/shared/desktop-api';
import { useModalFocus } from '@/shared/hooks/use-modal-focus';

function ActiveTasksExitDialog({ request, lifecycle, onDismiss }: {
  request: DesktopExitRequest;
  lifecycle: WaggleDesktopAPI['lifecycle'];
  onDismiss: () => void;
}) {
  const keepOpenRef = useRef<HTMLButtonElement>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stay = async () => {
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await lifecycle.respondToExitRequest(false);
      onDismiss();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to keep Waggle open.');
      setSubmitting(false);
    }
  };

  const exit = async () => {
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const response = await lifecycle.respondToExitRequest(true);
      if (response !== 'close') {
        setError('The exit request is no longer active. Close the window again to retry.');
        setSubmitting(false);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to exit Waggle.');
      setSubmitting(false);
    }
  };

  const { containerRef, onKeyDown } = useModalFocus<HTMLDivElement>({
    open: true,
    onClose: () => void stay(),
    initialFocusRef: keepOpenRef,
  });
  const count = Math.max(1, Math.min(99, request.activeTaskCount));

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-wg-bg-app/70 p-6 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget) void stay(); }}>
      <div ref={containerRef} role="dialog" aria-modal="true" aria-labelledby="active-tasks-exit-title" aria-describedby="active-tasks-exit-description" tabIndex={-1} onKeyDown={onKeyDown} className="w-full max-w-md rounded-lg border border-wg-border-default bg-wg-bg-panel p-5 shadow-2xl">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 rounded-md border border-wg-honey/30 bg-wg-honey/10 p-2 text-wg-honey"><Activity size={18} /></span>
          <div>
            <h2 id="active-tasks-exit-title" className="text-base font-semibold text-wg-text-primary">Tasks are still running</h2>
            <p id="active-tasks-exit-description" className="mt-2 text-sm leading-relaxed text-wg-text-secondary">
              Waggle is following {count} active {count === 1 ? 'task' : 'tasks'}. They will continue on the Control Plane. Closing Waggle does not stop or cancel {count === 1 ? 'it' : 'them'}.
            </p>
          </div>
        </div>
        <div className="mt-4 flex items-start gap-2 rounded-md border border-wg-border-subtle bg-wg-bg-surface px-3 py-2.5 text-xs leading-relaxed text-wg-text-muted">
          <TriangleAlert size={14} className="mt-0.5 shrink-0 text-wg-honey" />
          Desktop notifications stop until you reopen Waggle. You can return later to recover task status from the Control Plane.
        </div>
        {error && <div role="alert" className="mt-3 text-xs text-wg-danger">{error}</div>}
        <div className="mt-5 flex justify-end gap-2">
          <button ref={keepOpenRef} type="button" onClick={() => void stay()} disabled={submitting} className="rounded border border-wg-border-default px-3 py-2 text-xs font-medium text-wg-text-secondary transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary disabled:opacity-60">Keep Waggle open</button>
          <button type="button" onClick={() => void exit()} disabled={submitting} className="rounded border border-wg-danger/40 bg-wg-danger/10 px-3 py-2 text-xs font-medium text-wg-danger transition-colors hover:bg-wg-danger/15 disabled:opacity-60">Exit Waggle</button>
        </div>
      </div>
    </div>
  );
}

let dismissActiveDialog: (() => void) | undefined;

export const showActiveTasksExitDialog = (request: DesktopExitRequest, lifecycle: WaggleDesktopAPI['lifecycle']) => {
  if (dismissActiveDialog) return;
  const host = document.createElement('div');
  host.dataset.activeTasksExitHost = 'true';
  document.body.append(host);
  const root = createRoot(host);
  const dismiss = () => {
    if (dismissActiveDialog !== dismiss) return;
    dismissActiveDialog = undefined;
    queueMicrotask(() => {
      root.unmount();
      host.remove();
    });
  };
  dismissActiveDialog = dismiss;
  root.render(<ActiveTasksExitDialog request={request} lifecycle={lifecycle} onDismiss={dismiss} />);
};
