/** As configurações, o tema, o zoom e as atualizações do app. */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app, ipcMain } from 'electron'
import { autoUpdate, currentTheme, setAutoUpdate, setTheme } from '../preferences'
import { allWritten, applySettings, change, currentVault, openedVault, saveOwnSettings } from '../session'
import { checkUpdates, installUpdate, updateState } from '../updates'
import { loadSettings } from '../vault-settings'
import { stopBringing } from './vaults'

export function handleApp() {
  ipcMain.handle('settings:read', () => loadSettings(currentVault().root))
  ipcMain.handle('settings:save', (_, changes: unknown) =>
    change(async (root) => {
      const settings = await saveOwnSettings(root, changes)
      applySettings(settings)
      return settings
    })
  )
  ipcMain.handle('theme:read', () => currentTheme())
  ipcMain.handle('theme:save', async (_, choice: unknown) => {
    const theme = setTheme(choice)
    if (openedVault()) await change((root) => saveOwnSettings(root, { theme }))
    return theme
  })
  ipcMain.handle('app:zoom', ({ sender }, direction: unknown) => {
    sender.setZoomLevel(direction === 1 || direction === -1 ? Math.min(6, Math.max(-6, sender.getZoomLevel() + direction * 0.5)) : 0)
  })
  ipcMain.handle('app:version', () => app.getVersion())
  ipcMain.handle('update:state', () => updateState())
  ipcMain.handle('update:check', () => checkUpdates())
  ipcMain.handle('update:install', async () => {
    stopBringing()
    await allWritten()
    installUpdate()
  })
  ipcMain.handle('update:auto', () => autoUpdate())
  ipcMain.handle('update:set-auto', (_, on: unknown) => setAutoUpdate(on))
  ipcMain.handle('app:licenses', () =>
    readFile(join(__dirname, '../licencas.txt'), 'utf8').catch(() => 'A lista é gerada ao compilar o app com npm run build.')
  )
}
