import type { RuntimeChange, RuntimePendingAction } from '@/shared/waggle/runtime-models';

export type ConfirmationReviewStatus = 'ready' | 'loading' | 'missing' | 'failed';

export interface ConfirmationReviewResult {
  ready: boolean;
  status: ConfirmationReviewStatus;
  reason?: string;
  matchingChanges: RuntimeChange[];
}

type ConfirmationReviewRequest = Pick<RuntimePendingAction, 'id' | 'runId' | 'target' | 'diffId' | 'requiredReview'>;

export function evaluateConfirmationReview(
  request: ConfirmationReviewRequest,
  changes: readonly RuntimeChange[],
  reviewedFilePaths: ReadonlySet<string> = new Set<string>(),
): ConfirmationReviewResult {
  const requiredReview = request.requiredReview ?? 'none';
  const target = request.target && request.target !== 'pending-change' ? request.target : undefined;

  if (requiredReview === 'none') return { ready: true, status: 'ready', matchingChanges: [] };

  if (requiredReview === 'command') {
    return target
      ? { ready: true, status: 'ready', matchingChanges: [] }
      : { ready: false, status: 'missing', reason: 'The command preview is not ready yet.', matchingChanges: [] };
  }

  if (requiredReview === 'file') {
    const matchingChanges = target ? changes.filter((change) => change.path === target) : [];
    return target && matchingChanges.length > 0 && reviewedFilePaths.has(target)
      ? { ready: true, status: 'ready', matchingChanges }
      : { ready: false, status: 'missing', reason: 'Review the affected file before approving.', matchingChanges };
  }

  const diffChanges = changes.filter((change) => change.path !== 'pending-change' && (request.diffId
    ? change.diffId === request.diffId
    : target
      ? change.path === target
      : change.runId === request.runId && Boolean(change.diffId)));
  const matchingChanges = target ? diffChanges.filter((change) => change.path === target) : diffChanges;

  if (matchingChanges.length === 0) {
    return { ready: false, status: 'missing', reason: 'The governed diff is not ready yet.', matchingChanges };
  }
  if (matchingChanges.some((change) => change.diffStatus === 'loading')) {
    return { ready: false, status: 'loading', reason: 'Loading the governed diff before approval…', matchingChanges };
  }
  if (matchingChanges.some((change) => change.diffStatus === 'error' || change.diffStatus === 'unavailable')) {
    return { ready: false, status: 'failed', reason: 'The governed diff could not be reviewed. Open Changes and retry it.', matchingChanges };
  }
  if (matchingChanges.every((change) => change.diffStatus === 'ready' && Boolean(change.diff))) {
    return { ready: true, status: 'ready', matchingChanges };
  }
  return { ready: false, status: 'missing', reason: 'Review the governed diff before approving.', matchingChanges };
}
