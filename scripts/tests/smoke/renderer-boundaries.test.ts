import assert from 'node:assert/strict';
import { isAllowedExternalUrl, normalizeAllowedExternalUrl } from '../../../src/shared/security/external-url.ts';
import { buildSafeDiagnosticsReport } from '../../../src/shared/security/diagnostics-report.ts';
import { readProjectFile } from '../helpers/project.ts';

export const verifyRendererBoundarySmoke = async () => {
  assert.equal(normalizeAllowedExternalUrl(' https://example.com/docs '), 'https://example.com/docs');
  assert.equal(isAllowedExternalUrl('mailto:support@example.com'), true);
  assert.equal(isAllowedExternalUrl('file:///C:/Users/example/.ssh/id_rsa'), false);
  assert.equal(isAllowedExternalUrl('javascript:alert(1)'), false);
  assert.equal(isAllowedExternalUrl('custom-protocol://run-command'), false);
  assert.equal(isAllowedExternalUrl('../relative/path'), false);
  const diagnostics = JSON.stringify(buildSafeDiagnosticsReport({
    generatedAt: '2026-07-13T00:00:00.000Z',
    serverUrl: 'https://user:password@example.com/waggle?token=query-secret&mode=dev#private',
    server: { status: 'connected', authorization: 'Bearer header-secret' },
    doctor: {
      apiKey: 'raw-api-secret',
      credentialSource: 'run_ephemeral',
      credentialFingerprint: 'sha256:safe-fingerprint',
      nested: { message: 'Authorization: Bearer nested-secret', password: 'raw-password' },
    },
  }));
  assert.match(diagnostics, /waggle\.desktop\.diagnostics\.v1/);
  assert.match(diagnostics, /run_ephemeral/);
  assert.match(diagnostics, /safe-fingerprint/);
  assert.match(diagnostics, /\[redacted\]/);
  assert.doesNotMatch(diagnostics, /query-secret|header-secret|raw-api-secret|nested-secret|raw-password|user:password/);
  assert.doesNotMatch(diagnostics, /#private/);
  const rendererHtml = await readProjectFile('index.html');
  assert.match(rendererHtml, /http-equiv="Content-Security-Policy"/);
  assert.match(rendererHtml, /script-src 'self'/);
  assert.match(rendererHtml, /connect-src 'self' http: https: ws: wss:/);
  assert.match(rendererHtml, /object-src 'none'/);
  assert.match(rendererHtml, /frame-src 'none'/);
  assert.doesNotMatch(rendererHtml, /unsafe-eval/);
  const styleEntry = await readProjectFile('src/styles/index.css');
  assert.doesNotMatch(styleEntry, /fonts\.googleapis\.com|https?:\/\//);
  const baseStyles = await readProjectFile('src/styles/base.css');
  assert.match(baseStyles, /:focus-visible/);
  assert.match(baseStyles, /outline: 2px solid var\(--color-wg-honey-soft\) !important/);
  const mainProcess = await readProjectFile('src/electron/main/index.ts');
  assert.match(mainProcess, /app\.disableHardwareAcceleration\(\)/);
  assert.ok(mainProcess.indexOf('app.disableHardwareAcceleration()') < mainProcess.indexOf('app.whenReady()'));
  assert.match(mainProcess, /setWindowOpenHandler[\s\S]*normalizeAllowedExternalUrl/);
  assert.match(mainProcess, /will-navigate[\s\S]*normalizeAllowedExternalUrl/);
  assert.match(mainProcess, /shell:openExternal[\s\S]*external_url_not_allowed/);
  assert.match(mainProcess, /clipboard:writeText[\s\S]*event\.sender !== mainWindow\?\.webContents/);
  assert.doesNotMatch(await readProjectFile('src/electron/shared/desktop-api.ts'), /clipboard:[\s\S]{0,160}readText/);
  const clipboardConsumers = [
    'src/app/layout/ContextualInspector.tsx',
    'src/app/layout/UtilityDrawers.tsx',
    'src/features/runs/components/StableMarkdown.tsx',
  ];
  for (const file of clipboardConsumers) {
    const source = await readProjectFile(file);
    assert.match(source, /writeClipboardText/);
    assert.doesNotMatch(source, /navigator\.clipboard/);
  }
  const rendererFiles = [
    'src/app/layout/ContextualInspector.tsx',
    'src/app/layout/inspector-view-model.ts',
    'src/features/runs/pages/RunConsolePage.tsx',
    'src/features/runs/components/RunErrorNoticePanel.tsx',
    'src/features/runs/composer-run-request.ts',
    'src/features/runs/run-error-view-model.ts',
    'src/features/runs/run-view-model.ts',
    'src/features/workbench/components/ProjectFilesPane.tsx',
    'src/features/workbench/components/GovernedEvidencePanel.tsx',
    'src/features/workbench/session-view-model.ts',
    'src/app/layout/TopCommandBar.tsx',
    'src/app/layout/CommandPalette.tsx',
    'src/features/models/components/ModelProviderControls.tsx',
    'src/features/runs/components/ComposerSelectors.tsx',
    'src/features/runs/components/WorkbenchComposerInput.tsx',
    'src/features/runs/composer-file-references.ts',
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
