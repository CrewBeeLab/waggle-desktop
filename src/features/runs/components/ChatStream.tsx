import { ShieldQuestion, Code, Database, Globe, Play, Server, Clock, Search, Bug, LayoutTemplate } from 'lucide-react';
import type { RunViewState } from '@crewbeelab/waggle-sdk/interactive';
import { extractRunEventText, humanizeRunEvent } from '../run-view-model';
import { ToolCallCard } from './ToolCallCard';

type ChatStreamProps = {
  events: RunViewState['events'];
  developerMode: boolean;
};

export function ChatStream({ events, developerMode }: ChatStreamProps) {
  const blocks: { role: 'user' | 'assistant'; text: string; activities: any[]; input?: string }[] = [];
  let currentBlock: any = null;

  for (const event of events) {
    if (event.kind !== 'run_event') continue;
    
    const payload = event.payload as Record<string, any>;
    const isUser = event.type === 'run.started' && payload?.input?.task;

    if (isUser) {
      if (currentBlock) blocks.push(currentBlock);
      currentBlock = { role: 'user', input: payload.input.task, activities: [], text: '' };
      blocks.push(currentBlock);
      currentBlock = null;
    } else {
      if (!currentBlock || currentBlock.role === 'user') {
        if (currentBlock) blocks.push(currentBlock);
        currentBlock = { role: 'assistant', text: '', activities: [] };
      }
      
      const text = extractRunEventText(event);
      if (text && !event.type.includes('tool') && !event.type.includes('confirmation')) {
        currentBlock.text += (currentBlock.text ? '\n' : '') + text;
      }

      currentBlock.activities.push({
        sequence: event.sequence,
        label: humanizeRunEvent(event.type),
        rawType: event.type,
        detail: text,
        event,
      });
    }
  }
  if (currentBlock) blocks.push(currentBlock);

  return (
    <div className="space-y-6">
      {blocks.map((block, idx) => (
        <div key={idx} className="flex gap-4">
          <div className={`flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-md font-mono text-[11px] font-bold shadow-sm ${block.role === 'user' ? 'bg-wg-bg-surface border border-wg-border-subtle text-wg-text-primary' : 'bg-gradient-to-b from-wg-honey/20 to-transparent border border-wg-honey/30 text-wg-honey'}`}>
            {block.role === 'user' ? 'U' : 'W'}
          </div>
          <div className="flex-1 pt-0.5">
            {block.role === 'user' && (
              <div className="text-[13px] leading-relaxed text-wg-text-primary font-medium">{block.input}</div>
            )}
            {block.role === 'assistant' && (
              <div className="space-y-3">
                {block.activities.some((a: any) => a.rawType.includes('tool.call')) && (
                   <details className="text-[12px] text-wg-text-muted">
                     <summary className="cursor-pointer select-none font-medium text-wg-text-secondary hover:text-wg-text-primary transition-colors inline-block px-2 py-1 rounded bg-wg-bg-panel border border-wg-border-subtle">
                       {block.activities.filter((a: any) => a.rawType.includes('tool.call.started')).length} tool execution steps
                     </summary>
                     <div className="mt-2 space-y-1 pl-2 border-l-2 border-wg-border-subtle">
                        {block.activities.filter((a: any) => a.rawType.includes('tool')).map((activity: any) => (
                          <div key={activity.sequence} className="font-mono text-[11px] truncate">{activity.rawType}: {activity.detail}</div>
                        ))}
                     </div>
                   </details>
                )}
                
                {block.text && (
                  <div className="text-[13px] leading-relaxed text-wg-text-secondary break-words whitespace-pre-wrap">
                    {block.text}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
