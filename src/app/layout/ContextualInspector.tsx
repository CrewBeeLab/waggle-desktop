import { lazy, Suspense, useEffect, useMemo, useState, type ComponentType } from 'react';
import type { RunEvidenceBundle } from '@crewbeelab/waggle-sdk/interactive';
import type { JsonObject, ProjectFileContentResponse, RunModelSurface, RunPermissionBoundaryView, RunProviderSurface, ToolFailure } from '@crewbeelab/waggle-sdk/contracts';
import { Activity, AlertTriangle, Braces, Check, CheckCircle2, Circle, Clock3, Copy, Download, FileCode2, GitPullRequest, LoaderCircle, RefreshCw, ShieldQuestion, X } from 'lucide-react';
import { createBoundedJsonPreview } from '@/app/layout/bounded-json-preview';
import { countEvidenceItems, projectProductActivity, settledValue, summarizeRunEvent } from '@/app/layout/inspector-view-model';
import { useUIStore, type InspectorTab } from '@/app/state/ui-store';
import { evaluateConfirmationReview } from '@/features/runs/confirmation-review';
import { compactWorkbenchQuery, useMediaQuery } from '@/shared/hooks/use-media-query';
import { cn } from '@/shared/lib/cn';
import { writeClipboardText } from '@/shared/lib/clipboard';
import { demoProviderAvailability, demoRunModelSurface, demoRunProviderSurface } from '@/shared/fixtures/demo-workspace';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

const ArtifactDetailsPanel = lazy(() => import('@/features/workbench/components/ArtifactDetailsPanel'));
const GovernedEvidencePanel = lazy(() => import('@/features/workbench/components/GovernedEvidencePanel'));

const toolRecoveryLabel = (action: ToolFailure['recoveryAction']) => ({
  revise_input: 'Revise the requested action.',
  request_permission: 'Review the required permission.',
  inspect_workspace: 'Inspect the governed workspace and choose a valid target.',
  retry: 'Retry if the task does not continue automatically.',
  contact_operator: 'Open Diagnostics and contact the Control Plane operator.',
  stop: 'Stop the task before continuing.',
}[action]);

interface InspectorTabDefinition {
  id: InspectorTab;
  label: string;
  icon: ComponentType<{ size?: number; className?: string }>;
  developerOnly?: boolean;
}

const baseTabs: InspectorTabDefinition[] = [
  { id: 'details', label: 'Details', icon: FileCode2 },
  { id: 'activity', label: 'Activity', icon: Activity },
  { id: 'approval', label: 'Approval', icon: ShieldQuestion },
  { id: 'changes', label: 'Changes', icon: GitPullRequest },
];

const developerTabs: InspectorTabDefinition[] = [
  { id: 'developer.providerSurface', label: 'Provider Surface', icon: Braces, developerOnly: true },
  { id: 'developer.boundary', label: 'Permissions & Scope', icon: ShieldQuestion, developerOnly: true },
  { id: 'developer.activityLog', label: 'Activity Log', icon: Activity, developerOnly: true },
  { id: 'developer.auditBundle', label: 'Audit Bundle', icon: Download, developerOnly: true },
  { id: 'developer.raw', label: 'Raw', icon: Braces, developerOnly: true },
];

const productActivityToneClass = {
  neutral: 'text-wg-text-muted',
  working: 'text-wg-honey',
  success: 'text-wg-success',
  warning: 'text-wg-honey',
  danger: 'text-wg-danger',
} as const;

function ProductActivityMarker({ tone }: { tone: keyof typeof productActivityToneClass }) {
  if (tone === 'working') return <LoaderCircle size={14} className="animate-spin" aria-hidden="true" />;
  if (tone === 'success') return <CheckCircle2 size={14} aria-hidden="true" />;
  if (tone === 'warning' || tone === 'danger') return <AlertTriangle size={14} aria-hidden="true" />;
  return <Circle size={12} aria-hidden="true" />;
}

const formatProductActivityTime = (timestamp: string) => {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return undefined;
  return new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(date);
};

export function ContextualInspector() {
  const compactWorkbench = useMediaQuery(compactWorkbenchQuery);
  const inspectorCollapsed = useUIStore((state) => state.inspectorCollapsed);
  const toggleInspector = useUIStore((state) => state.toggleInspector);
  const developerMode = useUIStore((state) => state.developerMode);
  const selectedObject = useUIStore((state) => state.selectedObject);
  const selectedToolDetail = useUIStore((state) => state.selectedToolDetail);
  const activeTab = useUIStore((state) => state.activeInspectorTab);
  const setActiveTab = useUIStore((state) => state.setActiveInspectorTab);
  const client = useWaggleRuntimeStore((state) => state.client);
  const server = useWaggleRuntimeStore((state) => state.server);
  const bootstrap = useWaggleRuntimeStore((state) => state.bootstrap);
  const projectFiles = useWaggleRuntimeStore((state) => state.projectFiles);
  const sessions = useWaggleRuntimeStore((state) => state.sessions);
  const projectChanges = useWaggleRuntimeStore((state) => state.projectChanges);
  const loadProjectChangeDiff = useWaggleRuntimeStore((state) => state.loadProjectChangeDiff);
  const pendingActions = useWaggleRuntimeStore((state) => state.pendingActions);
  const confirmationDecisionsInFlight = useWaggleRuntimeStore((state) => state.confirmationDecisionsInFlight);
  const decidePendingAction = useWaggleRuntimeStore((state) => state.decidePendingAction);
  const [evidence, setEvidence] = useState<RunEvidenceBundle | null>(null);
  const [evidenceError, setEvidenceError] = useState<string | null>(null);
  const [evidenceLoading, setEvidenceLoading] = useState(false);
  const [providerSurface, setProviderSurface] = useState<RunProviderSurface | null>(null);
  const [providerSurfaceError, setProviderSurfaceError] = useState<string | null>(null);
  const [providerSurfaceExplain, setProviderSurfaceExplain] = useState<unknown>(null);
  const [providerSurfaceExplainError, setProviderSurfaceExplainError] = useState<string | null>(null);
  const [runModelSurface, setRunModelSurface] = useState<RunModelSurface | null>(null);
  const [runModelSurfaceError, setRunModelSurfaceError] = useState<string | null>(null);
  const [runModelSurfaceExplain, setRunModelSurfaceExplain] = useState<unknown>(null);
  const [runModelSurfaceExplainError, setRunModelSurfaceExplainError] = useState<string | null>(null);
  const [runPermissionBoundary, setRunPermissionBoundary] = useState<RunPermissionBoundaryView | null>(null);
  const [runPermissionBoundaryError, setRunPermissionBoundaryError] = useState<string | null>(null);
  const [runPermissionBoundaryLoading, setRunPermissionBoundaryLoading] = useState(false);
  const [runTrace, setRunTrace] = useState<JsonObject | null>(null);
  const [runTraceError, setRunTraceError] = useState<string | null>(null);
  const [runTraceLoading, setRunTraceLoading] = useState(false);
  const [runAudit, setRunAudit] = useState<JsonObject | null>(null);
  const [runAuditError, setRunAuditError] = useState<string | null>(null);
  const [runAuditLoading, setRunAuditLoading] = useState(false);
  const [activityEvents, setActivityEvents] = useState<RunEvidenceBundle['events']>([]);
  const [activityError, setActivityError] = useState<string | null>(null);
  const [activityLoading, setActivityLoading] = useState(false);
  const [activityLimit, setActivityLimit] = useState(100);
  const [productActivityEvents, setProductActivityEvents] = useState<RunEvidenceBundle['events']>([]);
  const [productActivityError, setProductActivityError] = useState<string | null>(null);
  const [productActivityLoading, setProductActivityLoading] = useState(false);
  const [productActivityLimit, setProductActivityLimit] = useState(100);
  const [productActivityRefreshRevision, setProductActivityRefreshRevision] = useState(0);
  const [governedEvidenceExpanded, setGovernedEvidenceExpanded] = useState(false);
  const [pathCopyStatus, setPathCopyStatus] = useState<'idle' | 'copied' | 'error'>('idle');
  const [identifierCopyStatus, setIdentifierCopyStatus] = useState<'idle' | 'copied' | 'error'>('idle');
  const [fileContent, setFileContent] = useState<ProjectFileContentResponse | null>(null);
  const [fileContentLoading, setFileContentLoading] = useState(false);
  const [fileContentError, setFileContentError] = useState<string | null>(null);

  const evidenceSummary = useMemo(() => {
    if (!evidence || activeTab !== 'developer.auditBundle') return undefined;

    return {
      events: evidence.events.length,
      confirmations: evidence.confirmations.length,
      permissionDecisions: evidence.permissions.permissionDecisions.length,
      runPermissionBoundary: runPermissionBoundary || evidence.boundary ? 1 : 0,
      trace: runTrace ? 1 : 0,
      audit: runAudit ? 1 : 0,
      runProviderSurface: providerSurface ? 1 : countEvidenceItems(evidence, ['runProviderSurface', 'run_provider_surface', 'providerSurface', 'provider_surface']),
      runModelSurface: runModelSurface ? 1 : countEvidenceItems(evidence, ['runModelSurface', 'run_model_surface', 'modelSurface', 'model_surface']),
      contexts: countEvidenceItems(evidence, ['contexts', 'contextRefs', 'contextFetches', 'context_fetches']),
      capabilityBindings: countEvidenceItems(evidence, ['capabilityBindings', 'capabilityBindingRefs', 'capability_binding_refs']),
      providerAvailability: countEvidenceItems(evidence, ['providerAvailability', 'providerAvailabilities', 'provider_availabilities']),
      businessEffects: countEvidenceItems(evidence, ['businessEffectProposals', 'business_effect_proposals', 'businessEffects', 'proposals']),
      productCommits: countEvidenceItems(evidence, ['productCommitRecords', 'product_commit_records', 'productCommits', 'commitResults']),
      callbacks: countEvidenceItems(evidence, ['callbackDeliveries', 'callback_deliveries', 'callbackOutbox', 'callback_outbox']),
    };
  }, [activeTab, evidence, providerSurface, runAudit, runModelSurface, runPermissionBoundary, runTrace]);

  useEffect(() => {
    if (selectedObject.type === 'confirmation') {
      setActiveTab('approval');
      return;
    }

    if (selectedObject.type === 'toolCall') {
      setActiveTab('details');
      return;
    }

    if (selectedObject.type === 'file') {
      setActiveTab(projectChanges.changes.some((change) => change.path === selectedObject.path) ? 'changes' : 'details');
      return;
    }
    if (selectedObject.type === 'artifact') {
      setActiveTab('details');
    }
  }, [projectChanges.changes, selectedObject, setActiveTab]);

  const selectedPath = selectedObject.type === 'file' || selectedObject.type === 'artifact' ? selectedObject.path : undefined;
  const selectedArtifact = selectedObject.type === 'artifact' ? selectedObject.artifact : undefined;
  const selectedFile = selectedPath ? projectFiles.nodes.find((file) => file.path === selectedPath) : undefined;
  const selectedChange = selectedPath ? projectChanges.changes.find((change) => change.path === selectedPath) : undefined;
  const selectedRunId = selectedArtifact?.runId ?? ('runId' in selectedObject ? selectedObject.runId : selectedChange?.runId);
  const selectedSessionId = 'sessionId' in selectedObject ? selectedObject.sessionId : sessions.find((session) => session.runId === selectedRunId)?.id;
  const selectedActorRef = sessions.find((session) => session.id === selectedSessionId)?.actorRef;
  const governedEvidenceEnabled = bootstrap?.capabilities.governedRunEvidence?.version === 'v1';
  const availableTabs = useMemo(() => {
    return developerMode ? [...baseTabs, ...developerTabs] : baseTabs;
  }, [developerMode]);
  useEffect(() => {
    if (!availableTabs.some((tab) => tab.id === activeTab)) {
      setActiveTab(availableTabs[0]?.id ?? 'details');
    }
  }, [activeTab, availableTabs, setActiveTab]);
  useEffect(() => setGovernedEvidenceExpanded(false), [selectedRunId]);
  const selectedIdentifiers = [
    'projectId' in selectedObject ? ['projectId', selectedObject.projectId] : undefined,
    'sessionId' in selectedObject ? ['sessionId', selectedObject.sessionId] : undefined,
    selectedRunId ? ['runId', selectedRunId] : undefined,
    selectedObject.type === 'toolCall' ? ['toolCallId', selectedObject.toolCallId] : undefined,
    selectedObject.type === 'confirmation' ? ['confirmationId', selectedObject.confirmationId] : undefined,
    selectedObject.type === 'boundary' ? ['boundaryId', selectedObject.boundaryId] : undefined,
    selectedObject.type === 'traceEvent' ? ['eventId', selectedObject.eventId] : undefined,
    selectedArtifact ? ['artifactId', selectedArtifact.artifactId] : undefined,
    selectedChange?.diffId ? ['diffId', selectedChange.diffId] : undefined,
  ].filter((entry): entry is string[] => Boolean(entry?.[1]));
  const selectedDetailsHint = selectedObject.type === 'none' || selectedObject.type === 'project'
    ? 'Select a file, diff, approval, or tool call to inspect.'
    : selectedObject.type === 'session'
      ? 'This session is ready for messages. Use the composer in the center panel to continue.'
      : selectedObject.type === 'run'
        ? 'Current task activity appears here when Waggle reports events or asks for approval.'
        : selectedObject.type === 'toolCall' && !selectedToolDetail
          ? 'Operation details are summarized in the conversation. Developer Mode can show raw activity records.'
          : selectedObject.type === 'confirmation'
            ? 'Review the proposed change before approving or denying this request.'
            : selectedObject.type === 'boundary'
              ? 'Permission details are available in Developer Mode.'
              : selectedObject.type === 'traceEvent'
                ? 'Activity log details are available in Developer Mode.'
                : undefined;
  const activeApproval = selectedRunId ? pendingActions.find((action) => action.runId === selectedRunId) : pendingActions[0];
  const activeApprovalDecision = activeApproval ? confirmationDecisionsInFlight[activeApproval.id] : undefined;
  const activeApprovalReview = activeApproval
    ? evaluateConfirmationReview(activeApproval, projectChanges.changes)
    : { ready: false, status: 'missing' as const, matchingChanges: [] };
  const activeBoundary = runPermissionBoundary ?? evidence?.boundary ?? null;
  const canExportAuditBundle = Boolean(selectedRunId && (evidence || activityEvents.length > 0 || providerSurface || runModelSurface || runTrace || runAudit || activeBoundary));
  const needsEvidence = developerMode && ['developer.auditBundle', 'developer.raw'].includes(activeTab);
  const needsProductActivity = activeTab === 'activity';
  const needsActivityEvents = developerMode && ['developer.activityLog', 'developer.auditBundle', 'developer.raw'].includes(activeTab);
  const needsBoundary = developerMode && ['developer.boundary', 'developer.auditBundle', 'developer.raw'].includes(activeTab);
  const needsTraceAndAudit = developerMode && ['developer.auditBundle', 'developer.raw'].includes(activeTab);
  const needsProviderSurface = developerMode && ['developer.providerSurface', 'developer.auditBundle', 'developer.raw'].includes(activeTab);
  const needsModelSurface = developerMode && ['developer.auditBundle', 'developer.raw'].includes(activeTab);

  useEffect(() => {
    if (activeTab !== 'changes' || !selectedChange?.runId || !selectedChange.diffId || selectedChange.diffStatus !== 'idle') return;
    void loadProjectChangeDiff(selectedChange.runId, selectedChange.diffId, selectedChange.path);
  }, [activeTab, loadProjectChangeDiff, selectedChange]);

  useEffect(() => {
    if (!selectedPath || selectedArtifact || (selectedObject.type !== 'file' && selectedObject.type !== 'artifact') || selectedFile?.kind !== 'file' || server.mode !== 'live' || server.status !== 'connected') {
      setFileContent(null);
      setFileContentError(null);
      setFileContentLoading(false);
      return;
    }
    let cancelled = false;
    const actorRef = sessions.find((session) => session.projectId === selectedObject.projectId)?.actorRef ?? 'desktop:user';
    setFileContent(null);
    setFileContentError(null);
    setFileContentLoading(true);
    void client.sdk.projects.fileContent(selectedObject.projectId, {
      actorRef,
      path: selectedPath,
      startLine: 1,
      endLine: 400,
      maxBytes: 128_000,
    }).then((content) => {
      if (!cancelled) setFileContent(content);
    }).catch((error) => {
      if (!cancelled) setFileContentError(error instanceof Error ? error.message : 'Unable to load file content.');
    }).finally(() => {
      if (!cancelled) setFileContentLoading(false);
    });
    return () => { cancelled = true; };
  }, [client, selectedArtifact, selectedFile?.kind, selectedObject, selectedPath, server.mode, server.status, sessions]);
  const copySelectedPath = async () => {
    if (!selectedPath) return;
    try {
      await writeClipboardText(selectedPath);
      setPathCopyStatus('copied');
    } catch {
      setPathCopyStatus('error');
    }
  };

  const copySelectedIdentifiers = async () => {
    if (selectedIdentifiers.length === 0) return;
    try {
      await writeClipboardText(selectedIdentifiers.map(([key, value]) => `${key}=${value}`).join('\n'));
      setIdentifierCopyStatus('copied');
    } catch {
      setIdentifierCopyStatus('error');
    }
  };

  const retrySelectedDiff = () => {
    if (!selectedChange?.runId || !selectedChange.diffId) return;
    void loadProjectChangeDiff(selectedChange.runId, selectedChange.diffId, selectedChange.path);
  };

  useEffect(() => {
    setIdentifierCopyStatus('idle');
  }, [selectedObject]);

  useEffect(() => {
    setPathCopyStatus('idle');
  }, [selectedPath]);

  useEffect(() => {
    if (pathCopyStatus !== 'copied') return;
    const timeout = window.setTimeout(() => setPathCopyStatus('idle'), 2_000);
    return () => window.clearTimeout(timeout);
  }, [pathCopyStatus]);

  const decideApproval = async (decision: 'approve' | 'deny') => {
    if (!activeApproval) return;
    try {
      await decidePendingAction(activeApproval.runId, activeApproval.id, decision);
      setEvidenceError(null);
    } catch (error) {
      setEvidenceError(error instanceof Error ? error.message : `Unable to ${decision} approval.`);
    }
  };

  useEffect(() => {
    setEvidence(null);
    setEvidenceError(null);
    setEvidenceLoading(false);
    setRunPermissionBoundary(null);
    setRunPermissionBoundaryError(null);
    setRunPermissionBoundaryLoading(false);
    setRunTrace(null);
    setRunTraceError(null);
    setRunTraceLoading(false);
    setRunAudit(null);
    setRunAuditError(null);
    setRunAuditLoading(false);
    setActivityEvents([]);
    setActivityError(null);
    setActivityLoading(false);
    setProductActivityEvents([]);
    setProductActivityError(null);
    setProductActivityLoading(false);
    setProviderSurface(null);
    setProviderSurfaceError(null);
    setProviderSurfaceExplain(null);
    setProviderSurfaceExplainError(null);
    setRunModelSurface(null);
    setRunModelSurfaceError(null);
    setRunModelSurfaceExplain(null);
    setRunModelSurfaceExplainError(null);
    setActivityLimit(100);
    setProductActivityLimit(100);
    setProductActivityRefreshRevision(0);
  }, [selectedRunId]);

  useEffect(() => {
    if (!selectedRunId || server.mode !== 'live' || server.status !== 'connected' || !needsProductActivity || productActivityEvents.length > 0 || productActivityError || productActivityLoading) return;
    let cancelled = false;
    setProductActivityLoading(true);
    void (async () => {
      const nextEvents: RunEvidenceBundle['events'][number][] = [];
      try {
        for await (const event of client.sdk.runs.events(selectedRunId, { fromSequence: 0, limit: 2_000, includeDeveloperEvents: false, includeUnknown: false })) {
          if (!('runId' in event) || event.visibility !== 'product') continue;
          nextEvents.push({ kind: 'run_event', id: '', runId: '', sequence: event.sequence, type: event.type, timestamp: event.timestamp, payload: {}, raw: {} });
          if (nextEvents.length >= 2_000) break;
        }
        if (!cancelled) setProductActivityEvents(nextEvents);
      } catch (error) {
        if (!cancelled) setProductActivityError(error instanceof Error ? error.message : 'Unable to load task activity.');
      } finally {
        if (!cancelled) setProductActivityLoading(false);
      }
    })();
    return () => { cancelled = true; setProductActivityLoading(false); };
  }, [client, needsProductActivity, productActivityError, productActivityEvents.length, productActivityRefreshRevision, selectedRunId, server.mode, server.status]);

  useEffect(() => {
    if (!selectedRunId || server.mode !== 'live' || server.status !== 'connected' || !needsEvidence || evidence || evidenceError || evidenceLoading) return;
    let cancelled = false;
    setEvidenceLoading(true);
    void settledValue(client.fetchEvidence(selectedRunId)).then((nextEvidence) => {
      if (cancelled) return;
      setEvidence(nextEvidence.value);
      setEvidenceError(nextEvidence.error);
      if (nextEvidence.value) {
        setRunPermissionBoundary((current) => current ?? nextEvidence.value?.boundary ?? null);
        setRunTrace((current) => current ?? nextEvidence.value?.trace ?? null);
        setRunAudit((current) => current ?? nextEvidence.value?.audit ?? null);
      }
      setEvidenceLoading(false);
    });
    return () => { cancelled = true; setEvidenceLoading(false); };
  }, [client, evidence, evidenceError, needsEvidence, selectedRunId, server.mode, server.status]);

  useEffect(() => {
    if (!selectedRunId || server.mode !== 'live' || server.status !== 'connected' || !needsActivityEvents || activityEvents.length > 0 || activityError || activityLoading) return;
    let cancelled = false;
    setActivityLoading(true);
    void (async () => {
      const nextEvents: RunEvidenceBundle['events'][number][] = [];
      try {
        for await (const event of client.sdk.runs.events(selectedRunId, { fromSequence: 0, limit: 2_000, includeDeveloperEvents: true, includeUnknown: true })) {
          nextEvents.push('runId' in event
            ? { kind: 'run_event', id: event.id, runId: event.runId, sequence: event.sequence, type: event.type, timestamp: event.timestamp, payload: event.payload, raw: event }
            : { kind: 'unknown', raw: event.raw });
          if (nextEvents.length >= 2_000) break;
        }
        if (!cancelled) setActivityEvents(nextEvents);
      } catch (error) {
        if (!cancelled) setActivityError(error instanceof Error ? error.message : 'Unable to load activity records.');
      } finally {
        if (!cancelled) setActivityLoading(false);
      }
    })();
    return () => { cancelled = true; setActivityLoading(false); };
  }, [activityError, activityEvents.length, client, needsActivityEvents, selectedRunId, server.mode, server.status]);

  useEffect(() => {
    if (!selectedRunId || server.mode !== 'live' || server.status !== 'connected' || needsEvidence || !needsBoundary || runPermissionBoundary || runPermissionBoundaryError || runPermissionBoundaryLoading) return;
    let cancelled = false;
    setRunPermissionBoundaryLoading(true);
    void settledValue(client.sdk.runs.runPermissionBoundary(selectedRunId)).then((nextBoundary) => {
      if (cancelled) return;
      setRunPermissionBoundary(nextBoundary.value ?? evidence?.boundary ?? null);
      setRunPermissionBoundaryError(nextBoundary.error);
      setRunPermissionBoundaryLoading(false);
    });
    return () => { cancelled = true; setRunPermissionBoundaryLoading(false); };
  }, [client, evidence?.boundary, needsBoundary, needsEvidence, runPermissionBoundary, runPermissionBoundaryError, selectedRunId, server.mode, server.status]);

  useEffect(() => {
    if (!selectedRunId || server.mode !== 'live' || server.status !== 'connected' || needsEvidence || !needsTraceAndAudit || runTrace || runTraceError || runTraceLoading) return;
    let cancelled = false;
    setRunTraceLoading(true);
    void settledValue(client.sdk.runs.trace(selectedRunId)).then((nextTrace) => {
      if (cancelled) return;
      setRunTrace(nextTrace.value ?? evidence?.trace ?? null);
      setRunTraceError(nextTrace.error);
      setRunTraceLoading(false);
    });
    return () => { cancelled = true; setRunTraceLoading(false); };
  }, [client, evidence?.trace, needsEvidence, needsTraceAndAudit, runTrace, runTraceError, selectedRunId, server.mode, server.status]);

  useEffect(() => {
    if (!selectedRunId || server.mode !== 'live' || server.status !== 'connected' || needsEvidence || !needsTraceAndAudit || runAudit || runAuditError || runAuditLoading) return;
    let cancelled = false;
    setRunAuditLoading(true);
    void settledValue(client.sdk.runs.audit(selectedRunId)).then((nextAudit) => {
      if (cancelled) return;
      setRunAudit(nextAudit.value ?? evidence?.audit ?? null);
      setRunAuditError(nextAudit.error);
      setRunAuditLoading(false);
    });
    return () => { cancelled = true; setRunAuditLoading(false); };
  }, [client, evidence?.audit, needsEvidence, needsTraceAndAudit, runAudit, runAuditError, selectedRunId, server.mode, server.status]);

  useEffect(() => {
    if (!selectedRunId || !needsModelSurface || runModelSurface || runModelSurfaceError) return;

    if (server.mode === 'fixture') {
      setRunModelSurface(demoRunModelSurface);
      setRunModelSurfaceError(null);
      setRunModelSurfaceExplain(null);
      setRunModelSurfaceExplainError(null);
      return;
    }
    if (server.mode !== 'live' || server.status !== 'connected') return;

    let cancelled = false;

    void (async () => {
      const [surface, explain] = await Promise.all([
        settledValue(client.sdk.runs.runModelSurface(selectedRunId)),
        settledValue(client.sdk.runs.runModelSurfaceExplain(selectedRunId)),
      ]);

      if (cancelled) return;

      setRunModelSurface(surface.value?.runModelSurface ?? null);
      setRunModelSurfaceError(surface.error);
      setRunModelSurfaceExplain(explain.value);
      setRunModelSurfaceExplainError(explain.error);
    })();

    return () => {
      cancelled = true;
    };
  }, [client, needsModelSurface, runModelSurface, runModelSurfaceError, selectedRunId, server.mode, server.status]);

  useEffect(() => {
    if (!selectedRunId || !needsProviderSurface || providerSurface || providerSurfaceError) return;

    if (server.mode === 'fixture') {
      setProviderSurface(demoRunProviderSurface);
      setProviderSurfaceError(null);
      setProviderSurfaceExplain(null);
      setProviderSurfaceExplainError(null);
      return;
    }
    if (server.mode !== 'live' || server.status !== 'connected') return;

    let cancelled = false;

    void (async () => {
      const [surface, explain] = await Promise.all([
        settledValue(client.sdk.runs.providerSurface(selectedRunId)),
        settledValue(client.sdk.runs.providerSurfaceExplain(selectedRunId)),
      ]);

      if (cancelled) return;

      setProviderSurface(surface.value?.runProviderSurface ?? null);
      setProviderSurfaceError(surface.error);
      setProviderSurfaceExplain(explain.value);
      setProviderSurfaceExplainError(explain.error);
    })();

    return () => {
      cancelled = true;
    };
  }, [client, needsProviderSurface, providerSurface, providerSurfaceError, selectedRunId, server.mode, server.status]);

  const activityEventCount = activityEvents.length;
  const activityStart = Math.max(0, activityEventCount - activityLimit);
  const visibleActivityEvents = useMemo(
    () => activityEvents.slice(activityStart),
    [activityEvents, activityStart],
  );
  const productActivityItems = useMemo(() => projectProductActivity(productActivityEvents), [productActivityEvents]);
  const productActivityStart = Math.max(0, productActivityItems.length - productActivityLimit);
  const visibleProductActivityItems = useMemo(
    () => productActivityItems.slice(productActivityStart),
    [productActivityItems, productActivityStart],
  );
  const developerDataLoading = evidenceLoading || activityLoading || runPermissionBoundaryLoading || runTraceLoading || runAuditLoading;
  const rawPreview = useMemo(() => {
    if (!developerMode || activeTab !== 'developer.raw') return undefined;
    return createBoundedJsonPreview({
      evidence: evidence ?? null,
      developerEvents: activityEvents,
      runPermissionBoundary: runPermissionBoundary ?? evidence?.boundary ?? null,
      trace: runTrace ?? evidence?.trace ?? null,
      audit: runAudit ?? evidence?.audit ?? null,
      providerSurface,
      providerSurfaceExplain,
      runModelSurface,
      runModelSurfaceExplain,
      errors: {
        evidence: evidenceError,
        developerEvents: activityError,
        runPermissionBoundary: runPermissionBoundaryError,
        trace: runTraceError,
        audit: runAuditError,
        providerSurface: providerSurfaceError,
        providerSurfaceExplain: providerSurfaceExplainError,
        runModelSurface: runModelSurfaceError,
        runModelSurfaceExplain: runModelSurfaceExplainError,
      },
      mode: server.mode,
      message: evidence || activityEvents.length > 0 || providerSurface || runModelSurface || runTrace || runAudit ? undefined : 'Raw audit data is unavailable for the selected task.',
    });
  }, [activeTab, activityError, activityEvents, developerMode, evidence, evidenceError, providerSurface, providerSurfaceError, providerSurfaceExplain, providerSurfaceExplainError, runAudit, runAuditError, runModelSurface, runModelSurfaceError, runModelSurfaceExplain, runModelSurfaceExplainError, runPermissionBoundary, runPermissionBoundaryError, runTrace, runTraceError, server.mode]);

  const exportEvidence = async () => {
    if (!selectedRunId) return;

    const content = JSON.stringify({
      schema: 'waggle.desktop.auditBundle.v1',
      exportedAt: new Date().toISOString(),
      runId: selectedRunId,
      records: {
        evidence,
        developerEvents: activityEvents,
        developerEventsWindow: { limit: 2_000, truncated: activityEvents.length >= 2_000 },
        runPermissionBoundary: runPermissionBoundary ?? evidence?.boundary ?? null,
        trace: runTrace ?? evidence?.trace ?? null,
        audit: runAudit ?? evidence?.audit ?? null,
        runProviderSurface: providerSurface,
        runProviderSurfaceExplain: providerSurfaceExplain,
        runModelSurface,
        runModelSurfaceExplain,
      },
      unavailable: {
        evidence: evidenceError,
        developerEvents: activityError,
        runPermissionBoundary: runPermissionBoundaryError,
        trace: runTraceError,
        audit: runAuditError,
        runProviderSurface: providerSurfaceError,
        runProviderSurfaceExplain: providerSurfaceExplainError,
        runModelSurface: runModelSurfaceError,
        runModelSurfaceExplain: runModelSurfaceExplainError,
      },
    }, null, 2);
    const defaultPath = `waggle-audit-${selectedRunId}.json`;

    try {
      if (window.waggleDesktop) {
        await window.waggleDesktop.dialog.saveFile({ defaultPath, content });
        return;
      }

      const blob = new Blob([content], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = defaultPath;
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      setEvidenceError(error instanceof Error ? error.message : 'Unable to export audit bundle.');
    }
  };

  if (inspectorCollapsed) return null;

  return (
    <div
      data-workbench-inspector-mode={compactWorkbench ? 'overlay' : 'docked'}
      className={cn(
        'flex w-[380px] max-w-[calc(100%-48px)] flex-col border-l border-wg-border-subtle bg-wg-bg-app',
        compactWorkbench
          ? 'absolute inset-y-0 right-0 z-30 shadow-2xl shadow-black/40'
          : 'relative flex-shrink-0',
      )}
    >
      <div className="z-10 flex h-11 items-center justify-between truncate border-b border-wg-border-subtle bg-wg-bg-app px-4 text-[11px] text-wg-text-secondary font-semibold uppercase tracking-wider">
        <span>Inspector</span>
        {developerMode && selectedIdentifiers.length > 0 && (
          <div className="flex min-w-0 items-center gap-1 normal-case">
            {selectedRunId && <span className="max-w-[245px] truncate font-mono text-[10px] text-wg-text-faint">{selectedRunId}</span>}
            <button type="button" onClick={() => void copySelectedIdentifiers()} aria-label={identifierCopyStatus === 'copied' ? 'Identifiers copied' : identifierCopyStatus === 'error' ? 'Identifier copy failed' : 'Copy selected identifiers'} aria-live="polite" title="Copy selected identifiers" className={cn('shrink-0 rounded p-1 text-wg-text-muted transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary', identifierCopyStatus === 'error' && 'text-wg-danger')}>
              {identifierCopyStatus === 'copied' ? <Check size={12} /> : identifierCopyStatus === 'error' ? <X size={12} /> : <Copy size={12} />}
            </button>
          </div>
        )}
      </div>

      <div className="z-10 flex h-[42px] items-center justify-between border-b border-wg-border-subtle bg-wg-bg-surface/50 px-2 backdrop-blur-sm">
        <div className="no-scrollbar flex items-center overflow-x-auto text-[13px] font-medium text-wg-text-secondary">
          {availableTabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                'flex h-[42px] items-center gap-1.5 whitespace-nowrap px-2 transition-colors hover:text-wg-text-primary border-b-2',
                activeTab === tab.id ? 'border-wg-honey text-wg-text-primary' : 'border-transparent',
                tab.developerOnly && 'font-mono text-[11px]',
              )}
            >
              <tab.icon size={14} className={activeTab === tab.id ? 'text-wg-honey' : ''} /> {tab.label}
            </button>
          ))}
        </div>
        <button type="button" onClick={toggleInspector} aria-label="Close Inspector" title="Close Inspector" className="rounded-md p-1.5 text-wg-text-muted transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary">
          <X size={15} />
        </button>
      </div>

      <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-4">
        {activeTab === 'details' && (
          <div className="space-y-3 text-sm">
            {selectedArtifact ? (
              <Suspense fallback={<div role="status" className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3 text-xs text-wg-text-muted">Loading output details...</div>}>
                <ArtifactDetailsPanel key={selectedArtifact.artifactId} artifact={selectedArtifact} />
              </Suspense>
            ) : selectedPath ? (
              <>
                <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
                  <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-wg-text-muted">File</div>
                  <div className="flex min-w-0 items-start gap-2">
                    <div className="min-w-0 flex-1 break-all font-mono text-xs text-wg-text-primary">{selectedPath}</div>
                    <button
                      type="button"
                      onClick={() => void copySelectedPath()}
                      aria-label={pathCopyStatus === 'copied' ? 'Path copied' : 'Copy path'}
                      aria-live="polite"
                      title="Copy path"
                      data-copy-path-status={pathCopyStatus}
                      className="flex size-7 shrink-0 items-center justify-center rounded text-wg-text-muted transition-colors hover:bg-wg-bg-elevated hover:text-wg-text-primary"
                    >
                      {pathCopyStatus === 'copied' ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
                    </button>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-wg-text-muted">
                    {selectedFile ? `Loaded through the governed ${selectedFile.source} view. The Desktop renderer does not read local files directly.` : 'Selected path is not in the current SDK-backed file view yet.'}
                  </p>
                </div>
                {pathCopyStatus === 'error' && (
                  <div role="alert" data-copy-path-error className="rounded border border-wg-danger/35 bg-wg-danger/5 px-2 py-1.5 text-xs leading-relaxed text-wg-text-secondary">
                    Clipboard unavailable. Select the path above and copy it manually.
                  </div>
                )}
                {fileContentLoading && <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3 text-xs text-wg-text-muted">Loading governed file preview...</div>}
                {fileContentError && (
                  <div className="rounded border border-wg-danger/30 bg-wg-danger/5 p-3 text-xs leading-relaxed text-wg-danger">
                    <div className="font-medium">File preview unavailable</div>
                <div className="mt-1 break-words font-mono text-[10px] text-wg-danger">{fileContentError}</div>
                  </div>
                )}
                {fileContent && (
                  <div className="overflow-hidden rounded border border-wg-border-subtle bg-wg-bg-app">
                    <div className="flex items-center justify-between border-b border-wg-border-subtle px-3 py-2 text-[10px] text-wg-text-faint">
                      <span>Lines {fileContent.startLine}-{fileContent.endLine} of {fileContent.totalLines}</span>
                      {fileContent.truncated && <span>Preview truncated</span>}
                    </div>
                    <pre className="max-h-[52vh] overflow-auto p-3 font-mono text-[11px] leading-relaxed text-wg-text-secondary custom-scrollbar">{fileContent.content}</pre>
                  </div>
                )}
              </>
            ) : (
              <div className="space-y-3">
                {selectedObject.type === 'toolCall' && selectedToolDetail && (
                  <div className="space-y-3">
                    <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
                      <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-wg-text-muted">Tool activity</div>
                      <div className="text-sm font-medium text-wg-text-primary">{selectedToolDetail.title}</div>
                      <div className="mt-1 font-mono text-[11px] text-wg-text-faint">{selectedToolDetail.toolName} · {selectedToolDetail.status}{selectedToolDetail.durationMs ? ` · ${selectedToolDetail.durationMs}ms` : ''}</div>
                      {selectedToolDetail.target && <div className="mt-2 truncate font-mono text-xs text-wg-text-secondary">{selectedToolDetail.target}</div>}
                      <p className="mt-2 text-xs leading-relaxed text-wg-text-muted">{selectedToolDetail.summary}</p>
                      {selectedToolDetail.failure && <div data-tool-failure-recovery className="mt-3 rounded border border-wg-border-subtle bg-wg-bg-app px-2.5 py-2 text-xs text-wg-text-secondary"><span className="font-medium text-wg-text-primary">Recovery:</span> {toolRecoveryLabel(selectedToolDetail.failure.recoveryAction)}</div>}
                    </div>
                    {[selectedToolDetail.inputPreview, selectedToolDetail.outputPreview].filter(Boolean).map((preview) => (
                      <div key={`${preview?.label ?? 'preview'}:${preview?.path ?? ''}`} className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
                        <div className="mb-1 flex items-center justify-between gap-3 text-[10px] font-medium uppercase tracking-wider text-wg-text-muted">
                          <span>{preview?.label ?? 'Preview'}</span>
                          {preview?.lineCount ? <span>{preview.lineCount} lines</span> : null}
                        </div>
                        {preview?.path && <div className="mb-2 truncate font-mono text-[11px] text-wg-text-secondary">{preview.path}</div>}
                        {preview?.content && <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded border border-wg-border-subtle bg-wg-bg-app p-2 font-mono text-[11px] leading-relaxed text-wg-text-muted">{preview.content}</pre>}
                      </div>
                    ))}
                  </div>
                )}
                {selectedDetailsHint && <div data-inspector-empty-hint className="rounded border border-wg-border-subtle bg-wg-bg-surface p-4 text-sm text-wg-text-muted">{selectedDetailsHint}</div>}
                {developerMode && <div className="rounded border border-wg-border-subtle bg-wg-bg-app p-3 text-xs leading-relaxed text-wg-text-muted">
                  Default Inspector tabs stay task-focused. Provider surfaces, permission boundaries, raw events, and audit records are available only when Developer Mode is enabled.
                </div>}
              </div>
            )}
          </div>
        )}

        {activeTab === 'activity' && (
          <div className="space-y-3 text-sm" data-product-task-activity>
            <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-sm font-medium text-wg-text-primary"><Activity size={15} className="text-wg-honey" /> Task history</div>
                {selectedRunId && server.mode === 'live' && (
                  <button type="button" aria-label="Refresh task activity" disabled={productActivityLoading} onClick={() => { setProductActivityEvents([]); setProductActivityError(null); setProductActivityRefreshRevision((current) => current + 1); }} className="flex min-h-8 items-center gap-1.5 rounded border border-wg-border-subtle px-2.5 py-1.5 text-xs font-medium text-wg-text-secondary transition-colors hover:bg-wg-bg-elevated hover:text-wg-text-primary disabled:cursor-wait disabled:opacity-60">
                    <RefreshCw size={12} className={productActivityLoading ? 'animate-spin' : undefined} aria-hidden="true" /> Refresh
                  </button>
                )}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-wg-text-muted">A plain-language record of meaningful task milestones. Message fragments and technical events stay out of this view.</p>
            </div>
            {selectedRunId && governedEvidenceEnabled && (
              <div className="rounded border border-wg-border-subtle bg-wg-bg-surface" data-governed-evidence-disclosure>
                <button type="button" aria-expanded={governedEvidenceExpanded} onClick={() => setGovernedEvidenceExpanded((expanded) => !expanded)} className="flex min-h-11 w-full items-center justify-between gap-3 px-3 py-2 text-left text-xs text-wg-text-secondary transition-colors hover:text-wg-text-primary">
                  <span><strong className="block text-sm font-medium text-wg-text-primary">Governed Evidence</strong><span className="mt-0.5 block leading-relaxed text-wg-text-muted">Outcome, validation, decisions, and governed resources.</span></span>
                  <span className="shrink-0 text-wg-honey">{governedEvidenceExpanded ? 'Hide' : 'Review'}</span>
                </button>
                {governedEvidenceExpanded && (
                  <div className="border-t border-wg-border-subtle p-3">
                    <Suspense fallback={<div role="status" className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3 text-xs text-wg-text-muted">Loading governed evidence...</div>}>
                      <GovernedEvidencePanel key={`${selectedRunId}:${selectedActorRef ?? ''}`} runId={selectedRunId} actorRef={selectedActorRef} />
                    </Suspense>
                  </div>
                )}
              </div>
            )}
            {!selectedRunId && <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-4 text-xs leading-relaxed text-wg-text-muted">Select a task to review its activity.</div>}
            {selectedRunId && server.mode !== 'live' && <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-4 text-xs leading-relaxed text-wg-text-muted">Task activity is available for live Control Plane runs.</div>}
            {productActivityLoading && <div role="status" className="flex items-center gap-2 rounded border border-wg-border-subtle bg-wg-bg-surface p-3 text-xs text-wg-text-muted"><LoaderCircle size={13} className="animate-spin" /> Loading task activity...</div>}
            {productActivityError && (
              <div role="alert" className="rounded border border-wg-danger/30 bg-wg-danger/5 p-3 text-xs leading-relaxed text-wg-text-secondary">
                <div className="font-medium text-wg-danger">Task activity unavailable</div>
                <p className="mt-1">{productActivityError}</p>
                <button type="button" onClick={() => setProductActivityError(null)} className="mt-3 min-h-8 rounded border border-wg-border-default px-2.5 py-1.5 font-medium text-wg-text-secondary transition-colors hover:bg-wg-bg-elevated hover:text-wg-text-primary">Retry activity</button>
              </div>
            )}
            {productActivityStart > 0 && (
              <button type="button" onClick={() => setProductActivityLimit((current) => current + 100)} className="min-h-9 w-full rounded border border-wg-border-subtle bg-wg-bg-surface px-3 py-2 text-xs font-medium text-wg-text-secondary transition-colors hover:text-wg-text-primary">
                Show 100 earlier updates · {productActivityStart} hidden
              </button>
            )}
            {visibleProductActivityItems.length > 0 && (
              <ol aria-label="Task activity timeline" className="space-y-2">
                {visibleProductActivityItems.map((item) => {
                  const time = formatProductActivityTime(item.timestamp);
                  return (
                    <li key={item.key} data-product-activity-tone={item.tone} className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3" style={{ contentVisibility: 'auto', containIntrinsicSize: '72px' }}>
                      <div className="flex items-start gap-2.5">
                        <span className={`mt-0.5 shrink-0 ${productActivityToneClass[item.tone]}`}><ProductActivityMarker tone={item.tone} /></span>
                        <div className="min-w-0 flex-1">
                          <div className="font-medium text-wg-text-primary">{item.label}</div>
                          <p className="mt-0.5 text-xs leading-relaxed text-wg-text-muted">{item.detail}</p>
                        </div>
                        {time && <time dateTime={item.timestamp} className="flex shrink-0 items-center gap-1 text-[10px] text-wg-text-faint"><Clock3 size={10} aria-hidden="true" />{time}</time>}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
            {selectedRunId && server.mode === 'live' && !productActivityLoading && !productActivityError && visibleProductActivityItems.length === 0 && <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-4 text-xs leading-relaxed text-wg-text-muted">No meaningful task milestones are available yet. This view updates when the Control Plane publishes product events.</div>}
          </div>
        )}
        {activeTab === 'changes' && (
          <div className="space-y-3 text-sm">
            {(selectedChange ? [selectedChange] : projectChanges.changes).slice(0, 6).map((change) => (
              <div key={change.id} className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
                <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-wg-text-muted">{change.source}</div>
                <div className="flex items-center justify-between gap-3 text-wg-text-primary">
                  <span className="font-mono text-xs">{change.path}</span>
                  <div className="flex items-center gap-2">
                    {(change.additions !== undefined || change.deletions !== undefined) && (
                      <span className="font-mono text-[10px]"><span className="text-wg-success">+{change.additions ?? 0}</span> <span className="text-wg-danger">-{change.deletions ?? 0}</span></span>
                    )}
                    <span className="rounded px-1.5 py-0.5 font-mono text-[10px] text-wg-honey">{change.status}</span>
                  </div>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-wg-text-muted">{change.summary}</p>
              </div>
            ))}
            {projectChanges.changes.length === 0 && <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-4 text-xs text-wg-text-muted">{projectChanges.message ?? 'No changed files reported yet.'}</div>}
            {selectedChange?.diffStatus === 'loading' ? (
              <div className="rounded border border-wg-border-subtle bg-wg-bg-app p-3 text-xs text-wg-text-muted" role="status">Loading governed diff...</div>
            ) : selectedChange?.diff ? (
              <pre aria-label={`Diff for ${selectedChange.path}`} className="max-h-[52vh] overflow-auto whitespace-pre rounded border border-wg-border-subtle bg-wg-bg-app p-3 font-mono text-[11px] leading-relaxed text-wg-text-secondary custom-scrollbar">{selectedChange.diff}</pre>
            ) : selectedChange ? (
              <div
                className={cn('rounded border bg-wg-bg-app p-3 text-xs leading-relaxed', selectedChange.diffStatus === 'error' ? 'border-wg-danger/35 text-wg-danger' : 'border-wg-border-subtle text-wg-text-muted')}
                role={selectedChange.diffStatus === 'error' ? 'alert' : 'status'}
              >
                <div className="font-medium text-wg-text-primary">{selectedChange.diffStatus === 'error' ? 'Could not load governed diff' : 'Diff is not ready'}</div>
                <p className="mt-1">{selectedChange.diffUnavailableReason ?? 'No reviewable diff is linked to this file yet.'}</p>
                {selectedChange.runId && selectedChange.diffId && (
                  <button type="button" onClick={retrySelectedDiff} className="mt-3 rounded border border-wg-border-default bg-wg-bg-surface px-2.5 py-1.5 text-xs font-medium text-wg-text-secondary transition-colors hover:bg-wg-bg-elevated hover:text-wg-text-primary">Retry diff</button>
                )}
              </div>
            ) : (
              <div className="rounded border border-wg-border-subtle bg-wg-bg-app p-3 text-xs leading-relaxed text-wg-text-muted">Select a changed file to review its diff.</div>
            )}
            <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void copySelectedPath()}
                  disabled={!selectedPath}
                  aria-label={pathCopyStatus === 'copied' ? 'Path copied' : 'Copy path'}
                  aria-live="polite"
                  data-copy-path-status={pathCopyStatus}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded border border-wg-border-subtle bg-wg-bg-surface py-1.5 text-xs font-medium text-wg-text-secondary transition-colors hover:text-wg-text-primary disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {pathCopyStatus === 'copied' ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
                  {pathCopyStatus === 'copied' ? 'Copied' : 'Copy path'}
                </button>
                <button type="button" onClick={() => setActiveTab('approval')} disabled={!activeApproval} className="flex-1 rounded border border-wg-border-default bg-wg-bg-surface py-1.5 text-xs font-medium text-wg-text-secondary transition-colors hover:text-wg-text-primary disabled:cursor-not-allowed disabled:opacity-50">Review approval</button>
              </div>
            {pathCopyStatus === 'error' && (
              <div role="alert" data-copy-path-error className="rounded border border-wg-danger/35 bg-wg-danger/5 px-2 py-1.5 text-xs leading-relaxed text-wg-text-secondary">
                Clipboard unavailable. Select the path above and copy it manually.
              </div>
            )}
          </div>
        )}

        {activeTab === 'approval' && (
          <div className="space-y-3 text-sm">
            <div className="rounded-lg border border-wg-honey/25 bg-wg-bg-surface p-3">
              <div className="mb-1 flex items-center gap-2 text-sm font-medium text-wg-text-primary">
                <ShieldQuestion size={14} className="text-wg-honey" /> {activeApproval?.title ?? 'No approval selected'}
              </div>
              <p className="text-xs leading-relaxed text-wg-text-muted">{activeApproval?.description ?? 'Pending approvals will appear here when the run requests confirmation.'}</p>
              <div className="mt-3 flex items-center justify-between gap-2">
                <button type="button" onClick={() => setActiveTab('changes')} disabled={!activeApproval} className="rounded border border-wg-border-default bg-wg-bg-panel px-3 py-1.5 text-xs font-medium text-wg-text-secondary transition-colors hover:bg-wg-bg-elevated hover:text-wg-text-primary disabled:cursor-not-allowed disabled:opacity-50">Review diff</button>
                <div className="ml-auto flex gap-2">
                  <button type="button" onClick={() => void decideApproval('deny')} disabled={!activeApproval || server.mode !== 'live' || server.status !== 'connected' || Boolean(activeApprovalDecision)} className="rounded border border-wg-border-default bg-transparent px-3 py-1.5 text-xs font-medium text-wg-text-muted transition-colors hover:border-wg-danger/40 hover:text-wg-danger disabled:cursor-not-allowed disabled:opacity-50">{activeApprovalDecision === 'deny' ? 'Denying…' : 'Deny'}</button>
                  <button type="button" onClick={() => void decideApproval('approve')} disabled={!activeApproval || server.mode !== 'live' || server.status !== 'connected' || Boolean(activeApprovalDecision) || !activeApprovalReview.ready} className="rounded border border-wg-honey/35 bg-wg-honey/10 px-3 py-1.5 text-xs font-medium text-wg-honey transition-colors hover:bg-wg-honey/15 disabled:cursor-not-allowed disabled:opacity-50">{activeApprovalDecision === 'approve' ? 'Approving…' : 'Approve once'}</button>
                </div>
              </div>
            </div>
            {activeApprovalDecision && <div className="rounded border border-wg-border-subtle bg-wg-bg-app px-3 py-2 text-xs text-wg-text-muted" role="status">Submitting decision to the Control Plane…</div>}
            {activeApproval && !activeApprovalReview.ready && (
              <div className="rounded border border-wg-honey/30 bg-wg-honey/10 px-3 py-2 text-xs leading-relaxed text-wg-honey" role="status">
                {activeApprovalReview.reason}
              </div>
            )}
            <div className="rounded border border-wg-border-subtle bg-wg-bg-app p-3 text-xs leading-relaxed text-wg-text-muted">
              Approval decisions are sent through the SDK to the Control Plane. The server remains the permission authority.
            </div>
          </div>
        )}

        {activeTab === 'developer.boundary' && developerMode && (
          <div className="space-y-3 text-sm text-wg-text-muted">
            {runPermissionBoundaryLoading && <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3 text-xs" role="status">Loading permission boundary...</div>}
            {activeBoundary ? (
              <>
                <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
                  <div className="mb-2 text-sm font-medium text-wg-text-primary">Allowed tools</div>
                  <ul className="list-inside list-disc space-y-1 text-xs">
                    {activeBoundary.allowedTools.length > 0 ? activeBoundary.allowedTools.map((tool) => <li key={tool} className="font-mono">{tool}</li>) : <li>No allowed tools reported.</li>}
                  </ul>
                </div>
                <div className="rounded border border-wg-honey/30 bg-wg-bg-surface p-3">
                  <div className="mb-2 text-sm font-medium text-wg-honey">Ask before running</div>
                  <ul className="list-inside list-disc space-y-1 text-xs">
                    {activeBoundary.askTools.length > 0 ? activeBoundary.askTools.map((tool) => <li key={tool} className="font-mono">{tool}</li>) : <li>No ask tools reported.</li>}
                  </ul>
                </div>
                <div className="rounded border border-wg-danger/30 bg-wg-bg-surface p-3">
                  <div className="mb-2 text-sm font-medium text-wg-danger">Denied tools</div>
                  <ul className="list-inside list-disc space-y-1 text-xs">
                    {activeBoundary.deniedTools.length > 0 ? activeBoundary.deniedTools.map((tool) => <li key={tool} className="font-mono">{tool}</li>) : <li>No denied tools reported.</li>}
                  </ul>
                </div>
              </>
            ) : (
              <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-4 text-xs leading-relaxed text-wg-text-muted">No RunPermissionBoundary public view is loaded for this task yet. Select a live run with evidence or open Raw after the Control Plane reports boundary data.</div>
            )}
            {activeBoundary && (
              <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
                <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-wg-text-muted">RunPermissionBoundary</div>
                <div className="font-mono text-xs text-wg-text-primary">{activeBoundary.boundaryId}</div>
                <div className="mt-2 grid grid-cols-3 gap-2 font-mono text-[11px]">
                  <span className="text-wg-text-muted">{activeBoundary.allowedTools.length} allow</span>
                  <span className="text-wg-honey">{activeBoundary.askTools.length} ask</span>
                  <span className="text-wg-danger">{activeBoundary.deniedTools.length} deny</span>
                </div>
              </div>
            )}
            {runPermissionBoundaryError && <div className="rounded border border-wg-honey/30 bg-wg-honey/10 p-3 text-xs text-wg-honey">{runPermissionBoundaryError}</div>}
            {runTraceError && <div className="rounded border border-wg-honey/30 bg-wg-honey/10 p-3 text-xs text-wg-honey">Trace unavailable: {runTraceError}</div>}
            {runAuditError && <div className="rounded border border-wg-honey/30 bg-wg-honey/10 p-3 text-xs text-wg-honey">Audit unavailable: {runAuditError}</div>}
          </div>
        )}

        {activeTab === 'developer.providerSurface' && developerMode && (
          <div className="space-y-3 text-sm text-wg-text-muted">
            {providerSurface && (
              <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
                <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-wg-text-muted">RunProviderSurface</div>
                <div className="font-mono text-xs text-wg-text-primary">{providerSurface.id}</div>
                <div className="mt-2 grid grid-cols-4 gap-2 font-mono text-[11px] text-wg-text-secondary">
                  <span>{providerSurface.tools.length} tools</span>
                  <span>{providerSurface.contexts.length} contexts</span>
                  <span>{providerSurface.callbacks.length} callbacks</span>
                  <span>{providerSurface.confirmations.length} bridges</span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-wg-text-muted">
                  Tool Proxy, Context Packager, Callback Outbox, and ConfirmationBridge execute from this run-scoped snapshot, not from ProviderAvailability.
                </p>
              </div>
            )}
            {providerSurfaceError && <div className="rounded border border-wg-honey/30 bg-wg-honey/10 p-3 text-xs text-wg-honey">{providerSurfaceError}</div>}
            {providerSurfaceExplainError && <div className="rounded border border-wg-honey/30 bg-wg-honey/10 p-3 text-xs text-wg-honey">{providerSurfaceExplainError}</div>}
            <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
              <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-wg-text-muted">ProviderAvailability</div>
              <p className="text-xs leading-relaxed text-wg-text-muted">
                {server.mode === 'fixture' ? `${demoProviderAvailability.length} fixture candidate scope` : 'Candidate provider scopes are resolver inputs only.'} Availability never grants runtime tool permission by itself.
              </p>
            </div>
          </div>
        )}

        {activeTab === 'developer.activityLog' && developerMode && (
          <div className="space-y-2 text-sm text-wg-text-muted">
            {activityLoading && <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3 text-xs" role="status">Loading activity records...</div>}
            {activityError && <div className="rounded border border-wg-honey/30 bg-wg-honey/10 p-3 text-xs text-wg-honey">{activityError}</div>}
            {activityStart > 0 && (
              <button type="button" onClick={() => setActivityLimit((current) => current + 100)} className="w-full rounded border border-wg-border-subtle bg-wg-bg-surface px-3 py-2 text-xs font-medium text-wg-text-secondary transition-colors hover:text-wg-text-primary">
                Show 100 earlier events · {activityStart} hidden
              </button>
            )}
            {visibleActivityEvents.map((event, index) => (
              <div data-developer-activity-row key={`${event.kind}-${event.kind === 'run_event' ? event.sequence : activityStart + index}`} className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3" style={{ contentVisibility: 'auto', containIntrinsicSize: '64px' }}>
                <div className="text-sm text-wg-text-primary">{summarizeRunEvent(event)}</div>
                <div className="mt-1 font-mono text-[10px] text-wg-text-faint">{event.kind === 'run_event' ? `#${event.sequence} ${event.type}` : 'unknown event'}</div>
              </div>
            ))}
            {!activityLoading && !activityError && visibleActivityEvents.length === 0 && <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-4">No activity timeline events yet. Start or select a live run to see the task timeline.</div>}
          </div>
        )}

        {activeTab === 'developer.auditBundle' && developerMode && (
          <div className="space-y-3">
            {developerDataLoading && <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3 text-xs text-wg-text-muted" role="status">Loading audit records...</div>}
            <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3 text-xs text-wg-text-muted">
              <div className="mb-2 text-sm font-medium text-wg-text-primary">Developer audit</div>
              <div className="mb-2 grid grid-cols-2 gap-2 font-mono text-[11px] text-wg-text-secondary">
                <span>{evidenceSummary?.events ?? 0} events</span>
                <span>{evidenceSummary?.confirmations ?? 0} confirmations</span>
                <span>{evidenceSummary?.runPermissionBoundary ?? 0} scope</span>
                <span>{evidenceSummary?.audit ?? 0} audit</span>
              </div>
              <button type="button" onClick={() => void exportEvidence()} disabled={!canExportAuditBundle} className="flex w-full items-center justify-center gap-1 rounded border border-wg-border-subtle px-2 py-1.5 text-xs font-medium text-wg-text-secondary transition-colors hover:bg-wg-bg-elevated hover:text-wg-text-primary disabled:cursor-not-allowed disabled:opacity-50">
                <Download size={13} /> Export audit bundle
              </button>
              {evidenceError && <div className="mt-2 rounded border border-wg-honey/30 bg-wg-honey/10 p-2 text-xs text-wg-honey">{evidenceError}</div>}
            </div>
          </div>
        )}

        {activeTab === 'developer.raw' && developerMode && (
          <div className="space-y-3">
            {developerDataLoading && <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3 text-xs text-wg-text-muted" role="status">Loading raw developer records...</div>}
            {rawPreview?.truncated && (
              <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3 text-xs leading-relaxed text-wg-text-muted">
                Screen preview is bounded for responsiveness. Export the audit bundle for the complete available payload.
              </div>
            )}
            <pre aria-label="Bounded raw developer preview" className="max-h-[68vh] overflow-auto rounded border border-wg-border-subtle bg-wg-bg-app p-3 font-mono text-[10px] leading-relaxed text-wg-text-secondary custom-scrollbar">{rawPreview?.text ?? 'No raw developer records loaded.'}</pre>
          </div>
        )}
      </div>
    </div>
  );
}
