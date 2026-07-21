import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { useModalFocus } from '@/shared/hooks/use-modal-focus';

export function DrawerShell({ title, subtitle, open, onClose, children }: { title: string; subtitle: string; open: boolean; onClose: () => void; children: ReactNode }) {
  const titleId = `drawer-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  const { containerRef, onKeyDown } = useModalFocus<HTMLElement>({ open, onClose });
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-wg-bg-app/40 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <aside ref={containerRef} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} onKeyDown={onKeyDown} className="h-full w-[420px] max-w-[calc(100vw-48px)] border-l border-wg-border-subtle bg-wg-bg-panel shadow-2xl">
        <div className="flex h-14 items-center justify-between border-b border-wg-border-subtle px-5">
          <div>
            <h2 id={titleId} className="text-sm font-medium text-wg-text-primary">{title}</h2>
            <p className="mt-0.5 text-xs text-wg-text-muted">{subtitle}</p>
          </div>
          <button type="button" onClick={onClose} className="rounded border border-wg-border-subtle p-1.5 text-wg-text-muted transition-colors hover:text-wg-text-primary" aria-label={`Close ${title}`}><X size={14} /></button>
        </div>
        <div className="h-[calc(100%-56px)] overflow-y-auto p-5">{children}</div>
      </aside>
    </div>
  );
}
