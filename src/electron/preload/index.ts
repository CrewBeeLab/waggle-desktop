import { contextBridge, ipcRenderer } from 'electron';
import type { WaggleDesktopAPI } from '../shared/desktop-api';

const desktopApi: WaggleDesktopAPI = {
  app: {
    getInfo: () => ipcRenderer.invoke('app:getInfo'),
    getDiagnostics: () => ipcRenderer.invoke('app:getDiagnostics'),
  },
  serverProfiles: {
    list: () => ipcRenderer.invoke('serverProfiles:list'),
    save: (profile) => ipcRenderer.invoke('serverProfiles:save', profile),
    remove: (profileId) => ipcRenderer.invoke('serverProfiles:remove', profileId),
    getActive: () => ipcRenderer.invoke('serverProfiles:getActive'),
    setActive: (profileId) => ipcRenderer.invoke('serverProfiles:setActive', profileId),
  },
  secureToken: {
    set: (profileId, token) => ipcRenderer.invoke('secureToken:set', profileId, token),
    get: (profileId) => ipcRenderer.invoke('secureToken:get', profileId),
    has: (profileId) => ipcRenderer.invoke('secureToken:has', profileId),
    clear: (profileId) => ipcRenderer.invoke('secureToken:clear', profileId),
  },
  composerDrafts: {
    load: (scope) => ipcRenderer.invoke('composerDrafts:load', scope),
    save: (scope, text) => ipcRenderer.invoke('composerDrafts:save', scope, text),
    clear: (scope) => ipcRenderer.invoke('composerDrafts:clear', scope),
  },
  waggleConfig: {
    load: () => ipcRenderer.invoke('waggleConfig:load'),
    saveModelProvider: (request) => ipcRenderer.invoke('waggleConfig:saveModelProvider', request),
    getAuthKey: (providerId) => ipcRenderer.invoke('waggleConfig:getAuthKey', providerId),
  },
  dialog: {
    openDirectory: () => ipcRenderer.invoke('dialog:openDirectory'),
    saveFile: (options) => ipcRenderer.invoke('dialog:saveFile', options),
  },
  artifactDownload: {
    begin: (options) => ipcRenderer.invoke('artifactDownload:begin', options),
    append: (downloadId, base64) => ipcRenderer.invoke('artifactDownload:append', downloadId, base64),
    finish: (downloadId) => ipcRenderer.invoke('artifactDownload:finish', downloadId),
    cancel: (downloadId) => ipcRenderer.invoke('artifactDownload:cancel', downloadId),
  },
  clipboard: {
    writeText: (text) => ipcRenderer.invoke('clipboard:writeText', text),
  },
  shell: {
    openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
    openPath: (targetPath) => ipcRenderer.invoke('shell:openPath', targetPath),
  },
  notification: {
    isSupported: () => ipcRenderer.invoke('notification:isSupported'),
    show: (request) => ipcRenderer.invoke('notification:show', request),
    onActivate: (listener) => {
      const handleActivation = (_event: Electron.IpcRendererEvent, notificationId: string) => listener(notificationId);
      ipcRenderer.on('notification:activate', handleActivation);
      return () => ipcRenderer.removeListener('notification:activate', handleActivation);
    },
  },
  lifecycle: {
    setActiveTaskCount: (count) => ipcRenderer.invoke('lifecycle:setActiveTaskCount', count),
    requestWindowClose: () => ipcRenderer.invoke('lifecycle:requestWindowClose'),
    onExitRequested: (listener) => {
      const handleExitRequest = (_event: Electron.IpcRendererEvent, request: { activeTaskCount: number }) => listener(request);
      ipcRenderer.on('lifecycle:exitRequested', handleExitRequest);
      return () => ipcRenderer.removeListener('lifecycle:exitRequested', handleExitRequest);
    },
    respondToExitRequest: (shouldExit) => ipcRenderer.invoke('lifecycle:respondToExitRequest', shouldExit),
  },
};

contextBridge.exposeInMainWorld('waggleDesktop', desktopApi);
