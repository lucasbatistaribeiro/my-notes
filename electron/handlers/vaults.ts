/** A lista de cofres: abrir, criar, renomear, trazer e excluir. */
import { dirname, sep } from 'node:path'
import { app, dialog, ipcMain, shell } from 'electron'
import { fileNameProblem, vaultIn, vaultName } from '../../src/vault/names'
import { bringFolder } from '../bring-vault'
import { dropLink, isDownloading, moveLink } from '../cloud'
import { openNow, openVault, withFolder } from '../open-vault'
import { allWritten, closeVault, currentVault, openedVault, switchVault, track } from '../session'
import { testVault } from '../startup'
import { createVault, forgetVault, foundHomes, isFolder, isInHome, isMarked, knownVaults, lastVault, listVaults, markHome, patiently, renameVault, saveLook, saveVaultOrder, setVaultsHome, vaultBrought, vaultDeleted, vaultsHome } from '../vaults'
import { emit, openWindow } from '../window'

/** Um cofre que ainda está chegando não aparece na barra. */
const shownVaults = async () => {
  const free = await isFree()
  return (await listVaults()).filter(({ path }) => !isDownloading(path)).map((vault) => ({ ...vault, outside: vault.outside && !free(vault.path) }))
}
/** Nos testes, o cofre indicado abre em qualquer lugar enquanto não houver uma pasta dos cofres. */
async function isFree(): Promise<(path: string) => boolean> {
  const home = testVault && (await vaultsHome())
  return (path) => !!testVault && !home && path === testVault
}

/** A pasta que a pessoa acabou de escolher na janela do Windows. */
let picked: string | null = null
/** A cópia de um cofre em andamento. */
let bringing: AbortController | null = null

async function bringVault(value: unknown, move: boolean) {
  const home = await vaultsHome()
  if (!home?.available) throw new Error('Escolha antes a pasta dos cofres.')
  const known = await knownVaults()
  const from = picked === value ? picked : known.find((other) => other === value)
  if (!from) throw new Error('Esse cofre não está na lista')
  if (bringing) throw new Error('Outro cofre está sendo trazido.')
  if (vaultIn(home.path, from)) return { path: from, left: null }
  const around = known.find((other) => other !== from && from.toLowerCase().startsWith(`${other}${sep}`.toLowerCase()))
  if (around) throw new Error(`Essa pasta faz parte do cofre ${vaultName(around)}.`)
  if (await isMarked(from)) throw new Error('Essa pasta não é um cofre: ela guarda vários. Para usá-la, mude a pasta dos cofres em Configurações, Cofres.')
  const control = (bringing = new AbortController())
  try {
    return await withFolder(from, async () => {
      const result = await bringFolder(from, home.path, move, (path) => shell.trashItem(path), (done, total) => emit({ type: 'bringing', done, total }), control.signal)
      await moveLink(from, result.path)
      await vaultBrought(from, result.path)
      return result
    })
  } finally {
    bringing = null
  }
}

/** Uma cópia pela metade é apagada, e o cofre continua onde estava. */
export const stopBringing = () => bringing?.abort()

/** Só vale um cofre que já está na lista. */
async function listed(path: unknown): Promise<string> {
  const known = (await knownVaults()).find((other) => other === path)
  if (!known) throw new Error('Esse cofre não está na lista')
  return known
}

export function handleVaults() {
  ipcMain.handle('vault:initial', () =>
    switchVault(async () => {
      await markHome()
      const last = testVault || (await lastVault())
      return last && ((await isFree())(last) || (await isInHome(last))) && (await isFolder(last)) ? openNow(last) : null
    })
  )
  ipcMain.handle('vault:list', () => shownVaults())
  // As conferências também entram na fila: assim a ordem das trocas é a dos pedidos, e não a de quem conferiu mais rápido.
  ipcMain.handle('vault:open', (_, path: unknown) =>
    switchVault(async () => {
      const known = await listed(path)
      if (isDownloading(known)) throw new Error('Este cofre ainda está sendo baixado.')
      if (!(await isInHome(known)) && !(await isFree())(known)) throw new Error('Esse cofre está fora da pasta dos cofres.')
      return openNow(known)
    })
  )
  ipcMain.handle('vault:forget', async (_, path: unknown) => {
    await forgetVault(String(path))
    return shownVaults()
  })
  ipcMain.handle('vault:rename', async (_, path: unknown, value: unknown) => {
    const known = await listed(path)
    const name = String(value).trim()
    const problem = fileNameProblem(name)
    if (problem) throw new Error(problem)
    if (name === vaultName(known)) return known
    const open = openedVault()?.root === known
    const to = await withFolder(known, async () => {
      const to = await renameVault(known, name)
      await moveLink(known, to)
      return to
    })
    return open ? openVault(to) : to
  })
  ipcMain.handle('vault:delete', async (_, path: unknown) => {
    const known = await listed(path)
    await withFolder(known, () =>
      patiently(() => shell.trashItem(known)).catch(() => {
        throw new Error('Não deu para mandar a pasta para a Lixeira do Windows. Feche os programas que usam arquivos dela e tente de novo.')
      })
    )
    await vaultDeleted(known)
    await dropLink(known)
  })
  ipcMain.handle('vault:look', async (_, path: unknown, look: unknown) => {
    const known = await listed(path)
    const saving = saveLook(known, look)
    void track(saving)
    await saving
    return shownVaults()
  })
  ipcMain.handle('vault:pick', async () => {
    const result = await dialog.showOpenDialog(openWindow()!, { title: 'Abrir cofre', properties: ['openDirectory'] })
    if (result.canceled) return null
    const [path] = result.filePaths
    if (await isInHome(path)) return { path: await openVault(path), opened: true }
    picked = path
    return { path, opened: false }
  })
  ipcMain.handle('vault:home', () => vaultsHome())
  ipcMain.handle('vault:bring', (_, path: unknown, move: unknown) => bringVault(path, move === true))
  ipcMain.handle('vault:cancel-bring', () => stopBringing())
  ipcMain.handle('vault:close', () =>
    switchVault(async () => {
      await allWritten()
      closeVault()
    })
  )
  let found: string[] = []
  ipcMain.handle('vault:find-homes', async () => {
    const homes = await foundHomes()
    found = homes.map(({ path }) => path)
    return homes
  })
  ipcMain.handle('vault:use-home', (_, path: unknown) => {
    const home = found.find((other) => other === path)
    if (!home) throw new Error('Escolha uma das pastas encontradas.')
    return setVaultsHome(home, false)
  })
  ipcMain.handle('vault:order', (_, paths: unknown, changed: unknown) => saveVaultOrder(paths, changed === true))
  ipcMain.handle('vault:pick-home', async (_, create: unknown) => {
    const home = await vaultsHome()
    // Quem já tem cofres costuma ter todos no mesmo lugar.
    const [first] = await knownVaults()
    const result = await dialog.showOpenDialog(openWindow()!, {
      ...(create === true ? { title: 'Onde criar a pasta My Notes', buttonLabel: 'Criar aqui' } : { title: 'Pasta dos cofres', buttonLabel: 'Usar esta pasta' }),
      defaultPath: home?.available ? home.path : first && (await isFolder(dirname(first))) ? dirname(first) : app.getPath('documents'),
      properties: ['openDirectory']
    })
    return result.canceled ? null : setVaultsHome(result.filePaths[0], create === true)
  })
  ipcMain.handle('vault:create', (_, name: unknown) => 
    switchVault(async () => {
      const path = await createVault(name)
      // Um cofre com esse nome pode ter sido apagado por fora. O novo não continua a sincronização dele.
      await dropLink(path)
      return openNow(path)
    })
  )
  ipcMain.handle('vault:show', async () => {
    const problem = await shell.openPath(currentVault().root)
    if (problem) throw new Error(problem)
  })
}
