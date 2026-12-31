/**
 * As páginas do cofre com as propriedades delas, sempre em dia.
 * Uma cópia só para a janela inteira: cada base, cada base dentro de uma página e a timeline leem daqui.
 * As bases usam o cofre inteiro, lido uma vez. A timeline usa só as páginas dela: enquanto ninguém precisou do cofre inteiro, só essas são pedidas ao índice.
 */
import { type PageInfo, platform, type VaultEvent } from '../platform'
import { splitNote } from '../vault/cover'
import { movedPath } from '../vault/names'

export type Pages = ReadonlyMap<string, PageInfo>
/** O que se sabe agora. Troca a cada mudança, e é assim que as telas sabem que há algo novo. */
export interface Known {
  /** undefined: ainda não se sabe. null: o cofre não tem a página. */
  at(path: string): PageInfo | null | undefined
}

/** Acima disso, pedir tudo de uma vez é mais rápido. */
const MANY = 500

/** O que se sabe das páginas. Só é o cofre inteiro depois de whole. */
let pages: Pages = new Map()
/** O cofre inteiro já foi pedido ao índice. */
let wholeAsked = false
/** E a resposta chegou. */
let whole = false
/** Sem o cofre inteiro: as páginas pedidas uma a uma que o índice já respondeu, estejam nele ou não. */
let asked = new Set<string>()
/** As pedidas uma a uma que ainda não chegaram. */
let coming = new Set<string>()
/** O que mudou e ainda não foi lido de novo. Sem ninguém usando as páginas, as mudanças só ficam anotadas aqui, e são lidas quando alguém voltar. */
let stale: Set<string> | 'all' = new Set()
/** Quantos pedidos de cada página estão a caminho, e quantos do cofre inteiro. */
const flying = new Map<string, number>()
let flyingWhole = 0
let listening = false
/** Muda a cada cofre aberto, para a resposta de um pedido feito ao cofre anterior ser jogada fora. */
let vault = 0
/** Todas as leituras pedidas até agora. */
let reading: Promise<unknown> = Promise.resolve()
/** Quem usa o cofre inteiro. */
const watchers = new Set<() => void>()
/** Quem usa só algumas páginas, e quais. */
const partial = new Map<() => void, ReadonlySet<string>>()
const movers = new Set<(from: string, to: string) => void>()
const problems = new Set<(error: unknown) => void>()

const pageAt = (path: string) => (whole || asked.has(path) ? (pages.get(path) ?? null) : undefined)
let known: Known = { at: pageAt }

function show(next: Pages) {
  pages = next
  known = { at: pageAt }
  for (const watcher of [...watchers, ...partial.keys()]) watcher()
}

function failed(error: unknown) {
  for (const report of problems) report(error)
}

/** Sem caminhos, lê o cofre inteiro. As respostas chegam na ordem dos pedidos: a mais nova nunca é coberta por uma mais antiga. */
function read(paths?: string[]): Promise<void> {
  const from = vault
  if (paths && !wholeAsked) for (const path of paths) coming.add(path)
  if (paths) for (const path of paths) flying.set(path, (flying.get(path) ?? 0) + 1)
  else flyingWhole++
  const landed = () => {
    if (from !== vault) return
    if (!paths) flyingWhole--
    else
      for (const path of paths) {
        const left = flying.get(path)! - 1
        if (left) flying.set(path, left)
        else flying.delete(path)
      }
  }
  const result = platform.pages(paths).finally(landed).then(
    (found) => {
      if (from !== vault) return
      const got = new Map(found.map((page) => [page.path, page]))
      if (!paths) {
        whole = true
        asked = new Set()
        coming = new Set()
        return show(got)
      }
      const next = new Map(pages)
      for (const path of paths) {
        const page = got.get(path)
        if (page) next.set(path, page)
        else next.delete(path)
        // Fora daqui, a página mudou depois do pedido sem ninguém a usar: esta resposta pode já estar velha.
        if (!whole && coming.delete(path)) asked.add(path)
      }
      show(next)
    },
    (error: unknown) => {
      // O que não chegou continua por ler, para a próxima tentativa.
      if (from === vault) {
        if (!paths) {
          wholeAsked = whole
          if (whole) stale = 'all'
        } else {
          for (const path of paths) coming.delete(path)
          note(paths)
        }
      }
      throw error
    }
  )
  reading = Promise.allSettled([reading, result])
  return result
}

/** Lê o que falta e o que ficou anotado. all: alguém precisa do cofre inteiro. */
function catchUp(all = watchers.size > 0): Promise<void> {
  const what = stale
  stale = new Set()
  if (wholeAsked || all) {
    if (wholeAsked && what !== 'all' && what.size <= MANY) return what.size ? read([...what]) : Promise.resolve()
    wholeAsked = true
    return read()
  }
  // Sem o cofre inteiro, só as páginas que alguém usa: as que faltam e as que mudaram.
  const wanted = new Set([...partial.values()].flatMap((paths) => [...paths]))
  const changed = what === 'all' ? new Set(asked) : what
  // Uma que mudou e ninguém usa é esquecida, para ser pedida de novo se voltar.
  for (const path of changed)
    if (!wanted.has(path)) {
      asked.delete(path)
      coming.delete(path)
    }
  const need = [...wanted].filter((path) => changed.has(path) || (!asked.has(path) && !coming.has(path)))
  return need.length ? read(need) : Promise.resolve()
}

/** Anota o que mudou, do que se sabe ou está para chegar. */
function note(paths: string[]) {
  if (stale !== 'all') for (const path of paths) if (wholeAsked || asked.has(path) || coming.has(path)) stale.add(path)
}

function forget() {
  vault++
  wholeAsked = whole = false
  asked = new Set()
  coming = new Set()
  stale = new Set()
  flying.clear()
  flyingWhole = 0
  show(new Map())
}

/** O app trocou de cofre. O índice só avisa depois, e até lá o que havia aqui ainda valeria para as telas do cofre novo. */
export function forgetPages() {
  forget()
  if (watchers.size || partial.size) catchUp().catch(failed)
}

function onEvent(event: VaultEvent) {
  // A lista inteira só chega quando um cofre abre: o que havia aqui era de outro.
  if (event.type === 'files') forget()
  else if (event.type === 'moved') {
    const to = (path: string) => movedPath(path, event.from, event.to)
    asked = new Set([...asked].map(to))
    if (stale !== 'all') stale = new Set([...stale].map(to))
    // As páginas que não mudaram de caminho continuam as mesmas, para quem guarda contas feitas com elas.
    show(new Map([...pages.values()].map((page) => [to(page.path), to(page.path) === page.path ? page : { ...page, path: to(page.path) }])))
    for (const mover of movers) mover(event.from, event.to)
    return
  } else if (event.type === 'ready') stale = wholeAsked ? 'all' : new Set(asked)
  else if (event.type === 'changed') note(event.paths)
  // Um arquivo que estava em uso só é lido pelo índice depois do aviso da mudança. O que já está a caminho vem em dia.
  else if (event.type === 'indexed') note(flyingWhole ? [] : event.paths.filter((path) => !flying.has(path)))
  else if (event.type === 'files-changed') {
    const gone = event.gone.filter((path) => pages.has(path))
    if (gone.length) {
      const next = new Map(pages)
      for (const path of gone) next.delete(path)
      show(next)
    }
    note(
      event.files
        .filter(({ path, size, mtime }) => {
          const page = pages.get(path)
          return !page || page.mtime !== mtime || page.size !== size
        })
        .map(({ path }) => path)
    )
  } else return
  if (watchers.size || partial.size) catchUp().catch(failed)
}

function listen() {
  if (listening) return
  listening = true
  // Um por janela, e fica: é ele que anota o que muda enquanto nenhuma tela usa as páginas.
  platform.onVaultEvent(onEvent)
}

/** Avisa a cada mudança no cofre inteiro. A primeira tela que chega faz a leitura, e as outras usam a mesma. onError: uma leitura falhou. */
export function watchPages(watcher: () => void, onError: (error: unknown) => void = () => {}): () => void {
  listen()
  watchers.add(watcher)
  problems.add(onError)
  catchUp().catch(failed)
  return () => {
    watchers.delete(watcher)
    problems.delete(onError)
  }
}

/** Avisa a cada mudança, para quem usa só estas páginas. Se o cofre inteiro já foi lido, elas saem de lá. Senão, só elas são pedidas ao índice. */
export function watchSome(paths: Iterable<string>, watcher: () => void, onError: (error: unknown) => void = () => {}): () => void {
  listen()
  partial.set(watcher, new Set(paths))
  problems.add(onError)
  catchUp().catch(failed)
  return () => {
    partial.delete(watcher)
    problems.delete(onError)
  }
}

/** O cofre inteiro. null enquanto a primeira leitura dele não chega. */
export const currentPages = () => (whole ? pages : null)

/** O que se sabe agora, de qualquer página. */
export const currentKnown = () => known

/** Avisa quando algo muda de nome ou de pasta, com as páginas já no caminho novo. */
export function watchMoves(mover: (from: string, to: string) => void): () => void {
  movers.add(mover)
  return () => void movers.delete(mover)
}

/** Lê de novo estas páginas, que o app acabou de gravar. Um erro vai para quem está usando as páginas. */
export const reloadPages = (paths: string[]): Promise<void> => (paths.length ? read(paths).catch(failed) : Promise.resolve())

/** Mostra já o que acabou de ser gravado numa página, sem esperar o índice. */
export function pageWritten(path: string, text: string): Promise<void> {
  const page = pages.get(path)
  if (page) show(new Map(pages).set(path, { ...page, props: splitNote(text).items }))
  return reloadPages([path])
}

/** O cofre inteiro, em dia, para quem não está na tela. */
export async function freshPages(): Promise<Pages> {
  listen()
  await catchUp(true)
  await reading
  return whole ? pages : new Map()
}

/** Estas páginas como estão agora no índice, para quem vai passar a usá-las. null: o cofre não tem a página. */
export async function pagesNow(paths: string[]): Promise<Map<string, PageInfo | null>> {
  listen()
  if (wholeAsked) await catchUp()
  else if (paths.length) await read(paths)
  await reading
  return new Map(paths.map((path) => [path, pages.get(path) ?? null]))
}
