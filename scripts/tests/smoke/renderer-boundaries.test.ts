import assert from 'node:assert/strict';
import { readProjectFile } from '../helpers/project.ts';

export const verifyRendererBoundarySmoke = async () => {
  const rendererFiles = [
    'src/app/layout/ContextualInspector.tsx',
    'src/app/layout/inspector-view-model.ts',
    'src/features/runs/pages/RunConsolePage.tsx',
    'src/features/runs/components/RunErrorNoticePanel.tsx',
    'src/features/runs/composer-run-request.ts',
    'src/features/runs/run-error-view-model.ts',
    'src/features/runs/run-view-model.ts',
    'src/features/workbench/components/ProjectFilesPane.tsx',
    'src/features/workbench/session-view-model.ts',
    'src/app/layout/TopCommandBar.tsx',
    'src/features/models/components/ModelProviderControls.tsx',
    'src/features/runs/components/ComposerSelectors.tsx',
    'src/features/workbench/pages/EmptyWorkbenchPage.tsx',
    'src/features/settings/pages/SettingsPage.tsx',
    'src/features/projects/pages/GatewayPage.tsx',
    'src/features/projects/components/ControlPlaneConnectionDialog.tsx',
    'src/shared/waggle/runtime-connection.ts',
    'src/shared/waggle/runtime-fixtures.ts',
    'src/shared/waggle/runtime-models.ts',
    'src/shared/waggle/runtime-projections.ts',
    'src/shared/waggle/runtime-store.ts',
  ];

  for (const file of rendererFiles) {
    const source = await readProjectFile(file);
    assert.doesNotMatch(source, /ControlPlane\.app\.fetch/);
    assert.doesNotMatch(source, /@crewbeelab\/waggle-(?:core|runtime)/);
    assert.doesNotMatch(source, /from ['"](?:node:fs|fs)['"]/);
    assert.doesNotMatch(source, /localStorage\.setItem\([^\n)]*token/i);
    assert.doesNotMatch(source, /localStorage\.setItem\([^\n)]*apiKey/i);
    assert.doesNotMatch(source, /modelProvidersStorageKey[\s\S]*apiKey/i);
  }
};
