import type { RuntimeSession } from '@/shared/waggle/runtime-store';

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
