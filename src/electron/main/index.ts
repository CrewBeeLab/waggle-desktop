import { app, BrowserWindow, dialog, ipcMain, Notification, safeStorage, shell } from 'electron';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { ServerProfileStore } from './server-profile-store';
import { WaggleModelConfigStore } from './waggle-model-config-store';
import type { ServerProfile } from '../shared/desktop-api';
import { normalizeAllowedExternalUrl } from '../../shared/security/external-url';

// The workbench does not need GPU acceleration, and software rendering avoids
// native Chromium startup failures on Windows display-driver configurations.
app.disableHardwareAcceleration();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const profileStore = new ServerProfileStore();
const waggleModelConfigStore = new WaggleModelConfigStore();

function createWindow() {
  const mainWindow = new BrowserWindow({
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

  ipcMain.handle('shell:openExternal', (_event, url: string) => {
    const externalUrl = normalizeAllowedExternalUrl(url);
    if (!externalUrl) throw new Error('external_url_not_allowed');
    return shell.openExternal(externalUrl);
  });
  ipcMain.handle('shell:openPath', (_event, targetPath: string) => shell.openPath(targetPath));
  ipcMain.handle('notification:show', (_event, title: string, body?: string) => {
    if (Notification.isSupported()) {
      new Notification({ title, body }).show();
    }
  });
}

app.whenReady().then(() => {
  registerIpc();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
