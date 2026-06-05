import { CheckCircle2, ShieldQuestion, Wrench } from 'lucide-react';
import { cn } from '@/shared/lib/cn';

interface ToolCallCardProps {
  id: string;
  selected: boolean;
  mode: 'allow' | 'ask';
  toolName: string;
  summary: string;
  onSelect: (id: string) => void;
}

export function ToolCallCard({ id, selected, mode, toolName, summary, onSelect }: ToolCallCardProps) {
  const isAsk = mode === 'ask';

  return (
    <div
      className={cn(
        'wg-card cursor-pointer p-4 transition-all',
        selected && 'border-wg-honey',
        isAsk && 'relative overflow-hidden border-wg-honey/50 shadow-[0_0_20px_rgba(242,168,42,0.1)]',
      )}
      onClick={(event) => {
        event.stopPropagation();
        onSelect(id);
      }}
    >
      {isAsk && <div className="pointer-events-none absolute right-0 top-0 h-32 w-32 rounded-full bg-wg-honey/5 blur-[40px]" />}
      <div className="relative z-10 flex items-start gap-4">
        <div className={cn('mt-0.5', isAsk ? 'text-wg-honey' : 'text-wg-cyan')}>
          <Wrench size={18} />
        </div>
        <div className="flex-1">
          <div className="mb-2 flex items-center justify-between">
            <span className="font-mono text-sm font-medium text-wg-text-primary">{toolName}</span>
            <span className={cn('rounded px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider', isAsk ? 'badge-ask' : 'badge-allow')}>
              {isAsk ? <ShieldQuestion size={10} className="mr-1 inline" /> : <CheckCircle2 size={10} className="mr-1 inline" />}
              {mode}
            </span>
          </div>
          <div className="mb-3 flex items-center justify-between text-xs text-wg-text-muted">
            <span>{summary}</span>
            {!isAsk && <span className="font-mono text-wg-text-faint">145ms</span>}
          </div>
          {isAsk && (
            <>
              <div className="mb-4 flex gap-2 rounded-md border border-wg-border-subtle bg-wg-bg-app p-3 shadow-inner">
                <div className="flex-1 border-r border-wg-border-subtle pr-3 text-xs text-wg-text-muted">
                  <span className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-wg-text-secondary">Risk</span>
                  <span className="flex items-center gap-1.5 font-medium text-wg-danger">Critical</span>
                </div>
                <div className="flex-[3] pl-3 text-xs text-wg-text-muted">
                  <span className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-wg-text-secondary">Reason</span>
                  This tool modifies source code directly. Ensure you verify the changes before approving.
                </div>
              </div>
              <div className="flex items-center gap-3">
                <button className="flex-1 rounded border border-transparent bg-wg-honey py-1.5 text-xs font-medium text-wg-bg-app shadow-softHoney transition-colors hover:bg-wg-honey-soft">
                  Approve Once
                </button>
                <button className="flex-1 rounded border border-wg-danger/20 bg-wg-danger/10 py-1.5 text-xs font-medium text-wg-danger transition-colors hover:bg-wg-danger/20">
                  Deny
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
