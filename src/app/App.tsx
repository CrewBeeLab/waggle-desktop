import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AppShell } from '@/app/layout/AppShell';
import { CompatibilityPage } from '@/features/compatibility/pages/CompatibilityPage';
import { ConfirmationsPage } from '@/features/confirmations/pages/ConfirmationsPage';
import { GatewayPage } from '@/features/projects/pages/GatewayPage';
import { RunConsolePage } from '@/features/runs/pages/RunConsolePage';
import { WorkbenchPage } from '@/features/workbench/pages/WorkbenchPage';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<AppShell />}>
          <Route index element={<GatewayPage />} />
          <Route path="workbench/:projectId" element={<WorkbenchPage />}>
            <Route path="session/:sessionId/run/:runId" element={<RunConsolePage />} />
          </Route>
          <Route path="confirmations" element={<ConfirmationsPage />} />
          <Route path="diagnostics" element={<CompatibilityPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
