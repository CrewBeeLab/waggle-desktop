import type { RuntimeSession } from '@/shared/waggle/runtime-store';

export type SessionTimeGroup = 'today' | 'yesterday' | 'previous_7_days' | 'older';
export type SessionAttentionKind = 'approval' | 'completed' | 'failed' | 'stopped' | 'timed_out';

export const sessionTimeGroup = (updatedAt: string, now = Date.now()): SessionTimeGroup => {
  const updated = new Date(updatedAt);
  if (Number.isNaN(updated.getTime())) return 'older';

  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const previousWeek = new Date(today);
  previousWeek.setDate(previousWeek.getDate() - 7);

  if (updated >= today) return 'today';
  if (updated >= yesterday) return 'yesterday';
  if (updated >= previousWeek) return 'previous_7_days';
  return 'older';
};

export const sessionTimeGroupLabel = (group: SessionTimeGroup) => ({
  today: 'Today',
  yesterday: 'Yesterday',
  previous_7_days: 'Previous 7 days',
  older: 'Older',
})[group];

export const sessionStatusLabel = (session: Pick<RuntimeSession, 'status' | 'pendingActions'>) => {
  const normalized = session.status.toLowerCase();
  if (session.pendingActions > 0 || normalized.includes('wait') || normalized.includes('confirm')) return `${session.pendingActions || 1} action required`;
  if (normalized.includes('run')) return 'Working';
  if (normalized.includes('expire') || normalized.includes('timeout')) return 'Timed out';
  if (normalized.includes('fail')) return 'Failed';
  if (normalized.includes('cancel')) return 'Stopped';
  if (normalized.includes('done') || normalized.includes('succeed') || normalized.includes('complete')) return 'Done';
  return 'Ready';
};

export const sessionStatusDetail = (session: Pick<RuntimeSession, 'status' | 'pendingActions'>) => {
  const normalized = session.status.toLowerCase();
  if (session.pendingActions > 0 || normalized.includes('wait') || normalized.includes('confirm')) return 'Review the requested action before the agent continues.';
  if (normalized.includes('run')) return 'The agent is working.';
  if (normalized.includes('expire') || normalized.includes('timeout')) return 'The last task timed out before it could finish.';
  if (normalized.includes('fail')) return 'The last task failed.';
  if (normalized.includes('cancel')) return 'The last task stopped.';
  if (normalized.includes('done') || normalized.includes('succeed') || normalized.includes('complete')) return 'Response complete.';
  return 'Ready for a new task.';
};

export const sessionStatusDotClass = (session: Pick<RuntimeSession, 'status' | 'pendingActions'>) => {
  if (session.pendingActions > 0 || session.status === 'waiting_approval') return 'bg-wg-honey';
  if (session.status === 'failed' || session.status === 'expired') return 'bg-wg-danger';
  if (session.status === 'running') return 'bg-wg-success animate-pulse';
  return 'bg-wg-text-faint';
};

export const sessionNeedsAttention = (
  session: Pick<RuntimeSession, 'status' | 'pendingActions'>,
  attentionKind?: SessionAttentionKind,
) => session.pendingActions > 0 || session.status === 'waiting_approval' || Boolean(attentionKind);

export const sessionAttentionLabel = (
  session: Pick<RuntimeSession, 'status' | 'pendingActions'>,
  attentionKind?: SessionAttentionKind,
) => {
  if (session.pendingActions > 0 || session.status === 'waiting_approval' || attentionKind === 'approval') return 'Review';
  return attentionKind ? 'New result' : undefined;
};

export const sessionAttentionDetail = (attentionKind?: SessionAttentionKind) => ({
  approval: 'Action required',
  completed: 'New completed result',
  failed: 'New failed result',
  stopped: 'New stopped result',
  timed_out: 'New timed out result',
} as const)[attentionKind ?? 'approval'];
