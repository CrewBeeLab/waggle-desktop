import type { RuntimeSession } from '@/shared/waggle/runtime-store';

export type SessionTimeGroup = 'today' | 'yesterday' | 'previous_7_days' | 'older';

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
  if (normalized.includes('fail')) return 'Failed';
  if (normalized.includes('cancel')) return 'Stopped';
  if (normalized.includes('done') || normalized.includes('succeed') || normalized.includes('complete')) return 'Done';
  return 'Ready';
};

export const sessionStatusDotClass = (session: Pick<RuntimeSession, 'status' | 'pendingActions'>) => {
  if (session.pendingActions > 0 || session.status === 'waiting_approval') return 'bg-wg-honey';
  if (session.status === 'failed') return 'bg-wg-danger';
  if (session.status === 'running') return 'bg-wg-success animate-pulse';
  return 'bg-wg-text-faint';
};
