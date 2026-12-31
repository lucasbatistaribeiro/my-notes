/**
 * As linhas de uma base: as páginas que passam nos filtros, na ordem pedida.
 * O que foi calculado para cada página fica guardado enquanto ela não muda.
 * Assim, gravar uma página calcula só ela e a põe no lugar, sem filtrar nem ordenar as outras de novo.
 */
import type { PageInfo } from '../platform'
import type { BaseData, View } from './base-doc'
import { type Keyed, rowOrder, sortKeys, yearsOf } from './columns'
import type { Scope, Used, Value } from './expression'
import { type Group, passes, writeFilter } from './filters'

export interface Wanted {
  pages: Iterable<PageInfo>
  /** Um escopo novo a cada chamada: é nele que fica anotado o que cada conta usa. */
  scopeOf(page: PageInfo): Scope
  /** Troca quando muda o que uma conta pode ver fora da página dela: as outras páginas, o destino dos links ou a própria base. */
  world: object
  data: Pick<BaseData, 'filter' | 'formulaTexts' | 'formats'>
  view: Pick<View, 'filter' | 'sort' | 'limit'>
  /** Uma base ainda sem nada não tem páginas. */
  blank?: boolean
  /** Páginas que ficam nas linhas mesmo sem passar nos filtros. */
  kept?: Iterable<string>
}
export interface Rows {
  rows: Scope[]
  /** As que passam no filtro da base. */
  inBase: Scope[]
  /** As condições que deram erro, com o motivo. */
  problems: Map<string, string>
}

/** Uma pergunta feita a todas as páginas: um filtro, ou as colunas da ordem. Trocar o texto dela larga as respostas. */
interface Question {
  text: string
}
/** Uma resposta guardada. world: o mundo em que ela vale, se a conta olhou para fora da página. Sem ele, vale enquanto a página for a mesma. */
interface Answer<T> {
  value: T
  to: Question
  world?: object
}
interface Passed {
  ok: boolean
  /** As condições que deram erro nesta página. */
  problems: [string, string][] | null
}
/** O que já foi calculado para uma página. */
interface Known {
  inBase?: Answer<Passed>
  inView?: Answer<Passed>
  keys?: Answer<Value[]>
}
interface Ranked extends Keyed {
  answer: Answer<Value[]>
}

const PASSED: Passed = { ok: true, problems: null }
const FAILED: Passed = { ok: false, problems: null }

const asked = (question: Question | null, text: string): Question => (question?.text === text ? question : { text })

const texts = new WeakMap<Group, string>()
/** O mesmo texto para dois filtros que pedem o mesmo. */
function textOf(filter: Group): string {
  let text = texts.get(filter)
  if (text === undefined) {
    text = JSON.stringify(writeFilter(filter))
    texts.set(filter, text)
  }
  return text
}

/** Junta duas listas que já estão em ordem. */
function merge<T>(a: T[], b: T[], compare: (a: T, b: T) => number): T[] {
  if (!b.length) return a
  if (!a.length) return b
  const all: T[] = []
  let [i, j] = [0, 0]
  while (i < a.length && j < b.length) all.push(compare(a[i], b[j]) <= 0 ? a[i++] : b[j++])
  while (i < a.length) all.push(a[i++])
  while (j < b.length) all.push(b[j++])
  return all
}

/** Devolve a função que monta as linhas. Cada base aberta tem a sua, com o que já foi calculado. */
export function rowKeeper(): (wanted: Wanted) => Rows {
  const known = new WeakMap<PageInfo, Known>()
  let inBaseAsked: Question | null = null
  let inViewAsked: Question | null = null
  let keysAsked: Question | null = null
  /** A ordem da última vez, pelas respostas de cada linha. */
  let last: { order: string; rows: Answer<Value[]>[] } | null = null
  const found = new Map<string, string>()

  return ({ pages, scopeOf, world, data, view, blank = false, kept = [] }) => {
    // Das fórmulas e dos anos, qualquer resultado pode depender: se mudam, nada do que estava guardado vale.
    const env = JSON.stringify([[...data.formulaTexts], [...yearsOf(data)]])
    const inBaseNow = (inBaseAsked = asked(inBaseAsked, `${env}\n${textOf(data.filter)}`))
    const inViewNow = (inViewAsked = asked(inViewAsked, `${env}\n${textOf(view.filter)}`))
    const keysNow = (keysAsked = asked(keysAsked, `${env}\n${view.sort.map(({ id }) => id).join('\n')}`))

    const valid = <T>(answer: Answer<T> | undefined, to: Question) => (answer && answer.to === to && (!answer.world || answer.world === world) ? answer : undefined)
    /** As contas desta vez anotam aqui o que usaram. */
    const used: Used = {}
    const scopeFor = (page: PageInfo) => {
      const scope = scopeOf(page)
      scope.used = used
      return scope
    }
    /** Faz a conta. A resposta só é guardada se não muda sozinha, com a hora ou um sorteio. */
    const answer = <T>(to: Question, scope: Scope, work: (scope: Scope) => T): { answer: Answer<T>; keep: boolean } => {
      used.others = used.volatile = false
      const value = work(scope)
      return { answer: used.others ? { value, to, world } : { value, to }, keep: !used.volatile }
    }
    const test = (filter: Group) => (scope: Scope): Passed => {
      found.clear()
      const ok = passes(filter, scope, found)
      return found.size ? { ok, problems: [...found] } : ok ? PASSED : FAILED
    }
    const [testBase, testView] = [test(data.filter), test(view.filter)]
    const problems = new Map<string, string>()
    /** Os erros de uma página são avisados a cada vez, também quando o resultado estava guardado. */
    const report = ({ ok, problems: own }: Passed) => {
      if (own) for (const [text, message] of own) problems.set(text, message)
      return ok
    }

    const wanted = new Set(kept)
    const inBase: Scope[] = []
    const inBaseKnown: Known[] = []
    const shown: Ranked[] = []
    const show = (scope: Scope, own: Known) => {
      let keys = valid(own.keys, keysNow)
      if (!keys) {
        const fresh = answer(keysNow, scope, (scope) => sortKeys(scope, view.sort))
        own.keys = fresh.keep ? fresh.answer : undefined
        keys = fresh.answer
      }
      shown.push({ scope, keys: keys.value, answer: keys })
    }
    const outside: [Scope, Known][] = []
    for (const page of pages) {
      let own = known.get(page)
      if (!own) known.set(page, (own = {}))
      // Para uma página que já se sabe estar fora da base, nem o escopo é montado.
      let scope: Scope | undefined
      let isIn = false
      if (!blank) {
        let passed = valid(own.inBase, inBaseNow)
        if (!passed) {
          const fresh = answer(inBaseNow, (scope = scopeFor(page)), testBase)
          own.inBase = fresh.keep ? fresh.answer : undefined
          passed = fresh.answer
        }
        isIn = report(passed.value)
      }
      if (isIn) {
        inBase.push(scope ?? scopeFor(page))
        inBaseKnown.push(own)
      } else if (wanted.has(page.path)) outside.push([scope ?? scopeFor(page), own])
    }
    for (let i = 0; i < inBase.length; i++) {
      const [scope, own] = [inBase[i], inBaseKnown[i]]
      let passed = valid(own.inView, inViewNow)
      if (!passed) {
        const fresh = answer(inViewNow, scope, testView)
        own.inView = fresh.keep ? fresh.answer : undefined
        passed = fresh.answer
      }
      if (report(passed.value) || wanted.has(scope.page.path)) show(scope, own)
    }
    for (const [scope, own] of outside) show(scope, own)

    const compare = rowOrder(view.sort)
    const order = view.sort.map(({ id, down }) => `${id}\n${down}`).join('\n')
    let rows: Ranked[]
    if (last?.order === order) {
      // As linhas com os mesmos valores da última vez continuam na ordem em que estavam. Só as outras são ordenadas, e postas no lugar.
      const now = new Map(shown.map((row) => [row.answer, row]))
      const same: Ranked[] = []
      for (const answer of last.rows) {
        const row = now.get(answer)
        if (!row) continue
        same.push(row)
        now.delete(answer)
      }
      rows = merge(same, [...now.values()].sort(compare), compare)
    } else rows = shown.sort(compare)
    last = { order, rows: rows.map(({ answer }) => answer) }

    const scopes = rows.map(({ scope }) => scope)
    return { rows: view.limit ? scopes.slice(0, view.limit) : scopes, inBase, problems }
  }
}
