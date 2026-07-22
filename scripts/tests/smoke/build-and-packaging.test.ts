import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readPackageJson, readProjectFile } from '../helpers/project.ts';

export const verifyBuildAndPackagingSmoke = async () => {
  const packageJson = await readPackageJson();

  assert.equal(packageJson.version, '0.1.0');
  assert.equal(packageJson.dependencies?.['@crewbeelab/waggle-sdk'], '0.8.22');
  assert.equal(packageJson.scripts?.test, 'tsx scripts/tests/desktop-smoke.ts');
  assert.equal(packageJson.scripts?.ci, 'npm run typecheck && npm test && npm run test:ui-toolkit && npm run build && npm run build:web && npm run test:bundle');
  assert.equal(packageJson.scripts?.['test:bundle'], 'node scripts/tests/bundle-budget.mjs');
  assert.equal(packageJson.scripts?.['test:desktop:attention-recovery'], 'npm run build && node scripts/tests/desktop-attention-recovery.mjs');
  assert.match(packageJson.scripts?.['test:ui-toolkit'] ?? '', /frontend-ui-interaction-testing\/scripts\/test-toolkit\.mjs/);
  assert.match(packageJson.scripts?.['test:desktop:ui-cases'] ?? '', /run-ui-cases\.mjs --cases tests\/ui\/waggle-desktop\.cases\.json/);
  assert.match(packageJson.scripts?.['test:desktop:project-picker'] ?? '', /run-ui-cases\.mjs .*--case FE-PRJ-04/);
  assert.equal(packageJson.scripts?.clean, 'node scripts/clean.mjs');
  assert.equal(packageJson.scripts?.typecheck, 'tsc --noEmit');
  assert.equal(packageJson.scripts?.['package:development'], 'npm run build && electron-builder --dir --publish=never');
  assert.equal(packageJson.scripts?.['package:release'], 'node scripts/package-release.mjs');
  assert.equal(packageJson.scripts?.['package:release:win'], 'node scripts/package-release.mjs --platform=win');
  assert.equal(packageJson.scripts?.['package:release:mac'], 'node scripts/package-release.mjs --platform=mac');
  assert.equal(packageJson.scripts?.['package:release:linux'], 'node scripts/package-release.mjs --platform=linux');
  assert.equal(packageJson.scripts?.['desktop:build'], 'npm run desktop:build:development');
  assert.equal(packageJson.scripts?.['desktop:install'], 'npm run desktop:install:development');
  assert.equal(packageJson.scripts?.['desktop:build-install'], 'npm run desktop:build-install:development');
  assert.match(packageJson.scripts?.['test:desktop:installed-live-safe'] ?? '', /desktop-installed-live-safe\.ps1 -Channel development/);
  assert.equal(packageJson.scripts?.['test:release-version'], 'node scripts/tests/release-version.mjs');
  assert.equal(packageJson.scripts?.['desktop:start'], 'npm run desktop:start:development');
  assert.match(packageJson.scripts?.['desktop:build:development'] ?? '', /scripts\/desktop-build\.ps1 -Channel development -Platform win/);
  assert.match(packageJson.scripts?.['desktop:install:development'] ?? '', /scripts\/desktop-install\.ps1 -Channel development$/);
  assert.match(packageJson.scripts?.['desktop:build-install:development'] ?? '', /scripts\/desktop-build-install\.ps1 -Channel development -Platform win -NoLaunchCheck/);
  assert.match(packageJson.scripts?.['desktop:start:development'] ?? '', /scripts\/desktop-start\.ps1 -Channel development/);
  assert.match(packageJson.scripts?.['desktop:start:current'] ?? '', /scripts\/desktop-start-current\.ps1 -StopExisting/);
  assert.match(packageJson.scripts?.['desktop:start:current:preserve'] ?? '', /scripts\/desktop-start-current\.ps1 -StopExisting -PreserveState/);
  assert.match(packageJson.scripts?.['desktop:build:release'] ?? '', /scripts\/desktop-build\.ps1 -Channel release -Platform win/);
  assert.match(packageJson.scripts?.['desktop:install:release'] ?? '', /scripts\/desktop-install\.ps1 -Channel release -LaunchCheck/);
  assert.match(packageJson.scripts?.['desktop:build-install:release'] ?? '', /scripts\/desktop-build-install\.ps1 -Channel release -Platform win/);
  assert.equal(packageJson.scripts?.['desktop:agent:build'], undefined);
  assert.equal(packageJson.scripts?.['desktop:agent:install'], undefined);
  assert.equal(packageJson.scripts?.['desktop:agent:quick'], undefined);
  assert.equal(packageJson.scripts?.['desktop:verify:development'], undefined);
  assert.equal(packageJson.scripts?.['desktop:verify:release'], undefined);

  const desktopBuildScript = await readProjectFile('scripts/desktop-build.ps1');
  const desktopHarnessScript = await readProjectFile('scripts/desktop-harness-smoke.mjs');
  const desktopStartCurrentScript = await readProjectFile('scripts/desktop-start-current.ps1');
  const desktopInstallScript = await readProjectFile('scripts/desktop-install.ps1');
  const desktopBuildInstallScript = await readProjectFile('scripts/desktop-build-install.ps1');
  const desktopInstalledLiveSafeScript = await readProjectFile('scripts/desktop-installed-live-safe.ps1');
  const releaseVersionScript = await readProjectFile('scripts/tests/release-version.mjs');
  const releasePackageScript = await readProjectFile('scripts/package-release.mjs');
  const liveUiSendScript = await readProjectFile('scripts/tests/live-ui-send.mjs');
  const uiTestingSkill = await readProjectFile('.codex/skills/frontend-ui-interaction-testing/SKILL.md');
  const uiCaseRunner = await readProjectFile('.codex/skills/frontend-ui-interaction-testing/scripts/run-ui-cases.mjs');
  const uiProjectInitializer = await readProjectFile('.codex/skills/frontend-ui-interaction-testing/scripts/init-ui-test-project.mjs');
  const uiCases = await readProjectFile('tests/ui/waggle-desktop.cases.json');
  const electronMain = await readProjectFile('src/electron/main/index.ts');
  const electronPreload = await readProjectFile('src/electron/preload/index.ts');
  const desktopApi = await readProjectFile('src/electron/shared/desktop-api.ts');
  assert.match(desktopBuildScript, /release\/local\/\$Channel/);
  assert.match(desktopHarnessScript, /assertDebugPortAvailable\(debugPort\)/);
  assert.match(desktopHarnessScript, /Desktop Harness debug port \$\{port\} is unavailable/);
  assert.match(desktopBuildScript, /ai\.waggle\.desktop\.development/);
  assert.match(desktopBuildScript, /Waggle Desktop Development/);
  assert.match(desktopBuildScript, /npm run ci/);
  assert.match(desktopBuildScript, /electron-builder --win \$WinTarget/);
  assert.match(desktopBuildScript, /\$WinTarget = if \(\$DirOnly\) \{ 'dir' \} else \{ 'nsis' \}/);
  assert.match(desktopBuildScript, /\$MacTargets = if \(\$DirOnly\) \{ @\('dir'\) \} else \{ @\('dmg', 'zip'\) \}/);
  assert.match(desktopBuildScript, /\$LinuxTargets = if \(\$DirOnly\) \{ @\('dir'\) \} else \{ @\('AppImage', 'deb'\) \}/);
  assert.match(desktopStartCurrentScript, /DefaultServerUrl = 'http:\/\/127\.0\.0\.1:8787'/);
  assert.match(desktopStartCurrentScript, /server-profiles\.json/);
  assert.match(desktopStartCurrentScript, /--user-data-dir=\$UserDataDir/);
  assert.match(desktopStartCurrentScript, /current-desktop-user-data/);
  assert.match(desktopStartCurrentScript, /ShouldResetState = \$ResetState -or \(-not \$PreserveState\)/);
  assert.doesNotMatch(desktopStartCurrentScript, /agent-desktop-user-data/);
  assert.doesNotMatch(desktopStartCurrentScript, /Desktop-agent-start/);
  assert.doesNotMatch(desktopStartCurrentScript, /electron-builder/);
  assert.doesNotMatch(desktopStartCurrentScript, /desktop-build\.ps1/);
  assert.match(electronMain, /clipboard:writeText[\s\S]*clipboard_sender_not_allowed[\s\S]*clipboard\.writeText\(text\)/);
  assert.match(electronPreload, /clipboard:[\s\S]*writeText: \(text\) => ipcRenderer\.invoke\('clipboard:writeText', text\)/);
  assert.match(desktopApi, /clipboard:[\s\S]*writeText\(text: string\): Promise<void>/);
  assert.match(desktopInstallScript, /release\/local\/\$Channel/);
  assert.match(desktopInstallScript, /Waggle Desktop Development/);
  assert.match(desktopInstallScript, /Waggle Desktop/);
  assert.match(desktopInstallScript, /\$ExecutableName = "\$ProductName\.exe"/);
  assert.match(desktopInstallScript, /Test-InstalledExecutableLaunch/);
  assert.match(desktopInstallScript, /LaunchCheck/);
  assert.match(desktopInstallScript, /NoUnpackedFallback/);
  assert.match(desktopInstallScript, /PreferUnpacked/);
  assert.match(desktopInstallScript, /installerBoundary=passed/);
  assert.match(desktopInstallScript, /installerBoundary=failed/);
  assert.match(desktopInstallScript, /win-unpacked/);
  assert.match(desktopBuildInstallScript, /desktop-build\.ps1/);
  assert.match(desktopBuildInstallScript, /desktop-install\.ps1/);
  assert.match(desktopBuildInstallScript, /waggle-desktop-development/);
  assert.match(desktopBuildInstallScript, /\$Channel -ne 'development'/);
  assert.match(desktopBuildInstallScript, /-DirOnly/);
  assert.match(desktopBuildInstallScript, /-PreferUnpacked/);
  assert.match(desktopBuildScript, /Release packaging requires a clean tracked worktree/);
  assert.match(desktopBuildScript, /build-provenance\.json/);
  assert.match(desktopBuildScript, /appAsarSha256/);
  assert.match(desktopBuildScript, /buildGitCommit=/);
  assert.match(desktopBuildScript, /release-signing-prerequisites\.mjs "--platform=\$TargetPlatform"/);
  assert.match(desktopBuildScript, /--config\.win\.forceCodeSigning=true/);
  assert.match(desktopBuildScript, /--config\.mac\.forceCodeSigning=true/);
  assert.match(desktopBuildScript, /--config\.mac\.notarize=true/);
  assert.match(desktopBuildScript, /Get-AuthenticodeSignature/);
  assert.match(desktopBuildScript, /codesign --verify --deep --strict/);
  assert.match(desktopBuildScript, /xcrun stapler validate/);
  assert.match(desktopBuildScript, /signingVerified = \$SigningVerified/);
  assert.match(desktopInstalledLiveSafeScript, /FE-PRJ-04,FE-PRJ-05,FE-SET-09,FE-SET-10,FE-SES-12,FE-VIS-10/);
  assert.match(desktopInstalledLiveSafeScript, /Installed Desktop provenance does not match/);
  assert.match(desktopInstalledLiveSafeScript, /installedAppAsarSha256=/);
  assert.match(desktopInstalledLiveSafeScript, /installedSignatureStatus=/);
  assert.match(desktopInstalledLiveSafeScript, /Release Desktop must have verified build provenance and a valid Authenticode signature/);
  assert.match(desktopInstalledLiveSafeScript, /installedLiveSafe=passed/);
  assert.match(releaseVersionScript, /version === '0\.0\.0'/);
  assert.match(releaseVersionScript, /GITHUB_REF_NAME/);
  assert.match(releasePackageScript, /release-signing-prerequisites\.mjs/);
  assert.match(releasePackageScript, /--config\.win\.forceCodeSigning=true/);
  assert.match(releasePackageScript, /--config\.mac\.forceCodeSigning=true/);
  assert.match(releasePackageScript, /--config\.mac\.notarize=true/);
  assert.match(releasePackageScript, /native signing platform/);
  assert.equal(packageJson.build?.win?.icon, 'WaggleIcon.png');
  assert.equal(packageJson.build?.mac?.icon, 'WaggleIcon.png');
  assert.equal('identity' in (packageJson.build?.mac ?? {}), false);
  assert.equal(packageJson.build?.linux?.icon, 'WaggleIcon.png');
  assert.match(liveUiSendScript, /tool-calls\/\$\{encodeURIComponent\(toolCallId\)\}/);
  assert.match(liveUiSendScript, /output\?view=preview/);
  assert.match(liveUiSendScript, /no governed stdoutPreview/);
  assert.match(liveUiSendScript, /WAGGLE_DESKTOP_LIVE_EXPECT_SHELL_STATUS/);
  assert.match(liveUiSendScript, /tool\.call\.failed/);
  assert.match(liveUiSendScript, /data-tool-status/);
  assert.match(liveUiSendScript, /public views disagree/);
  assert.match(liveUiSendScript, /WAGGLE_DESKTOP_LIVE_EXPECT_SHELL_STDERR/);
  assert.match(liveUiSendScript, /WAGGLE_DESKTOP_LIVE_EXPECT_SHELL_EXIT_CODE/);
  assert.match(liveUiSendScript, /assertDebugPortAvailable/);
  assert.match(liveUiSendScript, /already serving another Chromium target/);
  assert.match(liveUiSendScript, /button\[title=\"Connection & Runtime\"\], button\[title=\"Connection & Runtime diagnostics\"\]/);
  assert.match(liveUiSendScript, /button\[aria-label\^=\"Open project \"\]/);
  assert.doesNotMatch(liveUiSendScript, /Honeydo Agent Project|Package Docs/);
  assert.match(liveUiSendScript, /waitRunSubmission/);
  assert.match(liveUiSendScript, /Run submission did not navigate or expose the user message/);
  assert.match(liveUiSendScript, /Run reached \$\{observedTerminalRunStatus\} before realtime completion/);
  assert.match(liveUiSendScript, /Network\.requestWillBeSent/);
  assert.match(liveUiSendScript, /redactedNetworkTarget/);
  assert.match(liveUiSendScript, /Polling-only transport did not issue ordered RunEvent replay requests/);
  assert.match(liveUiSendScript, /Polling-only transport opened \$\{streamCount\} SSE request/);
  assert.doesNotMatch(liveUiSendScript, /await h\.waitText\('Polling live'/);
  assert.doesNotMatch(liveUiSendScript, /message\.params\?\.request\?\.(?:headers|postData)/);
  assert.match(liveUiSendScript, /WAGGLE_DESKTOP_LIVE_VERIFY_SESSION_RENAME/);
  assert.match(liveUiSendScript, /sessionRenameVerified/);
  assert.match(liveUiSendScript, /WAGGLE_DESKTOP_LIVE_VERIFY_SESSION_ARCHIVE/);
  assert.match(liveUiSendScript, /sessionArchiveVerified/);
  assert.match(liveUiSendScript, /WAGGLE_DESKTOP_LIVE_COMPLETION_TIMEOUT_MS/);
  assert.match(liveUiSendScript, /produced no durable assistant message within/);
  assert.match(liveUiSendScript, /desktop:live-acceptance/);
  assert.match(liveUiSendScript, /cleaned up failed test Session/);
  assert.match(liveUiSendScript, /CDP websocket \$\{reason\} while waiting/);
  assert.match(liveUiSendScript, /CDP \$\{method\} timed out after \$\{timeoutMs\}ms/);
  assert.match(liveUiSendScript, /socket\.readyState !== WebSocket\.OPEN/);
  assert.match(liveUiSendScript, /Timed out connecting CDP websocket/);
  assert.match(liveUiSendScript, /clickText\('New Workspace'\)/);
  assert.doesNotMatch(liveUiSendScript, /clickText\('New Managed Workspace'\)/);
  assert.doesNotMatch(liveUiSendScript, /toolCallsResponse/);
  assert.doesNotMatch(liveUiSendScript, /toolCall\?\.output\?\.stdout/);
  assert.match(uiTestingSkill, /keep each project's requirements, selectors, and expected outcomes in a versioned JSON case file/i);
  assert.match(uiCaseRunner, /Input\.dispatchMouseEvent/);
  assert.match(uiCaseRunner, /Page\.captureScreenshot/);
  assert.doesNotMatch(uiCaseRunner, /waggle/i);
  assert.match(uiProjectInitializer, /createProjectUiCaseFile/);
  assert.match(uiProjectInitializer, /tests\/ui\/ui\.cases\.json/);
  assert.doesNotMatch(uiProjectInitializer, /waggle/i);
  assert.match(uiCases, /"FE-A11Y-07"/);
  assert.match(uiCases, /"FE-SES-03"/);
  assert.match(uiCases, /"FE-SES-04"/);
  assert.match(desktopApi, /suppressWhenFocused: boolean/);
  assert.match(desktopApi, /isSupported\(\): Promise<boolean>/);
  assert.match(desktopApi, /onActivate\(listener:/);
  assert.match(electronMain, /Notification\.isSupported\(\)/);
  assert.match(electronMain, /mainWindow\?\.isFocused\(\)/);
  assert.match(electronMain, /activeNotifications\.get\(request\.id\)\?\.close\(\)/);
  assert.match(electronMain, /notification\.once\('click'/);
  assert.match(electronMain, /webContents\.send\('notification:activate', request\.id\)/);
  assert.match(electronMain, /app\.setAppUserModelId\('ai\.waggle\.desktop'\)/);
  assert.doesNotMatch(electronMain, /console\.(?:log|info|warn).*request\.(?:body|id)/);
  assert.match(electronPreload, /ipcRenderer\.on\('notification:activate'/);
  assert.match(electronPreload, /removeListener\('notification:activate'/);
  assert.match(desktopApi, /setActiveTaskCount\(count: number\)/);
  assert.match(desktopApi, /onExitRequested\(listener:/);
  assert.match(electronMain, /activeTaskExit\.handleWindowClose\(\)/);
  assert.match(electronMain, /event\.preventDefault\(\)/);
  assert.match(electronMain, /webContents\.send\('lifecycle:exitRequested'/);
  assert.match(electronMain, /activeTaskExit\.respond\(shouldExit === true\)/);
  assert.match(electronMain, /queueMicrotask\(\(\) => mainWindow\?\.close\(\)\)/);
  assert.match(electronPreload, /ipcRenderer\.on\('lifecycle:exitRequested'/);
  assert.match(electronPreload, /lifecycle:requestWindowClose/);
  assert.match(electronPreload, /respondToExitRequest/);
  assert.match(desktopApi, /artifactDownload:/);
  assert.match(desktopApi, /append\(downloadId: string, base64: string\)/);
  assert.match(electronPreload, /artifactDownload:append/);
  assert.match(electronMain, /artifact_download_sender_not_allowed/);
  assert.match(electronMain, /artifactDownloads\.cancelAll\(\)\.finally\(\(\) => app\.quit\(\)\)/);
  assert.match(electronMain, /webContents\.on\('render-process-gone'/);

  const ciWorkflow = await readProjectFile('.github/workflows/ci.yml');
  const developmentWorkflow = await readProjectFile('.github/workflows/package-development.yml');
  const releaseWorkflow = await readProjectFile('.github/workflows/release.yml');
  const cicdDocs = await readProjectFile('docs/cicd.md');
  const buildInstallDocs = await readProjectFile('docs/build-install-implementation.md');
  assert.match(ciWorkflow, /npm run ci/);
  assert.match(developmentWorkflow, /npm run package:development/);
  assert.match(developmentWorkflow, /upload-artifact@v4/);
  assert.match(releaseWorkflow, /package:release:win/);
  assert.match(releaseWorkflow, /package:release:mac/);
  assert.match(releaseWorkflow, /release-signing-prerequisites\.mjs/);
  assert.match(releaseWorkflow, /Get-AuthenticodeSignature/);
  assert.match(releaseWorkflow, /codesign --verify --deep --strict/);
  assert.match(releaseWorkflow, /xcrun stapler validate/);
  assert.match(releaseWorkflow, /secrets\.WIN_CSC_LINK/);
  assert.match(releaseWorkflow, /secrets\.MAC_CSC_LINK/);
  assert.match(releaseWorkflow, /npm run test:release-version/);
  assert.match(releaseWorkflow, /softprops\/action-gh-release@v2/);
  assert.match(cicdDocs, /Development artifacts/);
  assert.match(cicdDocs, /Release artifacts/);
  assert.match(cicdDocs, /Published install\/start behavior/);
  assert.match(cicdDocs, /desktop:start:current/);
  assert.match(cicdDocs, /scripts\/desktop-build-install\.ps1 -Channel release -Platform win/);
  assert.match(cicdDocs, /desktop:build-install/);
  assert.match(cicdDocs, /same runtime configuration contract/);
  assert.match(cicdDocs, /build-install-implementation\.md/);
  assert.match(cicdDocs, /forceCodeSigning/);
  assert.match(cicdDocs, /WIN_CSC_LINK/);
  assert.match(cicdDocs, /stapled notarization ticket/);
  assert.match(buildInstallDocs, /Build, Install, and Start/);
  assert.match(buildInstallDocs, /Fast development start/);
  assert.match(buildInstallDocs, /Published install start/);
  assert.match(buildInstallDocs, /desktop:start:current/);
  assert.match(buildInstallDocs, /desktop:start:current:preserve/);
  assert.match(buildInstallDocs, /Shared environment contract/);
  assert.match(buildInstallDocs, /scripts\/desktop-build\.ps1/);
  assert.match(buildInstallDocs, /scripts\/desktop-install\.ps1/);
  assert.match(buildInstallDocs, /scripts\/desktop-build-install\.ps1/);
  assert.match(buildInstallDocs, /desktop:build-install/);
  assert.match(buildInstallDocs, /Smart App Control/);
  assert.match(buildInstallDocs, /release\/local\/development\//);
  assert.match(buildInstallDocs, /win-unpacked\//);
  assert.match(buildInstallDocs, /\.exe` is the installer boundary/);
  assert.match(buildInstallDocs, /Before publishing or validating installer behavior/);
  assert.match(buildInstallDocs, /release-signing-prerequisites\.mjs/);

  const signingScript = 'scripts/tests/release-signing-prerequisites.mjs';
  const signingEnvironment = {
    ...process.env,
    WIN_CSC_LINK: '',
    WIN_CSC_KEY_PASSWORD: '',
    CSC_LINK: '',
    CSC_KEY_PASSWORD: '',
    APPLE_API_KEY: '',
    APPLE_API_KEY_ID: '',
    APPLE_API_ISSUER: '',
    APPLE_ID: '',
    APPLE_APP_SPECIFIC_PASSWORD: '',
    APPLE_TEAM_ID: '',
    APPLE_KEYCHAIN: '',
    APPLE_KEYCHAIN_PROFILE: '',
  };
  const missingWindowsSigning = spawnSync(process.execPath, [signingScript, '--platform=win'], { encoding: 'utf8', env: signingEnvironment });
  assert.equal(missingWindowsSigning.status, 1);
  assert.match(missingWindowsSigning.stderr, /WIN_CSC_LINK, WIN_CSC_KEY_PASSWORD/);
  const configuredWindowsSigning = spawnSync(process.execPath, [signingScript, '--platform=win'], {
    encoding: 'utf8',
    env: { ...signingEnvironment, WIN_CSC_LINK: 'test-certificate', WIN_CSC_KEY_PASSWORD: 'test-password' },
  });
  assert.equal(configuredWindowsSigning.status, 0);
  assert.doesNotMatch(configuredWindowsSigning.stdout, /test-certificate|test-password/);
  const configuredMacSigning = spawnSync(process.execPath, [signingScript, '--platform=mac'], {
    encoding: 'utf8',
    env: {
      ...signingEnvironment,
      CSC_LINK: 'test-certificate',
      CSC_KEY_PASSWORD: 'test-password',
      APPLE_ID: 'test-account',
      APPLE_APP_SPECIFIC_PASSWORD: 'test-app-password',
      APPLE_TEAM_ID: 'test-team',
    },
  });
  assert.equal(configuredMacSigning.status, 0);
  assert.doesNotMatch(configuredMacSigning.stdout, /test-certificate|test-password|test-account|test-team/);
};
