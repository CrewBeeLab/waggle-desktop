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
        'group flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition-all',
        selected ? 'bg-wg-bg-surface ring-1 ring-wg-border-default' : 'hover:bg-wg-bg-surface/50'
      )}
    >
      <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-wg-bg-surface border border-wg-border-subtle">
        <Check size={11} className="text-wg-success" />
      </div>
      <span className="font-medium text-wg-text-secondary">{label}</span>
      {target && <span className="min-w-0 truncate font-mono text-[11.5px] text-wg-text-muted">{target}</span>}
      <span className="ml-auto flex shrink-0 items-center gap-1.5 font-mono text-[11px] text-wg-text-faint">
        {status === 'running' ? <Clock size={12} /> : null}
        {durationMs ? `${durationMs}ms` : status}
      </span>
      <ChevronRight size={14} className="text-wg-text-faint opacity-0 transition-opacity group-hover:opacity-100" />
    </button>
  );
}

function ApprovalCard({ selected, title, summary, affectedFiles = [], riskText, onOpenActivity, onReviewDiff, onApprove, onDeny }: ApprovalCardProps) {
  return (
    <div
      className={cn(
        'relative rounded-xl border p-4 transition-all bg-wg-bg-panel/50 overflow-hidden',
        selected ? 'border-wg-honey/60 shadow-sm shadow-wg-honey/10' : 'border-wg-border-subtle hover:border-wg-border-default'
      )}
      onClick={(event) => {
        event.stopPropagation();
        onOpenActivity();
      }}
    >
      <div className="absolute left-0 top-0 bottom-0 w-1 bg-gradient-to-b from-wg-honey to-wg-honey/30"></div>
      
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3 pl-1">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-sm font-semibold text-wg-text-primary">
            <ShieldQuestion size={16} className="text-wg-honey" />
            {title}
          </div>
          <p className="mt-1 text-[13px] leading-relaxed text-wg-text-secondary">{summary}</p>
        </div>
        <span className="flex items-center gap-1.5 rounded-full bg-wg-honey/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-wg-honey border border-wg-honey/20">
          <span className="h-1.5 w-1.5 rounded-full bg-wg-honey animate-pulse" />
          Action required
        </span>
      </div>

      {affectedFiles.length > 0 && (
        <div className="mb-4 space-y-1.5 pl-1">
          {affectedFiles.map((file) => (
            <div key={file} className="rounded-md border border-wg-border-subtle bg-wg-bg-surface px-2.5 py-1.5 font-mono text-[11px] text-wg-text-secondary">
              {file}
            </div>
          ))}
        </div>
      )}

      {riskText && <p className="mb-4 pl-1 text-[12px] leading-relaxed text-wg-text-muted">{riskText}</p>}

      <div className="flex items-center justify-between gap-3 pl-1">
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onReviewDiff();
          }}
          className="rounded-md bg-wg-bg-surface px-3 py-1.5 text-xs font-medium text-wg-text-secondary transition-all hover:bg-wg-bg-elevated hover:text-wg-text-primary ring-1 ring-wg-border-subtle hover:ring-wg-border-default"
        >
          Review diff
        </button>
        <div className="flex gap-2.5">
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onDeny();
            }}
            className="rounded-md px-3 py-1.5 text-xs font-medium text-wg-text-muted transition-colors hover:bg-wg-danger/10 hover:text-wg-danger"
          >
            Deny
          </button>
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onApprove();
            }}
            className="rounded-md bg-wg-honey px-3 py-1.5 text-xs font-semibold text-[#1a1510] transition-colors hover:bg-wg-honey-soft shadow-sm shadow-wg-honey/20"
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
