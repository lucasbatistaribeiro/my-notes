/** O que muda de uma página para outra quando elas são juntadas numa base, e como igualar. */
import type { PageInfo } from '../platform'
import { addProperty, appendBlock, blockOf, type PropertyType, readProperties, removeProperty } from '../vault/properties'

/** São da página, e não um campo que todas deveriam ter. */
const OWN = new Set(['tags', 'aliases', 'cssclasses', 'capa da página', 'imagem do card', 'capa', 'cover', 'banner'])

export interface Difference {
  key: string
  /** O tipo mais usado. */
  type: PropertyType
  /** Os tipos encontrados, do mais usado para o menos. As vazias não contam. */
  types: PropertyType[]
  having: string[]
  missing: string[]
}
export interface Comparison {
  /** Todas as propriedades, das mais usadas para as menos. */
  keys: string[]
  /** As que só algumas páginas têm. */
  differences: Difference[]
  /** Páginas com um erro nas propriedades. Não podem ser mudadas. */
  broken: string[]
}

export function compare(pages: PageInfo[]): Comparison {
  const good = pages.filter(({ props }) => props)
  const found = new Map<string, { having: Set<string>; votes: Map<PropertyType, number> }>()
  for (const { path, props } of good) {
    for (const { key, type, value } of props!) {
      if (OWN.has(key.toLowerCase())) continue
      const own = found.get(key) ?? found.set(key, { having: new Set(), votes: new Map() }).get(key)!
      own.having.add(path)
      if (type !== 'other' && value !== null) own.votes.set(type, (own.votes.get(type) ?? 0) + 1)
    }
  }
  const sorted = [...found].sort(([, a], [, b]) => b.having.size - a.having.size)
  return {
    keys: sorted.map(([key]) => key),
    differences: sorted.flatMap(([key, { having, votes }]) => {
      if (having.size === good.length) return []
      const types = [...votes].sort((a, b) => b[1] - a[1]).map(([type]) => type)
      return [{ key, type: types[0] ?? 'text', types, having: [...having], missing: good.filter(({ path }) => !having.has(path)).map(({ path }) => path) }]
    }),
    broken: pages.filter(({ props }) => !props).map(({ path }) => path)
  }
}

/** Deixar como está, criar vazia nas páginas que não têm, ou apagar das que têm. */
export type Decision = 'keep' | 'add' | 'drop'
export interface Change {
  key: string
  type: PropertyType
  decision: Decision
}

/** Aplica as escolhas às propriedades de uma página. null se elas não podem ser mudadas. */
export const applyChanges = (yaml: string, changes: Change[]): string | null =>
  changes.reduce<string | null>((yaml, { key, type, decision }) => {
    const items = yaml === null ? null : readProperties(yaml)
    if (yaml === null || !items) return null
    const has = items.some((item) => item.key === key)
    if (decision === 'drop' && has) return removeProperty(yaml, key)
    return decision === 'add' && !has ? addProperty(yaml, key, type) : yaml
  }, yaml)

/** Desfaz as escolhas. Se a página mudou depois, o que é novo nela continua. */
export function revertChanges(yaml: string, before: string, after: string, changes: Change[]): string | null {
  if (yaml === after) return before
  return changes.reduce<string | null>((yaml, { key, decision }) => {
    const items = yaml === null ? null : readProperties(yaml)
    if (yaml === null || !items) return null
    const now = items.find((item) => item.key === key)
    const block = blockOf(before, key)
    if (decision === 'drop') return block !== null && !now ? appendBlock(yaml, block) : yaml
    // Criada vazia, só sai se ninguém escreveu nela.
    const empty = now && (now.value === null || now.value === false || (Array.isArray(now.value) && !now.value.length))
    return decision === 'add' && block === null && empty ? removeProperty(yaml, key) : yaml
  }, yaml)
}
