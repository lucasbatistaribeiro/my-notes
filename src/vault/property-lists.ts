/**
 * As listas de opções que a pessoa criou, uma para cada propriedade do tipo lista.
 * Ficam nas configurações do cofre, então valem em todas as páginas e bases dele. As páginas guardam só os nomes.
 */

export interface ListOption {
  name: string
  /** O nome de uma das cores das etiquetas. Sem ele, a cor sai do texto. */
  color?: string
}
export interface PropertyList {
  options: ListOption[]
  /** Escolher uma opção tira a que estava antes. */
  single: boolean
}
/** Como está nas configurações, sem conferir: o que o app não conhece é mantido ao gravar. */
export type SavedLists = Record<string, unknown>

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
/** Dois nomes que só mudam nas maiúsculas são a mesma opção. */
export const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

/** A lista de uma propriedade, ou null se a pessoa ainda não criou uma. */
export function listOf(lists: SavedLists, key: string): PropertyList | null {
  const saved = Object.hasOwn(lists, key) ? lists[key] : null
  if (!isObject(saved) || !Array.isArray(saved.options)) return null
  const options = saved.options.filter((item): item is ListOption => isObject(item) && typeof item.name === 'string' && item.name !== '')
  return { options, single: saved.single === true }
}

export const withList = (lists: SavedLists, key: string, list: PropertyList): SavedLists => ({ ...lists, [key]: { ...(isObject(lists[key]) ? lists[key] : {}), ...list } })

export const addOption = (options: ListOption[], name: string) => (options.some((item) => sameName(item.name, name)) ? options : [...options, { name }])
export const removeOption = (options: ListOption[], name: string) => options.filter((item) => item.name !== name)
export const changeOption = (options: ListOption[], name: string, changes: Partial<ListOption>) => options.map((item) => (item.name === name ? { ...item, ...changes } : item))
export function moveOption(options: ListOption[], name: string, by: number) {
  const at = options.findIndex((item) => item.name === name)
  const to = at + by
  return at < 0 || to < 0 || to >= options.length ? options : options.toSpliced(at, 1).toSpliced(to, 0, options[at])
}

/** O valor de uma página depois de escolher uma opção. Escolher de novo tira. */
export const pickOption = (values: string[], name: string, single: boolean) => (values.includes(name) ? values.filter((value) => value !== name) : single ? [name] : [...values, name])
/** Troca o nome sem repetir, se a página já tinha o novo. */
export const renameValue = (values: string[], from: string, to: string) => [...new Set(values.map((value) => (value === from ? to : value)))]

/** Os valores que as páginas já usam: são as opções de uma propriedade que ainda não tem uma lista criada. */
export function usedOptions(pages: Iterable<{ props: { key: string; type: string; value: unknown }[] | null }>, key: string): ListOption[] {
  const names = new Set<string>()
  for (const { props } of pages) for (const item of props ?? []) if (item.key === key && item.type === 'list') for (const name of item.value as string[]) if (name) names.add(name)
  return [...names].sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true })).map((name) => ({ name }))
}
