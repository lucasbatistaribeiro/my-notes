/** Abre um cofre: o índice, a pasta observada e a ordem da lista. */
import { mkdirSync } from 'node:fs'
import { rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { app, utilityProcess } from 'electron'
import type { FileEntry } from '../src/platform/types'
import { applyChange, type FileList, fileList } from '../src/vault/file-list'
import { stopProcess } from './cloud'
import type { IndexerMessage, IndexerRequest } from './indexer'
import { observeFolder } from './observe'
import { adoptOldFolder } from './old-name'
import { allWritten, answer, applySettings, change, closeVault, isOwnEcho, openedVault, rejectQuestions, startSession, switchVault, track } from './session'
import type { SyncRequest } from './sync'
import { ORDER, VaultOrder } from './vault-order'
import { loadSettings, readSettings } from './vault-settings'
import { connectSync } from './vault-sync'
import { guardVault, LOOK, rememberVault, vaultId } from './vaults'
import { emit } from './window'

/** O índice de um cofre, fora da pasta dele. */
const indexOf = (root: string) => join(app.getPath('userData'), 'indices', `${vaultId(root)}.db`)

/** Muda a pasta inteira de um cofre. Se ele estiver aberto, fecha antes, para nada segurar a pasta, e volta se der errado. */
export async function withFolder<T>(root: string, task: () => Promise<T>): Promise<T> {
  await guardVault(root)
  // Na fila das trocas, para não fechar no meio de uma abertura.
  const open = await switchVault(async () => {
    if (openedVault()?.root !== root) return false
    await allWritten()
    const old = openedVault()
    if (old?.root !== root) return false
    const stopped = [old.indexer, old.sync].map((process) => process && stopProcess(process))
    closeVault()
    await Promise.race([Promise.all(stopped), new Promise((done) => setTimeout(done, 3000))])
    return true
  })
  const result = task()
  void track(result)
  try {
    const value = await result
    // O índice tem uma cópia do texto das notas. O cofre renomeado ganha outro ao abrir.
    const db = indexOf(root)
    for (const end of ['', '-wal', '-shm']) await rm(db + end, { force: true, maxRetries: 5 }).catch(() => {})
    return value
  } catch (error) {
    if (open) await openVault(root)
    throw error
  }
}

export const openVault = (root: string) => switchVault(() => openNow(root))

/** Só de dentro da fila das trocas. De fora, é openVault. */
export async function openNow(root: string) {
  if (!(await stat(root)).isDirectory()) throw new Error('O cofre precisa ser uma pasta')
  // Numa pasta em que não dá para gravar, o cofre abre com as configurações padrão.
  await adoptOldFolder(root).catch(() => {})
  const order = new VaultOrder(
    root,
    (saving) => void track(saving),
    (error) => emit({ type: 'error', message: `A ordem da lista não foi salva: ${error instanceof Error ? error.message : error}` })
  )
  await order.load()
  const db = indexOf(root)
  mkdirSync(join(db, '..'), { recursive: true })
  // Daqui em diante nada pode falhar: a tela ficaria com um cofre já fechado.
  closeVault()

  const indexer = utilityProcess.fork(join(__dirname, 'indexer.js'))
  /** Verdadeiro enquanto este for o cofre aberto. */
  const open = () => openedVault()?.indexer === indexer
  /** A lista de arquivos como a tela a tem. O índice manda a lista inteira uma vez, e depois só as diferenças. */
  let list: FileList<FileEntry> | null = null
  indexer.on('message', (message: IndexerMessage) => {
    if (!open()) return // aviso atrasado do cofre anterior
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
    answer(message)
  })
  indexer.on('exit', (code) => {
    if (!open()) return
    emit({ type: 'error', message: `O indexador parou (código ${code})` })
    rejectQuestions('O indexador parou')
  })
  const post = (request: IndexerRequest) => indexer.postMessage(request)

  // Junta os avisos do sistema, que chegam em rajada.
  let changed = new Set<string>()
  let missed = false
  let timer: NodeJS.Timeout | undefined
  let settingsTimer: NodeJS.Timeout | undefined
  let orderTimer: NodeJS.Timeout | undefined
  const pokeSync = () => {
    if (open()) openedVault()!.sync?.postMessage({ type: 'changed' } satisfies SyncRequest)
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
        if (!settings || !open() || isOwnEcho(settings)) return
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
    lost: (never) =>
      open() &&
      emit({
        type: 'error',
        message: never
          ? 'O disco deste cofre não avisa quando um arquivo muda. O que outro programa mudar só aparece ao abrir o cofre de novo.'
          : 'A pasta do cofre não está acessível. O app volta a acompanhar as mudanças assim que ela voltar.'
      }),
    back() {
      if (!open()) return
      post({ type: 'rescan' })
      pokeSync()
    }
  })

  startSession({ root, indexer, sync: null, watcher, order })
  // A lista é só um atalho: se não der para gravar, o cofre abre do mesmo jeito.
  await rememberVault(root).catch(() => {})
  // Por último: a tela precisa saber que o cofre abriu antes de receber os avisos do índice.
  post({ type: 'open', root, db })
  applySettings(await loadSettings(root))
  void connectSync()
  return root
}
