/** Os arquivos do cofre aberto, a lixeira e as perguntas ao índice. */
import { ipcMain, shell } from 'electron'
import type { OrganizeResult } from '../../src/platform/types'
import { isPdf, opensInApp, viewOnly } from '../../src/vault/names'
import { readPart, readStamp, readText, resolveInVault, writeText } from '../files'
import { moveInVault, organizeAttachments } from '../moving'
import { ask, change, currentVault, openedVault, reindex } from '../session'
import { attach, createFile, createFolder, duplicate, listTrash, looseAttachments, moveToTrash, purge, restore } from '../vault-files'
import { loadSettings } from '../vault-settings'
import { emit } from '../window'

export function handleFiles() {
  ipcMain.handle('file:read', async (_, path: unknown) => {
    const file = await resolveInVault(currentVault().root, path)
    return viewOnly(file) ? readStamp(file) : readText(file)
  })
  // Lido aos poucos e sem virar texto: é o que a tela pede a cada mudança no arquivo aberto, inclusive depois das gravações do próprio app.
  ipcMain.handle('file:hash', async (_, path: unknown) => (await readStamp(await resolveInVault(currentVault().root, path))).hash)
  ipcMain.handle('file:read-part', async (_, path: unknown, begin: unknown, end: unknown) => {
    const file = await resolveInVault(currentVault().root, path)
    if (!isPdf(file)) throw new Error('Este tipo de arquivo não é lido por partes')
    return readPart(file, Number(begin), Number(end))
  })
  ipcMain.handle('file:write', (_, path: unknown, text: string, hash: string) =>
    change(async (root) => {
      const file = await resolveInVault(root, path)
      if (!opensInApp(file)) throw new Error('Este tipo de arquivo não pode ser editado')
      const result = await writeText(file, text, hash)
      // Sem esperar o aviso do sistema, para os links novos já contarem se algo for renomeado agora.
      reindex([path as string])
      return result
    })
  )
  ipcMain.handle('file:create', (_, path: unknown) => change((root) => createFile(root, String(path))))
  ipcMain.handle('file:attach', (_, name: unknown, data: unknown) =>
    change(async (root) => {
      const { attachmentsFolder, organizeAttachments } = await loadSettings(root)
      const path = await attach(root, attachmentsFolder, organizeAttachments, String(name), data)
      reindex([path])
      return path
    })
  )
  ipcMain.handle('attachments:loose', async () => {
    const { root } = currentVault()
    return (await looseAttachments(root, (await loadSettings(root)).attachmentsFolder)).length
  })
  let organizing: Promise<OrganizeResult> | null = null
  ipcMain.handle('attachments:organize', () => (organizing ??= organizeAttachments().finally(() => (organizing = null))))
  ipcMain.handle('folder:create', (_, parent: unknown) => change((root) => createFolder(root, String(parent))))
  ipcMain.handle('file:duplicate', (_, path: unknown) => change((root) => duplicate(root, String(path))))
  ipcMain.handle('item:move', (_, from: unknown, to: unknown, before: unknown) => moveInVault(String(from), String(to), typeof before === 'string' || before === null ? before : undefined))
  ipcMain.handle('folder:organize', (_, folder: unknown, by: unknown) =>
    change(async () => {
      const { order } = currentVault()
      await order.organize(String(folder), by)
      emit({ type: 'order', order: order.entries() })
    })
  )
  ipcMain.handle('item:trash', (_, path: unknown) =>
    change(async (root) => {
      const id = await moveToTrash(root, String(path))
      openedVault()?.order.trash(id, String(path))
      return id
    })
  )
  ipcMain.handle('trash:list', () => listTrash(currentVault().root))
  ipcMain.handle('trash:restore', (_, id: unknown) =>
    change(async (root) => {
      const path = await restore(root, id)
      openedVault()?.order.restored(String(id), path)
      return path
    })
  )
  ipcMain.handle('trash:purge', (_, ids: unknown) => change((root) => purge(root, ids)))
  ipcMain.handle('item:show', async (_, path: unknown) => shell.showItemInFolder(await resolveInVault(currentVault().root, path)))
  ipcMain.handle('index:search', (_, query: unknown) => ask({ type: 'search', query: String(query) }))
  ipcMain.handle('index:backlinks', (_, path: unknown) => ask({ type: 'backlinks', path: String(path) }))
  ipcMain.handle('index:tags', () => ask({ type: 'tags' }))
  ipcMain.handle('index:pages', (_, paths: unknown) => ask({ type: 'pages', paths: Array.isArray(paths) ? paths.map(String) : undefined }))
}
