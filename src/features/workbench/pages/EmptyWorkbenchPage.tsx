import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, LoaderCircle, MessageSquarePlus } from 'lucide-react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useUIStore } from '@/app/state/ui-store';
import { ComposerSelectors } from '@/features/runs/components/ComposerSelectors';
import { WorkbenchComposerInput } from '@/features/runs/components/WorkbenchComposerInput';
import { RunErrorNoticePanel } from '@/features/runs/components/RunErrorNoticePanel';
import { createComposerRunOptions, resolveComposerModel } from '@/features/runs/composer-run-request';
import { describeComposerSendError, type RunErrorNotice } from '@/features/runs/run-error-view-model';
import { describeModelSelectionSetupRecovery } from '@/features/runs/model-selection-setup-recovery';
import { latestSessionForProject } from '@/shared/waggle/runtime-projections';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';
import { useComposerDraft } from '@/features/runs/use-composer-draft';

const quickPrompts = [
  'Explain this project and identify the key entry points.',
  'Find risky authentication or permission code.',
  'Refactor the selected file with a minimal patch.',
  'Run the relevant tests and summarize the result.',
];

export function EmptyWorkbenchPage() {
  const { projectId, sessionId: routeSessionId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const selectedObject = useUIStore((state) => state.selectedObject);
  const setSelectedObject = useUIStore((state) => state.setSelectedObject);
  const setRunId = useUIStore((state) => state.setRunId);
  const selectedAgent = useUIStore((state) => state.selectedAgent);
  const selectedModel = useUIStore((state) => state.selectedModel);
  const reasoningEffort = useUIStore((state) => state.reasoningEffort);
  const modelProviders = useUIStore((state) => state.modelProviders);
  const refreshModelProvidersFromControlPlane = useUIStore((state) => state.refreshModelProvidersFromControlPlane);
  const setConnectProviderOpen = useUIStore((state) => state.setConnectProviderOpen);
  const setConnectControlPlaneOpen = useUIStore((state) => state.setConnectControlPlaneOpen);
  const setDiagnosticsOpen = useUIStore((state) => state.setDiagnosticsOpen);
  const composerAuthority = useUIStore((state) => state.composerAuthority);
  const server = useWaggleRuntimeStore((state) => state.server);
  const client = useWaggleRuntimeStore((state) => state.client);
  const projects = useWaggleRuntimeStore((state) => state.projects);
  const sessions = useWaggleRuntimeStore((state) => state.sessions);
  const createWorkbenchRun = useWaggleRuntimeStore((state) => state.createWorkbenchRun);
  const refreshProjectSessions = useWaggleRuntimeStore((state) => state.refreshProjectSessions);
  const [creatingRun, setCreatingRun] = useState(false);
  const [error, setError] = useState<RunErrorNotice | string | null>(null);
  const [modelRecoveryReady, setModelRecoveryReady] = useState(false);
  const composerContainerRef = useRef<HTMLDivElement>(null);
  const pendingComposerFocusRef = useRef<string | undefined>(undefined);
  const pendingErrorFocusRef = useRef<'choose-model' | 'textarea' | undefined>(undefined);
  const runNavigationCommittedRef = useRef(false);
  const project = projects.find((item) => item.id === projectId);
  const routeRunId = new URLSearchParams(location.search).get('runId') ?? undefined;
  const draftMode = new URLSearchParams(location.search).get('draft') === '1';
  const sessionId = draftMode ? undefined : routeSessionId ?? (selectedObject.type === 'session' && selectedObject.projectId === projectId ? selectedObject.sessionId : undefined);
  const composerDraftScope = useMemo(() => projectId ? {
    authority: composerAuthority,
    projectId,
    sessionId: sessionId ?? '__new__',
  } : undefined, [composerAuthority, projectId, sessionId]);
  const {
    text,
    setText,
    clear: clearComposerDraft,
    persistence: composerDraftPersistence,
    maxLength: composerDraftMaxLength,
  } = useComposerDraft(composerDraftScope);
  const actorRef = sessions.find((session) => session.id === sessionId)?.actorRef ?? 'desktop:user';
  const { currentProvider, modelNeedsConnection } = resolveComposerModel(modelProviders, selectedModel, projectId, actorRef);
  const isOffline = server.mode !== 'live' || server.status !== 'connected';
  const canSubmit = (isOffline || Boolean(text.trim())) && !creatingRun;

  useEffect(() => {
    if (projectId && !draftMode && server.mode === 'live' && server.status === 'connected') {
      void refreshProjectSessions(projectId);
    }
  }, [draftMode, projectId, refreshProjectSessions, server.mode, server.status]);

  useEffect(() => {
    void import('@/features/runs/pages/RunConsolePage');
  }, []);

  useEffect(() => {
    if (!projectId || routeSessionId || draftMode || creatingRun || runNavigationCommittedRef.current || server.mode !== 'live' || server.status !== 'connected') return;
    const latestSession = latestSessionForProject(sessions, projectId);
    if (latestSession) {
      navigate(`/workbench/${projectId}/session/${latestSession.id}${latestSession.runId ? `?runId=${encodeURIComponent(latestSession.runId)}` : ''}`, { replace: true });
    }
  }, [creatingRun, draftMode, navigate, projectId, routeSessionId, server.mode, server.status, sessions]);

  useEffect(() => {
    if (projectId && routeSessionId) {
      if (routeRunId) {
        setRunId(routeRunId);
        setSelectedObject({ type: 'run', projectId, sessionId: routeSessionId, runId: routeRunId });
        return;
      }
      setSelectedObject({ type: 'session', projectId, sessionId: routeSessionId });
      return;
    }

    if (projectId && selectedObject.type === 'none') {
      setSelectedObject({ type: 'project', projectId });
    }
  }, [projectId, routeRunId, routeSessionId, selectedObject.type, setRunId, setSelectedObject]);

  useLayoutEffect(() => {
    if (!draftMode) return undefined;

    const focusComposerIfUnowned = () => {
      const activeElement = document.activeElement;
      const focusIsUnowned = !activeElement || activeElement === document.body || activeElement === document.documentElement;
      if (!focusIsUnowned) return;
      composerContainerRef.current?.querySelector<HTMLTextAreaElement>('textarea')?.focus({ preventScroll: true });
    };

    focusComposerIfUnowned();
    window.queueMicrotask(focusComposerIfUnowned);
    const focusFrame = window.requestAnimationFrame(focusComposerIfUnowned);
    const focusTimer = window.setTimeout(focusComposerIfUnowned, 100);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      window.clearTimeout(focusTimer);
    };
  }, [draftMode, projectId]);

  useEffect(() => {
    if (pendingComposerFocusRef.current !== text) return;
    pendingComposerFocusRef.current = undefined;
    const textarea = composerContainerRef.current?.querySelector('textarea');
    textarea?.focus({ preventScroll: true });
    textarea?.setSelectionRange(text.length, text.length);
  }, [text]);

  useEffect(() => {
    if (!error || creatingRun || !pendingErrorFocusRef.current) return;
    const selector = pendingErrorFocusRef.current === 'choose-model'
      ? 'button[data-run-error-action="choose-model"]'
      : 'textarea';
    const target = composerContainerRef.current?.querySelector<HTMLElement>(selector);
    if (!target) return;
    pendingErrorFocusRef.current = undefined;
    target.focus({ preventScroll: true });
  }, [creatingRun, error]);

  useEffect(() => {
    if (!modelRecoveryReady || modelNeedsConnection) return;
    setError((current) => typeof current !== 'string' && current?.recoveryAction === 'choose_model' ? null : current);
    setModelRecoveryReady(false);
  }, [modelNeedsConnection, modelRecoveryReady]);

  const useSuggestedTask = (prompt: string) => {
    pendingComposerFocusRef.current = prompt;
    setText(prompt);
  };

  const startTask = async () => {
    if (!projectId || !text.trim() || creatingRun) return;
    if (isOffline) {
      setError('Waggle Control Plane is not connected. Connect before sending tasks.');
      setConnectControlPlaneOpen(true);
      return;
    }
    if (modelNeedsConnection) {
      setError('Choose or connect a model before starting this task.');
      setConnectProviderOpen(true);
      return;
    }

    setCreatingRun(true);
    setModelRecoveryReady(false);
    setError(null);
    try {
      await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
      const runId = await createWorkbenchRun(projectId, createComposerRunOptions({ selectedAgent, selectedModel, currentProvider, reasoningEffort, sessionId, task: text }));
      const nextSessionId = runId.sessionId ?? sessionId ?? 'sdk';
      await clearComposerDraft();
      setRunId(runId.runId);
      setSelectedObject({ type: 'run', projectId, sessionId: nextSessionId, runId: runId.runId });
      runNavigationCommittedRef.current = true;
      navigate(`/workbench/${projectId}/session/${nextSessionId}?runId=${encodeURIComponent(runId.runId)}`, { state: { optimisticUserMessage: text, runId: runId.runId } });
    } catch (nextError) {
      const modelRecovery = describeModelSelectionSetupRecovery(nextError, 'new-task');
      pendingErrorFocusRef.current = modelRecovery ? 'choose-model' : 'textarea';
      setError(modelRecovery ?? describeComposerSendError(nextError, 'new-task'));
      if (modelRecovery) {
        await refreshModelProvidersFromControlPlane(client.sdk.models);
        setModelRecoveryReady(true);
      }
    } finally {
      setCreatingRun(false);
    }
  };

  const openComposerModelPicker = () => {
    composerContainerRef.current?.querySelector<HTMLButtonElement>('button[aria-label="Choose model"]')?.click();
  };

  return (
    <div className="flex h-full flex-col bg-wg-bg-app">
      <div className="flex-1 overflow-y-auto px-8 py-12">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
          <header className="mb-2 flex flex-col items-start text-left">
            <h1 className="text-lg font-medium tracking-tight text-wg-text-primary">New Session</h1>
            <p className="mt-1 text-[13px] text-wg-text-secondary">
              What would you like Waggle to work on in {project?.name || 'this project'}?
            </p>
          </header>

          <div ref={composerContainerRef} className="relative w-full rounded-md border border-wg-border-default bg-wg-bg-surface shadow-sm focus-within:border-wg-border-strong focus-within:ring-1 focus-within:ring-wg-border-strong transition-all">
            {error && <RunErrorNoticePanel notice={error} onOpenDiagnostics={() => setDiagnosticsOpen(true)} onChooseModel={openComposerModelPicker} className="m-2" />}
            <WorkbenchComposerInput
              value={text}
              onValueChange={setText}
              maxLength={composerDraftMaxLength}
              onSubmit={() => void startTask()}
              projectId={projectId}
              aria-label="New task message"
              autoFocus
              className="h-[120px] w-full resize-none rounded-t-md border-0 bg-transparent py-3 pl-3 pr-12 text-[13px] text-wg-text-primary focus:outline-none placeholder:text-wg-text-muted"
              placeholder={isOffline ? 'Draft a task. Connect to send it.' : 'Ask Waggle to inspect, edit, test, or explain the code...'}
              disabled={creatingRun}
            />
            <button type="button" onClick={isOffline ? () => setConnectControlPlaneOpen(true) : () => void startTask()} disabled={!canSubmit} aria-busy={creatingRun || undefined} title={isOffline ? 'Connect Control Plane' : creatingRun ? 'Starting task' : modelNeedsConnection ? 'Choose or connect a model' : 'Start task'} className={isOffline ? 'absolute right-3 top-3 flex h-8 items-center justify-center rounded-md border border-wg-danger/40 bg-wg-danger/5 px-3 text-[11px] font-medium text-wg-danger transition-colors hover:bg-wg-danger/10 disabled:cursor-not-allowed disabled:opacity-50' : 'absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-md border border-wg-border-subtle bg-wg-bg-panel text-wg-text-primary transition-colors hover:bg-wg-border-default disabled:cursor-not-allowed disabled:opacity-50 disabled:text-wg-text-muted'}>
              {isOffline ? 'Connect' : creatingRun ? <LoaderCircle size={14} className="animate-spin" /> : <ArrowRight size={14} />}
            </button>
            <ComposerSelectors />
            {text && composerDraftPersistence === 'unavailable' && (
              <div role="status" data-composer-draft-storage="unavailable" className="border-t border-wg-danger/20 px-3 py-2 text-[11px] text-wg-danger">
                Secure draft recovery is unavailable. Keep this window open until you send or copy the draft.
              </div>
            )}
          </div>

          {creatingRun && (
            <div data-run-submission-status="starting" role="status" className="flex items-center gap-2 text-[12px] text-wg-text-muted">
              <LoaderCircle size={13} className="animate-spin text-wg-honey" />
              Starting a governed task…
            </div>
          )}

          {isOffline && (
            <section className="rounded-md border border-wg-danger/30 bg-wg-danger/5 p-4 text-[13px] text-wg-text-secondary">
              <div className="font-medium text-wg-danger">Waggle Control Plane is not connected.</div>
              <p className="mt-1 text-[12px] leading-relaxed text-wg-danger">Connect before sending tasks. Your draft can stay in the composer while you configure the server.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={() => setConnectControlPlaneOpen(true)} className="rounded border border-wg-danger/40 bg-wg-danger/10 px-3 py-1.5 text-[11px] font-medium text-wg-danger hover:bg-wg-danger/20 transition-colors">Connect Control Plane</button>
                <button type="button" onClick={() => setConnectControlPlaneOpen(true)} className="rounded border border-wg-border-subtle px-3 py-1.5 text-[11px] text-wg-text-secondary hover:bg-wg-bg-surface">Edit Server URL</button>
                <button type="button" onClick={() => setDiagnosticsOpen(true)} className="rounded border border-wg-border-subtle px-3 py-1.5 text-[11px] text-wg-text-secondary hover:bg-wg-bg-surface">Diagnostics</button>
              </div>
            </section>
          )}

          {!text && (
            <section aria-labelledby="suggested-tasks-title" className="mt-2">
              <h2 id="suggested-tasks-title" className="mb-3 text-[11px] font-medium uppercase tracking-wider text-wg-text-muted">Suggested tasks</h2>
              <div className="flex flex-wrap gap-2">
                {quickPrompts.map((prompt) => (
                  <button key={prompt} type="button" onClick={() => useSuggestedTask(prompt)} className="rounded border border-wg-border-subtle bg-wg-bg-panel/40 px-3 py-1.5 text-left text-[12px] text-wg-text-secondary transition-all hover:border-wg-border-default hover:bg-wg-bg-surface hover:text-wg-text-primary">
                    {prompt}
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
