/** O que cada coluna é: nome, tipo e valor. */
import type { PageInfo } from '../platform'
import { type Moment, parseMoment, textOf } from '../timeline/dates'
import type { PropertyType } from '../vault/properties'
import type { BaseData, Sort } from './base-doc'
import { DateValue, isEmpty, order, type Scope, type Value, valueOf } from './expression'
import type { Kind } from './filters'
import type { NumberFormat } from './number-format'

export const NAME = 'file.name'
/** As informações do próprio arquivo. Não são editadas na tabela. */
export const FILE_FIELDS: Record<string, { label: string; type: PropertyType }> = {
  [NAME]: { label: 'Nome', type: 'text' },
  'file.folder': { label: 'Pasta', type: 'text' },
  'file.tags': { label: 'Tags', type: 'list' },
  'file.links': { label: 'Links', type: 'list' },
  'file.ctime': { label: 'Criada em', type: 'date' },
  'file.mtime': { label: 'Alterada em', type: 'date' },
  'file.size': { label: 'Tamanho', type: 'number' },
  'file.ext': { label: 'Extensão', type: 'text' },
  'file.path': { label: 'Caminho', type: 'text' }
}

/** O que toda página tem e vale a pena mostrar. As tags são as da propriedade, que dá para editar. */
export const GENERAL = [NAME, 'note.tags', 'file.folder', 'file.ctime', 'file.mtime']

/** O nome da propriedade, ou null se a coluna não é uma. */
export const keyOf = (id: string) => (id.startsWith('note.') ? id.slice(5) : null)
/** Sem a base, o nome de origem. */
export const labelOf = (id: string, data?: BaseData) => data?.labels.get(id) ?? FILE_FIELDS[id]?.label ?? (id === 'note.tags' ? 'Tags' : id.slice(id.indexOf('.') + 1))

/** As propriedades com o formato de ano. */
export const yearsOf = ({ formats }: Pick<BaseData, 'formats'>) => new Set([...formats].flatMap(([id, { style }]) => (style === 'year' ? (keyOf(id) ?? []) : [])))
/** Como um ano fica na página. Só um ano exato depois de Cristo é um número; os outros precisam do "c." ou do "a.C.". */
export const storedYear = (at: Moment): number | string => (at.about || at.year < 0 || at.month ? textOf(at) : at.year)

/** O tipo mais usado em cada propriedade. As vazias não contam. */
export function typesOf(pages: Iterable<PageInfo>, data: BaseData): Map<string, PropertyType> {
  const votes = new Map<string, Map<PropertyType, number>>()
  for (const { props } of pages) {
    for (const { key, type, value } of props ?? []) {
      const own = votes.get(key) ?? votes.set(key, new Map()).get(key)!
      if (type !== 'other' && value !== null) own.set(type, (own.get(type) ?? 0) + 1)
    }
  }
  const chosen = (key: string) => data.types.get(`note.${key}`) ?? (key === 'tags' || key === 'aliases' ? 'list' : 'text')
  const types = new Map([...votes].map(([key, own]) => [key, [...own].sort((a, b) => b[1] - a[1])[0]?.[0] ?? chosen(key)]))
  for (const id of ['note.tags', ...data.types.keys(), ...data.views.flatMap((view) => view.columns)]) {
    const key = keyOf(id)
    if (key !== null && !types.has(key)) types.set(key, chosen(key))
  }
  // Os anos aproximados são texto na página, mas na base a coluna é de números.
  for (const key of yearsOf(data)) types.set(key, 'number')
  return types
}

/** O valor, ou o motivo de não ter um. */
export function valueAt(id: string, scope: Scope): Value | Error {
  try {
    return valueOf(id, scope)
  } catch (error) {
    return error as Error
  }
}

/** O que aparece na célula. Um ano mantém o "c.", que não entra nas contas. */
export function shownAt(id: string, scope: Scope, format?: NumberFormat): Value | Error {
  const key = format?.style === 'year' ? keyOf(id) : null
  const at = key === null ? null : parseMoment(scope.page.props?.find((item) => item.key === key)?.value)
  return at ? textOf(at) : valueAt(id, scope)
}

export interface Trial {
  /** O primeiro resultado que não é vazio. */
  result?: { path: string; value: Value }
  /** O primeiro erro. */
  error?: { path: string; message: string }
}
/** Bastam algumas páginas para saber se uma fórmula dá certo. */
const TRIES = 200

/** Calcula uma coluna em algumas páginas. Com erro e sem nenhum resultado, ela não dá certo. */
export function tryColumn(id: string, scopes: Scope[]): Trial {
  const trial: Trial = {}
  for (const scope of scopes.slice(0, TRIES)) {
    const { path } = scope.page
    const value = valueAt(id, scope)
    if (value instanceof Error) trial.error ??= { path, message: value.message }
    else if (!isEmpty(value)) trial.result ??= { path, value }
    if (trial.error && trial.result) break
  }
  return trial
}

/** Como uma coluna pode ser filtrada. O de uma fórmula depende do que ela dá nas páginas. */
export function kindOfColumn(id: string, types: ReadonlyMap<string, PropertyType>, sample: () => Iterable<Scope>): Kind {
  if (id === 'file.folder') return 'folder'
  if (id === 'file.tags') return 'tags'
  const key = keyOf(id)
  if (key !== null) return types.get(key) ?? 'text'
  if (FILE_FIELDS[id]) return FILE_FIELDS[id].type
  for (const scope of sample()) {
    const value = valueAt(id, scope)
    if (value instanceof Error || isEmpty(value)) continue
    return typeof value === 'number' ? 'number' : typeof value === 'boolean' ? 'check' : value instanceof DateValue ? 'date' : Array.isArray(value) ? 'list' : 'text'
  }
  return 'text'
}

/** Uma linha com os valores pelos quais ela é posta em ordem. */
export interface Keyed {
  scope: Scope
  keys: Value[]
}

/** Os valores de uma página nas colunas da ordem, com o nome por último. Um erro conta como vazio. */
export const sortKeys = (scope: Scope, sort: Sort[]): Value[] =>
  [...sort.map(({ id }) => id), NAME].map((id) => {
    const value = valueAt(id, scope)
    return value instanceof Error ? null : value
  })

/** Compara duas linhas na ordem pedida, com as vazias no fim. Sem ordem, vale o nome. */
export const rowOrder =
  (sort: Sort[]) =>
  (a: Keyed, b: Keyed): number => {
    for (let i = 0; i <= sort.length; i++) {
      const [x, y] = [a.keys[i], b.keys[i]]
      if (isEmpty(x) || isEmpty(y)) {
        if (isEmpty(x) !== isEmpty(y)) return isEmpty(x) ? 1 : -1
        continue
      }
      const result = order(x, y)
      if (result) return sort[i]?.down ? -result : result
    }
    return a.scope.page.path < b.scope.page.path ? -1 : 1
  }

/** Na ordem pedida. */
export const sorted = (scopes: Scope[], sort: Sort[]): Scope[] =>
  scopes
    .map((scope) => ({ scope, keys: sortKeys(scope, sort) }))
    .sort(rowOrder(sort))
    .map(({ scope }) => scope)
