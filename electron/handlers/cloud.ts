/** O servidor de sincronização e os cofres guardados nele. */
import { ipcMain } from 'electron'
import { cancelDownload, cloudState, cloudVaults, downloadVault, dropLink, uploadVault } from '../cloud'
import { connectServer, forgetServer, syncServer, testServer } from '../server'
import { currentVault, openedVault } from '../session'
import type { SyncRequest } from '../sync'
import { connectSync, serverChanged, stopSync } from '../vault-sync'
import { isFolder } from '../vaults'
import { emit } from '../window'

export function handleCloud() {
  ipcMain.handle('server:read', () => syncServer())
  ipcMain.handle('server:connect', async (_, url: unknown, user: unknown, password: unknown) => {
    const server = await connectServer(url, user, password)
    await serverChanged()
    return server
  })
  ipcMain.handle('server:test', () => testServer())
  ipcMain.handle('server:forget', async () => {
    forgetServer()
    await serverChanged()
  })
  ipcMain.handle('cloud:state', () => cloudState(openedVault()?.root ?? null))
  ipcMain.handle('cloud:vaults', () => cloudVaults())
  ipcMain.handle('cloud:upload', async (_, admin: unknown) => {
    await uploadVault(currentVault().root, admin)
    await connectSync()
    emit({ type: 'cloud' })
  })
  ipcMain.handle('cloud:unlink', async () => {
    const { root } = currentVault()
    await stopSync()
    await dropLink(root)
    await connectSync()
    emit({ type: 'cloud' })
  })
  ipcMain.handle('cloud:missing', (_, erase: unknown) => {
    const { sync } = currentVault()
    if (!sync) throw new Error('A sincronização não está ligada.')
    sync.postMessage((typeof erase === 'number' && erase > 0 ? { type: 'delete', count: erase } : { type: 'restore' }) satisfies SyncRequest)
  })
  ipcMain.handle('cloud:download', async (_, id: unknown) => {
    // A pasta do cofre aberto pode ter sido apagada por fora. Ele precisa soltar a ligação para ser baixado de novo.
    const open = openedVault()
    const lost = !!open && !(await isFolder(open.root))
    if (lost) await stopSync()
    try {
      await downloadVault(id)
    } finally {
      if (lost) await connectSync()
    }
    emit({ type: 'cloud' })
  })
  ipcMain.handle('cloud:cancel', async (_, id: unknown) => {
    await cancelDownload(id)
    emit({ type: 'cloud' })
  })
}
