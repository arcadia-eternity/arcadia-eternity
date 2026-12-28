const { contextBridge, ipcRenderer, webUtils } = require('electron')
const bundledOfficialMedia = process.argv.includes('--arcadia-bundled-media')

const desktopApi = {
  bundledOfficialMedia,
  setTeamDraftPending: pending => ipcRenderer.send('team-draft:pending', pending),
  profile: input => ipcRenderer.invoke('desktop:profile', input),
  onProfileChanged: callback => {
    const listener = () => callback()
    ipcRenderer.on('desktop:profile-changed', listener)
    return () => ipcRenderer.removeListener('desktop:profile-changed', listener)
  },
  author: input => ipcRenderer.invoke('desktop:author', input),
  localEnvironment: input => ipcRenderer.invoke('desktop:local-environment', input),
  openGitInstallGuide: () => ipcRenderer.invoke('desktop:open-git-install-guide'),
  workshop: input => ipcRenderer.invoke('desktop:workshop', input),
  managementRequest: input => ipcRenderer.invoke('desktop:management-request', input),
  onAuthorChanged: callback => {
    const listener = (_event, value) => callback(value)
    ipcRenderer.on('desktop:author-changed', listener)
    return () => ipcRenderer.removeListener('desktop:author-changed', listener)
  },
  getBackendConfig: () => ipcRenderer.invoke('desktop:get-backend-config'),
  openServerWebsite: input => ipcRenderer.invoke('desktop:open-server-website', input),
  openRemotePlay: input => ipcRenderer.invoke('desktop:open-remote-play', input),
  listContentPackages: () => ipcRenderer.invoke('desktop:list-content-packages'),
  refreshOfficialEnvironments: () => ipcRenderer.invoke('desktop:refresh-official-environments'),
  prepareLocalContent: (environmentId, packages) =>
    ipcRenderer.invoke('desktop:prepare-local-content', environmentId, packages),
  readLocalRuntime: token => ipcRenderer.invoke('desktop:read-local-runtime', token),
  captureWorkshopRoom: input => ipcRenderer.invoke('desktop:capture-workshop-room', input),
  capturePersonalEnvironment: environmentId =>
    ipcRenderer.invoke('desktop:capture-personal-environment', environmentId),
  releaseLocalContent: token => ipcRenderer.invoke('desktop:release-local-content', token),
  contentPackageAction: input => ipcRenderer.invoke('desktop:content-package-action', input),
  getLocalServerPort: () => ipcRenderer.invoke('desktop:get-local-server-port'),
  localServer: input => ipcRenderer.invoke('desktop:local-server', input),
  getLocalBattleStatus: () => ipcRenderer.invoke('desktop:get-local-battle-status'),
  installContentPackageFile: options => ipcRenderer.invoke('desktop:install-content-package-file', options),
  installNpmContentPackage: options => ipcRenderer.invoke('desktop:install-npm-content-package', options),
  listContentProjects: () => ipcRenderer.invoke('desktop:list-content-projects'),
  addContentProject: () => ipcRenderer.invoke('desktop:add-content-project'),
  contentProjectAction: input => ipcRenderer.invoke('desktop:content-project-action', input),
  hasMediaCache: (scope, url, limit, ownScope) => ipcRenderer.invoke('desktop:media-has', scope, url, limit, ownScope),
  readMediaCache: (scope, url, limit, originalUrl) =>
    ipcRenderer.invoke('desktop:media-read', scope, url, limit, originalUrl),
  writeMediaCache: (scope, url, bytes) => ipcRenderer.invoke('desktop:media-write', scope, url, bytes),
  clearMediaCache: scope => ipcRenderer.invoke('desktop:media-clear', scope),
  mediaCacheUsage: scope => ipcRenderer.invoke('desktop:media-usage', scope),
  exportMediaCache: () => ipcRenderer.invoke('desktop:media-export'),
  importMediaCache: () => ipcRenderer.invoke('desktop:media-import'),
  exportEnvironmentWithMedia: (id, mode, hashes) =>
    ipcRenderer.invoke('desktop:export-environment-with-media', id, mode, hashes),
  previewEnvironmentMediaArchive: file =>
    ipcRenderer.invoke('desktop:read-environment-media-archive', webUtils.getPathForFile(file)),
  importEnvironmentMediaArchive: (file, digest) =>
    ipcRenderer.invoke('desktop:read-environment-media-archive', webUtils.getPathForFile(file), digest),
  exportPackageWithMedia: id => ipcRenderer.invoke('desktop:export-package-with-media', id),
  getAppVersion: () => ipcRenderer.invoke('desktop:get-app-version'),
  checkForUpdates: () => ipcRenderer.invoke('desktop:check-for-updates'),
  ...(process.platform === 'darwin'
    ? { openManualUpdate: () => ipcRenderer.invoke('desktop:open-manual-update') }
    : {
        onUpdateProgress: callback => {
          const listener = (_event, value) => callback(value)
          ipcRenderer.on('desktop:update-progress', listener)
          return () => ipcRenderer.removeListener('desktop:update-progress', listener)
        },
        downloadUpdate: () => ipcRenderer.invoke('desktop:download-update'),
        downloadAndInstallUpdate: () => ipcRenderer.invoke('desktop:download-and-install-update'),
      }),
  relaunch: () => ipcRenderer.invoke('desktop:relaunch'),
  showItemInFolder: path => ipcRenderer.invoke('desktop:show-item-in-folder', { path }),
}

contextBridge.exposeInMainWorld('arcadiaDesktop', desktopApi)

// Fixed presentation controls only. The main process checks the actual owning main frame.
contextBridge.exposeInMainWorld('arcadiaSwf', {
  create: input => ipcRenderer.invoke('swf:create', input),
  send: command => ipcRenderer.invoke('swf:send', command),
  bounds: input => ipcRenderer.invoke('swf:bounds', input),
  dispose: input => ipcRenderer.invoke('swf:dispose', input),
  ackFrame: input =>
    ipcRenderer.send('swf:frame-ack', { instance: input?.instance, task: input?.task, frame: input?.frame }),
  onFrame: callback => {
    const listener = (_event, value) => callback(value)
    ipcRenderer.on('swf:frame', listener)
    return () => ipcRenderer.removeListener('swf:frame', listener)
  },
  onEvent: callback => {
    const listener = (_event, value) => callback(value)
    ipcRenderer.on('swf:event', listener)
    return () => ipcRenderer.removeListener('swf:event', listener)
  },
})
