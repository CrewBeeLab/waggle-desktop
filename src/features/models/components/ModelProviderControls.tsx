import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Plus, RefreshCw, SlidersHorizontal } from 'lucide-react';
import { useUIStore } from '@/app/state/ui-store';
import { formatSelectedModelLabel, isModelProviderInScope } from '@/features/models/model-provider-catalog';
import { cn } from '@/shared/lib/cn';
import { useModalFocus } from '@/shared/hooks/use-modal-focus';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

export function useSelectedModelLabel() {
  const modelProviders = useUIStore((state) => state.modelProviders);
  const selectedModel = useUIStore((state) => state.selectedModel);

  return useMemo(() => {
    return formatSelectedModelLabel(modelProviders, selectedModel);
  }, [modelProviders, selectedModel.modelId, selectedModel.providerId]);
}
export function ModelSelectorPopover({ compact = false }: { compact?: boolean }) {
  const modelProviders = useUIStore((state) => state.modelProviders);
  const selectedModel = useUIStore((state) => state.selectedModel);
  const setSelectedModel = useUIStore((state) => state.setSelectedModel);
  const setConnectProviderOpen = useUIStore((state) => state.setConnectProviderOpen);
  const setServerModelConnectionTarget = useUIStore((state) => state.setServerModelConnectionTarget);
  const setModelSettingsOpen = useUIStore((state) => state.setModelSettingsOpen);
  const selectedProjectId = useUIStore((state) => state.selectedProjectId);
  const selectedSessionId = useUIStore((state) => state.selectedSessionId);
  const modelDiscoveryStatus = useUIStore((state) => state.modelDiscoveryStatus);
  const modelDiscoveryMessage = useUIStore((state) => state.modelDiscoveryMessage);
  const refreshModelProvidersFromControlPlane = useUIStore((state) => state.refreshModelProvidersFromControlPlane);
  const runtimeClient = useWaggleRuntimeStore((state) => state.client);
  const server = useWaggleRuntimeStore((state) => state.server);
  const sessions = useWaggleRuntimeStore((state) => state.sessions);
  const label = useSelectedModelLabel();
  const [open, setOpen] = useState(false);
  const [openAbove, setOpenAbove] = useState(compact);
  const [query, setQuery] = useState('');
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const normalizedQuery = query.trim().toLowerCase();
  const actorRef = sessions.find((session) => session.id === selectedSessionId)?.actorRef ?? 'desktop:user';
  const filteredProviders = normalizedQuery
    ? modelProviders.map((provider) => ({
      ...provider,
      models: provider.models.filter((model) => `${provider.name} ${model.displayName} ${model.modelId}`.toLowerCase().includes(normalizedQuery)),
    })).filter((provider) => provider.models.length > 0)
    : modelProviders;
  const filteredModelCount = filteredProviders.reduce((count, provider) => count + provider.models.length, 0);

  const closePopover = useCallback((restoreFocus = false) => {
    setOpen(false);
    setQuery('');
    if (restoreFocus) {
      const restoreTriggerFocus = () => triggerRef.current?.focus({ preventScroll: true });
      const focusNeedsRestoration = () => !document.activeElement || document.activeElement === document.body || document.activeElement === document.documentElement;
      restoreTriggerFocus();
      window.queueMicrotask(() => {
        if (focusNeedsRestoration()) restoreTriggerFocus();
      });
      window.requestAnimationFrame(() => {
        if (focusNeedsRestoration()) restoreTriggerFocus();
      });
    }
  }, []);

  useLayoutEffect(() => {
    if (!open) return undefined;
    if (!compact && !openAbove) {
      const triggerBounds = triggerRef.current?.getBoundingClientRect();
      const popoverBounds = popoverRef.current?.getBoundingClientRect();
      if (
        triggerBounds
        && popoverBounds
        && popoverBounds.bottom > window.innerHeight - 8
        && triggerBounds.top - popoverBounds.height >= 8
      ) {
        setOpenAbove(true);
      }
    }
    searchRef.current?.focus({ preventScroll: true });
    const focusFrame = requestAnimationFrame(() => {
      if (!popoverRef.current?.contains(document.activeElement)) {
        searchRef.current?.focus({ preventScroll: true });
      }
    });
    return () => cancelAnimationFrame(focusFrame);
  }, [compact, open, openAbove]);

  useEffect(() => {
    if (!open) return undefined;
    const closeOnOutsidePointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (triggerRef.current?.contains(target) || popoverRef.current?.contains(target)) return;
      closePopover(false);
    };
    window.addEventListener('pointerdown', closeOnOutsidePointer);
    return () => {
      window.removeEventListener('pointerdown', closeOnOutsidePointer);
    };
  }, [closePopover, open]);

  const onPopoverKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closePopover(true);
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    const options = Array.from(popoverRef.current?.querySelectorAll<HTMLButtonElement>('button[data-model-option]:not([disabled])') ?? []);
    if (options.length === 0) return;
    event.preventDefault();
    const currentIndex = options.indexOf(document.activeElement as HTMLButtonElement);
    const nextIndex = event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? options.length - 1
        : event.key === 'ArrowDown'
          ? (currentIndex + 1 + options.length) % options.length
          : currentIndex < 0 ? options.length - 1 : (currentIndex - 1 + options.length) % options.length;
    options[nextIndex]?.focus();
  };

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          if (open) closePopover(false);
          else {
            setOpenAbove(compact);
            setOpen(true);
          }
        }}
        onKeyDown={(event) => {
          if (!open && (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ')) {
            event.preventDefault();
            setOpenAbove(compact);
            setOpen(true);
          } else if (open && event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            closePopover(true);
          }
        }}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={cn(
          'flex h-7 items-center gap-1.5 rounded border border-wg-border-subtle bg-wg-bg-surface px-2 text-xs text-wg-text-secondary transition-colors hover:border-wg-border-default hover:text-wg-text-primary',
          compact && 'border-transparent bg-transparent px-1.5',
        )}
        aria-label="Choose model"
        title="Choose model"
      >
        <span className="max-w-[180px] truncate">{label}</span>
        <ChevronDown size={13} className={cn('transition-transform', open && 'rotate-180')} />
      </button>

      {open && (
        <div ref={popoverRef} role="dialog" aria-label="Choose model" onKeyDown={onPopoverKeyDown} className={cn(
          'absolute right-0 z-50 w-[360px] rounded-xl border border-wg-border-subtle bg-wg-bg-panel p-3 shadow-2xl shadow-black/30',
          openAbove ? 'bottom-full mb-2' : 'top-full mt-2',
        )}>
          <div className="mb-3 flex items-center gap-2">
            <input
              ref={searchRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search models"
              aria-label="Search models"
              className="min-w-0 flex-1 rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 text-xs text-wg-text-primary focus:border-wg-honey focus:outline-none"
            />
            <button type="button" onClick={() => { closePopover(false); triggerRef.current?.focus(); setConnectProviderOpen(true); }} title="Connect provider" className="rounded border border-wg-border-subtle bg-wg-bg-surface p-2 text-wg-text-muted transition-colors hover:text-wg-text-primary">
              <Plus size={14} />
            </button>
            <button type="button" onClick={() => { closePopover(false); triggerRef.current?.focus(); setModelSettingsOpen(true); }} title="Model settings" className="rounded border border-wg-border-subtle bg-wg-bg-surface p-2 text-wg-text-muted transition-colors hover:text-wg-text-primary">
              <SlidersHorizontal size={14} />
            </button>
          </div>

          {modelDiscoveryStatus === 'loading' && (
            <div role="status" aria-live="polite" className="mb-2 flex min-h-8 items-center gap-2 rounded-md border border-wg-border-subtle bg-wg-bg-surface px-2.5 text-[11px] text-wg-text-muted">
              <RefreshCw size={12} className="animate-spin" /> Loading server models…
            </div>
          )}
          {(modelDiscoveryStatus === 'stale' || modelDiscoveryStatus === 'error') && (
            <div className="mb-2 flex min-h-8 items-center justify-between gap-2 rounded-md border border-wg-honey/30 bg-wg-honey/5 px-2.5 py-1.5 text-[11px] text-wg-text-secondary">
              <span className="min-w-0 truncate" title={modelDiscoveryMessage}>{modelDiscoveryStatus === 'stale' ? 'Server models may be out of date.' : 'Server models are unavailable.'}</span>
              <button
                type="button"
                disabled={server.mode !== 'live' || server.status !== 'connected'}
                onClick={() => void refreshModelProvidersFromControlPlane(runtimeClient.sdk.models)}
                className="shrink-0 rounded border border-wg-border-default px-2 py-1 text-wg-text-primary disabled:cursor-not-allowed disabled:opacity-50"
              >
                Retry
              </button>
            </div>
          )}

          <div className="max-h-[360px] overflow-y-auto pr-1">
            {filteredModelCount === 0 && (
              <div className="rounded-md border border-wg-border-subtle bg-wg-bg-surface px-3 py-4 text-center">
                <p className="text-xs text-wg-text-muted">No models match &quot;{query.trim()}&quot;.</p>
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    requestAnimationFrame(() => searchRef.current?.focus());
                  }}
                  className="mt-3 rounded border border-wg-border-default px-2.5 py-1 text-xs text-wg-text-secondary transition-colors hover:bg-wg-bg-panel hover:text-wg-text-primary"
                >
                  Clear search
                </button>
              </div>
            )}
            {filteredProviders.map((provider) => (
              <section key={provider.id} data-model-provider-source={provider.source} className="mb-3 last:mb-0">
                <div className="mb-1 flex items-center justify-between px-1 text-[10px] font-medium uppercase tracking-wider text-wg-text-muted">
                  <span>{provider.name}</span>
                  <span className={provider.status === 'connected' || provider.status === 'local' ? 'text-wg-success' : 'text-wg-honey'}>{provider.stale ? 'stale' : provider.source === 'server-catalog' ? 'discovery only' : provider.status.replace('_', ' ')}</span>
                </div>
                <div className="space-y-1">
                  {provider.models.map((model) => {
                    const selected = selectedModel.providerId === provider.id && selectedModel.modelId === model.modelId;
                    const outsideScope = !isModelProviderInScope(provider, selectedProjectId, actorRef);
                    const disabled = model.disabled || outsideScope || provider.status === 'missing_key' || provider.status === 'invalid_key' || provider.status === 'disabled';
                    return (
                      <button
                        key={`${provider.id}:${model.modelId}`}
                        type="button"
                        data-model-option
                        disabled={disabled}
                        title={disabled ? outsideScope
                          ? provider.scope?.type === 'user' ? 'This connection belongs to another user.' : 'This connection belongs to another project.'
                          : model.disabledReason ?? 'Connect provider before using this model.' : `Use ${model.displayName}`}
                        onClick={() => {
                          setSelectedModel({ providerId: provider.id, modelId: model.modelId, source: 'session' });
                          closePopover(true);
                        }}
                        className="flex w-full items-center justify-between gap-3 rounded-md px-2 py-1.5 text-left text-xs text-wg-text-secondary transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        <span className="min-w-0">
                          <span className="block truncate">{model.displayName}</span>
                          {!model.supportsReasoning && <span className="block text-[10px] text-wg-text-faint">Reasoning: Auto only</span>}
                        </span>
                        {selected && <Check size={14} className="text-wg-honey" />}
                      </button>
                    );
                  })}
                </div>
                {provider.source === 'server-catalog' && (
                  <button
                    type="button"
                    data-connect-server-provider
                    onClick={() => {
                      closePopover(true);
                      setServerModelConnectionTarget({ mode: 'create', providerId: provider.providerId });
                    }}
                    className="mt-1 w-full rounded-md border border-dashed border-wg-border-default px-2 py-1.5 text-left text-[11px] text-wg-honey transition-colors hover:bg-wg-bg-surface"
                  >
                    Connect on this server
                  </button>
                )}
              </section>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function ModelSettingsPopover() {
  const open = useUIStore((state) => state.modelSettingsOpen);
  const setOpen = useUIStore((state) => state.setModelSettingsOpen);
  const reasoningEffort = useUIStore((state) => state.reasoningEffort);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), [setOpen]);
  const { containerRef: dialogRef, onKeyDown: onDialogKeyDown } = useModalFocus<HTMLDivElement>({
    open,
    onClose: close,
    initialFocusRef: closeButtonRef,
  });

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[75] flex items-center justify-center bg-black/45 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="model-settings-dialog-title"
        tabIndex={-1}
        onKeyDown={onDialogKeyDown}
        className="w-full max-w-sm rounded-xl border border-wg-border-subtle bg-wg-bg-panel p-4 shadow-2xl shadow-black/30"
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 id="model-settings-dialog-title" className="text-sm font-medium text-wg-text-primary">Model settings</h2>
          <button ref={closeButtonRef} type="button" onClick={close} aria-label="Close model settings" title="Close" className="text-wg-text-muted hover:text-wg-text-primary">×</button>
        </div>
        <div className="space-y-3 text-xs text-wg-text-muted">
          <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
            <div className="mb-1 text-wg-text-secondary">Reasoning default</div>
            <div className="font-mono text-wg-text-primary">{reasoningEffort}</div>
          </div>
          <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">Temperature and max token controls are held for Control Plane model profile support.</div>
        </div>
      </div>
    </div>
  );
}
