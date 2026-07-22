type ComposerSendSurface = 'new-task' | 'follow-up';

export type RunErrorNotice = {
  title: string;
  reason: string;
  userImpact?: string;
  action: string;
  rawError?: string;
  recoveryAction?: 'choose_model' | 'new_session';
};

const errorMessage = (error: unknown) => {
  const message = error instanceof Error ? error.message.trim() : '';
  return message || 'The Control Plane returned an unexpected error.';
};

const httpStatusFromMessage = (message: string) => {
  const match = message.match(/\b([45]\d{2})\b/);
  return match?.[1];
};

const userImpactForSurface = (surface: ComposerSendSurface) => (
  surface === 'follow-up' ? 'Message was not sent.' : 'Task was not started.'
);

const isArchivedSessionMessage = (message: string) => {
  const normalized = message.toLowerCase();
  return normalized.includes('session') && (normalized.includes('closed') || normalized.includes('archive') || normalized.includes('unavailable'));
};

const isAgentPackageVersionMismatch = (message: string) => message.toLowerCase().includes('agent_package_version_mismatch');

const titleForMessage = (message: string) => {
  if (isAgentPackageVersionMismatch(message)) return 'Agent package changed';
  if (isArchivedSessionMessage(message)) return 'Session is archived';

  const status = httpStatusFromMessage(message);

  if (status === '500') return 'Control Plane request failed: 500 Internal Server Error';
  if (status) return `Control Plane request failed: HTTP ${status}`;
  return 'Control Plane request failed';
};

const composerFailureReasonForMessage = (message: string) => {
  const normalized = message.toLowerCase();
  const status = httpStatusFromMessage(message);

  if (isAgentPackageVersionMismatch(message)) {
    return 'This Session is pinned to an older Agent package version and cannot be changed in place.';
  }

  if (isArchivedSessionMessage(message)) {
    return 'This session is archived and cannot accept new messages.';
  }

  if (status === '500') {
    return 'Run setup failed on the Control Plane.';
  }

  if (status === '401' || status === '403') {
    return 'The Control Plane rejected the current connection.';
  }

  if (status === '404') {
    return 'The run endpoint was not found.';
  }

  if (status === '429') {
    return 'New work is being rate limited.';
  }

  if (status === '400' || status === '422') {
    return 'The run request was not accepted.';
  }

  if (normalized.includes('failed to fetch') || normalized.includes('network') || normalized.includes('timeout')) {
    return 'Waggle Desktop could not reach the Control Plane.';
  }

  return 'Waggle Desktop could not create the run.';
};

const liveRunFailureReasonForMessage = (message: string) => {
  const normalized = message.toLowerCase();
  const status = httpStatusFromMessage(message);

  if (status === '500') {
    return 'Run updates failed on the Control Plane.';
  }

  if (status === '401' || status === '403') {
    return 'The Control Plane rejected the update request.';
  }

  if (status === '404') {
    return 'The run or update endpoint was not found.';
  }

  if (normalized.includes('failed to fetch') || normalized.includes('network') || normalized.includes('timeout')) {
    return 'Waggle Desktop lost the run update stream.';
  }

  return 'Waggle Desktop could not load live updates for this run.';
};

export const describeComposerSendError = (error: unknown, surface: ComposerSendSurface): RunErrorNotice => {
  const detail = errorMessage(error);
  const packageVersionMismatch = isAgentPackageVersionMismatch(detail);
  return {
    title: titleForMessage(detail),
    reason: composerFailureReasonForMessage(detail),
    userImpact: userImpactForSurface(surface),
    action: packageVersionMismatch
      ? 'Start the task in a new Session with the current Agent package. The rejected message remains in your draft.'
      : isArchivedSessionMessage(detail) ? 'Choose an active session or create a new session.' : 'Open Diagnostics or check Control Plane logs.',
    rawError: detail,
    ...(packageVersionMismatch ? { recoveryAction: 'new_session' as const } : {}),
  };
};

export const describeLiveRunError = (error: unknown): RunErrorNotice => {
  const detail = errorMessage(error);
  return {
    title: titleForMessage(detail),
    reason: liveRunFailureReasonForMessage(detail),
    userImpact: 'Live task updates are unavailable.',
    action: 'Open Diagnostics or check Control Plane logs.',
    rawError: detail,
  };
};
