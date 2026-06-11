import { Bot, Brain, ChevronDown } from 'lucide-react';
import { ModelSelectorPopover } from '@/features/models/components/ModelProviderControls';
import { useUIStore, type ReasoningEffort } from '@/app/state/ui-store';

const reasoningOptions: Array<{ id: ReasoningEffort; label: string; description: string }> = [
  { id: 'auto', label: 'Auto', description: 'Let Waggle choose' },
  { id: 'low', label: 'Low', description: 'Fast edits and small tasks' },
  { id: 'medium', label: 'Medium', description: 'Balanced reasoning' },
  { id: 'high', label: 'High', description: 'Complex refactor / review / planning' },
];

export function ComposerSelectors() {
  const selectedAgent = useUIStore((state) => state.selectedAgent);
  const setSelectedAgent = useUIStore((state) => state.setSelectedAgent);
  const reasoningEffort = useUIStore((state) => state.reasoningEffort);
  const setReasoningEffort = useUIStore((state) => state.setReasoningEffort);

  return (
    <div className="flex flex-wrap items-center gap-2.5 border-t border-wg-border-subtle/50 px-3 py-2 text-xs text-wg-text-muted bg-wg-bg-surface/50 rounded-b-xl">
      <label className="flex items-center gap-1.5 rounded-md border border-wg-border-subtle bg-wg-bg-panel/50 px-2.5 py-1 text-wg-text-secondary transition-colors hover:border-wg-border-default hover:bg-wg-bg-surface">
        <Bot size={13} className="text-wg-text-muted" />
        <select
          value={selectedAgent.agentId}
          onChange={(event) => {
            const value = event.target.value;
            setSelectedAgent({ agentId: value, agentPackageId: value === 'coding-leader' ? 'waggle.reference-client' : undefined, teamId: value === 'coding-leader' ? 'crewbee-coding-team' : undefined });
          }}
          className="appearance-none bg-transparent text-[11px] font-medium text-wg-text-secondary outline-none cursor-pointer pr-1"
          title="Choose agent"
        >
          <optgroup label="Current AgentPackage">
            <option value="coding-leader">Default Agent · Coding-Leader</option>
          </optgroup>
          <optgroup label="Coming later">
            <option value="custom-agent-disabled" disabled>Custom AgentPackage</option>
            <option value="custom-team-disabled" disabled>Custom Team</option>
          </optgroup>
        </select>
        <ChevronDown size={11} className="text-wg-text-faint pointer-events-none" />
      </label>

      <ModelSelectorPopover compact />

      <label className="flex items-center gap-1.5 rounded-md border border-wg-border-subtle bg-wg-bg-panel/50 px-2.5 py-1 text-wg-text-secondary transition-colors hover:border-wg-border-default hover:bg-wg-bg-surface">
        <Brain size={13} className="text-wg-text-muted" />
        <select
          value={reasoningEffort}
          onChange={(event) => setReasoningEffort(event.target.value as ReasoningEffort)}
          className="appearance-none bg-transparent text-[11px] font-medium text-wg-text-secondary outline-none cursor-pointer pr-1"
          title={reasoningOptions.find((item) => item.id === reasoningEffort)?.description ?? 'Choose reasoning effort'}
        >
          {reasoningOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
        </select>
        <ChevronDown size={11} className="text-wg-text-faint pointer-events-none" />
      </label>
    </div>
  );
}
