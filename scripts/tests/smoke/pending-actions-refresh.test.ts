import assert from 'node:assert/strict';
import type { JsonObject } from '@crewbeelab/waggle-sdk/contracts';
import type { WaggleDesktopRuntimeClient } from '../../../src/shared/waggle/runtime-models.ts';
import { useWaggleRuntimeStore } from '../../../src/shared/waggle/runtime-store.ts';

const deferred = <T>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((complete) => { resolve = complete; });
  return { promise, resolve };
};

export const verifyPendingActionsRefresh = async () => {
  const original = useWaggleRuntimeStore.getState();
  try {
    const sameRun = deferred<JsonObject[]>();
    let sameRunRequests = 0;
    const sameRunClient = {
      ...original.client,
      listPendingConfirmations: async () => {
        sameRunRequests += 1;
        return sameRun.promise;
      },
    } as WaggleDesktopRuntimeClient;
    useWaggleRuntimeStore.setState({
      server: { ...original.server, mode: 'live', status: 'connected' },
      client: sameRunClient,
      pendingActions: [],
    });

    const first = useWaggleRuntimeStore.getState().refreshPendingActions('run-same');
    const second = useWaggleRuntimeStore.getState().refreshPendingActions('run-same');
    assert.equal(sameRunRequests, 1, 'concurrent refreshes for one Run should share one Control Plane request');
    sameRun.resolve([]);
    await Promise.all([first, second]);

    const oldRun = deferred<JsonObject[]>();
    const currentRun = deferred<JsonObject[]>();
    const latestClient = {
      ...sameRunClient,
      listPendingConfirmations: async (runId: string) => runId === 'run-old' ? oldRun.promise : currentRun.promise,
    } as WaggleDesktopRuntimeClient;
    useWaggleRuntimeStore.setState({ client: latestClient, pendingActions: [] });

    const oldRefresh = useWaggleRuntimeStore.getState().refreshPendingActions('run-old');
    const currentRefresh = useWaggleRuntimeStore.getState().refreshPendingActions('run-current');
    currentRun.resolve([{ id: 'confirmation-current', runId: 'run-current', title: 'Current action' }]);
    await currentRefresh;
    assert.equal(useWaggleRuntimeStore.getState().pendingActions[0]?.runId, 'run-current');

    oldRun.resolve([{ id: 'confirmation-old', runId: 'run-old', title: 'Stale action' }]);
    await oldRefresh;
    assert.equal(useWaggleRuntimeStore.getState().pendingActions[0]?.runId, 'run-current', 'a stale Run response must not replace the current Run actions');
  } finally {
    useWaggleRuntimeStore.setState(original, true);
  }
};
