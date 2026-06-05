/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AppShell } from './shell/AppShell';
import { Gateway } from './routes/Gateway';
import { Workbench } from './routes/Workbench';
import { RunConsole } from './routes/RunConsole';
import { Confirmations } from './routes/Confirmations';
import { Compatibility } from './routes/Compatibility';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<AppShell />}>
          <Route index element={<Gateway />} />
          
          <Route path="workbench/:projectId" element={<Workbench />}>
            <Route path="session/:sessionId/run/:runId" element={<RunConsole />} />
          </Route>

          <Route path="confirmations" element={<Confirmations />} />
          <Route path="diagnostics" element={<Compatibility />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}



