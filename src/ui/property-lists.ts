/** As listas de opções das propriedades, uma cópia para a janela inteira. As etiquetas ficam em lugares demais para receber isso de quem as desenha. */
import { useSyncExternalStore } from 'react'
import { listOf, type PropertyList, type SavedLists, withList } from '../vault/property-lists'

interface Bridge {
  save(lists: SavedLists): void
  /** Troca o nome de uma opção nas páginas que a usam. */
  rename(key: string, from: string, to: string): void
  /** Abre a janela com a lista inteira. */
  edit(key: string): void
}

let lists: SavedLists = {}
let bridge: Bridge | null = null
/** Já conferidas, para quem lê receber sempre o mesmo objeto enquanto nada muda. */
let checked = new Map<string, PropertyList | null>()
const watchers = new Set<() => void>()

export function showLists(next: SavedLists) {
  if (next === lists) return
  lists = next
  checked = new Map()
  for (const watcher of watchers) watcher()
}
export const connectLists = (next: Bridge) => void (bridge = next)

export function currentList(key: string): PropertyList | null {
  if (!checked.has(key)) checked.set(key, listOf(lists, key))
  return checked.get(key)!
}
export function saveList(key: string, list: PropertyList) {
  showLists(withList(lists, key, list))
  bridge?.save(lists)
}
export const renameInPages = (key: string, from: string, to: string) => bridge?.rename(key, from, to)
export const editList = (key: string) => bridge?.edit(key)

const watch = (watcher: () => void) => {
  watchers.add(watcher)
  return () => void watchers.delete(watcher)
}
/** null: a pessoa ainda não criou uma lista para esta propriedade. */
export const useList = (key: string) => useSyncExternalStore(watch, () => currentList(key))
/** O nome da cor escolhida para uma opção. */
export const useOptionColor = (key: string | undefined, text: string) =>
  useSyncExternalStore(watch, () => (key === undefined ? undefined : currentList(key)?.options.find((item) => item.name === text)?.color))
