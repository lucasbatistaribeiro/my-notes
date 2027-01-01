/**
 * O arquivo .base, no formato do Obsidian. Cada mudança mexe só no trecho dela:
 * comentários e opções que o app não conhece continuam no arquivo.
 */
import { type Document, isMap, isSeq, parseDocument, type YAMLSeq } from 'yaml'
import { OpenDoc } from '../ui/open-doc'
import type { OpenFile } from '../ui/open-file'
import { movedPath } from '../vault/names'
import { type PropertyType, TYPES } from '../vault/properties'
import { type Node, parseExpression } from './expression'
import { type Group, readFilter, writeFilter } from './filters'
import { type NumberFormat, PLAIN, readFormat } from './number-format'

export interface Sort {
  id: string
  down: boolean
}
/** Como as páginas de uma visualização aparecem. */
export const LAYOUTS = { table: 'Tabela', cards: 'Cards' }
export type Layout = keyof typeof LAYOUTS

/** Só mudam no arquivo. */
export interface CardOptions {
  /** A coluna que dá a imagem. Sem ela, vale a Imagem do Card. */
  image: string | null
  /** A imagem aparece inteira, sem cortes. */
  contain: boolean
  /** A altura da imagem, dividida pela largura. */
  ratio: number
  /** A menor largura de um card. */
  size: number
}
export interface View {
  name: string
  type: string
  /** As colunas, na ordem. */
  columns: string[]
  sort: Sort[]
  filter: Group
  widths: ReadonlyMap<string, number>
  limit: number | null
  cards: CardOptions
  /** O que o arquivo pede e o app ainda não mostra. */
  missing: string[]
}
export interface BaseData {
  filter: Group
  formulas: ReadonlyMap<string, Node | Error>
  /** As mesmas fórmulas, como estão no arquivo. */
  formulaTexts: ReadonlyMap<string, string>
  /** Os nomes que aparecem no alto das colunas. */
  labels: ReadonlyMap<string, string>
  /** O tipo das propriedades criadas pela base, enquanto nenhuma página tem um valor. */
  types: ReadonlyMap<string, PropertyType>
  /** Como os números de uma coluna aparecem. */
  formats: ReadonlyMap<string, NumberFormat>
  views: View[]
}

type Json = Record<string, unknown>
const NAME = 'file.name'

/** 'status' e 'note.status' são a mesma propriedade. */
export const fullId = (id: string) => (/^(file|note|formula)\../.test(id) ? id : `note.${id}`)
/** Como o Obsidian escreve: sem note., a não ser que o nome confunda. */
const shortId = (id: string) => (id.startsWith('note.') && !/^(file|note|formula)\./.test(id.slice(5)) ? id.slice(5) : id)

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)
const list = (value: unknown) => (Array.isArray(value) ? value : [])
const positive = (value: unknown) => (typeof value === 'number' && value > 0 ? value : null)

function readView(data: unknown): View {
  if (!isObject(data)) throw new Error('Uma das visualizações desta base não pôde ser lida.')
  const columns = [...new Set(list(data.order).filter((id) => typeof id === 'string').map(fullId))]
  const missing = [
    typeof data.type === 'string' && !Object.hasOwn(LAYOUTS, data.type) && `o formato "${data.type}"`,
    data.groupBy !== undefined && data.groupBy !== null && 'o agrupamento',
    isObject(data.summaries) && Object.keys(data.summaries).length > 0 && 'os resumos no fim das colunas'
  ].filter((text) => typeof text === 'string')
  return {
    name: typeof data.name === 'string' && data.name ? data.name : 'Tabela',
    type: typeof data.type === 'string' ? data.type : 'table',
    columns: columns.length ? columns : [NAME],
    sort: list(data.sort).flatMap((item) => (isObject(item) && typeof item.property === 'string' ? [{ id: fullId(item.property), down: item.direction === 'DESC' }] : [])),
    filter: readFilter(data.filters),
    widths: new Map(Object.entries(isObject(data.columnSize) ? data.columnSize : {}).flatMap(([id, size]) => (typeof size === 'number' && size > 0 ? [[fullId(id), size]] : []))),
    limit: positive(data.limit),
    cards: {
      image: typeof data.image === 'string' && data.image ? fullId(data.image) : null,
      contain: data.imageFit === 'contain',
      // No Obsidian, a imagem é quadrada. A daqui é uma faixa larga.
      ratio: positive(data.imageAspectRatio) ?? (data.image ? 1 : 0.6),
      size: Math.max(120, positive(data.cardSize) ?? 220)
    },
    missing
  }
}

function open(text: string) {
  const doc = parseDocument(text)
  if (doc.errors.length || (doc.contents !== null && !isMap(doc.contents))) throw new Error('O arquivo da base tem um erro.')
  return doc
}

export function parseBase(text: string): BaseData {
  const data = (open(text).toJS() ?? {}) as Json
  if (data.views !== undefined && data.views !== null && !Array.isArray(data.views)) throw new Error('As visualizações desta base não puderam ser lidas.')
  const properties = Object.entries(isObject(data.properties) ? data.properties : {}).flatMap(([id, item]) => (isObject(item) ? [[fullId(id), item] as const] : []))
  const views = list(data.views).map(readView)
  const formulas = Object.entries(isObject(data.formulas) ? data.formulas : {}).map(([name, text]) => [name, String(text ?? '')] as const)
  return {
    filter: readFilter(data.filters),
    formulas: new Map(
      formulas.map(([name, text]): [string, Node | Error] => {
        try {
          return [name, parseExpression(text)]
        } catch (error) {
          return [name, error as Error]
        }
      })
    ),
    formulaTexts: new Map(formulas),
    labels: new Map(properties.flatMap(([id, item]) => (typeof item.displayName === 'string' && item.displayName ? [[id, item.displayName]] : []))),
    types: new Map(properties.flatMap(([id, item]) => (typeof item.type === 'string' && Object.hasOwn(TYPES, item.type) ? [[id, item.type as PropertyType]] : []))),
    formats: new Map(
      properties.flatMap(([id, item]) => {
        const format = readFormat(item.format, item.decimals)
        return format ? [[id, format]] : []
      })
    ),
    views: views.length ? views : [readView({ order: [NAME] })]
  }
}

const print = (doc: Document) => doc.toString({ lineWidth: 0 })

/** Com um número, se o nome já estiver em uso: 'Tabela 2'. */
export function freeName(name: string, taken: string[]) {
  const stem = name.replace(/ \d+$/, '')
  let free = name
  for (let i = 2; taken.includes(free); i++) free = `${stem} ${i}`
  return free
}

/** O que dá para desfazer: uma mudança na base ou numa página. */
export interface Step {
  undo(): void | Promise<void>
  redo(): void | Promise<void>
}

/** A base aberta. Cada passo sabe como voltar, porque pode ser uma mudança numa página e não neste arquivo. */
export class BaseDoc extends OpenDoc<Step> {
  data: BaseData
  onError: (error: unknown) => void = () => {}
  /** A mesma base pode aparecer mais de uma vez numa página. */
  private listeners = new Set<() => void>()
  protected text: string
  /** Letras seguidas num mesmo campo são um passo só. */
  private last: { key: string; time: number } | null = null
  private running: Promise<void> = Promise.resolve()

  constructor(file: OpenFile) {
    super(file)
    this.text = file.text
    this.data = parseBase(this.text)
  }

  static of(file: OpenFile, known?: BaseDoc): BaseDoc {
    return OpenDoc.reuse(file, known, () => new BaseDoc(file))
  }

  /** Avisa a cada mudança. Devolve como parar. */
  subscribe(listener: () => void) {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }
  private changed() {
    for (const listener of this.listeners) listener()
  }

  /** Um arquivo sem nada: ainda não se escolheu de onde vêm as páginas. */
  get blank() {
    return !this.text.trim()
  }

  private show(text: string) {
    this.data = parseBase(text)
    this.text = text
    this.file.edit(() => this.text)
    this.changed()
  }

  protected override record(step: Step) {
    super.record(step)
    this.last = null
    this.changed()
  }

  /** key: mudanças seguidas com a mesma chave contam como uma. */
  private apply(change: (doc: Document) => void, key = '') {
    const doc = open(this.text)
    if (doc.contents === null) doc.contents = doc.createNode({}) as never
    change(doc)
    const [before, after] = [this.text, print(doc)]
    if (before === after) return
    const joins = key && this.last?.key === key && Date.now() - this.last.time < 2000 && this.past.length
    this.show(after)
    if (joins) this.past = [...this.past.slice(0, -1), { ...this.past.at(-1)!, redo: () => this.show(after) }]
    else this.record({ undo: () => this.show(before), redo: () => this.show(after) })
    this.last = key ? { key, time: Date.now() } : null
  }

  /** Um passo numa página espera a gravação do anterior, e nenhuma tecla se perde. */
  private enqueue(task: () => Promise<void>) {
    this.running = this.running.then(task).catch((error) => this.onError(error))
    return this.running
  }

  /** O caminho de uma página na hora de desfazer: ela pode ter mudado de nome ou de pasta desde a mudança. */
  follow(path: string): () => string {
    let seen = this.file.memory.moves?.length ?? 0
    return () => {
      for (const [from, to] of this.file.memory.moves?.slice(seen) ?? []) {
        path = movedPath(path, from, to)
        seen++
      }
      return path
    }
  }

  /** Faz uma mudança numa página, que depois pode ser desfeita. */
  perform = (step: Step) =>
    this.enqueue(async () => {
      await step.redo()
      this.record(step)
    })

  private move = (from: 'past' | 'future', to: 'past' | 'future', run: (step: Step) => void | Promise<void>) =>
    this.enqueue(async () => {
      // Um passo que não dá mais certo sai da lista, para não travar os outros.
      const step = this[from].pop()
      if (!step) return
      this.last = null
      try {
        await run(step)
        this[to].push(step)
      } finally {
        this.changed()
      }
    })
  undo() {
    return this.move('past', 'future', (step) => step.undo())
  }
  redo() {
    return this.move('future', 'past', (step) => step.redo())
  }

  // Mudanças

  /** As visualizações no arquivo. Se ele não tem nenhuma, ganha a que está na tela. */
  private viewsIn(doc: Document) {
    const views = doc.get('views')
    if (!isSeq(views) || !views.items.length) doc.set('views', doc.createNode([{ type: 'table', name: this.data.views[0].name, order: this.data.views[0].columns.map(shortId) }]))
    return doc.get('views') as YAMLSeq
  }

  private inView(at: number, change: (doc: Document, path: (string | number)[]) => void, key?: string) {
    this.apply((doc) => {
      this.viewsIn(doc)
      change(doc, ['views', at])
    }, key)
  }

  private freeName = (name: string) => freeName(name, this.data.views.map((view) => view.name))

  /** Uma visualização nova, no fim. Devolve o lugar dela. */
  addView(type: Layout, columns: string[]) {
    this.apply((doc) => this.viewsIn(doc).add(doc.createNode({ type, name: this.freeName(LAYOUTS[type]), order: columns.map(shortId) })))
    return this.data.views.length - 1
  }

  setLayout(at: number, type: Layout) {
    this.inView(at, (doc, path) => doc.setIn([...path, 'type'], type))
  }

  renameView(at: number, name: string) {
    this.inView(at, (doc, path) => doc.setIn([...path, 'name'], name))
  }

  /** A cópia fica logo depois, com tudo o que a original tem no arquivo. Devolve o lugar dela. */
  duplicateView(at: number) {
    this.apply((doc) => {
      const views = this.viewsIn(doc)
      const copy = (views.items[at] as YAMLSeq).clone()
      views.items.splice(at + 1, 0, copy)
      doc.setIn(['views', at + 1, 'name'], this.freeName(this.data.views[at].name))
    })
    return at + 1
  }

  /** to é o lugar em que ela fica depois. */
  moveView(from: number, to: number) {
    this.apply((doc) => {
      const { items } = this.viewsIn(doc)
      items.splice(to, 0, ...items.splice(from, 1))
    })
  }

  /** A imagem dos cards inteira, ou preenchendo o espaço dela, que é o normal e não precisa ficar no arquivo. */
  setContain(at: number, contain: boolean) {
    this.inView(at, (doc, path) => (contain ? doc.setIn([...path, 'imageFit'], 'contain') : doc.deleteIn([...path, 'imageFit'])))
  }

  /** Uma base tem sempre pelo menos uma. */
  removeView(at: number) {
    if (this.data.views.length > 1) this.inView(at, (doc, path) => doc.deleteIn(path))
  }

  setColumns(at: number, columns: string[]) {
    this.inView(at, (doc, path) => doc.setIn([...path, 'order'], doc.createNode(columns.map(shortId))))
  }

  /** O tipo fica no arquivo, para a base lembrar da propriedade e ela poder voltar. */
  hideColumn(at: number, id: string, type: PropertyType) {
    this.inView(at, (doc, path) => {
      doc.setIn([...path, 'order'], doc.createNode(this.data.views[at].columns.filter((other) => other !== id).map(shortId)))
      if (id.startsWith('note.')) this.setOption(doc, id, 'type', type)
    })
  }

  private forget(doc: Document, id: string) {
    this.data.views.forEach((view, at) => {
      const left = view.columns.filter((other) => other !== id)
      if (left.length < view.columns.length) doc.setIn(['views', at, 'order'], doc.createNode((left.length ? left : [NAME]).map(shortId)))
    })
    this.setOption(doc, id, 'type', null)
    this.setOption(doc, id, 'displayName', null)
    this.putFormat(doc, id, PLAIN)
  }

  /** A base esquece a propriedade. Nas páginas, ela continua. */
  dropColumn(id: string) {
    this.apply((doc) => this.forget(doc, id))
  }

  /** Muda uma fórmula. Uma nova também vira coluna desta visualização. */
  setFormula(at: number, name: string, text: string) {
    this.inView(at, (doc, path) => {
      const isNew = !this.data.formulas.has(name)
      if (!isMap(doc.get('formulas'))) doc.set('formulas', doc.createNode({}))
      doc.setIn(['formulas', name], text)
      if (isNew) doc.setIn([...path, 'order'], doc.createNode([...this.data.views[at].columns, `formula.${name}`].map(shortId)))
    })
  }

  /** Apaga a fórmula, com as colunas, as larguras e as ordens dela em todas as visualizações. */
  removeFormula(name: string) {
    const id = `formula.${name}`
    this.apply((doc) => {
      doc.deleteIn(['formulas', name])
      const left = doc.get('formulas')
      if (isMap(left) && !left.items.length) doc.delete('formulas')
      this.forget(doc, id)
      this.data.views.forEach((view, at) => {
        const sort = doc.getIn(['views', at, 'sort'])
        if (isSeq(sort) && view.sort.some((item) => item.id === id)) {
          sort.items = sort.items.filter((item) => !isMap(item) || item.get('property') !== id)
          if (!sort.items.length) doc.deleteIn(['views', at, 'sort'])
        }
        if (view.widths.has(id)) {
          doc.deleteIn(['views', at, 'columnSize', id])
          if (view.widths.size === 1) doc.deleteIn(['views', at, 'columnSize'])
        }
      })
    })
  }

  /** Uma coluna nova. */
  addColumn(at: number, id: string, type: PropertyType, format?: NumberFormat) {
    this.inView(at, (doc, path) => {
      doc.setIn([...path, 'order'], doc.createNode([...this.data.views[at].columns.filter((other) => other !== id), id].map(shortId)))
      this.setOption(doc, id, 'type', type)
      if (format) this.putFormat(doc, id, format)
    })
  }

  private putFormat(doc: Document, id: string, { style, decimals }: NumberFormat) {
    this.setOption(doc, id, 'format', style === 'plain' ? null : style)
    this.setOption(doc, id, 'decimals', decimals)
  }
  /** Muda só como os números aparecem. */
  setFormat(id: string, format: NumberFormat) {
    this.apply((doc) => this.putFormat(doc, id, format))
  }

  setSort(at: number, sort: Sort[]) {
    this.inView(at, (doc, path) => {
      if (sort.length) doc.setIn([...path, 'sort'], doc.createNode(sort.map(({ id, down }) => ({ property: shortId(id), direction: down ? 'DESC' : 'ASC' }))))
      else doc.deleteIn([...path, 'sort'])
    })
  }

  setWidth(at: number, id: string, width: number) {
    this.inView(at, (doc, path) => {
      const sizes = doc.getIn([...path, 'columnSize'])
      const key = isMap(sizes) ? sizes.items.map((item) => String(item.key)).find((key) => fullId(key) === id) : undefined
      if (isMap(sizes)) sizes.set(key ?? id, Math.round(width))
      else doc.setIn([...path, 'columnSize'], doc.createNode({ [id]: Math.round(width) }))
    })
  }

  /** Sem número, o filtro vale para a base toda. */
  setFilter(at: number | null, filter: Group, key?: string) {
    const change = (doc: Document, path: (string | number)[]) => {
      if (filter.items.length) doc.setIn([...path, 'filters'], doc.createNode(writeFilter(filter)))
      else doc.deleteIn([...path, 'filters'])
    }
    if (at === null)
      this.apply((doc) => {
        change(doc, [])
        // Numa base nova, o arquivo já fica completo.
        if (this.blank) this.viewsIn(doc)
      }, key)
    else this.inView(at, change, key)
  }

  /** Uma base nova, com de onde vêm as páginas e as colunas da primeira tabela. */
  begin(filter: Group, columns: string[]) {
    this.apply((doc) => {
      doc.set('filters', doc.createNode(writeFilter(filter)))
      this.viewsIn(doc)
      doc.setIn(['views', 0, 'order'], doc.createNode(columns.map(shortId)))
    })
  }

  /** O nome no alto da coluna. A propriedade das páginas continua com o nome dela. */
  setLabel(id: string, label: string | null) {
    this.apply((doc) => this.setOption(doc, id, 'displayName', label))
  }

  private setOption(doc: Document, id: string, name: string, value: string | number | null) {
    const all = doc.get('properties')
    const key = (isMap(all) ? all.items.map((item) => String(item.key)).find((key) => fullId(key) === id) : undefined) ?? shortId(id)
    const own = isMap(all) ? all.get(key) : undefined
    if (value === null) {
      if (!isMap(all) || !isMap(own)) return
      own.delete(name)
      if (!own.items.length) all.delete(key)
      if (!all.items.length) doc.delete('properties')
    } else if (isMap(own)) own.set(name, value)
    else if (isMap(all)) all.set(key, doc.createNode({ [name]: value }))
    else doc.set('properties', doc.createNode({ [key]: { [name]: value } }))
  }
}
