/** A ordem da árvore. Cada pasta guarda os nomes do que há nela, na ordem escolhida pela pessoa. */
import { titleOf } from './names'

export interface Child {
  name: string
  folder: boolean
}
/** Os nomes de cada pasta. A raiz do cofre é a pasta ''. */
export type TreeOrder = ReadonlyMap<string, readonly string[]>

/** Os jeitos de organizar uma pasta de uma vez. Depois, a ordem continua livre. */
export const ORGANIZE = {
  name: 'Nome (A a Z)',
  nameDown: 'Nome (Z a A)',
  modified: 'Modificação (mais recentes)',
  modifiedOld: 'Modificação (mais antigas)',
  created: 'Criação (mais recentes)',
  createdOld: 'Criação (mais antigas)'
}
export type Organize = keyof typeof ORGANIZE

const collator = new Intl.Collator('pt-BR', { numeric: true })
const label = ({ name, folder }: Child) => (folder ? name : titleOf(name))

/** As pastas primeiro, e depois por nome. Vale enquanto ninguém mexeu na ordem da pasta. */
export const byName = (a: Child, b: Child) => Number(b.folder) - Number(a.folder) || collator.compare(label(a), label(b))

/** Põe na ordem guardada. O que ainda não está nela é novo, e fica em cima. */
export function inOrder<T extends Child>(children: T[], names: readonly string[] | undefined): T[] {
  const sorted = [...children].sort(byName)
  if (!names) return sorted
  const at = new Map(names.map((name, i) => [name, i]))
  return sorted.sort((a, b) => (at.get(a.name) ?? -1) - (at.get(b.name) ?? -1))
}

/** Põe um nome antes de outro. null: no fim. Sem o outro na lista, em cima. */
export function placeName(names: readonly string[], name: string, before: string | null | undefined): string[] {
  const rest = names.filter((other) => other !== name)
  const at = before === null ? rest.length : before === undefined ? 0 : Math.max(0, rest.indexOf(before))
  return [...rest.slice(0, at), name, ...rest.slice(at)]
}

export function readOrder(saved: unknown): Map<string, string[]> {
  if (typeof saved !== 'object' || !saved || Array.isArray(saved)) return new Map()
  const lists = Object.entries(saved).filter(([, names]) => Array.isArray(names) && names.every((name) => typeof name === 'string'))
  return new Map(lists as [string, string[]][])
}
