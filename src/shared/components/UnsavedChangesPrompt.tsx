import { useId, useRef } from 'react';
import { useModalFocus } from '@/shared/hooks/use-modal-focus';

export function UnsavedChangesPrompt({
  open,
  context,
  title,
  description,
  onKeepEditing,
  onDiscard,
}: {
  open: boolean;
  context: string;
  title: string;
  description: string;
  onKeepEditing: () => void;
  onDiscard: () => void;
}) {
  const titleId = useId();
  const descriptionId = useId();
  const keepEditingRef = useRef<HTMLButtonElement>(null);
  const { containerRef, onKeyDown } = useModalFocus<HTMLDivElement>({
    open,
    onClose: onKeepEditing,
    initialFocusRef: keepEditingRef,
  });

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/55 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) onKeepEditing(); }}>
      <div
        ref={containerRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        data-unsaved-changes-context={context}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className="w-full max-w-sm rounded-xl border border-wg-border-subtle bg-wg-bg-panel p-5 shadow-2xl"
      >
        <h3 id={titleId} className="text-base font-medium text-wg-text-primary">{title}</h3>
        <p id={descriptionId} className="mt-2 text-sm leading-relaxed text-wg-text-muted">{description}</p>
        <div className="mt-5 flex justify-end gap-2">
          <button ref={keepEditingRef} type="button" data-unsaved-changes-keep onClick={onKeepEditing} className="rounded border border-wg-border-default px-3 py-1.5 text-xs font-medium text-wg-text-primary hover:bg-wg-bg-surface">Keep editing</button>
          <button type="button" data-unsaved-changes-discard onClick={onDiscard} className="rounded border border-wg-danger/45 bg-wg-danger/10 px-3 py-1.5 text-xs font-medium text-wg-danger hover:bg-wg-danger/15">Discard changes</button>
        </div>
      </div>
    </div>
  );
}
