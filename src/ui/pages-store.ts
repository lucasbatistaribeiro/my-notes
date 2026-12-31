/**
 * As páginas do cofre com as propriedades delas, sempre em dia.
 * Uma cópia só para a janela inteira: cada base, cada base dentro de uma página e a timeline leem daqui.
 * Antes, cada uma lia o cofre inteiro ao abrir e tinha a sua assinatura dos avisos.
 */
import { type PageInfo, platform, type VaultEvent } from '../platform'
import { splitNote } from '../vault/cover'
import { movedPath } from '../vault/names'

export type Pages = ReadonlyMap<string, PageInfo>

/** Acima disso, pedir tudo de uma vez é mais rápido. */
const MANY = 500

let pages: Pages | null = null
/** O que mudou e ainda não foi lido. Sem ninguém usando as páginas, as mudanças só são anotadas aqui, e lidas quando alguém voltar. */
let stale: Set<string> | 'all' = 'all'
let listening = false
/** Muda a cada cofre aberto, para a resposta de um pedido feito ao cofre anterior ser jogada fora. */
let vault = 0
/** Todas as leituras pedidas até agora. */
let reading: Promise<unknown> = Promise.resolve()
const watchers = new Set<() => void>()
const movers = new Set<(from: string, to: string) => void>()
const problems = new Set<(error: unknown) => void>()

function show(next: Pages | null) {
  pages = next
  for (const watcher of watchers) watcher()
}

/** Sem caminhos, lê todas. As respostas chegam na ordem dos pedidos: a mais nova nunca é coberta por uma mais antiga. */
function read(paths?: string[]): Promise<void> {
  const from = vault
  const result = platform.pages(paths).then((found) => {
    if (from !== vault) return
    const got = new Map(found.map((page) => [page.path, page]))
    if (!paths) return show(got)
    // Sem a lista inteira, um pedaço dela não serve para nada.
    if (!pages) return
    const next = new Map(pages)
    for (const path of paths) {
      const page = got.get(path)
      if (page) next.set(path, page)
      else next.delete(path)
    }
    show(next)
  })
  reading = Promise.allSettled([reading, result])
  return result
}

/** Lê o que ficou anotado. */
function catchUp(): Promise<void> {
  const what = stale
  stale = new Set()
  if (what === 'all' || !pages || what.size > MANY) return read()
  return what.size ? read([...what]) : Promise.resolve()
}

function failed(error: unknown) {
  for (const report of problems) report(error)
}

function note(paths: string[]) {
  if (stale !== 'all') for (const path of paths) stale.add(path)
}

function onEvent(event: VaultEvent) {
  if (event.type === 'files') {
    // A lista inteira só chega quando um cofre abre: o que havia aqui era de outro.
    vault++
    stale = 'all'
    show(null)
  } else if (event.type === 'moved') {
    const to = (path: string) => movedPath(path, event.from, event.to)
    // As páginas que não mudaram de caminho continuam as mesmas, para quem guarda contas feitas com elas.
    if (pages) show(new Map([...pages.values()].map((page) => [to(page.path), to(page.path) === page.path ? page : { ...page, path: to(page.path) }])))
    if (stale !== 'all') stale = new Set([...stale].map(to))
    for (const mover of movers) mover(event.from, event.to)
    return
  } else if (event.type === 'ready') stale = 'all'
  else if (event.type === 'changed') note(event.paths)
  else if (event.type === 'files-changed') {
    const now = pages
    const gone = now ? event.gone.filter((path) => now.has(path)) : []
    if (gone.length) {
      const next = new Map(now)
      for (const path of gone) next.delete(path)
      show(next)
    }
    note(
      event.files
        .filter(({ path, size, mtime }) => {
          const page = now?.get(path)
          return !page || page.mtime !== mtime || page.size !== size
        })
        .map(({ path }) => path)
    )
  } else return
  if (watchers.size) catchUp().catch(failed)
}

function listen() {
  if (listening) return
  listening = true
  // Um por janela, e fica: é ele que anota o que muda enquanto nenhuma base está aberta.
  platform.onVaultEvent(onEvent)
}

/** Avisa a cada mudança. A primeira tela que chega faz a leitura, e as outras usam a mesma. onError: uma leitura falhou. */
export function watchPages(watcher: () => void, onError: (error: unknown) => void = () => {}): () => void {
  listen()
  watchers.add(watcher)
  problems.add(onError)
  if (watchers.size === 1) catchUp().catch(failed)
  return () => {
    watchers.delete(watcher)
    problems.delete(onError)
  }
}

/** null enquanto a primeira leitura de um cofre não chega. */
export const currentPages = () => pages

/** Avisa quando algo muda de nome ou de pasta, com as páginas já no caminho novo. */
export function watchMoves(mover: (from: string, to: string) => void): () => void {
  movers.add(mover)
  return () => void movers.delete(mover)
}

/** Lê de novo estas páginas, que o app acabou de gravar. Um erro vai para quem está usando as páginas. */
export const reloadPages = (paths: string[]): Promise<void> => (paths.length ? read(paths).catch(failed) : Promise.resolve())

/** Mostra já o que acabou de ser gravado numa página, sem esperar o índice. */
export function pageWritten(path: string, text: string): Promise<void> {
  const page = pages?.get(path)
  if (page) show(new Map(pages).set(path, { ...page, props: splitNote(text).items }))
  return reloadPages([path])
}

/** Todas as páginas, em dia, para quem não está na tela. */
export async function freshPages(): Promise<Pages> {
  listen()
  await catchUp()
  await reading
  return pages ?? new Map()
}
