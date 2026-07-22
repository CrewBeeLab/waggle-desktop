import type { ModelRuntimeFailureCategory } from '@crewbeelab/waggle-sdk/contracts';
import type { TimelineSegment } from '@/features/runs/timeline-segments';

export interface PublicRunFailure {
  code?: string;
  category?: ModelRuntimeFailureCategory | string;
  retryable?: boolean;
  upstreamStatus?: number;
  providerCode?: string;
}

export interface RunFailureRecovery {
  title: string;
  guidance: string;
  canRetry: boolean;
  canRevise: boolean;
  showModelSettings: boolean;
  showDiagnostics: boolean;
}

export const describeRunFailureRecovery = (failure: PublicRunFailure): RunFailureRecovery => {
  const canRetry = failure.retryable === true;
  switch (failure.category) {
    case 'authentication':
      return {
        title: 'Model authentication needs attention',
        guidance: 'Update the credential reference or provider account before trying this task again.',
        canRetry,
        canRevise: false,
        showModelSettings: true,
        showDiagnostics: true,
      };
    case 'quota':
      return {
        title: 'Model quota unavailable',
        guidance: 'Check the provider balance, plan, or resource package before trying this task again.',
        canRetry,
        canRevise: false,
        showModelSettings: true,
        showDiagnostics: true,
      };
    case 'rate_limit':
      return {
        title: 'Model provider rate limit reached',
        guidance: canRetry ? 'Wait briefly, then retry this task.' : 'Wait before trying again or check the provider account limits.',
        canRetry,
        canRevise: false,
        showModelSettings: false,
        showDiagnostics: true,
      };
    case 'connection':
      return {
        title: 'Model connection interrupted',
        guidance: canRetry ? 'The provider connection failed temporarily. Retry when the network is stable.' : 'Check the model endpoint and network path before trying again.',
        canRetry,
        canRevise: false,
        showModelSettings: !canRetry,
        showDiagnostics: true,
      };
    case 'timeout':
      return {
        title: 'Model response timed out',
        guidance: canRetry ? 'The provider did not respond in time. You can retry this task.' : 'Check provider availability and Diagnostics before trying again.',
        canRetry,
        canRevise: false,
        showModelSettings: false,
        showDiagnostics: true,
      };
    case 'output_limit':
      return {
        title: 'Response limit reached',
        guidance: 'The model stopped before completing this task, so Waggle did not accept the partial response as finished work. Shorten or split the request, then send it again.',
        canRetry: false,
        canRevise: true,
        showModelSettings: false,
        showDiagnostics: true,
      };
    case 'invalid_response':
      return {
        title: 'Model returned an invalid response',
        guidance: 'Review Diagnostics and the selected model adapter before trying again.',
        canRetry,
        canRevise: false,
        showModelSettings: false,
        showDiagnostics: true,
      };
    case 'adapter':
      return {
        title: 'Model adapter failed',
        guidance: 'Review Diagnostics and the selected model adapter before trying again.',
        canRetry,
        canRevise: false,
        showModelSettings: false,
        showDiagnostics: true,
      };
    default:
      return {
        title: 'Task failed',
        guidance: canRetry ? 'The Control Plane marked this failure as retryable.' : 'Open Diagnostics for the public failure details before trying again.',
        canRetry,
        canRevise: false,
        showModelSettings: false,
        showDiagnostics: true,
      };
  }
};

export const formatRunFailureTechnicalDetails = (failure: PublicRunFailure) => [
  failure.code ? `Code ${failure.code}` : undefined,
  failure.category ? `Category ${failure.category}` : undefined,
  typeof failure.upstreamStatus === 'number' ? `HTTP ${failure.upstreamStatus}` : undefined,
  failure.providerCode ? `Provider code ${failure.providerCode}` : undefined,
  typeof failure.retryable === 'boolean' ? `Retryable ${failure.retryable ? 'yes' : 'no'}` : undefined,
].filter((value): value is string => Boolean(value));

export const retryTaskForFailure = (segments: readonly TimelineSegment[], runId: string) => {
  const segment = [...segments].reverse().find((item) => item.type === 'user_message' && item.runId === runId);
  if (segment?.type !== 'user_message') return undefined;
  return segment.text.trim() || undefined;
};
