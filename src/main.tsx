import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from '@/app/App';
import { WaggleRuntimeProvider } from '@/shared/waggle/WaggleRuntimeProvider';
import '@/styles/index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <WaggleRuntimeProvider>
      <App />
    </WaggleRuntimeProvider>
  </StrictMode>,
);

if (window.waggleDesktop) {
  void import('@/features/lifecycle/active-task-lifecycle').then(({ connectActiveTaskLifecycle }) => {
    connectActiveTaskLifecycle(window.waggleDesktop!.lifecycle);
  });
}
