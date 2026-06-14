type ComposerSendSurface = 'new-task' | 'follow-up';

export type RunErrorNotice = {
  title: string;
  reason: string;
  userImpact?: string;
  action: string;
  rawError?: string;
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

const titleForMessage = (message: string) => {
  const status = httpStatusFromMessage(message);

  if (status === '500') return 'Control Plane request failed: 500 Internal Server Error';
  if (status) return `Control Plane request failed: HTTP ${status}`;
  return 'Control Plane request failed';
};

const composerFailureReasonForMessage = (message: string) => {
  const normalized = message.toLowerCase();
  const status = httpStatusFromMessage(message);

  if (status === '500') {
    return 'The Control Plane returned an internal server error while creating or starting the agent run. Your request reached the server, but the server could not finish run setup. Common causes are a failing agent runtime, unavailable model or provider configuration, or a server-side dependency failure.';
  }

  if (status === '401' || status === '403') {
    return 'The Control Plane rejected the request because the current connection is not authorized. Reconnect with a valid Control Plane token, then try again.';
  }

  if (status === '404') {
    return 'The Control Plane endpoint needed to start this run was not found. Verify the server URL and Control Plane version in Diagnostics.';
  }

  if (status === '429') {
    return 'The Control Plane or model provider is rate limiting new work. Wait a moment, then send the message again.';
  }

  if (status === '400' || status === '422') {
    return 'The Control Plane could not accept the run request. Check the selected project, session, agent, and model, then try again.';
  }

  if (normalized.includes('failed to fetch') || normalized.includes('network') || normalized.includes('timeout')) {
    return 'Waggle Desktop could not reach the Control Plane reliably. Check that the server is running and the URL is correct.';
  }

  return 'Waggle Desktop could not create the agent run from this composer request.';
};

const liveRunFailureReasonForMessage = (message: string) => {
  const normalized = message.toLowerCase();
  const status = httpStatusFromMessage(message);

  if (status === '500') {
    return 'The Control Plane returned an internal server error while streaming this run. The run may have failed on the server, or the server-side event stream may be unhealthy.';
  }

  if (status === '401' || status === '403') {
    return 'The Control Plane rejected the live update request because the current connection is not authorized.';
  }

  if (status === '404') {
    return 'The Control Plane could not find this run or its live update endpoint. The run may no longer exist, or the desktop app may be connected to the wrong server.';
  }

  if (normalized.includes('failed to fetch') || normalized.includes('network') || normalized.includes('timeout')) {
    return 'Waggle Desktop could not keep a reliable connection to the Control Plane event stream.';
  }

  return 'Waggle Desktop could not load live updates for this run.';
};

export const describeComposerSendError = (error: unknown, surface: ComposerSendSurface): RunErrorNotice => {
  const detail = errorMessage(error);
  return {
    title: titleForMessage(detail),
    reason: composerFailureReasonForMessage(detail),
    userImpact: userImpactForSurface(surface),
    action: 'Open Diagnostics and check the Control Plane logs for the exact server exception, then retry after the server-side issue is fixed.',
    rawError: detail,
  };
};

export const describeLiveRunError = (error: unknown): RunErrorNotice => {
  const detail = errorMessage(error);
  return {
    title: titleForMessage(detail),
    reason: liveRunFailureReasonForMessage(detail),
    userImpact: 'Live task updates are unavailable.',
    action: 'Open Diagnostics and inspect Control Plane logs for this run. You can retry after the server or event stream recovers.',
    rawError: detail,
  };
};
