/** As páginas de uma base, fora dela, e quais propriedades delas são datas. */
import { type PageInfo, platform } from '../platform'
import { isDateName, isEndName, parseMoment } from '../timeline/dates'
import { isNote } from '../vault/names'
import { parseBase } from './base-doc'
import { yearsOf } from './columns'
import { passes } from './filters'

export interface DateKeys {
  /** As que são datas, com as de nome mais comum na frente. */
  sure: string[]
  /** Números que podem ser anos. */
  maybe: string[]
}

export async function pagesOfBase(path: string, text: string, resolve: (target: string) => string | null): Promise<{ pages: PageInfo[]; dates: DateKeys }> {
  const data = parseBase(text)
  // Uma base vazia ainda não tem páginas.
  if (!text.trim()) return { pages: [], dates: { sure: [], maybe: [] } }
  const all = new Map((await platform.pages()).map((page) => [page.path, page]))
  const years = yearsOf(data)
  const scope = { self: all.get(path) ?? null, formulas: data.formulas, years, resolve, pageAt: (path: string) => all.get(path) }
  const pages = [...all.values()].filter((page) => isNote(page.path) && passes(data.filter, { ...scope, page }, new Map()))
  const styled = new Set([...data.formats].flatMap(([id, { style }]) => (style === 'year' || style === 'plain' ? [] : [id])))
  return { pages, dates: datesIn(pages, years, (key) => styled.has(`note.${key}`)) }
}

/** other: as que têm um formato de dinheiro ou outro que não é data. */
export function datesIn(pages: PageInfo[], years: ReadonlySet<string>, other: (key: string) => boolean = () => false): DateKeys {
  const values = new Map<string, { type: string; value: unknown }[]>()
  for (const { props } of pages) {
    for (const { key, type, value } of props ?? []) {
      if (value === null || value === '' || type === 'other') continue
      const own = values.get(key) ?? []
      own.push({ type, value })
      values.set(key, own)
    }
  }
  const dates: DateKeys = { sure: [], maybe: [] }
  for (const [key, list] of values) {
    if (other(key) || !list.some(({ value }) => parseMoment(value))) continue
    const text = list.filter(({ type }) => type !== 'number')
    if (years.has(key) || isDateName(key) || (text.length && text.every(({ value }) => parseMoment(value)))) dates.sure.push(key)
    // Uma nota de 0 a 10 ou uma quantidade não parece um ano.
    else if (!text.length && list.every(({ value }) => Number.isInteger(value) && Math.abs(value as number) >= 100 && Math.abs(value as number) <= 9999)) dates.maybe.push(key)
  }
  const rank = (key: string) => (isEndName(key) ? 2 : isDateName(key) ? 0 : 1)
  for (const list of [dates.sure, dates.maybe]) list.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, 'pt-BR'))
  return dates
}
