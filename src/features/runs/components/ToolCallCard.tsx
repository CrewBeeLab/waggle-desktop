import { Check, ChevronRight, Clock, ShieldQuestion } from 'lucide-react';
import { cn } from '@/shared/lib/cn';

interface ToolCallCardProps {
  id: string;
  selected: boolean;
  mode: 'allow' | 'ask';
  toolName: string;
  summary: string;
  targetLabel?: string;
  onSelect: (id: string) => void;
  onReviewDiff?: () => void;
  onApprove?: () => void;
  onDeny?: () => void;
}

interface ToolActivityRowProps {
  selected: boolean;
  label: string;
  target?: string;
  status: 'running' | 'allowed' | 'denied' | 'failed' | 'done';
  durationMs?: number;
  onOpenDetails: () => void;
}

interface ApprovalCardProps {
  selected: boolean;
  title: string;
  summary: string;
  affectedFiles?: string[];
  riskText?: string;
  onOpenDetails: () => void;
  onReviewDiff: () => void;
  onApprove: () => void;
  onDeny: () => void;
}

const humanToolLabel = (toolName: string) => {
  if (toolName.includes('read')) return 'Read file';
  if (toolName.includes('patch') || toolName.includes('write')) return 'Modify file';
  if (toolName.includes('shell')) return 'Run command';
  if (toolName.includes('network')) return 'Access network';
  if (toolName.includes('search')) return 'Search project';
  return 'Tool activity';
};

function ToolActivityRow({ selected, label, target, status, durationMs, onOpenDetails }: ToolActivityRowProps) {
  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onOpenDetails();
      }}
      className={cn(
        'group flex w-full items-center gap-2 rounded-md border px-2.5 py-1.5 text-left text-xs transition-colors',
        selected ? 'border-wg-border-strong bg-wg-bg-surface' : 'border-wg-border-subtle bg-wg-bg-app/40 hover:border-wg-border-default hover:bg-wg-bg-surface/60',
      )}
    >
      <Check size={13} className="text-wg-success" />
      <span className="font-medium text-wg-text-secondary">{label}</span>
      {target && <span className="min-w-0 truncate font-mono text-[11px] text-wg-text-muted">· {target}</span>}
      <span className="ml-auto flex flex-shrink-0 items-center gap-1 font-mono text-[10px] text-wg-text-faint">
        {status === 'running' ? <Clock size={11} /> : null}
        {durationMs ? `${durationMs}ms` : status}
      </span>
      <ChevronRight size={12} className="text-wg-text-faint opacity-0 transition-opacity group-hover:opacity-100" />
    </button>
  );
}

function ApprovalCard({ selected, title, summary, affectedFiles = [], riskText, onOpenDetails, onReviewDiff, onApprove, onDeny }: ApprovalCardProps) {
  return (
    <div
      className={cn(
        'rounded-lg border bg-wg-bg-surface p-3 transition-colors',
        selected ? 'border-wg-honey/50' : 'border-wg-honey/25',
      )}
      onClick={(event) => {
        event.stopPropagation();
        onOpenDetails();
      }}
    >
      <div className="mb-2 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-sm font-medium text-wg-text-primary">
            <ShieldQuestion size={14} className="text-wg-honey" />
            {title}
          </div>
          <p className="mt-1 text-xs leading-relaxed text-wg-text-muted">{summary}</p>
        </div>
        <span className="badge-ask flex-shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider">Needs approval</span>
      </div>

      {affectedFiles.length > 0 && (
        <div className="mb-2 space-y-1">
          {affectedFiles.map((file) => (
            <div key={file} className="rounded border border-wg-border-subtle bg-wg-bg-app px-2 py-1 font-mono text-[11px] text-wg-text-secondary">
              {file}
            </div>
          ))}
        </div>
      )}

      {riskText && <p className="mb-3 text-xs leading-relaxed text-wg-text-muted">{riskText}</p>}

      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onReviewDiff();
          }}
          className="rounded border border-wg-border-default bg-wg-bg-panel px-3 py-1.5 text-xs font-medium text-wg-text-secondary transition-colors hover:bg-wg-bg-elevated hover:text-wg-text-primary"
        >
          Review diff
        </button>
        <div className="ml-auto flex gap-2">
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onDeny();
            }}
            className="rounded border border-wg-border-default bg-transparent px-3 py-1.5 text-xs font-medium text-wg-text-muted transition-colors hover:border-wg-danger/40 hover:text-wg-danger"
          >
            Deny
          </button>
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onApprove();
            }}
            className="rounded border border-wg-honey/35 bg-wg-honey/10 px-3 py-1.5 text-xs font-medium text-wg-honey transition-colors hover:bg-wg-honey/15"
          >
            Approve once
          </button>
        </div>
      </div>
    </div>
  );
}

export function ToolCallCard({ id, selected, mode, toolName, summary, targetLabel, onSelect, onReviewDiff, onApprove, onDeny }: ToolCallCardProps) {
  const isAsk = mode === 'ask';
  const target = targetLabel ?? (toolName.includes('patch') || toolName.includes('read') ? 'src/middleware/auth.ts' : undefined);
  const openDetails = () => onSelect(id);

  if (!isAsk) {
    return (
      <ToolActivityRow
        selected={selected}
        label={humanToolLabel(toolName)}
        target={target}
        status="done"
        durationMs={145}
        onOpenDetails={openDetails}
      />
    );
  }

  return (
    <ApprovalCard
      selected={selected}
      title="Approve file modification?"
      summary={summary || 'The agent wants to modify project files.'}
      affectedFiles={target ? [target] : undefined}
      riskText="This will change project files. Review the diff before approving."
      onOpenDetails={openDetails}
      onReviewDiff={onReviewDiff ?? openDetails}
      onApprove={onApprove ?? openDetails}
      onDeny={onDeny ?? openDetails}
    />
  );
}
