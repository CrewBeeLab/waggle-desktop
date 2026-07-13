import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { Archive, X } from 'lucide-react';
import { useModalFocus } from '@/shared/hooks/use-modal-focus';
import type { RuntimeProject } from '@/shared/waggle/runtime-models';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

interface ProjectArchiveDialogProps {
  project?: RuntimeProject;
  onClose: () => void;
  onArchived?: (projectId: string) => void;
}

export function ProjectArchiveDialog({ project, onClose, onArchived }: ProjectArchiveDialogProps) {
  const archiveProject = useWaggleRuntimeStore((state) => state.archiveProject);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => {
    if (!submitting) onClose();
  }, [onClose, submitting]);
  const { containerRef, onKeyDown } = useModalFocus<HTMLDivElement>({
    open: Boolean(project),
    onClose: close,
    initialFocusRef: cancelButtonRef,
  });

  useLayoutEffect(() => {
    setSubmitting(false);
    setError(null);
  }, [project?.id]);

  if (!project) return null;

  const submit = async () => {
    setSubmitting(true);
    setError(null);
    try {
      await archiveProject(project.id);
      onArchived?.(project.id);
      onClose();
    } catch (archiveError) {
      setError(archiveError instanceof Error ? archiveError.message : 'Unable to archive project.');
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[85] flex items-center justify-center bg-black/45 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}>
      <div ref={containerRef} role="dialog" aria-modal="true" aria-labelledby="project-archive-dialog-title" tabIndex={-1} onKeyDown={onKeyDown} className="w-full max-w-md rounded-lg border border-wg-border-subtle bg-wg-bg-panel p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="project-archive-dialog-title" className="text-base font-semibold text-wg-text-primary">Archive project</h2>
            <p className="mt-1 text-xs leading-relaxed text-wg-text-muted">The project will leave your active list. Its recorded sessions and runs are not presented as deleted.</p>
          </div>
          <button type="button" onClick={close} disabled={submitting} aria-label="Close project archive dialog" title="Close" className="rounded p-1 text-wg-text-muted hover:bg-wg-bg-surface hover:text-wg-text-primary disabled:opacity-50"><X size={15} /></button>
        </div>
        <div className="mt-4 flex items-start gap-3 rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
          <Archive size={16} className="mt-0.5 shrink-0 text-wg-text-muted" />
          <div className="min-w-0"><div className="truncate text-sm font-medium text-wg-text-primary">{project.name}</div><div className="mt-1 text-xs text-wg-text-muted">You can continue in another active project after archiving.</div></div>
        </div>
        {error && <div role="alert" className="mt-3 rounded border border-wg-danger/30 bg-wg-danger/10 px-3 py-2 text-xs text-wg-danger">{error}</div>}
        <div className="mt-5 flex justify-end gap-2">
          <button ref={cancelButtonRef} type="button" onClick={close} disabled={submitting} className="rounded border border-wg-border-subtle px-3 py-1.5 text-xs text-wg-text-secondary hover:bg-wg-bg-surface disabled:opacity-50">Cancel</button>
          <button type="button" onClick={() => void submit()} disabled={submitting} className="rounded border border-wg-danger/35 bg-wg-danger/10 px-3 py-1.5 text-xs font-medium text-wg-danger hover:bg-wg-danger/15 disabled:opacity-50">{submitting ? 'Archiving…' : 'Archive project'}</button>
        </div>
      </div>
    </div>
  );
}
