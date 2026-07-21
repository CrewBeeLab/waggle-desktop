import type {
  RuntimeEventPreference,
  RuntimeRunEventTransportStatus,
} from '@/shared/waggle/runtime-models';

export const selectRunTransport = (
  runTransports: Record<string, RuntimeRunEventTransportStatus>,
  selectedRunId?: string,
) => {
  if (selectedRunId && runTransports[selectedRunId]) return runTransports[selectedRunId];
  const rank: Record<RuntimeRunEventTransportStatus['mode'], number> = {
    reconnecting: 0,
    polling: 1,
    connecting: 2,
    sse: 3,
  };
  return Object.values(runTransports).sort((left, right) => (
    rank[left.mode] - rank[right.mode] || left.runId.localeCompare(right.runId)
  ))[0];
};

export interface LiveUpdatePresentation {
  label: string;
  technicalLabel: string;
  tone: 'ready' | 'progress' | 'warning';
  showInRunHeader: boolean;
}

interface LiveUpdatePresentationOptions {
  activeRunTransport?: RuntimeRunEventTransportStatus;
  eventPreference: RuntimeEventPreference;
  serverEventStream: string;
  developerMode: boolean;
}

const technicalTransportLabel = (
  activeRunTransport: RuntimeRunEventTransportStatus | undefined,
  eventPreference: RuntimeEventPreference,
  serverEventStream: string,
) => {
  if (serverEventStream === 'fixture' || serverEventStream === 'unavailable') return 'Not streaming';
  if (activeRunTransport?.mode === 'polling') return eventPreference === 'polling' ? 'Polling live' : 'Polling fallback';
  if (activeRunTransport?.mode === 'reconnecting') return 'Reconnecting events';
  if (activeRunTransport?.mode === 'connecting') return 'Connecting stream';
  if (activeRunTransport?.mode === 'sse') return 'SSE live';
  return `${serverEventStream.toUpperCase()} ready`;
};

export const liveUpdatePresentation = ({
  activeRunTransport,
  eventPreference,
  serverEventStream,
  developerMode,
}: LiveUpdatePresentationOptions): LiveUpdatePresentation => {
  const technicalLabel = technicalTransportLabel(activeRunTransport, eventPreference, serverEventStream);
  const unavailable = serverEventStream === 'fixture' || serverEventStream === 'unavailable';
  const fallback = activeRunTransport?.mode === 'polling' && eventPreference !== 'polling';
  const reconnecting = activeRunTransport?.mode === 'reconnecting';
  const connecting = activeRunTransport?.mode === 'connecting';

  const label = unavailable
    ? 'Live updates unavailable'
    : fallback
      ? 'Using backup updates'
      : reconnecting
        ? 'Reconnecting live updates'
        : connecting
          ? 'Restoring activity'
          : 'Live updates ready';

  return {
    label: developerMode ? technicalLabel : label,
    technicalLabel,
    tone: unavailable || fallback || reconnecting ? 'warning' : connecting ? 'progress' : 'ready',
    showInRunHeader: developerMode && Boolean(activeRunTransport),
  };
};
