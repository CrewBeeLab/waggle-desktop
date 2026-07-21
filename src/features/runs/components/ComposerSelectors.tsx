import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Bot, Brain, Check, ChevronDown } from 'lucide-react';
import { ModelSelectorPopover } from '@/features/models/components/ModelProviderControls';
import { useUIStore, type ReasoningEffort } from '@/app/state/ui-store';
import { cn } from '@/shared/lib/cn';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

const serverDefaultAgentValue = '__server_default__';

const reasoningOptions: Array<{ id: ReasoningEffort; label: string; description: string }> = [
  { id: 'auto', label: 'Auto', description: 'Let Waggle choose' },
  { id: 'low', label: 'Low', description: 'Fast edits and small tasks' },
  { id: 'medium', label: 'Medium', description: 'Balanced reasoning' },
  { id: 'high', label: 'High', description: 'Complex refactor / review / planning' },
];

export function ComposerSelectors() {
  const selectedAgent = useUIStore((state) => state.selectedAgent);
  const selectedSessionId = useUIStore((state) => state.selectedSessionId);
  const setSelectedAgent = useUIStore((state) => state.setSelectedAgent);
  const reasoningEffort = useUIStore((state) => state.reasoningEffort);
  const setReasoningEffort = useUIStore((state) => state.setReasoningEffort);
  const agentPackages = useWaggleRuntimeStore((state) => state.agentPackages);
  const selectedAgentValue = selectedAgent.agentPackageId ?? selectedAgent.agentId ?? serverDefaultAgentValue;
  const selectedAgentLabel = selectedAgent.agentPackageId
    ? agentPackages.find((agentPackage) => agentPackage.id === selectedAgent.agentPackageId)?.displayName ?? selectedAgent.agentPackageId
    : 'Default assistant';
  const agentOptions = [
    { id: serverDefaultAgentValue, label: 'Default assistant', group: 'Built-in', disabled: false },
    ...agentPackages.map((agentPackage) => ({
      id: agentPackage.id,
      label: agentPackage.displayName,
      group: agentPackage.origin === 'sdk' ? 'Project' : agentPackage.origin === 'fixture' ? 'Developer' : 'Built-in',
      disabled: !agentPackage.canStartRuns,
      description: agentPackage.canStartRuns ? agentPackage.mission : 'Not runnable: missing default runnable agent',
    })),
  ];

  return (
    <div
      data-composer-preferences
      data-composer-preference-scope={selectedSessionId ? 'session' : 'default'}
      title={selectedSessionId ? 'Agent, model, and reasoning choices are saved for this session.' : 'These choices become the defaults for new sessions.'}
      className="flex flex-wrap items-center gap-2.5 rounded-b-xl border-t border-wg-border-subtle/50 bg-wg-bg-surface/50 px-3 py-2 text-xs text-wg-text-muted"
    >
      <ComposerPicker
        icon={<Bot size={13} className="text-wg-text-muted" />}
        title="Agent package"
        value={selectedAgentValue}
        label={selectedAgentLabel}
        options={agentOptions}
        onSelect={(value) => setSelectedAgent(value === serverDefaultAgentValue ? {} : { agentPackageId: value })}
      />

      <ModelSelectorPopover compact />

      <ComposerPicker
        icon={<Brain size={13} className="text-wg-text-muted" />}
        title="Reasoning effort"
        value={reasoningEffort}
        label={reasoningOptions.find((item) => item.id === reasoningEffort)?.label ?? 'Auto'}
        options={reasoningOptions.map((option) => ({ id: option.id, label: option.label, description: option.description }))}
        onSelect={(value) => setReasoningEffort(value as ReasoningEffort)}
      />
    </div>
  );
}

type ComposerPickerOption = {
  id: string;
  label: string;
  group?: string;
  description?: string;
  disabled?: boolean;
};

function ComposerPicker({ icon, title, value, label, options, onSelect }: { icon: ReactNode; title: string; value: string; label: string; options: ComposerPickerOption[]; onSelect: (value: string) => void }) {
  const listboxId = useId();
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(Math.max(0, options.findIndex((option) => option.id === value)));
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const enabledOptions = options.filter((option) => !option.disabled);
  const activeOptionId = open ? `${listboxId}-option-${activeIndex}` : undefined;

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (buttonRef.current?.contains(target) || popoverRef.current?.contains(target)) return;
      setOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  const selectActive = () => {
    const candidate = options[activeIndex];
    if (!candidate || candidate.disabled) return;
    onSelect(candidate.id);
    setOpen(false);
    requestAnimationFrame(() => buttonRef.current?.focus());
  };

  const moveActive = (direction: 1 | -1) => {
    if (enabledOptions.length === 0) return;
    const currentEnabledIndex = Math.max(0, enabledOptions.findIndex((option) => option.id === options[activeIndex]?.id));
    const nextEnabled = enabledOptions[(currentEnabledIndex + direction + enabledOptions.length) % enabledOptions.length];
    setActiveIndex(Math.max(0, options.findIndex((option) => option.id === nextEnabled.id)));
  };

  const grouped = options.reduce<Array<{ group?: string; options: ComposerPickerOption[] }>>((groups, option) => {
    const group = option.group;
    const existing = groups.find((item) => item.group === group);
    if (existing) existing.options.push(option);
    else groups.push({ group, options: [option] });
    return groups;
  }, []);

  return (
    <div className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => {
          setActiveIndex(Math.max(0, options.findIndex((option) => option.id === value)));
          setOpen((current) => !current);
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            setOpen(true);
            moveActive(1);
          }
          if (event.key === 'ArrowUp') {
            event.preventDefault();
            setOpen(true);
            moveActive(-1);
          }
          if (event.key === 'Enter' && open) {
            event.preventDefault();
            selectActive();
          }
          if (event.key === 'Home' && open) {
            event.preventDefault();
            const firstEnabled = options.findIndex((option) => !option.disabled);
            if (firstEnabled >= 0) setActiveIndex(firstEnabled);
          }
          if (event.key === 'End' && open) {
            event.preventDefault();
            const lastEnabled = options.reduce((last, option, index) => option.disabled ? last : index, -1);
            if (lastEnabled >= 0) setActiveIndex(lastEnabled);
          }
          if (event.key === 'Escape' && open) {
            event.preventDefault();
            event.stopPropagation();
            setOpen(false);
          }
        }}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-activedescendant={activeOptionId}
        aria-label={title}
        className="flex h-7 max-w-[220px] items-center gap-1.5 rounded-md border border-transparent bg-transparent px-1.5 text-[11px] font-medium text-wg-text-secondary transition-colors hover:border-wg-border-subtle hover:bg-wg-bg-surface hover:text-wg-text-primary focus:border-wg-border-default focus:outline-none"
        title={title}
      >
        {icon}
        <span className="truncate">{label}</span>
        <ChevronDown size={11} className={cn('text-wg-text-faint transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div ref={popoverRef} id={listboxId} role="listbox" aria-label={title} className="absolute bottom-full left-0 z-50 mb-2 w-72 rounded-xl border border-wg-border-subtle bg-wg-bg-panel p-2 shadow-2xl shadow-black/30">
          <div className="px-2 pb-2 text-[10px] font-medium uppercase tracking-wider text-wg-text-faint">{title}</div>
          <div className="max-h-80 overflow-y-auto">
            {grouped.map((group) => (
              <section key={group.group ?? 'default'} className="mb-2 last:mb-0">
                {group.group && <div className="mb-1 px-2 text-[10px] font-medium uppercase tracking-wider text-wg-text-muted">{group.group}</div>}
                <div className="space-y-1">
                  {group.options.map((option) => {
                    const selected = option.id === value;
                    const active = options[activeIndex]?.id === option.id;
                    return (
                      <button
                        key={option.id}
                        id={`${listboxId}-option-${options.findIndex((item) => item.id === option.id)}`}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        disabled={option.disabled}
                        onMouseEnter={() => setActiveIndex(options.findIndex((item) => item.id === option.id))}
                        onClick={() => {
                          if (option.disabled) return;
                          onSelect(option.id);
                          setOpen(false);
                          requestAnimationFrame(() => buttonRef.current?.focus());
                        }}
                        title={option.disabled ? option.description : option.label}
                        className={cn(
                          'flex w-full items-center justify-between gap-3 rounded-md px-2 py-1.5 text-left text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-45',
                          active ? 'bg-wg-bg-surface text-wg-text-primary' : 'text-wg-text-secondary hover:bg-wg-bg-surface hover:text-wg-text-primary',
                        )}
                      >
                        <span className="min-w-0">
                          <span className="block truncate">{option.label}</span>
                          {option.description && <span className="mt-0.5 block truncate text-[10px] text-wg-text-faint">{option.description}</span>}
                        </span>
                        {selected && <Check size={13} className="shrink-0 text-wg-honey" />}
                      </button>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
