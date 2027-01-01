/** O cofre aberto e a fila do que é gravado nele. */
import type { UtilityProcess } from 'electron'
import type { VaultSettings } from '../src/vault/vault-settings'
import { stopProcess } from './cloud'
import { requireFolder } from './files'
import type { IndexerRequest, Reply } from './indexer'
import type { Observer } from './observe'
import { currentTheme, setTheme } from './preferences'
import { setSpelling } from './spelling'
import type { VaultOrder } from './vault-order'
import { saveSettings } from './vault-settings'

export interface Session {
  root: string
  indexer: UtilityProcess
  sync: UtilityProcess | null
  watcher: Observer
  order: VaultOrder
}
let vault: Session | null = null

export const openedVault = () => vault

export function currentVault() {
  if (!vault) throw new Error('Nenhum cofre aberto')
  return vault
}

export function startSession(session: Session) {
  vault = session
}

/** A sincronização do cofre anterior, que ainda pode estar saindo. */
let leaving: Promise<void> = Promise.resolve()
export const previousSync = () => leaving

export function closeVault() {
  vault?.watcher.close()
  if (vault) void stopProcess(vault.indexer)
  // Pode parar no meio: a próxima rodada refaz o que faltou.
  if (vault?.sync) leaving = stopProcess(vault.sync)
  vault = null
  rejectQuestions('Cofre fechado')
}

// Trocas de cofre

/** A última troca de cofre pedida. */
let switching: Promise<unknown> = Promise.resolve()

/**
 * Uma troca de cofre por vez, na ordem em que foram pedidas.
 * Duas aberturas juntas se intercalavam: valia a que demorava mais e não a pedida por último, e a tela podia ficar num cofre com o app lendo outro.
 */
export function switchVault<T>(task: () => Promise<T>): Promise<T> {
  const result = switching.then(task)
  switching = result.catch(() => {})
  return result
}

// Perguntas ao índice

let nextId = 0
const waiting = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>()

type Question =
  | { type: 'search'; query: string }
  | { type: 'backlinks'; path: string }
  | { type: 'tags' }
  | { type: 'pages'; paths?: string[] }
  | { type: 'linking'; from: string; to: string }

export function ask(request: Question) {
  const { indexer } = currentVault()
  const id = ++nextId
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject })
    indexer.postMessage({ ...request, id })
  })
}

/** A resposta do índice a uma pergunta. */
export function answer({ id, result, error }: Reply) {
  const request = waiting.get(id)
  waiting.delete(id)
  if (error) request?.reject(new Error(error))
  else request?.resolve(result)
}

export function rejectQuestions(reason: string) {
  for (const { reject } of waiting.values()) reject(new Error(reason))
  waiting.clear()
}

/** Pede ao índice para ler estes arquivos de novo, sem esperar o aviso do sistema. */
export const reindex = (paths: string[]) => vault?.indexer.postMessage({ type: 'paths', paths } satisfies IndexerRequest)

// Gravações

const writes = new Set<Promise<unknown>>()

/** O app espera por ela antes de fechar. O que devolve termina junto e nunca falha. */
export function track(task: Promise<unknown>): Promise<unknown> {
  const done: Promise<unknown> = task.catch(() => {}).finally(() => writes.delete(done))
  writes.add(done)
  return done
}

/** Espera o que ainda está sendo gravado, e o que começar enquanto isso. */
export async function allWritten() {
  while (writes.size) await Promise.all(writes)
}

let changes: Promise<unknown> = Promise.resolve()

/** Uma alteração na pasta por vez. O app espera por elas antes de fechar. */
export function change<T>(task: (root: string) => Promise<T>): Promise<T> {
  const { root } = currentVault()
  const result = changes.then(async () => {
    if (vault?.root !== root) throw new Error('Cofre fechado')
    await requireFolder(root)
    return task(root)
  })
  changes = track(result)
  return result
}

// Configurações

/** As configurações que o app gravou por último, para reconhecer o próprio eco. */
let ownSettings = ''
export const isOwnEcho = (settings: VaultSettings) => JSON.stringify(settings) === ownSettings

/** Só de dentro de change(). */
export async function saveOwnSettings(root: string, changes: unknown) {
  const settings = await saveSettings(root, changes)
  ownSettings = JSON.stringify(settings)
  return settings
}

/** As configurações do cofre que não dependem da tela. */
export function applySettings({ spelling, theme }: VaultSettings) {
  setSpelling(spelling)
  if (theme && theme !== currentTheme()) setTheme(theme)
}
