import { useEffect, useState } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from '@/app/layout/AppShell';
import { readLastWorkbenchSelection } from '@/app/state/ui-store';
import { GatewayPage } from '@/features/projects/pages/GatewayPage';
import { RunConsolePage } from '@/features/runs/pages/RunConsolePage';
import { SettingsPage } from '@/features/settings/pages/SettingsPage';
import { EmptyWorkbenchPage } from '@/features/workbench/pages/EmptyWorkbenchPage';
import { WorkbenchPage } from '@/features/workbench/pages/WorkbenchPage';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

function InitialRedirect() {
  const client = useWaggleRuntimeStore((state) => state.client);
  const server = useWaggleRuntimeStore((state) => state.server);
  const projects = useWaggleRuntimeStore((state) => state.projects);
  const [targetPath, setTargetPath] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    if (server.status === 'idle' || server.status === 'connecting') {
      setTargetPath(null);
      return () => {
        cancelled = true;
      };
    }

    void (async () => {
      const lastSelection = readLastWorkbenchSelection();
      const firstProject = projects[0];
      const firstSdkProject = projects.find((project) => project.origin === 'sdk');
      const lastProject = lastSelection.projectId ? projects.find((project) => project.id === lastSelection.projectId) : undefined;

      if (!firstProject) {
        if (!cancelled) setTargetPath('/start');
        return;
      }

      if (lastSelection.projectId && !lastProject) {
        if (!cancelled) setTargetPath('/start');
        return;
      }

      if (server.mode === 'live' && lastProject?.origin === 'sdk') {
        if (lastSelection.sessionId) {
          const sessionExists = await client.sdk.projects.getSession(lastProject.id, lastSelection.sessionId).then(() => true).catch(() => false);

          if (!sessionExists) {
            if (!cancelled) setTargetPath(`/workbench/${lastProject.id}`);
            return;
          }

          if (!lastSelection.runId) {
            if (!cancelled) setTargetPath(`/workbench/${lastProject.id}/session/${lastSelection.sessionId}`);
            return;
          }

          const runExists = await client.sdk.runs.get(lastSelection.runId).then(() => true).catch(() => false);

          if (!cancelled) {
            setTargetPath(
              runExists
                ? `/workbench/${lastProject.id}/session/${lastSelection.sessionId}/run/${lastSelection.runId}`
                : `/workbench/${lastProject.id}/session/${lastSelection.sessionId}`,
            );
          }
          return;
        }

        if (!cancelled) setTargetPath(`/workbench/${lastProject.id}`);
        return;
      }

      if (firstSdkProject) {
        if (!cancelled) setTargetPath(`/workbench/${firstSdkProject.id}`);
        return;
      }

      if (!cancelled) setTargetPath('/start');
    })();

    return () => {
      cancelled = true;
    };
  }, [client, projects, server.mode, server.status]);

  if (!targetPath) {
    return <div className="flex h-full items-center justify-center text-sm text-wg-text-muted">Connecting to Waggle Control Plane…</div>;
  }

  return <Navigate to={targetPath} replace />;
}

export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route path="/" element={<AppShell />}>
          <Route index element={<InitialRedirect />} />
          <Route path="start" element={<GatewayPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="workbench/:projectId" element={<WorkbenchPage />}>
            <Route index element={<EmptyWorkbenchPage />} />
            <Route path="session/:sessionId" element={<EmptyWorkbenchPage />} />
            <Route path="session/:sessionId/run/:runId" element={<RunConsolePage />} />
          </Route>
        </Route>
      </Routes>
    </HashRouter>
  );
}
