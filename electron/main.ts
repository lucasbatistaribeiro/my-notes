// O primeiro de todos: ele decide de onde vêm os dados do app.
import './startup'
import { app, nativeTheme } from 'electron'
import { resumeDownloads, watchCloud } from './cloud'
import { handleApp } from './handlers/app'
import { handleCloud } from './handlers/cloud'
import { handleFiles } from './handlers/files'
import { handleVaults, stopBringing } from './handlers/vaults'
import { loadTheme } from './preferences'
import { allWritten, closeVault } from './session'
import { setSpelling } from './spelling'
import { startUpdates } from './updates'
import { allowImages, serveImages } from './vault-images'
import { createMenu, createWindow, emit, emitUpdate, focusWindow, paintWindow } from './window'

allowImages()

// Duas janelas gravariam no mesmo cofre e no mesmo índice. A segunda só traz a primeira para a frente.
if (app.requestSingleInstanceLock()) void app.whenReady().then(startApp)
else app.quit()
app.on('second-instance', focusWindow)

function startApp() {
  loadTheme()
  nativeTheme.on('updated', paintWindow)
  setSpelling('off')
  createMenu()
  handleVaults()
  handleFiles()
  handleApp()
  handleCloud()
  serveImages()
  createWindow()
  watchCloud(
    () => emit({ type: 'cloud' }),
    (path) => emit({ type: 'downloaded', path })
  )
  void resumeDownloads()
  startUpdates(emitUpdate)
}

// Espera o que ainda está sendo gravado antes de sair.
app.on('window-all-closed', async () => {
  stopBringing()
  await allWritten()
  closeVault()
  app.quit()
})
