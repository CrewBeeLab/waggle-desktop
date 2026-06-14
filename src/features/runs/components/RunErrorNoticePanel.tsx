import type { RunErrorNotice } from '@/features/runs/run-error-view-model';

type RunErrorNoticePanelProps = {
  notice: RunErrorNotice | string;
  onOpenDiagnostics?: () => void;
  className?: string;
};

const normalizeNotice = (notice: RunErrorNotice | string): RunErrorNotice => (
  typeof notice === 'string'
    ? { title: notice, reason: '', action: '' }
    : notice
);

export function RunErrorNoticePanel({ notice, onOpenDiagnostics, className = '' }: RunErrorNoticePanelProps) {
  const normalized = normalizeNotice(notice);

  return (
    <div className={`rounded border border-wg-honey/30 bg-wg-honey/10 px-3 py-2 text-xs text-wg-honey ${className}`}>
      <div className="font-medium">{normalized.title}</div>
      {normalized.reason && <div className="mt-1 leading-relaxed text-wg-text-secondary">{normalized.reason}</div>}
      {normalized.rawError && (
        <div className="mt-2 break-words rounded border border-wg-border-subtle bg-wg-bg-surface px-2 py-1 font-mono text-[11px] text-wg-text-muted">
          Raw error: {normalized.rawError}
        </div>
      )}
      {normalized.userImpact && <div className="mt-2 font-medium text-wg-honey">User impact: {normalized.userImpact}</div>}
      {normalized.action && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-wg-text-muted">
          <span>{normalized.action}</span>
          {onOpenDiagnostics && (
            <button type="button" onClick={onOpenDiagnostics} className="rounded border border-wg-honey/40 px-2 py-1 font-medium text-wg-honey hover:bg-wg-honey/10">
              Open Diagnostics
            </button>
          )}
        </div>
      )}
    </div>
  );
}
