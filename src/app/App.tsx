import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from '@/app/layout/AppShell';
import { GatewayPage } from '@/features/projects/pages/GatewayPage';
import { RunConsolePage } from '@/features/runs/pages/RunConsolePage';
import { WorkbenchPage } from '@/features/workbench/pages/WorkbenchPage';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<AppShell />}>
          <Route index element={<Navigate to="/workbench/proj_1/session/sess_2/run/run_8A9B1" replace />} />
          <Route path="start" element={<GatewayPage />} />
          <Route path="workbench/:projectId" element={<WorkbenchPage />}>
            <Route path="session/:sessionId/run/:runId" element={<RunConsolePage />} />
          </Route>
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
