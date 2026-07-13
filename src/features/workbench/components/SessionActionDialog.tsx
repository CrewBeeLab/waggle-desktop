import { useCallback, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { Archive, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useUIStore } from '@/app/state/ui-store';
import { useModalFocus } from '@/shared/hooks/use-modal-focus';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

export function SessionActionDialog() {
  const navigate = useNavigate();
  const action = useUIStore((state) => state.sessionAction);
  const setSessionAction = useUIStore((state) => state.setSessionAction);
  const selectedSessionId = useUIStore((state) => state.selectedSessionId);
  const setSelectedObject = useUIStore((state) => state.setSelectedObject);
  const updateProjectSessionTitle = useWaggleRuntimeStore((state) => state.updateProjectSessionTitle);
  const archiveProjectSession = useWaggleRuntimeStore((state) => state.archiveProjectSession);
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);
  const open = Boolean(action);
  const close = useCallback(() => {
    if (!submitting) setSessionAction(undefined);
  }, [setSessionAction, submitting]);
  const { containerRef: dialogRef, onKeyDown } = useModalFocus<HTMLDivElement>({
    open,
    onClose: close,
    initialFocusRef: action?.kind === 'rename' ? titleInputRef : cancelButtonRef,
    selectInitialText: action?.kind === 'rename',
  });

  useLayoutEffect(() => {
    setTitle(action?.title ?? '');
    setError(null);
    setSubmitting(false);
  }, [action]);

  if (!action) return null;

  const normalizedTitle = title.trim();
  const canRename = Boolean(normalizedTitle && normalizedTitle !== action.title && normalizedTitle.length <= 80 && !submitting);

  const submitRename = async (event: FormEvent) => {
    event.preventDefault();
    if (!canRename) return;
    setSubmitting(true);
    setError(null);
    try {
      await updateProjectSessionTitle(action.projectId, action.sessionId, normalizedTitle);
      setSessionAction(undefined);
    } catch (renameError) {
      setError(renameError instanceof Error ? renameError.message : 'Unable to rename session.');
      setSubmitting(false);
    }
  };

  const archiveSession = async () => {
    setSubmitting(true);
    setError(null);
    try {
      await archiveProjectSession(action.projectId, action.sessionId);
      setSessionAction(undefined);
      if (selectedSessionId === action.sessionId) {
        setSelectedObject({ type: 'project', projectId: action.projectId });
        navigate(`/workbench/${action.projectId}`);
      }
    } catch (archiveError) {
      setError(archiveError instanceof Error ? archiveError.message : 'Unable to archive session.');
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[85] flex items-center justify-center bg-black/45 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}>
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="session-action-dialog-title" tabIndex={-1} onKeyDown={onKeyDown} className="w-full max-w-md rounded-lg border border-wg-border-subtle bg-wg-bg-panel p-5 shadow-2xl">
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <h2 id="session-action-dialog-title" className="text-base font-semibold text-wg-text-primary">{action.kind === 'rename' ? 'Rename session' : 'Archive session'}</h2>
            <p className="mt-1 text-xs leading-relaxed text-wg-text-muted">{action.kind === 'rename' ? 'Use a short title that makes this task easy to find later.' : 'This removes the session from your active list. It does not delete its recorded run history.'}</p>
          </div>
          <button type="button" onClick={close} disabled={submitting} aria-label="Close session dialog" title="Close" className="rounded p-1 text-wg-text-muted hover:bg-wg-bg-surface hover:text-wg-text-primary disabled:opacity-50"><X size={15} /></button>
        </div>

        {action.kind === 'rename' ? (
          <form onSubmit={(event) => void submitRename(event)}>
            <label className="block text-xs font-medium text-wg-text-secondary" htmlFor="session-title-input">Session title</label>
            <input id="session-title-input" ref={titleInputRef} value={title} maxLength={80} onChange={(event) => setTitle(event.target.value)} aria-describedby="session-title-help" className="mt-1.5 w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 text-sm text-wg-text-primary outline-none focus:border-wg-honey focus:ring-1 focus:ring-wg-honey/30" />
            <div id="session-title-help" className="mt-1.5 flex justify-between gap-3 text-[11px] text-wg-text-faint"><span>Empty or unchanged titles cannot be saved.</span><span>{title.length}/80</span></div>
            {error && <div role="alert" className="mt-3 rounded border border-wg-danger/30 bg-wg-danger/10 px-3 py-2 text-xs text-wg-danger">{error}</div>}
            <div className="mt-5 flex justify-end gap-2">
              <button ref={cancelButtonRef} type="button" data-session-dialog-cancel onClick={close} disabled={submitting} className="rounded border border-wg-border-subtle px-3 py-1.5 text-xs text-wg-text-secondary hover:bg-wg-bg-surface disabled:opacity-50">Cancel</button>
              <button type="submit" disabled={!canRename} className="rounded border border-wg-honey/40 bg-wg-honey/10 px-3 py-1.5 text-xs font-medium text-wg-honey hover:bg-wg-honey/15 disabled:cursor-not-allowed disabled:opacity-45">{submitting ? 'Saving…' : 'Save title'}</button>
            </div>
          </form>
        ) : (
          <div>
            <div className="flex items-start gap-3 rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
              <Archive size={16} className="mt-0.5 shrink-0 text-wg-text-muted" />
              <div className="min-w-0"><div className="truncate text-sm font-medium text-wg-text-primary">{action.title}</div><div className="mt-1 text-xs text-wg-text-muted">You can keep working in another active session.</div></div>
            </div>
            {error && <div role="alert" className="mt-3 rounded border border-wg-danger/30 bg-wg-danger/10 px-3 py-2 text-xs text-wg-danger">{error}</div>}
            <div className="mt-5 flex justify-end gap-2">
              <button ref={cancelButtonRef} type="button" data-session-dialog-cancel onClick={close} disabled={submitting} className="rounded border border-wg-border-subtle px-3 py-1.5 text-xs text-wg-text-secondary hover:bg-wg-bg-surface disabled:opacity-50">Cancel</button>
              <button type="button" onClick={() => void archiveSession()} disabled={submitting} className="rounded border border-wg-danger/35 bg-wg-danger/10 px-3 py-1.5 text-xs font-medium text-wg-danger hover:bg-wg-danger/15 disabled:opacity-50">{submitting ? 'Archiving…' : 'Archive session'}</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
