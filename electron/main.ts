import { createHash } from 'node:crypto'
import { mkdirSync, statSync } from 'node:fs'
import { readFile, rm, stat } from 'node:fs/promises'
import { dirname, extname, join, sep } from 'node:path'
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, protocol, shell, utilityProcess, type UtilityProcess } from 'electron'
import type { FileEntry, MoveResult, OrganizeResult, VaultEvent } from '../src/platform/types'
import { LinkUpdater } from '../src/vault/links'
import { fileNameProblem, isBase, isBoard, isPdf, movedPath, opensInApp, vaultIn, vaultName, viewOnly } from '../src/vault/names'
import { readPart, readStamp, readText, resolveInVault, writeText } from './files'
import type { IndexerMessage, IndexerRequest, Linking } from './indexer'
import type { SyncMessage, SyncRequest } from './sync'
import { bringFolder } from './bring-vault'
import { createVault, forgetVault, foundHomes, guardVault, isFolder, isInHome, isMarked, knownVaults, lastVault, listVaults, LOOK, markHome, patiently, rememberVault, renameVault, saveLook, saveVaultOrder, setVaultsHome, vaultBrought, vaultDeleted, vaultsHome } from './vaults'
import { adoptOldData, adoptOldFolder } from './old-name'
import { autoUpdate, currentTheme, loadTheme, rememberWindow, setAutoUpdate, setTheme, windowButtons, windowColor, windowPlace } from './preferences'
import { cancelDownload, cloudState, cloudVaults, downloadVault, dropLink, isDownloading, moveLink, resumeDownloads, stopDownloads, stopProcess, syncOf, uploadVault, watchCloud } from './cloud'
import { connectServer, forgetServer, syncServer, testServer } from './server'
import { setSpelling, textMenu } from './spelling'
import { checkUpdates, installUpdate, startUpdates, updateState } from './updates'
import { loadSettings, readSettings, saveSettings } from './vault-settings'
import { ORDER, VaultOrder } from './vault-order'
import { applyChange, type FileList, fileList } from '../src/vault/file-list'
import { type Observer, observeFolder } from './observe'
import type { VaultSettings } from '../src/vault/vault-settings'
import { attach, createFile, createFolder, duplicate, listTrash, looseAttachments, moveItem, moveToTrash, organizedPath, purge, restore } from './vault-files'

const IMAGES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml'
}

// Antes de qualquer leitura dos dados do app.
if (app.isPackaged) adoptOldData()
else if (process.env.MYNOTES_DADOS) app.setPath('userData', process.env.MYNOTES_DADOS)

// Usados nos testes. O app instalado ignora.
const testVault = app.isPackaged ? undefined : process.env.MYNOTES_COFRE
// Nos testes a janela não aparece, para não atrapalhar quem está usando o computador.
// No app instalado, quem diz é um arquivo na pasta de dados do teste, que continua valendo quando a atualização reabre o app.
// Ele só vale por meia hora: se sobrar de um teste, o app volta a aparecer.
const HIDDEN_FOR = 30 * 60_000
const hiddenByFile = () => {
  const made = statSync(join(app.getPath('userData'), 'janela-oculta'), { throwIfNoEntry: false })?.mtimeMs
  return made !== undefined && Date.now() - made < HIDDEN_FOR
}
const hidden = app.isPackaged ? hiddenByFile() : process.env.MYNOTES_OCULTA === '1'
// Sincronização experimental, só nos testes: {"url", "user", "password"}.
const testSync = app.isPackaged ? undefined : process.env.MYNOTES_SYNC

protocol.registerSchemesAsPrivileged([{ scheme: 'cofre', privileges: { standard: true, secure: true } }])

let win: BrowserWindow | null = null
let vault: { root: string; indexer: UtilityProcess; sync: UtilityProcess | null; watcher: Observer; order: VaultOrder } | null = null
let nextId = 0
/** As configurações que o app gravou por último, para reconhecer o próprio eco. */
let ownSettings = ''
const waiting = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>()
const writes = new Set<Promise<unknown>>()

const emit = (event: VaultEvent) => {
  if (win && !win.isDestroyed()) win.webContents.send('vault:event', event)
}

/** A sincronização do cofre anterior, que ainda pode estar saindo. */
let leaving: Promise<void> = Promise.resolve()

function closeVault() {
  vault?.watcher.close()
  if (vault) void stopProcess(vault.indexer)
  // Pode parar no meio: a próxima rodada refaz o que faltou.
  if (vault?.sync) leaving = stopProcess(vault.sync)
  vault = null
  for (const { reject } of waiting.values()) reject(new Error('Cofre fechado'))
  waiting.clear()
}

/** A última troca de cofre pedida. */
let switching: Promise<unknown> = Promise.resolve()

/**
 * Uma troca de cofre por vez, na ordem em que foram pedidas.
 * Duas aberturas juntas se intercalavam: valia a que demorava mais e não a pedida por último, e a tela podia ficar num cofre com o app lendo outro.
 */
function switchVault<T>(task: () => Promise<T>): Promise<T> {
  const result = switching.then(task)
  switching = result.catch(() => {})
  return result
}

/** O índice de um cofre, fora da pasta dele. */
function indexOf(root: string) {
  const id = createHash('sha1').update(root.toLowerCase()).digest('hex')
  return { id, db: join(app.getPath('userData'), 'indices', `${id}.db`) }
}

/** Muda a pasta inteira de um cofre. Se ele estiver aberto, fecha antes, para nada segurar a pasta, e volta se der errado. */
async function withFolder<T>(root: string, task: () => Promise<T>): Promise<T> {
  await guardVault(root)
  // Na fila das trocas, para não fechar no meio de uma abertura.
  const open = await switchVault(async () => {
    if (vault?.root !== root) return false
    while (writes.size) await Promise.all(writes)
    const old = vault
    if (old?.root !== root) return false
    const stopped = [old.indexer, old.sync].map((process) => process && stopProcess(process))
    closeVault()
    await Promise.race([Promise.all(stopped), new Promise((done) => setTimeout(done, 3000))])
    return true
  })
  const result = task()
  const settled = result.then(() => {}, () => {}).finally(() => writes.delete(settled))
  writes.add(settled)
  try {
    const value = await result
    // O índice tem uma cópia do texto das notas. O cofre renomeado ganha outro ao abrir.
    const { db } = indexOf(root)
    for (const end of ['', '-wal', '-shm']) await rm(db + end, { force: true, maxRetries: 5 }).catch(() => {})
    return value
  } catch (error) {
    if (open) await openVault(root)
    throw error
  }
}

const openVault = (root: string) => switchVault(() => openNow(root))

/** Só de dentro da fila das trocas. De fora, é openVault. */
async function openNow(root: string) {
  if (!(await stat(root)).isDirectory()) throw new Error('O cofre precisa ser uma pasta')
  // Numa pasta em que não dá para gravar, o cofre abre com as configurações padrão.
  await adoptOldFolder(root).catch(() => {})
  const order = new VaultOrder(
    root,
    (saving) => {
      const done = saving.finally(() => writes.delete(done))
      writes.add(done)
    },
    (error) => emit({ type: 'error', message: `A ordem da lista não foi salva: ${error instanceof Error ? error.message : error}` })
  )
  await order.load()
  closeVault()
  const { db } = indexOf(root)
  mkdirSync(join(db, '..'), { recursive: true })

  const indexer = utilityProcess.fork(join(__dirname, 'indexer.js'))
  /** A lista de arquivos como a tela a tem. O índice manda a lista inteira uma vez, e depois só as diferenças. */
  let list: FileList<FileEntry> | null = null
  indexer.on('message', (message: IndexerMessage) => {
    if (vault?.indexer !== indexer) return // aviso atrasado do cofre anterior
    if ('event' in message) {
      const { event } = message
      if (event.type === 'ready') order.ready = true
      if (event.type === 'files') list = fileList(event.files, event.folders)
      else if (event.type === 'files-changed' && list) applyChange(list, event)
      else return emit(event)
      order.listing(list.files.values(), list.folders)
      // Vão juntos, para nada mudar de lugar em duas etapas.
      return emit({ ...event, order: order.entries() })
    }
    const request = waiting.get(message.id)
    waiting.delete(message.id)
    if (message.error) request?.reject(new Error(message.error))
    else request?.resolve(message.result)
  })
  indexer.on('exit', (code) => {
    if (vault?.indexer !== indexer) return
    emit({ type: 'error', message: `O indexador parou (código ${code})` })
    for (const { reject } of waiting.values()) reject(new Error('O indexador parou'))
    waiting.clear()
  })
  const post = (request: IndexerRequest) => indexer.postMessage(request)

  // Junta os avisos do sistema, que chegam em rajada.
  let changed = new Set<string>()
  let missed = false
  let timer: NodeJS.Timeout | undefined
  let settingsTimer: NodeJS.Timeout | undefined
  let orderTimer: NodeJS.Timeout | undefined
  /** Verdadeiro enquanto este for o cofre aberto. */
  const open = () => vault?.indexer === indexer
  const pokeSync = () => {
    if (open()) vault!.sync?.postMessage({ type: 'changed' } satisfies SyncRequest)
  }
  const changedOnDisk = (name: string | null) => {
    const path = name?.replaceAll('\\', '/')
    if (path === '.mynotes/settings.json') {
      clearTimeout(settingsTimer)
      pokeSync()
      settingsTimer = setTimeout(async () => {
        // Lê depois das gravações pendentes, e ignora o eco do que o próprio app gravou:
        // sem isso, o aviso de um clique chegava depois do clique seguinte e desfazia a escolha.
        const settings = await change(readSettings).catch(() => null)
        if (!settings || !open() || JSON.stringify(settings) === ownSettings) return
        applySettings(settings)
        emit({ type: 'settings', settings })
      }, 150)
      return
    }
    if (path === ORDER) {
      clearTimeout(orderTimer)
      pokeSync()
      orderTimer = setTimeout(async () => {
        await order.load()
        if (open()) emit({ type: 'order', order: order.entries() })
      }, 150)
      return
    }
    if (path === LOOK) {
      pokeSync()
      return emit({ type: 'look' })
    }
    if (path?.split('/').some((part) => part.startsWith('.'))) return
    if (path) changed.add(path)
    else missed = true
    clearTimeout(timer)
    timer = setTimeout(() => {
      const paths = [...changed]
      if (missed) post({ type: 'rescan' })
      else post({ type: 'paths', paths })
      emit({ type: 'changed', paths })
      pokeSync()
      changed = new Set()
      missed = false
    }, 150)
  }
  const watcher = observeFolder(root, {
    change: changedOnDisk,
    lost: () => open() && emit({ type: 'error', message: 'A pasta do cofre não está acessível. O app volta a acompanhar as mudanças assim que ela voltar.' }),
    back() {
      if (!open()) return
      post({ type: 'rescan' })
      pokeSync()
    }
  })

  vault = { root, indexer, sync: null, watcher, order }
  // A lista é só um atalho: se não der para gravar, o cofre abre do mesmo jeito.
  await rememberVault(root).catch(() => {})
  // Por último: a tela precisa saber que o cofre abriu antes de receber os avisos do índice.
  post({ type: 'open', root, db })
  applySettings(await loadSettings(root))
  void connectSync()
  return root
}

/** As configurações do cofre que não dependem da tela. */
function applySettings({ spelling, theme }: VaultSettings) {
  setSpelling(spelling)
  if (theme && theme !== currentTheme()) setTheme(theme)
}

let connecting: Promise<void> = Promise.resolve()
/** Liga, pausa ou desliga a sincronização do cofre aberto, conforme o que está guardado. */
function connectSync(): Promise<void> {
  connecting = connecting.then(async () => {
    const open = vault
    if (!open) return
    const old = open.sync
    open.sync = null
    // Dois processos não podem usar o mesmo estado.
    if (old) await stopProcess(old)
    await leaving
    const start: SyncRequest | { paused: string } | null = testSync
      ? { type: 'start', root: open.root, state: join(app.getPath('userData'), 'sincronizacao', `${indexOf(open.root).id}.db`), ...JSON.parse(testSync) }
      : await syncOf(open.root)
    if (vault !== open) return
    if (!start) emit({ type: 'sync', state: 'off' })
    else if ('paused' in start) emit({ type: 'sync', state: 'paused', message: start.paused })
    else open.sync = startSync(start)
  }).catch((error) => emit({ type: 'sync', state: 'error', message: String(error) }))
  return connecting
}

function startSync(start: SyncRequest) {
  const sync = utilityProcess.fork(join(__dirname, 'sync.js'))
  sync.on('message', (message: SyncMessage) => {
    if (vault?.sync !== sync) return
    if (message.state === 'synced') {
      const { copies, problems } = message.report
      emit({ type: 'sync', state: 'synced', copies, problems })
    } else emit({ type: 'sync', ...message })
  })
  sync.on('exit', (code) => {
    if (vault?.sync === sync) emit({ type: 'sync', state: 'error', message: `A sincronização parou (código ${code})` })
  })
  sync.postMessage(start)
  return sync
}

/** O servidor mudou: tudo que depende dele começa de novo. */
async function serverChanged() {
  await stopDownloads()
  await connectSync()
  await resumeDownloads()
  emit({ type: 'cloud' })
}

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
      moveLink(from, result.path)
      await vaultBrought(from, result.path)
      return result
    })
  } finally {
    bringing = null
  }
}

function currentVault() {
  if (!vault) throw new Error('Nenhum cofre aberto')
  return vault
}

type Question =
  | { type: 'search'; query: string }
  | { type: 'backlinks'; path: string }
  | { type: 'tags' }
  | { type: 'pages'; paths?: string[] }
  | { type: 'linking'; from: string; to: string }

function ask(request: Question) {
  const { indexer } = currentVault()
  const id = ++nextId
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject })
    indexer.postMessage({ ...request, id })
  })
}

let changes: Promise<unknown> = Promise.resolve()

/** Uma alteração na pasta por vez. O app espera por elas antes de fechar. */
function change<T>(task: (root: string) => Promise<T>): Promise<T> {
  const { root } = currentVault()
  const result = changes.then(() => {
    if (vault?.root !== root) throw new Error('Cofre fechado')
    return task(root)
  })
  const done = result.catch(() => {}).finally(() => writes.delete(done))
  changes = done
  writes.add(done)
  return result
}

/** Um renomear por vez, do pedido ao fim. */
let moves: Promise<unknown> = Promise.resolve()

/**
 * Renomeia ou muda de pasta. A pergunta ao índice é feita antes de entrar na fila de gravações:
 * durante a indexação inicial a resposta demora, e os salvamentos não podem ficar esperando por ela.
 * Uma mudança por vez, porque a resposta só chega depois da lista de arquivos da mudança anterior, e é dessa lista que a ordem da árvore parte.
 */
function moveInVault(from: string, to: string, before?: string | null, links = false): Promise<MoveResult> {
  const { root } = currentVault()
  const result = moves.then(async () => {
    if (vault?.root !== root) throw new Error('Cofre fechado')
    await resolveInVault(root, from)
    await resolveInVault(root, to)
    const linking = from === to ? null : ((await ask({ type: 'linking', from, to })) as Linking)
    return change((root) => move(root, from, to, before, links, linking))
  })
  // O app espera por ela antes de fechar, como espera pelas gravações.
  const done = result.catch(() => {}).finally(() => writes.delete(done))
  moves = done
  writes.add(done)
  return result
}

/** links: corrige os links mesmo se a opção de atualizá-los estiver desligada. linking: o que o índice sabia dos links antes da mudança. */
async function move(root: string, from: string, to: string, before: string | null | undefined, links: boolean, linking: Linking | null): Promise<MoveResult> {
  await resolveInVault(root, from)
  await resolveInVault(root, to)
  const { indexer, order } = currentVault()
  if (from === to || !linking) {
    if (before !== undefined) {
      order.moved(from, to, before)
      emit({ type: 'order', order: order.entries() })
    }
    return { path: to, updated: 0, failed: [] }
  }
  const { paths, sources } = linking
  await moveItem(root, from, to)
  order.moved(from, to, before)
  const settings = await loadSettings(root)
  // As pastas escolhidas nas configurações acompanham a mudança.
  const { attachmentsFolder, newNotesFolder } = settings
  const folders = { attachmentsFolder: movedPath(attachmentsFolder, from, to), newNotesFolder: newNotesFolder && movedPath(newNotesFolder, from, to) }
  if (folders.attachmentsFolder !== attachmentsFolder || folders.newNotesFolder !== newNotesFolder) await saveSettings(root, folders).catch(() => {})
  emit({ type: 'moved', from, to })
  indexer.postMessage({ type: 'move', from, to } satisfies IndexerRequest)
  if (!settings.updateLinks && !links) return { path: to, updated: 0, failed: [] }

  const updater = new LinkUpdater(paths, from, to)
  const updated: string[] = []
  const failed: string[] = []
  const queue = [...sources]
  await Promise.all(
    Array.from({ length: 16 }, async () => {
      for (let source; (source = queue.pop()) !== undefined; ) {
        const path = movedPath(source, from, to)
        try {
          if (await updateLinks(root, path, source, updater)) updated.push(path)
        } catch {
          failed.push(path)
        }
      }
    })
  )
  indexer.postMessage({ type: 'paths', paths: updated } satisfies IndexerRequest)
  // O aviso do sistema demora e pode chegar com um caminho que já mudou de novo.
  if (updated.length) emit({ type: 'changed', paths: updated })
  return { path: to, updated: updated.length, failed }
}

/** Leva para as subpastas os anexos que já existiam. Um que não puder ser movido fica onde está, e os outros seguem. */
async function organizeAttachments(): Promise<OrganizeResult> {
  const { root } = currentVault()
  const { attachmentsFolder } = await loadSettings(root)
  const paths = await looseAttachments(root, attachmentsFolder)
  const result: OrganizeResult = { moved: 0, stayed: [], failed: [] }
  for (const [done, path] of paths.entries()) {
    // Outro cofre pode ter sido aberto no meio.
    if (vault?.root !== root) break
    emit({ type: 'organizing', done, total: paths.length })
    try {
      const { failed } = await moveInVault(path, await organizedPath(root, attachmentsFolder, path), undefined, true)
      result.moved++
      result.failed = [...new Set([...result.failed, ...failed])]
    } catch {
      result.stayed.push(path)
    }
  }
  return result
}

/** source é o caminho de antes da mudança, de onde os links relativos partiam. */
async function updateLinks(root: string, path: string, source: string, updater: LinkUpdater): Promise<boolean> {
  const file = await resolveInVault(root, path)
  for (let attempt = 0; attempt < 5; attempt++) {
    const { text, hash } = await readText(file)
    const next = isBoard(path) ? updater.canvas(text, source) : isBase(path) ? updater.base(text) : updater.note(text, source)
    if (next === text) return false
    // Se outro programa gravou enquanto isso, lê de novo.
    if ((await writeText(file, next, hash)).ok) return true
  }
  throw new Error('O arquivo não para de mudar')
}

function registerHandlers() {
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
      const known = (await knownVaults()).find((other) => other === path)
      if (!known) throw new Error('Esse cofre não está na lista')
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
    const known = (await knownVaults()).find((other) => other === path)
    if (!known) throw new Error('Esse cofre não está na lista')
    const name = String(value).trim()
    const problem = fileNameProblem(name)
    if (problem) throw new Error(problem)
    if (name === vaultName(known)) return known
    const open = vault?.root === known
    const to = await withFolder(known, async () => {
      const to = await renameVault(known, name)
      moveLink(known, to)
      return to
    })
    return open ? openVault(to) : to
  })
  ipcMain.handle('vault:delete', async (_, path: unknown) => {
    const known = (await knownVaults()).find((other) => other === path)
    if (!known) throw new Error('Esse cofre não está na lista')
    await withFolder(known, () =>
      patiently(() => shell.trashItem(known)).catch(() => {
        throw new Error('Não deu para mandar a pasta para a Lixeira do Windows. Feche os programas que usam arquivos dela e tente de novo.')
      })
    )
    await vaultDeleted(known)
    await dropLink(known)
  })
  ipcMain.handle('vault:look', async (_, path: unknown, look: unknown) => {
    const known = (await knownVaults()).find((other) => other === path)
    if (!known) throw new Error('Esse cofre não está na lista')
    const done = saveLook(known, look)
    const settled = done.catch(() => {}).finally(() => writes.delete(settled))
    writes.add(settled)
    await done
    return shownVaults()
  })
  ipcMain.handle('vault:pick', async () => {
    const result = await dialog.showOpenDialog(win!, { title: 'Abrir cofre', properties: ['openDirectory'] })
    if (result.canceled) return null
    const [path] = result.filePaths
    if (await isInHome(path)) return { path: await openVault(path), opened: true }
    picked = path
    return { path, opened: false }
  })
  ipcMain.handle('vault:home', () => vaultsHome())
  ipcMain.handle('vault:bring', (_, path: unknown, move: unknown) => bringVault(path, move === true))
  ipcMain.handle('vault:cancel-bring', () => bringing?.abort())
  ipcMain.handle('vault:close', () =>
    switchVault(async () => {
      while (writes.size) await Promise.all(writes)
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
    const result = await dialog.showOpenDialog(win!, {
      ...(create === true ? { title: 'Onde criar a pasta My Notes', buttonLabel: 'Criar aqui' } : { title: 'Pasta dos cofres', buttonLabel: 'Usar esta pasta' }),
      defaultPath: home?.available ? home.path : first && (await isFolder(dirname(first))) ? dirname(first) : app.getPath('documents'),
      properties: ['openDirectory']
    })
    return result.canceled ? null : setVaultsHome(result.filePaths[0], create === true)
  })
  ipcMain.handle('vault:create', (_, name: unknown) => switchVault(async () => openNow(await createVault(name))))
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
      vault?.indexer.postMessage({ type: 'paths', paths: [path as string] } satisfies IndexerRequest)
      return result
    })
  )
  ipcMain.handle('file:create', (_, path: unknown) => change((root) => createFile(root, String(path))))
  ipcMain.handle('file:attach', (_, name: unknown, data: unknown) =>
    change(async (root) => {
      const { attachmentsFolder, organizeAttachments } = await loadSettings(root)
      const path = await attach(root, attachmentsFolder, organizeAttachments, String(name), data)
      vault?.indexer.postMessage({ type: 'paths', paths: [path] } satisfies IndexerRequest)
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
      vault?.order.trash(id, String(path))
      return id
    })
  )
  ipcMain.handle('trash:list', () => listTrash(currentVault().root))
  ipcMain.handle('trash:restore', (_, id: unknown) => 
    change(async (root) => {
      const path = await restore(root, id)
      vault?.order.restored(String(id), path)
      return path
    })
  )
  ipcMain.handle('trash:purge', (_, ids: unknown) => change((root) => purge(root, ids)))
  ipcMain.handle('item:show', async (_, path: unknown) => shell.showItemInFolder(await resolveInVault(currentVault().root, path)))
  ipcMain.handle('index:search', (_, query: unknown) => ask({ type: 'search', query: String(query) }))
  ipcMain.handle('index:backlinks', (_, path: unknown) => ask({ type: 'backlinks', path: String(path) }))

  ipcMain.handle('index:tags', () => ask({ type: 'tags' }))
  ipcMain.handle('index:pages', (_, paths: unknown) => ask({ type: 'pages', paths: Array.isArray(paths) ? paths.map(String) : undefined }))
  ipcMain.handle('settings:read', () => loadSettings(currentVault().root))
  ipcMain.handle('settings:save', (_, changes: unknown) =>
    change(async (root) => {
      const settings = await saveSettings(root, changes)
      ownSettings = JSON.stringify(settings)
      applySettings(settings)
      return settings
    })
  )
  ipcMain.handle('vault:show', async () => {
    const problem = await shell.openPath(currentVault().root)
    if (problem) throw new Error(problem)
  })
  ipcMain.handle('theme:read', () => currentTheme())
  ipcMain.handle('theme:save', async (_, choice: unknown) => {
    const theme = setTheme(choice)
    if (vault) await change(async (root) => (ownSettings = JSON.stringify(await saveSettings(root, { theme }))))
    return theme
  })
  ipcMain.handle('app:zoom', ({ sender }, direction: unknown) => {
    sender.setZoomLevel(direction === 1 || direction === -1 ? Math.min(6, Math.max(-6, sender.getZoomLevel() + direction * 0.5)) : 0)
  })
  ipcMain.handle('app:version', () => app.getVersion())
  ipcMain.handle('update:state', () => updateState())
  ipcMain.handle('update:check', () => checkUpdates())
  ipcMain.handle('update:install', async () => {
    bringing?.abort()
    while (writes.size) await Promise.all(writes)
    installUpdate()
  })
  ipcMain.handle('update:auto', () => autoUpdate())
  ipcMain.handle('update:set-auto', (_, on: unknown) => setAutoUpdate(on))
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
  ipcMain.handle('cloud:state', () => cloudState(vault?.root ?? null))
  ipcMain.handle('cloud:vaults', () => cloudVaults())
  ipcMain.handle('cloud:upload', async (_, admin: unknown) => {
    await uploadVault(currentVault().root, admin)
    await connectSync()
    emit({ type: 'cloud' })
  })
  ipcMain.handle('cloud:unlink', async () => {
    const open = currentVault()
    const { sync } = open
    open.sync = null
    if (sync) await stopProcess(sync)
    await dropLink(open.root)
    await connectSync()
    emit({ type: 'cloud' })
  })
  ipcMain.handle('cloud:missing', (_, erase: unknown) => {
    const { sync } = currentVault()
    if (!sync) throw new Error('A sincronização não está ligada.')
    sync.postMessage((typeof erase === 'number' && erase > 0 ? { type: 'delete', count: erase } : { type: 'restore' }) satisfies SyncRequest)
  })
  ipcMain.handle('cloud:download', async (_, id: unknown) => {
    await downloadVault(id)
    emit({ type: 'cloud' })
  })
  ipcMain.handle('cloud:cancel', async (_, id: unknown) => {
    await cancelDownload(id)
    emit({ type: 'cloud' })
  })
  ipcMain.handle('app:licenses', () =>
    readFile(join(__dirname, '../licencas.txt'), 'utf8').catch(() => 'A lista é gerada ao compilar o app com npm run build.')
  )

  // Imagens do cofre. O front-end não lê o disco diretamente.
  protocol.handle('cofre', async (request) => {
    try {
      const file = await resolveInVault(currentVault().root, decodeURIComponent(new URL(request.url).pathname.slice(1)))
      const type = IMAGES[extname(file).toLowerCase()]
      if (!type) return new Response(null, { status: 415 })
      return new Response(new Uint8Array(await readFile(file)), { headers: { 'content-type': type } })
    } catch {
      return new Response(null, { status: 404 })
    }
  })
}

function createWindow() {
  const place = windowPlace()
  win = new BrowserWindow({
    ...place.bounds,
    show: !hidden,
    minWidth: 500,
    minHeight: 400,
    backgroundColor: windowColor(),
    autoHideMenuBar: true,
    // O nome só aparece na barra de tarefas.
    title: 'My Notes',
    titleBarStyle: 'hidden',
    titleBarOverlay: windowButtons(),
    webPreferences: {
      preload: join(__dirname, '../preload/preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      // A sincronização ainda não foi testada pela internet: só aparece rodando pelo código.
      additionalArguments: app.isPackaged ? [] : ['--sincronizacao'],
      // Sem isto, uma janela oculta desenha um quadro por segundo depois do primeiro arrasto.
      offscreen: hidden
    }
  })
  if (place.maximized && !hidden) win.maximize()
  win.on('close', () => rememberWindow(win!))
  textMenu(win)
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (event) => event.preventDefault())
  win.webContents.session.setPermissionRequestHandler((_, __, allow) => allow(false))
  const devUrl = process.env.ELECTRON_RENDERER_URL
  if (!app.isPackaged && devUrl) void win.loadURL(devUrl)
  else void win.loadFile(join(__dirname, '../renderer/index.html'))
}

/** O menu padrão do Electron fecha a janela com Ctrl+W e recarrega com Ctrl+R. Os atalhos do app, zoom incluído, ficam na tela. */
function createMenu() {
  Menu.setApplicationMenu(app.isPackaged ? null : Menu.buildFromTemplate([{ label: 'Exibir', submenu: [{ role: 'toggleDevTools' }] }]))
}

// Duas janelas gravariam no mesmo cofre e no mesmo índice. A segunda só traz a primeira para a frente.
if (app.requestSingleInstanceLock()) void app.whenReady().then(startApp)
else app.quit()
app.on('second-instance', () => {
  if (!win || win.isDestroyed() || hidden) return
  if (win.isMinimized()) win.restore()
  win.focus()
})

function startApp() {
  loadTheme()
  nativeTheme.on('updated', () => {
    if (!win || win.isDestroyed()) return
    win.setBackgroundColor(windowColor())
    win.setTitleBarOverlay(windowButtons())
  })
  setSpelling('off')
  createMenu()
  registerHandlers()
  createWindow()
  watchCloud(
    () => emit({ type: 'cloud' }),
    (path) => emit({ type: 'downloaded', path })
  )
  void resumeDownloads()
  startUpdates((state) => {
    if (win && !win.isDestroyed()) win.webContents.send('update:event', state)
  })
}

// Espera o que ainda está sendo gravado antes de sair.
app.on('window-all-closed', async () => {
  // Uma cópia pela metade é apagada, e o cofre continua onde estava.
  bringing?.abort()
  while (writes.size) await Promise.all(writes)
  closeVault()
  app.quit()
})
