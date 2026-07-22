import { useEffect, useRef, useState } from 'react';
import type { GovernedEvidenceDetail, GovernedRunEvidenceResponse } from '@crewbeelab/waggle-sdk/contracts';
import { CheckCircle2, CircleAlert, FileOutput, GitPullRequest, LoaderCircle } from 'lucide-react';
import { useUIStore } from '@/app/state/ui-store';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

interface GovernedEvidencePanelProps {
  runId: string;
  actorRef?: string;
}

interface EvidenceViewState {
  status: 'loading' | 'ready' | 'error';
  page?: GovernedRunEvidenceResponse;
  details: GovernedEvidenceDetail[];
  nextCursor?: string;
  message?: string;
}

const titleCase = (value: string) => value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
const countLabel = (count: number, singular: string, plural = `${singular}s`) => `${count} ${count === 1 ? singular : plural}`;

const detailLabel = (detail: GovernedEvidenceDetail) => {
  if (detail.kind === 'stage') return `${titleCase(detail.stage)} · ${titleCase(detail.status)}`;
  if (detail.kind === 'verification') return `${titleCase(detail.category)} · ${titleCase(detail.status)}${detail.count === 1 ? '' : ` · ${detail.count}`}`;
  if (detail.kind === 'decision') return `${titleCase(detail.category)} · ${titleCase(detail.outcome)}${detail.count === 1 ? '' : ` · ${detail.count}`}`;
  if (detail.kind === 'artifact') return `${titleCase(detail.artifactKind)} output · ${titleCase(detail.status)}`;
  return 'Governed changes available';
};

const evidenceErrorMessage = (error: unknown) => error instanceof Error ? error.message : 'Governed Evidence could not be loaded.';

export default function GovernedEvidencePanel({ runId, actorRef }: GovernedEvidencePanelProps) {
  const client = useWaggleRuntimeStore((state) => state.client);
  const server = useWaggleRuntimeStore((state) => state.server);
  const setActiveSidebarTab = useUIStore((state) => state.setActiveSidebarTab);
  const [state, setState] = useState<EvidenceViewState>({ status: 'loading', details: [] });
  const [loadingMore, setLoadingMore] = useState(false);
  const loadingMoreRef = useRef(false);

  const load = async (cursor?: string) => {
    if (cursor && loadingMoreRef.current) return;
    if (cursor) {
      loadingMoreRef.current = true;
      setLoadingMore(true);
    }
    try {
      const page = await client.sdk.runs.governedEvidence(runId, { actorRef, limit: 20, ...(cursor ? { cursor } : {}) });
      setState((current) => ({
        status: 'ready',
        page,
        details: cursor ? [...current.details, ...page.details] : [...page.details],
        nextCursor: page.nextCursor,
      }));
    } catch (error) {
      setState({ status: 'error', details: [], message: evidenceErrorMessage(error) });
    } finally {
      if (cursor) {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      }
    }
  };

  useEffect(() => {
    if (server.mode !== 'live' || server.status !== 'connected') {
      setState({ status: 'error', details: [], message: 'Governed Evidence is unavailable while the Control Plane is disconnected.' });
      return;
    }
    setState({ status: 'loading', details: [] });
    void load();
  }, [actorRef, client, runId, server.mode, server.status]);

  if (state.status === 'loading') {
    return <div role="status" className="flex items-center gap-2 rounded border border-wg-border-subtle bg-wg-bg-surface p-3 text-xs text-wg-text-muted"><LoaderCircle size={13} className="animate-spin" /> Loading governed evidence...</div>;
  }

  if (state.status === 'error' || !state.page) {
    return (
      <div role="alert" className="rounded border border-wg-danger/30 bg-wg-danger/5 p-3 text-xs leading-relaxed text-wg-text-secondary">
        <div className="flex items-center gap-2 font-medium text-wg-danger"><CircleAlert size={14} /> Governed Evidence unavailable</div>
        <p className="mt-1 break-words">{state.message}</p>
        <p className="mt-2 text-wg-text-muted">Hide this view and review it again after access or connectivity is restored.</p>
      </div>
    );
  }

  const { summary } = state.page;
  return (
    <div className="space-y-3 text-sm" data-governed-evidence>
      <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
        <p className="text-xs leading-relaxed text-wg-text-muted">Redacted by the Control Plane. Technical traces and tool payloads stay in Developer Mode.</p>
        <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
          <div className="rounded border border-wg-border-subtle bg-wg-bg-app p-2"><div className="text-[10px] uppercase tracking-wider text-wg-text-faint">Outcome</div><div className="mt-1 font-medium text-wg-text-primary">{titleCase(summary.outcome)}</div></div>
          <div className="rounded border border-wg-border-subtle bg-wg-bg-app p-2"><div className="text-[10px] uppercase tracking-wider text-wg-text-faint">Validation</div><div className="mt-1 font-medium text-wg-text-primary">{titleCase(summary.validation)}</div></div>
        </div>
        <div className="mt-2 text-[11px] text-wg-text-muted">{state.page.availability === 'complete' ? 'Complete evidence' : 'Partial evidence'} · {state.page.detailCount} governed records</div>
      </div>

      {(summary.artifactCount > 0 || summary.changeCount > 0) && (
        <div className="grid grid-cols-2 gap-2">
          {summary.artifactCount > 0 && <button type="button" onClick={() => setActiveSidebarTab('artifacts')} className="flex min-h-10 items-center gap-2 rounded border border-wg-border-subtle bg-wg-bg-surface px-3 py-2 text-left text-xs text-wg-text-secondary transition-colors hover:border-wg-border-default hover:text-wg-text-primary"><FileOutput size={14} className="text-wg-honey" /><span><strong className="block text-wg-text-primary">{countLabel(summary.artifactCount, 'output')}</strong>Open governed outputs</span></button>}
          {summary.changeCount > 0 && <button type="button" onClick={() => setActiveSidebarTab('changes')} className="flex min-h-10 items-center gap-2 rounded border border-wg-border-subtle bg-wg-bg-surface px-3 py-2 text-left text-xs text-wg-text-secondary transition-colors hover:border-wg-border-default hover:text-wg-text-primary"><GitPullRequest size={14} className="text-wg-honey" /><span><strong className="block text-wg-text-primary">{countLabel(summary.changeCount, 'change')}</strong>Open governed changes</span></button>}
        </div>
      )}

      <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3 text-xs text-wg-text-muted">
        <div className="font-medium text-wg-text-primary">Governance summary</div>
        <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1">
          <span>{countLabel(summary.approvalCounts.required, 'approval')} required</span><span>{countLabel(summary.approvalCounts.denied, 'approval')} denied</span>
          <span>{countLabel(summary.policyCounts.allowed, 'policy allowance')}</span><span>{countLabel(summary.policyCounts.denied, 'policy denial')}</span>
        </div>
      </div>

      <ol aria-label="Governed evidence details" className="space-y-2">
        {state.details.map((detail, index) => (
          <li key={`${detail.kind}:${detail.occurredAt}:${index}`} className="flex items-start gap-2 rounded border border-wg-border-subtle bg-wg-bg-surface p-3 text-xs">
            <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-wg-honey" />
            <div className="min-w-0 flex-1"><div className="font-medium text-wg-text-primary">{detailLabel(detail)}</div><time dateTime={detail.occurredAt} className="mt-0.5 block text-[10px] text-wg-text-faint">{new Date(detail.occurredAt).toLocaleString()}</time></div>
          </li>
        ))}
      </ol>
      {state.nextCursor && <button type="button" disabled={loadingMore} aria-busy={loadingMore} onClick={() => void load(state.nextCursor)} className="min-h-9 w-full rounded border border-wg-border-subtle bg-wg-bg-surface px-3 py-2 text-xs font-medium text-wg-text-secondary transition-colors hover:text-wg-text-primary disabled:cursor-wait disabled:opacity-60">{loadingMore ? 'Loading more evidence...' : 'Load more evidence'}</button>}
    </div>
  );
}
