import type { RunErrorNotice } from '@/features/runs/run-error-view-model';

type ComposerSendSurface = 'new-task' | 'follow-up';

const record = (value: unknown): Record<string, unknown> | undefined => (
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined
);

const recoveryReason = (error: unknown) => {
  const apiError = record(error);
  if (apiError?.status !== 409 || apiError.code !== 'run_model_policy_denied') return undefined;
  const response = record(apiError.responseBody);
  const details = record(response?.details);
  const reason = typeof details?.reason === 'string' ? details.reason : undefined;
  if (reason === 'model_connection_not_found') return 'The selected model connection is no longer available.';
  if (reason === 'model_connection_disabled') return 'The selected model connection was disabled on this Control Plane.';
  if (reason === 'model_connection_scope_denied') return 'The selected model connection is no longer available for this Project or account.';
  if (reason === 'model_not_available_on_connection') return 'The selected model is no longer offered by this connection.';
  return undefined;
};

export function describeModelSelectionSetupRecovery(
  error: unknown,
  surface: ComposerSendSurface,
): RunErrorNotice | undefined {
  const reason = recoveryReason(error);
  if (!reason) return undefined;
  return {
    title: 'Model connection changed',
    reason,
    userImpact: surface === 'follow-up' ? 'Message was not sent.' : 'Task was not started.',
    action: 'Choose an active model connection, then send again.',
    recoveryAction: 'choose_model',
  };
}
