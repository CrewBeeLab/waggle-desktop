import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from '@/app/layout/AppShell';
import { GatewayPage } from '@/features/projects/pages/GatewayPage';
import { RunConsolePage } from '@/features/runs/pages/RunConsolePage';
import { WorkbenchPage } from '@/features/workbench/pages/WorkbenchPage';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

function InitialRedirect() {
  const projects = useWaggleRuntimeStore((state) => state.projects);
  const firstProject = projects[0];

  if (!firstProject) {
    return <Navigate to="/start" replace />;
  }

  if (firstProject.source === 'sdk') {
    return <Navigate to="/start" replace />;
  }

  return <Navigate to={`/workbench/${firstProject.id}/session/sess_2/run/run_8A9B1`} replace />;
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<AppShell />}>
          <Route index element={<InitialRedirect />} />
          <Route path="start" element={<GatewayPage />} />
          <Route path="workbench/:projectId" element={<WorkbenchPage />}>
            <Route path="session/:sessionId/run/:runId" element={<RunConsolePage />} />
          </Route>
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
