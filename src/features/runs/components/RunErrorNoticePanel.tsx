import type { RunErrorNotice } from '@/features/runs/run-error-view-model';

type RunErrorNoticePanelProps = {
  notice: RunErrorNotice | string;
  onOpenDiagnostics?: () => void;
  onChooseModel?: () => void;
  onStartNewSession?: () => void;
  className?: string;
};

const normalizeNotice = (notice: RunErrorNotice | string): RunErrorNotice => (
  typeof notice === 'string'
    ? { title: notice, reason: '', action: '' }
    : notice
);

export function RunErrorNoticePanel({ notice, onOpenDiagnostics, onChooseModel, onStartNewSession, className = '' }: RunErrorNoticePanelProps) {
  const normalized = normalizeNotice(notice);

  return (
    <div role="alert" className={`rounded-md border border-wg-danger/30 bg-wg-danger/10 px-3 py-2 text-xs text-wg-danger ${className}`}>
      <div className="flex items-center gap-2">
        <span className="font-semibold">{normalized.title}</span>
      </div>
      {normalized.reason && <div className="mt-1 leading-relaxed text-wg-danger">{normalized.reason}</div>}
      {normalized.rawError && (
        <div className="mt-2 break-all rounded border border-wg-danger/20 bg-wg-danger/5 px-2 py-1 font-mono text-[10px] text-wg-danger">
          {normalized.rawError}
        </div>
      )}
      {normalized.userImpact && <div className="mt-2 font-medium">Impact: {normalized.userImpact}</div>}
      {normalized.action && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-wg-danger">
          <span>{normalized.action}</span>
          {normalized.recoveryAction === 'choose_model' && onChooseModel && (
            <button type="button" data-run-error-action="choose-model" onClick={onChooseModel} className="min-h-8 rounded border border-wg-danger/40 bg-wg-danger/5 px-2 font-medium transition-colors hover:bg-wg-danger/20">
              Choose model
            </button>
          )}
          {normalized.recoveryAction === 'new_session' && onStartNewSession && (
            <button type="button" data-run-error-action="new-session" onClick={onStartNewSession} className="min-h-8 rounded border border-wg-danger/40 bg-wg-danger/5 px-2 font-medium transition-colors hover:bg-wg-danger/20">
              Start in new Session
            </button>
          )}
          {onOpenDiagnostics && (
            <button type="button" onClick={onOpenDiagnostics} className="rounded border border-wg-danger/40 bg-wg-danger/5 px-2 py-1 font-medium hover:bg-wg-danger/20 transition-colors">
              Diagnostics
            </button>
          )}
        </div>
      )}
    </div>
  );
}
