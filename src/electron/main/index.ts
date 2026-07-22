import { app, BrowserWindow, clipboard, dialog, ipcMain, Notification, safeStorage, shell } from 'electron';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { ServerProfileStore } from './server-profile-store';
import { WaggleModelConfigStore } from './waggle-model-config-store';
import { ActiveTaskExitCoordinator } from './active-task-exit';
import { ComposerDraftStore } from './composer-draft-store';
import { ArtifactDownloadStore } from './artifact-download-store';
import type { ComposerDraftScope, DesktopNotificationRequest, ServerProfile } from '../shared/desktop-api';
import { normalizeAllowedExternalUrl } from '../../shared/security/external-url';

// The workbench does not need GPU acceleration, and software rendering avoids
// native Chromium startup failures on Windows display-driver configurations.
app.disableHardwareAcceleration();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const profileStore = new ServerProfileStore();
const waggleModelConfigStore = new WaggleModelConfigStore();
const activeNotifications = new Map<string, Notification>();
const activeTaskExit = new ActiveTaskExitCoordinator();
const composerDraftStore = new ComposerDraftStore();
const artifactDownloads = new ArtifactDownloadStore();
let mainWindow: BrowserWindow | undefined;
let completingArtifactDownloadCleanup = false;

const boundedNotificationText = (value: unknown, maxLength: number) => {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLength);
};

const normalizeNotificationRequest = (request: DesktopNotificationRequest): DesktopNotificationRequest => {
  const id = boundedNotificationText(request?.id, 200);
  const title = boundedNotificationText(request?.title, 80);
  const body = boundedNotificationText(request?.body, 240);
  if (!id || !title || !body) throw new Error('invalid_desktop_notification');
  return { id, title, body, suppressWhenFocused: request?.suppressWhenFocused === true };
};

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 1040,
    minHeight: 680,
    title: 'Waggle Desktop',
    backgroundColor: '#11100e',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    const externalUrl = normalizeAllowedExternalUrl(url);
    if (externalUrl) void shell.openExternal(externalUrl);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    const currentUrl = mainWindow.webContents.getURL();
    const isDevRendererNavigation = Boolean(process.env.ELECTRON_RENDERER_URL)
      && currentUrl
      && url.startsWith(new URL(currentUrl).origin);

    if (currentUrl && url !== currentUrl && !isDevRendererNavigation) {
      event.preventDefault();
      const externalUrl = normalizeAllowedExternalUrl(url);
      if (externalUrl) void shell.openExternal(externalUrl);
    }
  });

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedUrl) => {
    console.error(`[renderer:did-fail-load] ${errorCode} ${errorDescription} ${validatedUrl}`);
  });

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    console.error(`[renderer:gone] ${details.reason} exitCode=${details.exitCode}`);
  });

  mainWindow.webContents.on('console-message', (_event, level, message, line, sourceId) => {
    console.log(`[renderer:${level}] ${message} (${sourceId}:${line})`);
  });

  mainWindow.webContents.on('did-start-loading', () => {
    void artifactDownloads.cancelAll();
  });
  mainWindow.webContents.on('render-process-gone', () => {
    void artifactDownloads.cancelAll();
  });

  mainWindow.on('closed', () => {
    activeTaskExit.reset();
    mainWindow = undefined;
  });

  mainWindow.on('close', (event) => {
    const result = activeTaskExit.handleWindowClose();
    if (result.decision === 'allow') return;
    event.preventDefault();
    mainWindow?.show();
    mainWindow?.focus();
    if (result.decision === 'request_confirmation') {
      mainWindow?.webContents.send('lifecycle:exitRequested', { activeTaskCount: result.activeTaskCount });
    }
  });

  if (process.env.ELECTRON_RENDERER_URL) {
    void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));
  }
}

function registerIpc() {
  ipcMain.handle('app:getInfo', () => ({
    name: app.getName(),
    version: app.getVersion(),
    platform: process.platform,
    mode: 'electron' as const,
  }));

  ipcMain.handle('app:getDiagnostics', async () => ({
    app: {
      name: app.getName(),
      version: app.getVersion(),
      platform: process.platform,
      mode: 'electron' as const,
    },
    serverProfilesPath: profileStore.filePath,
    waggleConfigPath: waggleModelConfigStore.configPath,
    waggleAuthPath: waggleModelConfigStore.authPath,
    secureTokenStore: safeStorage.isEncryptionAvailable() ? 'electron-safe-storage' as const : 'unavailable' as const,
    sidecar: { supported: false as const, status: 'not_implemented_p0' as const },
  }));

  ipcMain.handle('serverProfiles:list', () => profileStore.list());
  ipcMain.handle('serverProfiles:save', (_event, profile: ServerProfile) => profileStore.save(profile));
  ipcMain.handle('serverProfiles:remove', (_event, profileId: string) => profileStore.remove(profileId));
  ipcMain.handle('serverProfiles:getActive', () => profileStore.getActive());
  ipcMain.handle('serverProfiles:setActive', (_event, profileId: string) => profileStore.setActive(profileId));

  ipcMain.handle('secureToken:set', (_event, profileId: string, token: string) => profileStore.setToken(profileId, token));
  ipcMain.handle('secureToken:get', (_event, profileId: string) => profileStore.getToken(profileId));
  ipcMain.handle('secureToken:has', (_event, profileId: string) => profileStore.hasToken(profileId));
  ipcMain.handle('secureToken:clear', (_event, profileId: string) => profileStore.clearToken(profileId));

  ipcMain.handle('composerDrafts:load', async (event, scope: ComposerDraftScope) => {
    if (event.sender !== mainWindow?.webContents) throw new Error('composer_draft_sender_not_allowed');
    if (!composerDraftStore.isAvailable()) return { status: 'unavailable' as const };
    return { status: 'encrypted_device' as const, text: await composerDraftStore.load(scope) };
  });
  ipcMain.handle('composerDrafts:save', async (event, scope: ComposerDraftScope, text: string) => {
    if (event.sender !== mainWindow?.webContents) throw new Error('composer_draft_sender_not_allowed');
    if (!composerDraftStore.isAvailable() && text) return 'unavailable' as const;
    await composerDraftStore.save(scope, text);
    return composerDraftStore.isAvailable() ? 'encrypted_device' as const : 'unavailable' as const;
  });
  ipcMain.handle('composerDrafts:clear', async (event, scope: ComposerDraftScope) => {
    if (event.sender !== mainWindow?.webContents) throw new Error('composer_draft_sender_not_allowed');
    await composerDraftStore.clear(scope);
    return composerDraftStore.isAvailable() ? 'encrypted_device' as const : 'unavailable' as const;
  });

  ipcMain.handle('waggleConfig:load', () => waggleModelConfigStore.load());
  ipcMain.handle('waggleConfig:saveModelProvider', (_event, request) => waggleModelConfigStore.saveModelProvider(request));
  ipcMain.handle('waggleConfig:getAuthKey', (_event, providerId: string) => waggleModelConfigStore.getAuthKey(providerId));

  ipcMain.handle('dialog:openDirectory', async () => {
    const result = await dialog.showOpenDialog({
      title: 'Open folder as Waggle Project',
      buttonLabel: 'Open Project',
      properties: ['openDirectory'],
    });
    return result.canceled ? undefined : result.filePaths[0];
  });

  ipcMain.handle('dialog:saveFile', async (_event, options: { defaultPath?: string; content: string }) => {
    const result = await dialog.showSaveDialog({ defaultPath: options.defaultPath });
    if (result.canceled || !result.filePath) return undefined;
    const { writeFile } = await import('node:fs/promises');
    await writeFile(result.filePath, options.content, 'utf8');
    return result.filePath;
  });

  ipcMain.handle('clipboard:writeText', (event, text: string) => {
    if (event.sender !== mainWindow?.webContents) throw new Error('clipboard_sender_not_allowed');
    if (typeof text !== 'string' || text.length > 2_000_000) throw new Error('clipboard_text_not_allowed');
    clipboard.writeText(text);
  });

  ipcMain.handle('shell:openExternal', (_event, url: string) => {
    const externalUrl = normalizeAllowedExternalUrl(url);
    if (!externalUrl) throw new Error('external_url_not_allowed');
    return shell.openExternal(externalUrl);
  });
  ipcMain.handle('shell:openPath', (_event, targetPath: string) => shell.openPath(targetPath));
  ipcMain.handle('notification:isSupported', () => Notification.isSupported());
  ipcMain.handle('notification:show', (_event, unsafeRequest: DesktopNotificationRequest) => {
    const request = normalizeNotificationRequest(unsafeRequest);
    if (!Notification.isSupported()) return { status: 'unsupported' as const };
    if (request.suppressWhenFocused && mainWindow?.isFocused()) return { status: 'suppressed_focused' as const };

    activeNotifications.get(request.id)?.close();
    const notification = new Notification({ title: request.title, body: request.body });
    activeNotifications.set(request.id, notification);
    notification.once('click', () => {
      activeNotifications.delete(request.id);
      if (mainWindow?.isMinimized()) mainWindow.restore();
      mainWindow?.show();
      mainWindow?.focus();
      mainWindow?.webContents.send('notification:activate', request.id);
    });
    notification.once('close', () => {
      if (activeNotifications.get(request.id) === notification) activeNotifications.delete(request.id);
    });
    notification.show();
    return { status: 'shown' as const };
  });

  ipcMain.handle('artifactDownload:begin', async (event, options: { suggestedName?: string }) => {
    if (event.sender !== mainWindow?.webContents) throw new Error('artifact_download_sender_not_allowed');
    const suggestedLeaf = typeof options?.suggestedName === 'string'
      ? path.basename(options.suggestedName.replace(/[\u0000-\u001f\u007f]/g, '').trim()).slice(0, 180)
      : '';
    const suggestedName = suggestedLeaf === '.' || suggestedLeaf === '..' ? '' : suggestedLeaf;
    const result = await dialog.showSaveDialog({
      title: 'Save output',
      buttonLabel: 'Save',
      defaultPath: suggestedName || 'waggle-output',
    });
    if (result.canceled || !result.filePath) return undefined;
    return { downloadId: await artifactDownloads.begin(result.filePath) };
  });
  ipcMain.handle('artifactDownload:append', async (event, downloadId: string, base64: string) => {
    if (event.sender !== mainWindow?.webContents) throw new Error('artifact_download_sender_not_allowed');
    return { bytesWritten: await artifactDownloads.append(downloadId, base64) };
  });
  ipcMain.handle('artifactDownload:finish', async (event, downloadId: string) => {
    if (event.sender !== mainWindow?.webContents) throw new Error('artifact_download_sender_not_allowed');
    return artifactDownloads.finish(downloadId);
  });
  ipcMain.handle('artifactDownload:cancel', async (event, downloadId: string) => {
    if (event.sender !== mainWindow?.webContents) throw new Error('artifact_download_sender_not_allowed');
    await artifactDownloads.cancel(downloadId);
  });
  ipcMain.handle('lifecycle:setActiveTaskCount', (event, count: number) => {
    if (event.sender !== mainWindow?.webContents) throw new Error('lifecycle_sender_not_allowed');
    return activeTaskExit.setActiveTaskCount(count);
  });
  ipcMain.handle('lifecycle:requestWindowClose', (event) => {
    if (event.sender !== mainWindow?.webContents) throw new Error('lifecycle_sender_not_allowed');
    mainWindow?.close();
  });
  ipcMain.handle('lifecycle:respondToExitRequest', (event, shouldExit: boolean) => {
    if (event.sender !== mainWindow?.webContents) throw new Error('lifecycle_sender_not_allowed');
    const response = activeTaskExit.respond(shouldExit === true);
    if (response === 'close') queueMicrotask(() => mainWindow?.close());
    return response;
  });
}

app.whenReady().then(() => {
  app.setAppUserModelId('ai.waggle.desktop');
  registerIpc();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', (event) => {
  activeTaskExit.reset();
  if (!artifactDownloads.hasActiveDownloads() || completingArtifactDownloadCleanup) return;
  event.preventDefault();
  completingArtifactDownloadCleanup = true;
  void artifactDownloads.cancelAll().finally(() => app.quit());
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
