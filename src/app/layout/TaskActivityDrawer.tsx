import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Circle, ExternalLink, LoaderCircle, ShieldQuestion, StopCircle } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { DrawerShell } from '@/app/layout/DrawerShell';
import { hasReadTerminalTaskAttention, useUIStore, type TaskAttentionItem } from '@/app/state/ui-store';
import { formatActiveTaskActionError, validateActiveTaskActionAccess } from '@/features/notifications/active-task-action-access';
import { formatAttentionTargetAccessError, validateAttentionTargetAccess } from '@/features/notifications/attention-target-access';
import { evaluateConfirmationReview } from '@/features/runs/confirmation-review';
import { cn } from '@/shared/lib/cn';
import { activeTaskPhase, selectActiveTaskSessions, taskActivityPresentation } from '@/shared/waggle/active-task-presentation';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

export function TaskActivityDrawer() {
  const navigate = useNavigate();
  const open = useUIStore((state) => state.pendingActionsOpen);
  const setOpen = useUIStore((state) => state.setPendingActionsOpen);
  const selectedProjectId = useUIStore((state) => state.selectedProjectId);
  const selectedSessionId = useUIStore((state) => state.selectedSessionId);
  const selectedRunId = useUIStore((state) => state.selectedRunId);
  const setSelectedObject = useUIStore((state) => state.setSelectedObject);
  const taskAttentionItems = useUIStore((state) => state.taskAttentionItems);
  const taskAttentionReadIds = useUIStore((state) => state.taskAttentionReadIds);
  const taskAttentionNotice = useUIStore((state) => state.taskAttentionNotice);
  const dismissTaskAttention = useUIStore((state) => state.dismissTaskAttention);
  const setTaskAttentionNotice = useUIStore((state) => state.setTaskAttentionNotice);
  const developerMode = useUIStore((state) => state.developerMode);
  const client = useWaggleRuntimeStore((state) => state.client);
  const server = useWaggleRuntimeStore((state) => state.server);
  const pendingActions = useWaggleRuntimeStore((state) => state.pendingActions);
  const sessions = useWaggleRuntimeStore((state) => state.sessions);
  const backgroundSessions = useWaggleRuntimeStore((state) => state.backgroundSessions);
  const projects = useWaggleRuntimeStore((state) => state.projects);
  const runTransports = useWaggleRuntimeStore((state) => state.runTransports);
  const backgroundSessionWatchLimitReached = useWaggleRuntimeStore((state) => state.backgroundSessionWatchLimitReached);
  const activeTaskSnapshotStatus = useWaggleRuntimeStore((state) => state.activeTaskSnapshotStatus);
  const projectChanges = useWaggleRuntimeStore((state) => state.projectChanges);
  const confirmationDecisionsInFlight = useWaggleRuntimeStore((state) => state.confirmationDecisionsInFlight);
  const refreshPendingActions = useWaggleRuntimeStore((state) => state.refreshPendingActions);
  const refreshProjects = useWaggleRuntimeStore((state) => state.refreshProjects);
  const forgetBackgroundSession = useWaggleRuntimeStore((state) => state.forgetBackgroundSession);
  const decidePendingAction = useWaggleRuntimeStore((state) => state.decidePendingAction);
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [attentionOpenInFlight, setAttentionOpenInFlight] = useState<string | null>(null);
  const [trackedOpenInFlight, setTrackedOpenInFlight] = useState<string | null>(null);
  const [stopConfirmationRunId, setStopConfirmationRunId] = useState<string | null>(null);
  const [stopInFlightRunId, setStopInFlightRunId] = useState<string | null>(null);
  const [stopNotice, setStopNotice] = useState<{ tone: 'error' | 'progress'; message: string; runId?: string } | null>(null);
  const [activityClock, setActivityClock] = useState(() => Date.now());
  const stopTriggerRef = useRef<HTMLButtonElement | null>(null);
  const keepRunningRef = useRef<HTMLButtonElement | null>(null);
  const stopInFlightRef = useRef(false);
  const restoreStopFocusRef = useRef(false);
  const detailedApprovalRunIds = new Set(pendingActions.map((action) => action.runId));
  const activeTasks = selectActiveTaskSessions(sessions, backgroundSessions);
  const approvalSessions = activeTasks.filter((session) => (
    (session.pendingActions > 0 || session.status === 'waiting_approval')
    && !hasReadTerminalTaskAttention(taskAttentionReadIds, session.runId)
  ));
  const backgroundApprovalSessions = approvalSessions.filter((session) => !detailedApprovalRunIds.has(session.runId ?? ''));
  const summarizedApprovalCount = backgroundApprovalSessions.length;
  const approvalCount = summarizedApprovalCount + pendingActions.length;
  const attentionCount = approvalCount + taskAttentionItems.length;
  const workTasks = activeTasks.filter((session) => activeTaskPhase(session) !== 'waiting_confirmation');
  const runningTaskCount = workTasks.filter((session) => activeTaskPhase(session) === 'running').length;
  const startingTaskCount = workTasks.filter((session) => activeTaskPhase(session) === 'starting').length;
  const queuedTaskCount = workTasks.filter((session) => activeTaskPhase(session) === 'queued').length;
  const workSummary = [
    runningTaskCount > 0 ? `${runningTaskCount} running` : undefined,
    startingTaskCount > 0 ? `${startingTaskCount} starting` : undefined,
    queuedTaskCount > 0 ? `${queuedTaskCount} queued` : undefined,
  ].filter(Boolean).join(' · ');

  useEffect(() => {
    if (!open) return;
    setDecisionError(null);
    void refreshPendingActions(selectedRunId);
  }, [open, refreshPendingActions, selectedRunId]);

  useEffect(() => {
    if (!open) return;
    setActivityClock(Date.now());
    const interval = window.setInterval(() => setActivityClock(Date.now()), 15_000);
    return () => window.clearInterval(interval);
  }, [open]);

  useLayoutEffect(() => {
    if (stopConfirmationRunId) keepRunningRef.current?.focus();
    else if (restoreStopFocusRef.current) {
      restoreStopFocusRef.current = false;
      stopTriggerRef.current?.focus();
    }
  }, [stopConfirmationRunId]);

  useEffect(() => {
    if (stopNotice?.tone === 'progress' && stopNotice.runId && !workTasks.some((session) => session.runId === stopNotice.runId)) {
      setStopNotice(null);
    }
  }, [stopNotice, workTasks]);

  const decide = async (runId: string, confirmationId: string, decision: 'approve' | 'deny') => {
    if (server.mode !== 'live' || server.status !== 'connected') return;
    setDecisionError(null);
    try {
      await decidePendingAction(runId, confirmationId, decision);
    } catch (error) {
      setDecisionError(error instanceof Error ? error.message : `Unable to ${decision} confirmation.`);
    }
  };

  const openTask = (projectId: string, sessionId: string, runId?: string, attentionId?: string) => {
    setSelectedObject(runId ? { type: 'run', projectId, sessionId, runId } : { type: 'session', projectId, sessionId });
    if (attentionId) dismissTaskAttention(attentionId);
    setOpen(false);
    navigate(`/workbench/${projectId}/session/${sessionId}${runId ? `?runId=${encodeURIComponent(runId)}` : ''}`);
  };

  const openAttentionTask = async (item: TaskAttentionItem) => {
    setTaskAttentionNotice(undefined);
    if (server.mode !== 'live' || server.status !== 'connected') {
      setTaskAttentionNotice('Reconnect to the Control Plane before opening this task. The saved update is not an access grant.');
      return;
    }
    setAttentionOpenInFlight(item.id);
    try {
      const accessible = await validateAttentionTargetAccess(client.sdk, item.projectId);
      if (!accessible) {
        dismissTaskAttention(item.id);
        setTaskAttentionNotice('This task is no longer available. Its Project may have been archived or your access may have changed.');
        void refreshProjects();
        return;
      }
      openTask(item.projectId, item.sessionId, item.runId, item.id);
    } catch (error) {
      setTaskAttentionNotice(formatAttentionTargetAccessError(error));
    } finally {
      setAttentionOpenInFlight(null);
    }
  };

  const openTrackedTask = async (session: typeof activeTasks[number]) => {
    if (!session.runId) return;
    setTaskAttentionNotice(undefined);
    if (server.mode !== 'live' || server.status !== 'connected') {
      setTaskAttentionNotice('Reconnect to the Control Plane before opening this task. Recovered task status is not an access grant.');
      return;
    }
    setTrackedOpenInFlight(session.runId);
    try {
      const accessible = await validateAttentionTargetAccess(client.sdk, session.projectId);
      if (!accessible) {
        forgetBackgroundSession(session.id);
        setTaskAttentionNotice('This active task is no longer available. Its Project may have been archived or your access may have changed.');
        void refreshProjects();
        return;
      }
      openTask(session.projectId, session.id, session.runId);
    } catch (error) {
      setTaskAttentionNotice(formatAttentionTargetAccessError(error));
    } finally {
      setTrackedOpenInFlight(null);
    }
  };

  const dismissStopConfirmation = () => {
    restoreStopFocusRef.current = true;
    setStopConfirmationRunId(null);
  };

  const stopTrackedTask = async (session: typeof activeTasks[number]) => {
    if (!session.runId || stopInFlightRef.current) return;
    setStopNotice(null);
    if (server.mode !== 'live' || server.status !== 'connected') {
      setStopNotice({ tone: 'error', message: 'Reconnect to the Control Plane before stopping this task.' });
      return;
    }
    stopInFlightRef.current = true;
    setStopInFlightRunId(session.runId);
    try {
      const target = { projectId: session.projectId, sessionId: session.id, runId: session.runId };
      const accessible = await validateActiveTaskActionAccess(client.sdk, target);
      if (!accessible) {
        forgetBackgroundSession(session.id);
        setStopConfirmationRunId(null);
        setStopNotice({ tone: 'error', message: 'This task is no longer active or no longer belongs to an accessible Project. No stop request was sent.' });
        void refreshProjects();
        return;
      }
      await client.sdk.runs.cancel(session.runId, { cancelledBy: 'desktop:user' });
      setStopConfirmationRunId(null);
      setStopNotice({ tone: 'progress', runId: session.runId, message: 'Stop requested. Waiting for the Control Plane to confirm the task has stopped.' });
    } catch (error) {
      setStopNotice({ tone: 'error', message: formatActiveTaskActionError(error) });
    } finally {
      stopInFlightRef.current = false;
      setStopInFlightRunId(null);
    }
  };

  const viewEvidence = (confirmationId: string, runId: string) => {
    const session = sessions.find((item) => item.runId === runId);
    const projectId = session?.projectId ?? selectedProjectId;
    const sessionId = session?.id ?? selectedSessionId;
    if (!projectId || !sessionId) return;
    setSelectedObject({ type: 'confirmation', projectId, sessionId, runId, confirmationId });
    setOpen(false);
    navigate(`/workbench/${projectId}/session/${sessionId}?runId=${encodeURIComponent(runId)}`);
  };

  const outcomeLabel = (kind: typeof taskAttentionItems[number]['kind']) => ({
    approval: 'Needs approval', completed: 'Completed', failed: 'Failed', stopped: 'Stopped', timed_out: 'Timed out',
  })[kind];

  return (
    <DrawerShell title="Task activity" subtitle="Track active work, review requests, and outcomes across sessions." open={open} onClose={() => setOpen(false)}>
      <div className="mb-4 flex items-center gap-2 rounded border border-wg-border-default bg-wg-bg-surface px-3 py-2 text-xs text-wg-text-secondary" role="status">
        <ShieldQuestion size={14} className={attentionCount > 0 ? 'text-wg-honey' : 'text-wg-text-muted'} />
        <span>{workTasks.length > 0 && attentionCount > 0
          ? `${workSummary} · ${attentionCount} item${attentionCount === 1 ? '' : 's'} need${attentionCount === 1 ? 's' : ''} your attention`
          : workTasks.length > 0
            ? `${workSummary} · no action needed`
            : attentionCount > 0
              ? attentionCount === 1 ? '1 item needs your attention' : `${attentionCount} items need your attention`
              : 'You are caught up'}</span>
      </div>
      {decisionError && <div className="mb-4 rounded border border-wg-danger/30 bg-wg-danger/10 px-3 py-2 text-xs text-wg-danger" role="alert">{decisionError}</div>}
      {taskAttentionNotice && <div className="mb-4 rounded border border-wg-danger/30 bg-wg-danger/10 px-3 py-2 text-xs text-wg-danger" role="alert">{taskAttentionNotice}</div>}
      {stopNotice && <div className={cn('mb-4 rounded border px-3 py-2 text-xs', stopNotice.tone === 'error' ? 'border-wg-danger/30 bg-wg-danger/10 text-wg-danger' : 'border-wg-honey/30 bg-wg-honey/10 text-wg-honey')} role={stopNotice.tone === 'error' ? 'alert' : 'status'}>{stopNotice.message}</div>}
      {backgroundSessionWatchLimitReached && <div className="mb-4 rounded border border-wg-honey/30 bg-wg-honey/10 px-3 py-2 text-xs leading-relaxed text-wg-honey" role="status">Live background observation is limited to the 24 most recently active tasks. Older tasks can still surface approvals and outcomes through the Control Plane task feed.</div>}
      {activeTaskSnapshotStatus === 'error' && <div className="mb-4 rounded border border-wg-danger/30 bg-wg-danger/10 px-3 py-2 text-xs leading-relaxed text-wg-danger" role="alert">Waggle could not recover active tasks from the Control Plane. Reconnect or open Diagnostics; existing task outcomes remain available through Task activity.</div>}
      <div className="space-y-3">
        {workTasks.length > 0 && (
          <section aria-labelledby="task-activity-active" className="space-y-3">
            <div className="flex items-center justify-between px-1">
              <h3 id="task-activity-active" className="text-[11px] font-medium uppercase tracking-[0.12em] text-wg-text-muted">Active tasks</h3>
              <span className="text-[11px] text-wg-text-faint">{workTasks.length}</span>
            </div>
            {workTasks.map((session) => {
              const projectName = projects.find((project) => project.id === session.projectId)?.name;
              const opening = trackedOpenInFlight === session.runId;
              const stopping = stopInFlightRunId === session.runId;
              const confirmingStop = stopConfirmationRunId === session.runId;
              const activity = taskActivityPresentation(session.updatedAt, session.runId ? runTransports[session.runId] : undefined, activityClock);
              const phase = activeTaskPhase(session);
              const phaseLabel = phase === 'queued' ? 'Queued' : phase === 'starting' ? 'Starting' : 'Running';
              const phaseDetail = phase === 'queued'
                ? 'Waiting for the Control Plane to start'
                : phase === 'starting'
                  ? 'Starting on the Control Plane'
                  : 'Continuing on the Control Plane';
              return (
                <div key={`active:${session.runId}`} data-task-activity-kind={phase} aria-busy={opening || stopping} className="rounded-xl border border-wg-border-subtle bg-wg-bg-surface p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-wg-text-primary">{session.title}</div>
                      {projectName && <div className="mt-1 truncate text-xs text-wg-text-secondary">{projectName}</div>}
                      <div className={cn('text-xs text-wg-text-muted', projectName ? 'mt-0.5' : 'mt-1')}>{phaseDetail}</div>
                      <time dateTime={session.updatedAt} data-task-activity-freshness className="mt-1 block text-[11px] text-wg-text-faint">{activity.activityLabel}</time>
                      {activity.restoringUpdates && <div data-task-update-state="restoring" className="mt-1 text-[11px] text-wg-honey" role="status">Restoring updates</div>}
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded border border-wg-honey/30 bg-wg-honey/10 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-wg-honey">{phase === 'queued' ? <Circle size={9} aria-hidden="true" /> : <LoaderCircle size={10} className="animate-spin" aria-hidden="true" />}{phaseLabel}</span>
                  </div>
                  {developerMode && <div className="mt-2 font-mono text-[10px] text-wg-text-faint">runId={session.runId} · updated={session.updatedAt}</div>}
                  {confirmingStop ? (
                    <div
                      data-task-stop-confirmation
                      role="group"
                      aria-label="Confirm stop task"
                      className="mt-4 rounded border border-wg-danger/25 bg-wg-danger/5 p-3"
                      onKeyDown={(event) => {
                        if (event.key === 'Escape' && !stopping) {
                          event.preventDefault();
                          event.stopPropagation();
                          dismissStopConfirmation();
                        }
                      }}
                    >
                      <div className="text-xs font-medium text-wg-text-primary">Stop this task?</div>
                      <div className="mt-1 text-[11px] leading-relaxed text-wg-text-muted">Work already completed will remain. Waggle will stop the active Run at the Control Plane.</div>
                      <div className="mt-3 flex justify-end gap-2">
                        <button ref={keepRunningRef} type="button" disabled={stopping} onClick={dismissStopConfirmation} className="min-h-8 rounded border border-wg-border-default px-3 py-1.5 text-xs text-wg-text-secondary hover:bg-wg-bg-elevated hover:text-wg-text-primary disabled:opacity-60">Keep running</button>
                        <button type="button" aria-busy={stopping} disabled={stopping} onClick={() => void stopTrackedTask(session)} className="min-h-8 rounded border border-wg-danger/35 bg-wg-danger/10 px-3 py-1.5 text-xs font-medium text-wg-danger hover:bg-wg-danger/15 disabled:cursor-wait disabled:opacity-60"><StopCircle size={13} className="mr-1 inline" aria-hidden="true" />{stopping ? 'Stopping…' : stopNotice?.tone === 'error' ? 'Retry stop' : 'Stop task'}</button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-4 flex justify-end gap-2">
                      <button ref={(node) => { if (node && !confirmingStop) stopTriggerRef.current = node; }} type="button" disabled={stopInFlightRunId !== null || trackedOpenInFlight !== null} onClick={(event) => { stopTriggerRef.current = event.currentTarget; setStopNotice(null); setStopConfirmationRunId(session.runId ?? null); }} className="min-h-8 rounded border border-wg-danger/30 px-3 py-1.5 text-xs text-wg-danger transition-colors hover:bg-wg-danger/10 disabled:cursor-not-allowed disabled:opacity-60">Stop</button>
                      <button type="button" aria-busy={opening} disabled={trackedOpenInFlight !== null || stopInFlightRunId !== null} onClick={() => void openTrackedTask(session)} className="min-h-8 rounded border border-wg-border-default px-3 py-1.5 text-xs text-wg-text-secondary transition-colors hover:bg-wg-bg-elevated hover:text-wg-text-primary disabled:cursor-not-allowed disabled:opacity-60">{opening ? 'Checking…' : 'Open task'}</button>
                    </div>
                  )}
                </div>
              );
            })}
          </section>
        )}
        {workTasks.length > 0 && attentionCount > 0 && <div className="border-t border-wg-border-subtle" aria-hidden="true" />}
        {attentionCount > 0 && <h3 className="px-1 text-[11px] font-medium uppercase tracking-[0.12em] text-wg-text-muted">Updates &amp; review</h3>}
        {backgroundApprovalSessions.map((session) => {
          const activity = taskActivityPresentation(session.updatedAt, session.runId ? runTransports[session.runId] : undefined, activityClock);
          return <div key={`approval:${session.id}`} data-task-attention-kind="approval" aria-busy={trackedOpenInFlight === session.runId} className="rounded-xl border border-wg-honey/30 bg-wg-honey/5 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0"><div className="truncate text-sm font-medium text-wg-text-primary">{session.title}</div><div className="mt-1 text-xs text-wg-text-muted">The agent is waiting for your review.</div><time dateTime={session.updatedAt} data-task-activity-freshness className="mt-1 block text-[11px] text-wg-text-faint">{activity.activityLabel}</time>{activity.restoringUpdates && <div data-task-update-state="restoring" className="mt-1 text-[11px] text-wg-honey" role="status">Restoring updates</div>}</div>
              <span className="shrink-0 rounded border border-wg-honey/30 bg-wg-honey/10 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-wg-honey">Action required</span>
            </div>
            <div className="mt-4 flex justify-end"><button type="button" aria-busy={trackedOpenInFlight === session.runId} disabled={trackedOpenInFlight !== null} onClick={() => void openTrackedTask(session)} className="min-h-8 rounded border border-wg-border-default px-3 py-1.5 text-xs text-wg-text-secondary transition-colors hover:bg-wg-bg-elevated hover:text-wg-text-primary disabled:cursor-not-allowed disabled:opacity-60">{trackedOpenInFlight === session.runId ? 'Checking…' : 'Open task'}</button></div>
          </div>;
        })}
        {pendingActions.map((action) => {
          const decisionInFlight = confirmationDecisionsInFlight[action.id];
          const review = evaluateConfirmationReview(action, projectChanges.changes);
          const activeSession = activeTasks.find((session) => session.runId === action.runId);
          const activity = activeSession
            ? taskActivityPresentation(activeSession.updatedAt, runTransports[action.runId], activityClock)
            : undefined;
          return (
            <div key={action.id} aria-busy={Boolean(decisionInFlight)} className="rounded-xl border border-wg-border-subtle bg-wg-bg-surface p-4">
              <div className="mb-3 flex items-start justify-between gap-3"><div><div className="text-sm font-medium text-wg-text-primary">{action.title}</div><div className="mt-1 text-xs text-wg-text-muted">{action.sessionTitle}</div>{activity && <time dateTime={activeSession?.updatedAt} data-task-activity-freshness className="mt-1 block text-[11px] text-wg-text-faint">{activity.activityLabel}</time>}{activity?.restoringUpdates && <div data-task-update-state="restoring" className="mt-1 text-[11px] text-wg-honey" role="status">Restoring updates</div>}</div><span className="rounded border border-wg-honey/30 bg-wg-honey/10 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-wg-honey">Action required</span></div>
              <p className="text-sm leading-relaxed text-wg-text-secondary">{action.description}</p>
              {action.target && action.target !== 'pending-change' && <div className="mt-3 rounded border border-wg-border-subtle bg-wg-bg-panel px-3 py-2 font-mono text-[11px] text-wg-text-muted">{action.target}</div>}
              {developerMode && <div className="mt-2 font-mono text-[10px] text-wg-text-faint">runId={action.runId} · boundary={action.boundary} · requested={action.requestedAt}</div>}
              {!review.ready && <div className="mt-3 rounded border border-wg-honey/25 bg-wg-honey/10 px-3 py-2 text-xs leading-relaxed text-wg-honey" role="status">{review.reason}</div>}
              {action.origin === 'fixture' && <div className="mt-3 rounded border border-wg-border-subtle bg-wg-bg-panel px-3 py-2 text-xs leading-relaxed text-wg-text-muted">Demo actions are illustrative and cannot be submitted to a live Control Plane.</div>}
              <div className="mt-4 flex items-center justify-end gap-2">
                <button type="button" onClick={() => viewEvidence(action.id, action.runId)} disabled={!selectedProjectId} className="flex items-center gap-1.5 rounded border border-wg-border-default px-3 py-1.5 text-xs text-wg-text-secondary transition-colors hover:bg-wg-bg-elevated hover:text-wg-text-primary disabled:cursor-not-allowed disabled:opacity-60"><ExternalLink size={13} /> Review</button>
                <button type="button" disabled={action.origin === 'fixture' || Boolean(decisionInFlight)} onClick={() => void decide(action.runId, action.id, 'deny')} className="rounded border border-wg-danger/30 px-3 py-1.5 text-xs font-medium text-wg-danger transition-colors hover:bg-wg-danger/10 disabled:cursor-not-allowed disabled:opacity-60">{decisionInFlight === 'deny' ? 'Denying…' : 'Deny'}</button>
                <button type="button" disabled={action.origin === 'fixture' || Boolean(decisionInFlight) || !review.ready} onClick={() => void decide(action.runId, action.id, 'approve')} className="rounded border border-wg-honey/40 bg-wg-honey/10 px-3 py-1.5 text-xs font-medium text-wg-honey transition-colors hover:bg-wg-honey/15 disabled:cursor-not-allowed disabled:opacity-60">{decisionInFlight === 'approve' ? 'Approving…' : 'Approve Once'}</button>
              </div>
              {decisionInFlight && <div className="mt-2 text-[11px] text-wg-text-muted" role="status">Submitting decision to the Control Plane…</div>}
            </div>
          );
        })}
        {taskAttentionItems.map((item) => {
          const failed = item.kind === 'failed' || item.kind === 'timed_out';
          const approval = item.kind === 'approval';
          return (
            <div key={item.id} data-task-attention-kind={item.kind} className="rounded-xl border border-wg-border-subtle bg-wg-bg-surface p-4">
              <div className="flex items-start justify-between gap-3"><div className="min-w-0"><div className="truncate text-sm font-medium text-wg-text-primary">{item.sessionTitle}</div><div className="mt-1 text-xs text-wg-text-muted">{approval ? 'This background task is waiting for your review.' : failed ? 'This background task needs review.' : 'This background task has a new outcome.'}</div></div><span className={cn('shrink-0 rounded border px-1.5 py-0.5 text-[10px] uppercase tracking-wider', failed ? 'border-wg-danger/30 bg-wg-danger/10 text-wg-danger' : 'border-wg-border-default bg-wg-bg-panel text-wg-text-secondary')}>{outcomeLabel(item.kind)}</span></div>
              {developerMode && <div className="mt-2 font-mono text-[10px] text-wg-text-faint">runId={item.runId} · updated={item.updatedAt}</div>}
              <div className="mt-4 flex items-center justify-end gap-2"><button type="button" onClick={() => dismissTaskAttention(item.id)} disabled={attentionOpenInFlight === item.id} className="rounded px-3 py-1.5 text-xs text-wg-text-muted transition-colors hover:bg-wg-bg-elevated hover:text-wg-text-primary disabled:cursor-not-allowed disabled:opacity-60">Dismiss</button><button type="button" aria-busy={attentionOpenInFlight === item.id} disabled={attentionOpenInFlight !== null} onClick={() => void openAttentionTask(item)} className="rounded border border-wg-border-default px-3 py-1.5 text-xs text-wg-text-secondary transition-colors hover:bg-wg-bg-elevated hover:text-wg-text-primary disabled:cursor-not-allowed disabled:opacity-60">{attentionOpenInFlight === item.id ? 'Checking…' : 'Open task'}</button></div>
            </div>
          );
        })}
        {attentionCount === 0 && workTasks.length === 0 && <div className="rounded-xl border border-wg-border-subtle bg-wg-bg-surface p-4 text-sm text-wg-text-muted">No active tasks or updates need your attention.</div>}
      </div>
    </DrawerShell>
  );
}
