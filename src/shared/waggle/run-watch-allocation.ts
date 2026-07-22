export interface BackgroundRunWatchTarget {
  runId: string;
  sessionId: string;
  pollingOnly?: boolean;
}

export interface BackgroundRunWatchCandidate extends BackgroundRunWatchTarget {
  status: string;
  backgroundSource?: 'visited' | 'snapshot';
}

export const backgroundSseWatcherBudget = 2;

export const allocateBackgroundRunWatchTargets = (
  candidates: readonly BackgroundRunWatchCandidate[],
  selected: { sessionId?: string; runId?: string },
  sseBudget = backgroundSseWatcherBudget,
): BackgroundRunWatchTarget[] => {
  const unique = new Map<string, BackgroundRunWatchCandidate>();
  for (const candidate of candidates) {
    if (candidate.sessionId === selected.sessionId || candidate.runId === selected.runId) continue;
    if (candidate.status !== 'running' && candidate.status !== 'waiting_approval') continue;
    if (!unique.has(candidate.runId)) unique.set(candidate.runId, candidate);
  }
  const ranked = [...unique.values()].sort((left, right) => {
    const priority = (candidate: BackgroundRunWatchCandidate) => (
      candidate.backgroundSource === 'snapshot' ? 3
        : candidate.status === 'waiting_approval' ? 0
          : candidate.backgroundSource === 'visited' ? 1
            : 2
    );
    return priority(left) - priority(right) || left.runId.localeCompare(right.runId);
  });
  let remainingSse = Math.max(0, sseBudget);
  return ranked.map((candidate) => {
    const pollingOnly = candidate.backgroundSource === 'snapshot' || remainingSse <= 0;
    if (!pollingOnly) remainingSse -= 1;
    return { runId: candidate.runId, sessionId: candidate.sessionId, pollingOnly };
  });
};
