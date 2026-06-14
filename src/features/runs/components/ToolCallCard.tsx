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
  onOpenActivity: () => void;
}

interface ApprovalCardProps {
  selected: boolean;
  title: string;
  summary: string;
  affectedFiles?: string[];
  riskText?: string;
  onOpenActivity: () => void;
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

function ToolActivityRow({ selected, label, target, status, durationMs, onOpenActivity }: ToolActivityRowProps) {
  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onOpenActivity();
      }}
      className={cn(
        'group flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12px] transition-all',
        selected ? 'bg-wg-bg-surface ring-1 ring-wg-border-default' : 'hover:bg-wg-bg-surface/50'
      )}
    >
      <div className="flex h-4 w-4 shrink-0 items-center justify-center">
        <Check size={12} className="text-wg-success/80" />
      </div>
      <span className="font-medium text-wg-text-secondary">{label}</span>
      {target && <span className="min-w-0 truncate font-mono text-[11px] text-wg-text-muted">{target}</span>}
      <span className="ml-auto flex shrink-0 items-center gap-1.5 font-mono text-[10px] text-wg-text-faint">
        {status === 'running' ? <Clock size={10} /> : null}
        {durationMs ? `${durationMs}ms` : status}
      </span>
      <ChevronRight size={12} className="text-wg-text-faint opacity-0 transition-opacity group-hover:opacity-100" />
    </button>
  );
}

function ApprovalCard({ selected, title, summary, affectedFiles = [], riskText, onOpenActivity, onReviewDiff, onApprove, onDeny }: ApprovalCardProps) {
  return (
    <div
      className={cn(
        'rounded-md border p-3 transition-all bg-wg-bg-panel',
        selected ? 'border-wg-border-strong' : 'border-wg-border-subtle hover:border-wg-border-default'
      )}
      onClick={(event) => {
        event.stopPropagation();
        onOpenActivity();
      }}
    >
      <div className="mb-2 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[13px] font-medium text-wg-text-primary">
            <ShieldQuestion size={14} className="text-wg-honey" />
            {title}
          </div>
          <p className="mt-0.5 text-[12px] leading-relaxed text-wg-text-secondary">{summary}</p>
        </div>
        <span className="shrink-0 flex items-center gap-1 text-[10px] uppercase tracking-wider text-wg-honey">
          <span className="h-1 w-1 rounded-full bg-wg-honey" />
          Action required
        </span>
      </div>

      {affectedFiles.length > 0 && (
        <div className="mb-3 space-y-1">
          {affectedFiles.map((file) => (
            <div key={file} className="rounded border border-wg-border-subtle bg-wg-bg-surface px-2 py-1 font-mono text-[11px] text-wg-text-secondary">
              {file}
            </div>
          ))}
        </div>
      )}

      {riskText && <p className="mb-3 text-[11px] leading-relaxed text-wg-text-muted">{riskText}</p>}

      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onReviewDiff();
          }}
          className="rounded px-2.5 py-1 text-[11px] font-medium text-wg-text-secondary hover:bg-wg-bg-elevated hover:text-wg-text-primary transition-colors border border-wg-border-subtle hover:border-wg-border-default"
        >
          Review diff
        </button>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onDeny();
            }}
            className="rounded px-2.5 py-1 text-[11px] font-medium text-wg-text-muted transition-colors hover:bg-wg-bg-elevated hover:text-wg-text-primary"
          >
            Deny
          </button>
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onApprove();
            }}
            className="rounded border border-wg-border-subtle bg-wg-bg-elevated px-2.5 py-1 text-[11px] font-medium text-wg-text-primary transition-colors hover:bg-wg-bg-surface hover:border-wg-border-default"
          >
            Approve
          </button>
        </div>
      </div>
    </div>
  );
}

export function ToolCallCard({ id, selected, mode, toolName, summary, targetLabel, onSelect, onReviewDiff, onApprove, onDeny }: ToolCallCardProps) {
  const isAsk = mode === 'ask';
  const target = targetLabel ?? (toolName.includes('patch') || toolName.includes('read') ? 'src/middleware/auth.ts' : undefined);
  const openActivity = () => onSelect(id);

  if (!isAsk) {
    return (
      <ToolActivityRow
        selected={selected}
        label={humanToolLabel(toolName)}
        target={target}
        status="done"
        durationMs={145}
        onOpenActivity={openActivity}
      />
    );
  }

  return (
    <ApprovalCard
      selected={selected}
      title="Approve file modification"
      summary={summary || 'The agent wants to modify project files.'}
      affectedFiles={target ? [target] : undefined}
      riskText="This will change project files. Review the diff before approving."
      onOpenActivity={openActivity}
      onReviewDiff={onReviewDiff ?? openActivity}
      onApprove={onApprove ?? openActivity}
      onDeny={onDeny ?? openActivity}
    />
  );
}
