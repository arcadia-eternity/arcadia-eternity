import { app, BrowserWindow, ipcMain } from 'electron'
import { fileURLToPath } from 'node:url'
import { desktopMediaCache } from '../electron/media-cache.ts'

const port = app.commandLine.getSwitchValue('probe-port')
if (!/^\d{1,5}$/.test(port) || !app.commandLine.hasSwitch('user-data-dir')) throw Error('Missing probe options')
app.whenReady().then(async () => {
  const probe = new BrowserWindow({
    show: false,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      preload: fileURLToPath(new URL('../electron/preload.cjs', import.meta.url)),
    },
  })
  const cache = desktopMediaCache(app.getPath('userData'))
  for (const operation of ['read', 'write', 'has', 'usage']) {
    ipcMain.handle(`desktop:media-${operation}`, (event, scope, ...args) => {
      if (
        event.senderFrame !== probe.webContents.mainFrame ||
        event.senderFrame.url !== `http://127.0.0.1:${port}/media-probe` ||
        scope !== 'probe'
      )
        throw Error('Invalid probe')
      return cache[operation](scope, ...args)
    })
  }
  await probe.loadURL('about:blank')
})
