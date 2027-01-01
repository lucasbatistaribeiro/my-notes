/** As páginas do cofre numa tabela ou em cards. Na tabela, cada linha é uma página, e cada coluna é uma propriedade dela. */
import { size } from '../ui/tokens'
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { type FileEntry, type PageInfo, platform } from '../platform'
import { Dialog } from '../ui/Dialog'
import { HistoryButtons } from '../ui/HistoryButtons'
import { EyeIcon, FilterIcon, FolderIcon, PlusIcon, SortIcon, TagIcon } from '../ui/icons'
import type { MenuItem, MenuState } from '../ui/Menu'
import { MenuButton } from '../ui/MenuButton'
import { Empty, Hint, Notice } from '../ui/messages'
import { NameInput } from '../ui/NameInput'
import { FilePicker } from '../ui/Picker'
import { Presence } from '../ui/Presence'
import { editList } from '../ui/property-lists'
import { hasOptions } from '../ui/PropertyInput'
import { PropertyIcon } from '../ui/PropertyInput'
import { VirtualList } from '../ui/VirtualList'
import { changeNote } from '../vault/cover'
import { parseMoment } from '../timeline/dates'
import { baseOf, folderOf, isNote, joinPath, movedPath, plain, plural, titleOf } from '../vault/names'
import type { OpenFile } from '../ui/open-file'
import { useScreenKeys } from '../ui/use-screen-keys'
import { type Property, type PropertyType, type PropertyValue, putProperty, readProperties, removeProperty, setProperty, TYPES } from '../vault/properties'
import { BaseDoc, parseBase } from './base-doc'
import { Cards } from './Cards'
import { CellEditor, CellValue, type Step } from './Cell'
import { FILE_FIELDS, GENERAL, keyOf, kindOfColumn, labelOf, NAME, shownAt, storedYear, tryColumn, typesOf, valueAt, yearsOf } from './columns'
import { applyChanges, type Change, compare, type Comparison, revertChanges } from './differences'
import { type Column, FilterDialog, FormatDialog, NewPropertyDialog, ShowDialog, SortDialog } from './dialogs'
import { isEmpty, type Node, parseExpression, type Scope, toText } from './expression'
import { type Chosen, demands, type Group, passes, sourceOf, withSource } from './filters'
import { FormulaDialog } from './FormulaDialog'
import { ConflictsDialog, PagesDialog } from './ImportDialogs'
import { fromPercent, type NumberFormat, PLAIN, toPercent } from './number-format'
import { rowKeeper } from './rows'
import { pageWritten, reloadPages } from '../ui/pages-store'
import { usePages } from '../ui/use-pages'
import { ViewBar } from './ViewBar'

export interface BaseProps {
  file: OpenFile
  folders: string[]
  /** A pasta das notas novas, se a pessoa escolheu uma. */
  newNotes: string | null
  /** O caminho para onde um link leva. */
  resolve(target: string): string | null
  /** Endereço de uma imagem do cofre, ou null se ela não existir. */
  imageUrl(target: string): string | null
  openLink(target: string, newTab: boolean): void
  loadTags(): Promise<string[]>
  editNote(path: string, change: (text: string) => string | null): Promise<string | null>
  openFile(path: string, newTab?: boolean): void
  /** Devolve o motivo se não deu certo. */
  onRename(path: string, name: string): Promise<string | null>
  onTrash(path: string): void
  showMenu(menu: MenuState): void
  onError(error: unknown): void
  /** Quando a base aparece dentro de uma página. */
  embed?: {
    page: string
    /** A visualização pedida no link. */
    view: string | null
  }
}

interface Memory {
  doc: BaseDoc
}
/** A última visualização de cada base, também dentro de cada página, para voltar a ela depois de abrir uma página. */
const lastViews = new Map<string, string>()
interface Place {
  path: string
  id: string
}


const blank = (value: PropertyValue | undefined) => value === undefined || value === null || value === '' || (Array.isArray(value) && !value.length)

export function BaseOrError(props: BaseProps) {
  const { file } = props
  const problem = useMemo(() => {
    try {
      parseBase(file.text)
      return null
    } catch (error) {
      return (error as Error).message
    }
  }, [file])
  return problem ? <Empty>{problem} O arquivo não foi alterado.</Empty> : <Base {...props} />
}

function Base({ file, folders, newNotes, resolve, imageUrl, openLink, loadTags, editNote, openFile, onRename, onTrash, showMenu, onError, embed }: BaseProps) {
  const [memory] = useState<Memory>(() => {
    const before = file.memory.view as Memory | undefined
    const now = { doc: BaseDoc.of(file, before?.doc) }
    file.memory.view = now
    return now
  })
  const { doc } = memory
  const [data, setData] = useState(doc.data)
  const [, redraw] = useState(0)
  useEffect(() => {
    const stop = doc.subscribe(() => {
      setData(doc.data)
      // Desfazer pode ter mudado só uma página.
      redraw((count) => count + 1)
    })
    return () => {
      stop()
      void file.flush()
    }
  }, [doc, file])
  doc.onError = onError

  const place = embed ? `${embed.page}\n${file.path}#${embed.view ?? ''}` : file.path
  const wanted = embed?.view ? data.views.findIndex(({ name }) => plain(name) === plain(embed.view!)) : 0
  const [viewAt, setViewAt] = useState(() => {
    const last = data.views.findIndex(({ name }) => name === lastViews.get(place))
    return last < 0 ? Math.max(0, wanted) : last
  })
  // Se a ordem das visualizações muda, também por fora ou ao desfazer, a que está aberta continua aberta.
  const shown = useRef({ data, viewAt, name: '' })
  const followed = shown.current.data !== data && shown.current.viewAt === viewAt && data.views[viewAt]?.name !== shown.current.name ? data.views.findIndex(({ name }) => name === shown.current.name) : -1
  const at = followed < 0 ? Math.min(viewAt, data.views.length - 1) : followed
  const view = data.views[at]
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- a cada desenho, de propósito: é assim que a visualização aberta acompanha a ordem delas
  useEffect(() => {
    lastViews.set(place, view.name)
    shown.current = { data, viewAt: at, name: view.name }
    if (at !== viewAt) setViewAt(at)
  })
  const cards = view.type === 'cards'

  /** Páginas criadas agora ficam na tabela mesmo que os filtros não as deixem passar. */
  const [created, setCreated] = useState<string[]>([])
  const [active, setActive] = useState<Place | null>(null)
  const [editing, setEditing] = useState(false)
  const [naming, setNaming] = useState<string | null>(null)
  // As mesmas de todas as bases abertas: uma leitura só do cofre, e já prontas ao voltar a esta aba.
  const pages = usePages((from, to) => {
    setCreated((list) => list.map((path) => movedPath(path, from, to)))
    setActive((place) => place && { ...place, path: movedPath(place.path, from, to) })
  }, onError)

  // Linhas
  /** O que uma conta pode ver fora da página dela. Só troca quando isso muda, e é assim que as linhas sabem o que calcular de novo. */
  const world = useMemo(
    () => ({
      // Dentro de uma página, this é a página.
      self: pages?.get(embed?.page ?? file.path) ?? null,
      resolve,
      pageAt: (path: string) => pages?.get(path)
    }),
    [pages, resolve, file, embed?.page]
  )
  const scopeOf = useMemo(() => {
    const years = yearsOf(data)
    return (page: PageInfo): Scope => ({ page, years, self: world.self, formulas: data.formulas, resolve: world.resolve, pageAt: world.pageAt })
  }, [world, data])
  const [rowsOf] = useState(rowKeeper)
  const { rows, inBase, problems } = useMemo(
    () => rowsOf({ pages: pages?.values() ?? [], scopeOf, world, data, view, blank: doc.blank, kept: created }),
    [rowsOf, pages, scopeOf, world, data, view, created, doc.blank]
  )
  const types = useMemo(() => typesOf(inBase.map(({ page }) => page), data), [inBase, data])
  const kindOf = (id: string) => kindOfColumn(id, types, () => rows)
  const source = useMemo(() => sourceOf(data.filter), [data])

  /** Todas as colunas que esta base pode ter. */
  const columns = useMemo(
    (): Column[] => [
      ...[...types.keys()].sort((a, b) => a.localeCompare(b, 'pt-BR')).map((key) => ({ id: `note.${key}`, label: labelOf(`note.${key}`, data), type: types.get(key)! })),
      ...[...data.formulas.keys()].map((name) => ({ id: `formula.${name}`, label: labelOf(`formula.${name}`, data), type: 'text' as const })),
      ...Object.entries(FILE_FIELDS).map(([id, { type }]) => ({ id, label: labelOf(id, data), type }))
    ],
    [types, data]
  )
  /** Nas janelas, as da tabela vêm primeiro. */
  const rank = ({ id }: Column) => (view.columns.includes(id) ? 0 : GENERAL.includes(id) ? 1 : 2)
  const listed = [...columns].sort((a, b) => rank(a) - rank(b))
  /** As que a base usa: Nome, as da pessoa e as que toda página tem. As de outras páginas ficam de fora. */
  const known = [
    NAME,
    ...[...new Set([...data.types.keys(), ...data.labels.keys(), ...data.views.flatMap((view) => view.columns), ...[...data.formulas.keys()].map((name) => `formula.${name}`)].filter((id) => !GENERAL.includes(id)))].sort((a, b) => labelOf(a, data).localeCompare(labelOf(b, data), 'pt-BR')),
    ...GENERAL.slice(1)
  ].flatMap((id) => columns.filter((column) => column.id === id))
  const columnOf = (id: string): Column => columns.find((column) => column.id === id) ?? { id, label: labelOf(id, data), type: 'text' }
  const [sizing, setSizing] = useState<{ id: string; width: number } | null>(null)
  const widthOf = (id: string) => (sizing?.id === id ? sizing.width : (view.widths.get(id) ?? (id === NAME ? size('column-wide') : size('column'))))
  const template = `${view.columns.map((id) => `${widthOf(id)}px`).join(' ')} ${size('control-height')}px`

  // Mudanças nas páginas, uma por vez
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const changePage = (path: string, change: (yaml: string) => string | null) => {
    const result = queue.current.then(async () => {
      const text = await editNote(path, (text) => changeNote(text, change))
      if (text === null) throw new Error(`As propriedades de ${titleOf(path)} têm um erro ou um formato que o app não muda. Abra a página para ver.`)
      void pageWritten(path, text)
    })
    queue.current = result.catch(() => {})
    return result
  }
  /** Muda várias páginas e só então lê todas de novo. As que falham ficam como estavam. */
  const changePages = (paths: Iterable<string>, change: (yaml: string, path: string) => string | null) => {
    const result = queue.current.then(async () => {
      const [done, failed]: [string[], string[]] = [[], []]
      for (const path of paths) {
        const text = await editNote(path, (text) => changeNote(text, (yaml) => change(yaml, path))).catch(() => null)
        ;(text === null ? failed : done).push(path)
      }
      await reloadPages(done)
      if (failed.length) onError(new Error(`Não deu para mudar ${plural(failed.length, 'página', 'páginas')}: ${failed.slice(0, 5).map(titleOf).join(', ')}${failed.length > 5 ? '…' : ''}`))
    })
    queue.current = result.catch(() => {})
    return result
  }
  /** Muda sempre estas páginas, mesmo que troquem de nome. Cada uma é conhecida pelo lugar dela na lista. only: só algumas. */
  const changeSame = (paths: Iterable<string>) => {
    const places = [...paths].map((path) => doc.follow(path))
    return (change: (yaml: string, page: number) => string | null, only?: ReadonlyMap<number, unknown>) => {
      const now = new Map(places.map((path, page) => [path(), page] as const).filter(([, page]) => !only || only.has(page)))
      return changePages(now.keys(), (yaml, path) => change(yaml, now.get(path)!))
    }
  }
  /** Cria e apaga propriedades nas páginas, num passo só. */
  const equalize = ({ differences }: Comparison, changes: Change[]) => {
    const changeAll = changeSame(new Set(changes.flatMap(({ key, decision }) => differences.find((item) => item.key === key)![decision === 'add' ? 'missing' : 'having'])))
    const written = new Map<number, { before: string; after: string }>()
    return doc.perform({
      redo: () => {
        written.clear()
        return changeAll((before, page) => {
          const after = applyChanges(before, changes)
          if (after !== null) written.set(page, { before, after })
          return after
        })
      },
      undo: () => changeAll((yaml, page) => revertChanges(yaml, written.get(page)!.before, written.get(page)!.after, changes), written)
    })
  }
  const itemOf = (page: PageInfo, key: string) => page.props?.find((item) => item.key === key)
  /** A propriedade como ela é editada nesta página, ou null se aqui não dá. */
  const editable = (page: PageInfo, id: string): Property | null => {
    const key = keyOf(id)
    if (key === null || !isNote(page.path) || !page.props) return null
    const own = itemOf(page, key)
    if (own && (own.type === 'other' || !blank(own.value))) return own.type === 'other' ? null : own
    const type = types.get(key) ?? 'text'
    return { key, type, value: type === 'list' ? [] : type === 'check' ? false : null }
  }
  const setValue = async (page: PageInfo, { key, type }: Property, value: PropertyValue) => {
    if (type === 'other') return
    const before = itemOf(page, key)
    if ((blank(before?.value) && blank(value)) || JSON.stringify(before?.value) === JSON.stringify(value)) return
    const path = doc.follow(page.path)
    await doc.perform({
      undo: () => changePage(path(), (yaml) => (before ? putProperty(yaml, key, before.value, before.type as PropertyType) : (removeProperty(yaml, key) ?? yaml))),
      redo: () => changePage(path(), (yaml) => putProperty(yaml, key, value, type))
    })
  }

  // Andar e editar
  const box = useRef<HTMLDivElement>(null)
  /** A linha que a lista traz para a tela. */
  const [show, setShow] = useState(-1)
  const rowAt = (path?: string) => rows.findIndex(({ page }) => page.path === path)
  const pickView = (at: number) => {
    setViewAt(at)
    setCreated([])
    setNaming(null)
    setShow(-1)
    select(null)
  }
  const select = (place: Place | null, edit = false) => {
    setActive(place)
    setEditing(edit)
  }
  const move = (down: number, right: number) => {
    if (!active) return
    const row = Math.max(0, Math.min(rows.length - 1, rowAt(active.path) + down))
    const column = Math.max(0, Math.min(view.columns.length - 1, view.columns.indexOf(active.id) + right))
    if (!rows[row]) return
    select({ path: rows[row].page.path, id: view.columns[column] })
    setShow(row)
  }
  /** Enter ou um clique: marca, edita ou abre. */
  const enter = (page: PageInfo, id: string) => {
    const item = editable(page, id)
    select({ path: page.path, id }, item !== null && item.type !== 'check')
    if (item?.type === 'check') void setValue(page, item, item.value !== true)
  }
  const done = (page: PageInfo, item: Property, value: PropertyValue | undefined, step: Step) => {
    setEditing(false)
    if (value !== undefined) void setValue(page, item, value)
    if (step) move(step === 'down' ? 1 : 0, step === 'right' ? 1 : step === 'left' ? -1 : 0)
  }
  useLayoutEffect(() => {
    if (!active || editing || naming) return
    const { activeElement } = document
    if (!box.current || (activeElement !== document.body && !box.current.contains(activeElement))) return
    const cell = box.current.querySelector<HTMLElement>('[data-active]')
    cell?.focus({ preventScroll: true })
    cell?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [active, editing, naming, show])

  const root = useRef<HTMLDivElement>(null)
  useScreenKeys(doc, { box: root, body: !embed, skip: ({ target }) => target instanceof HTMLInputElement }, (event) => {
    const { key, ctrlKey } = event
    const target = event.target as HTMLElement
    if (ctrlKey || cards || !active || (target !== document.body && !target.closest('[role=gridcell]'))) return false
    const page = rows[rowAt(active.path)]?.page
    if (!page) return false
    const item = editable(page, active.id)
    const steps: Record<string, [number, number]> = { ArrowDown: [1, 0], ArrowUp: [-1, 0], ArrowRight: [0, 1], ArrowLeft: [0, -1], PageDown: [10, 0], PageUp: [-10, 0], Home: [-Infinity, 0], End: [Infinity, 0] }
    if (key in steps) move(...steps[key])
    else if (key === 'Enter') active.id === NAME ? openFile(page.path) : enter(page, active.id)
    else if (key === ' ' && item?.type === 'check') enter(page, active.id)
    else if (key === 'F2') setNaming(page.path)
    else if ((key === 'Delete' || key === 'Backspace') && item) void setValue(page, item, item.type === 'list' ? [] : item.type === 'check' ? false : null)
    else if (key === 'Escape') {
      select(null)
      ;(document.activeElement as HTMLElement | null)?.blur()
    } else return false
  })

  /** Começa uma base sem nenhuma página do cofre, só com as que forem criadas nela. */
  const fromScratch = () => {
    if (doc.blank) doc.begin(withSource(data.filter, { chosen: { folders: [], pages: [] } }), [NAME])
  }

  // Páginas novas
  const busy = useRef(false)
  const newPage = async () => {
    if (busy.current) return
    busy.current = true
    try {
      fromScratch()
      // Uma base vazia acaba de mudar.
      const { data } = doc
      const view = data.views[at]
      const source = sourceOf(data.filter)
      /** Numa base de páginas escolhidas, a nova também é uma delas, e já nasce com as mesmas propriedades. */
      const own = source.chosen && !source.chosen.folders.length ? source.chosen : null
      const wanted = demands(data.filter, view.filter)
      const folder = (wanted.find(({ op }) => op === 'in')?.value ?? source.chosen?.folders[0])?.replace(/^\/+|\/+$/g, '')
      const path = await platform.createFile(joinPath(folder ?? newNotes ?? folderOf(file.path), 'Sem título.md'))
      const values = new Map<string, { type: PropertyType; value: PropertyValue }>()
      for (const { id, op, value } of wanted) {
        const key = id === 'file.tags' ? 'tags' : keyOf(id)
        if (key === null) continue
        const type = key === 'tags' ? 'list' : (types.get(key) ?? 'text')
        const before = values.get(key)?.value
        const next = op === 'on' ? true : type === 'list' ? [...(Array.isArray(before) ? before : []), value] : type === 'number' ? Number(value) : value
        values.set(key, { type: op === 'on' ? 'check' : type, value: next })
      }
      const fields = own ? [...new Set([...data.views.flatMap((view) => view.columns), ...data.types.keys()])].flatMap((id) => keyOf(id) ?? []).filter((key) => key !== 'tags' && !values.has(key)) : []
      if (values.size || fields.length)
        await changePage(path, (yaml) => {
          const filled = [...values].reduce<string | null>((yaml, [key, { type, value }]) => (yaml === null ? null : putProperty(yaml, key, value, type)), yaml)
          return filled === null ? null : applyChanges(filled, fields.map((key) => ({ key, type: types.get(key) ?? 'text', decision: 'add' })))
        })
      if (own) doc.setFilter(null, withSource(doc.data.filter, { chosen: { ...own, pages: [...own.pages, path] } }))
      await reloadPages([path])
      setCreated((list) => [...list, path])
      select({ path, id: view.columns.includes(NAME) ? NAME : view.columns[0] })
      setNaming(path)
    } catch (error) {
      onError(error)
    } finally {
      busy.current = false
    }
  }
  // A linha nova pode ter ficado longe do que está na tela.
  useEffect(() => {
    if (naming) setShow(rowAt(naming))
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- só quando o nome começa a ser escrito: as linhas mudam por outros motivos
  }, [naming])

  // Janelas e menus
  // Uma página pode mostrar mais de uma base, e cada janela se prende ao botão da sua.
  const own = useId().replace(/\W/g, '')
  const under = (button: string) => `--${button}-${own}`
  const [open, setOpen] = useState<'filter' | 'sort' | 'show' | 'folder' | 'pages' | 'tag' | null>(null)
  const [tags, setTags] = useState<string[]>([])
  /** A coluna que está mudando de nome. */
  const [labeling, setLabeling] = useState<string | null>(null)
  const asFiles = (paths: string[]): FileEntry[] => paths.map((path) => ({ path, size: 0, mtime: 0 }))
  const setSource = (from: { folder?: string; tag?: string; chosen?: Chosen }) => {
    // A base vazia dá lugar à tabela, e a janela abriria de novo nela.
    setOpen(null)
    doc.setFilter(null, withSource(data.filter, from))
  }
  /** As propriedades diferentes à espera de uma escolha. Sem chosen, as de uma base que já existe. */
  const [conflicts, setConflicts] = useState<{ pages: PageInfo[]; comparison: Comparison; chosen?: Chosen } | null>(null)
  /** Começa a base com estas páginas. Se as propriedades delas são diferentes, pergunta antes. */
  const importPages = (chosen: Chosen) => {
    setOpen(null)
    const filter = withSource(data.filter, { chosen })
    const found = [...(pages?.values() ?? [])].filter((page) => passes(filter, scopeOf(page), new Map()))
    const comparison = compare(found)
    if (comparison.differences.length) setConflicts({ pages: found, comparison, chosen })
    else doc.begin(filter, [NAME, ...comparison.keys.map((key) => `note.${key}`)])
  }
  const settle = (changes: Change[]) => {
    const { comparison, chosen } = conflicts!
    setConflicts(null)
    const idsOf = (decision: Change['decision']) => changes.flatMap((item) => (item.decision === decision ? [`note.${item.key}`] : []))
    const dropped = idsOf('drop')
    if (chosen) doc.begin(withSource(data.filter, { chosen }), [NAME, ...comparison.keys.map((key) => `note.${key}`).filter((id) => !dropped.includes(id))])
    else {
      for (const id of dropped) doc.dropColumn(id)
      const added = idsOf('add').filter((id) => !doc.data.views[at].columns.includes(id))
      if (added.length) doc.setColumns(at, [...doc.data.views[at].columns, ...added])
    }
    if (changes.length) void equalize(comparison, changes)
  }
  const pickTag = () =>
    void loadTags().then((tags) => {
      setTags(tags)
      setOpen('tag')
    }, onError)
  const sourceMenu = (): MenuItem[] => [
    { label: 'Todo o cofre', checked: !source.folders.length && !source.tags.length && !source.chosen, run: () => setSource({}) },
    { label: 'Escolher uma pasta…', checked: source.folders.length > 0, run: () => setOpen('folder') },
    { label: 'Escolher páginas…', checked: !!source.chosen, run: () => setOpen('pages') },
    { label: 'Escolher uma tag…', checked: source.tags.length > 0, run: pickTag },
    'line',
    {
      label: 'Comparar propriedades…',
      run: () => {
        const pages = inBase.map(({ page }) => page).filter(({ path }) => isNote(path))
        setConflicts({ pages, comparison: compare(pages) })
      }
    }
  ]
  /** O tipo da propriedade que está sendo criada. */
  const [adding, setAdding] = useState<PropertyType | null>(null)
  /** A fórmula aberta na janela. Sem nome, uma nova. */
  const [formula, setFormula] = useState<{ name: string | null } | null>(null)
  const propertyTypes = (): MenuItem[] => (Object.keys(TYPES) as PropertyType[]).map((type) => ({ label: TYPES[type], run: () => setAdding(type) }))
  const typeMenu = (): MenuItem[] => [
    ...propertyTypes(),
    'line',
    { label: 'Fórmula', run: () => setFormula({ name: null }) }
  ]
  /** A coluna nova é a última, e pode estar fora da tela. */
  const showLast = () => requestAnimationFrame(() => box.current?.querySelector('.list')?.scrollBy({ left: 1e6 }))
  /** A coluna que está mudando de formato. */
  const [formatting, setFormatting] = useState<string | null>(null)
  const isPercent = (id: string) => data.formats.get(id)?.style === 'percent'
  const isYear = (id: string) => data.formats.get(id)?.style === 'year'
  /** Um texto que só tem anos, como "c. 1300", também pode ter o formato de ano. */
  const allYears = (id: string) => {
    const values = inBase.flatMap(({ page }) => itemOf(page, keyOf(id) ?? '')?.value ?? []).filter((value) => value !== '')
    return values.length > 0 && values.every((value) => parseMoment(value))
  }
  /** Os números de uma propriedade nas páginas da base. */
  const numbersOf = (key: string) =>
    inBase.flatMap(({ page }) => {
      const value = itemOf(page, key)?.value
      return typeof value === 'number' ? [{ path: page.path, value }] : []
    })
  const divide = (key: string) => {
    const written = new Map<number, { before: number; after: number }>()
    const changeAll = changeSame(numbersOf(key).map(({ path }) => path))
    const swap = (from: 'before' | 'after', to: 'before' | 'after') =>
      changeAll((yaml, page) => {
        const step = written.get(page)!
        // O que foi escrito depois continua.
        return readProperties(yaml)?.find((item) => item.key === key)?.value === step[from] ? setProperty(yaml, key, step[to], 'number') : yaml
      }, written)
    void doc.perform({
      redo: () =>
        written.size
          ? swap('before', 'after')
          : changeAll((yaml, page) => {
              const before = readProperties(yaml)?.find((item) => item.key === key)?.value
              if (typeof before !== 'number') return yaml
              const after = fromPercent(before)
              written.set(page, { before, after })
              return setProperty(yaml, key, after, 'number')
            }),
      undo: () => swap('after', 'before')
    })
  }
  const saveFormat = (id: string, format: NumberFormat, divided: boolean) => {
    setFormatting(null)
    doc.setFormat(id, format)
    if (divided) divide(keyOf(id)!)
  }
  const addProperty = (key: string, type: PropertyType, format?: NumberFormat) => {
    // A tabela toma o lugar desta tela, e a janela abriria de novo nela.
    setAdding(null)
    fromScratch()
    doc.addColumn(at, `note.${key}`, type, format)
    // As páginas já tinham números, que podem não estar como uma porcentagem.
    if (format?.style === 'percent' && numbersOf(key).some(({ value }) => Math.abs(value) > 1)) setFormatting(`note.${key}`)
    showLast()
  }
  const formulaOf = (id: string) => (id.startsWith('formula.') && data.formulas.has(id.slice(8)) ? id.slice(8) : null)
  const formulaMenu = (id: string): MenuItem[] => {
    const name = formulaOf(id)
    return name === null ? [] : [{ label: 'Editar fórmula', run: () => setFormula({ name }) }]
  }
  const tryFormula = (name: string, text: string) => {
    let node: Node | Error
    try {
      node = parseExpression(text)
    } catch (error) {
      node = error as Error
    }
    const formulas = new Map(data.formulas).set(name, node)
    return tryColumn(`formula.${name}`, inBase.map((scope) => ({ ...scope, formulas })))
  }
  /** As fórmulas à vista que não dão certo em nenhuma página. */
  const broken = useMemo(
    () =>
      view.columns.flatMap((id) => {
        const node = data.formulas.get(id.slice(8))
        if (!id.startsWith('formula.') || !node) return []
        const { result, error } = tryColumn(id, inBase)
        const message = node instanceof Error ? node.message : result ? undefined : error?.message
        return message ? [{ id, message }] : []
      }),
    [view, data, inBase]
  )
  const hide = (id: string) => doc.hideColumn(at, id, columnOf(id).type)
  const headMenu = (id: string): MenuItem[] => {
    const key = keyOf(id)
    const place = view.columns.indexOf(id)
    const now = view.sort.length === 1 && view.sort[0].id === id ? view.sort[0] : null
    const shift = (by: number) => {
      const next = view.columns.toSpliced(place, 1)
      doc.setColumns(at, next.toSpliced(place + by, 0, id))
    }
    return [
      { label: 'Ordem crescente', checked: now?.down === false, run: () => doc.setSort(at, [{ id, down: false }]) },
      { label: 'Ordem decrescente', checked: now?.down === true, run: () => doc.setSort(at, [{ id, down: true }]) },
      ...(view.sort.some((item) => item.id === id) ? [{ label: 'Tirar a ordem', run: () => doc.setSort(at, view.sort.filter((item) => item.id !== id)) }] : []),
      'line',
      ...formulaMenu(id),
      ...(key !== null && hasOptions({ key, type: columnOf(id).type }) ? [{ label: 'Editar opções…', run: () => editList(key) }] : []),
      ...((kindOf(id) === 'number' && !id.startsWith('file.')) || (kindOf(id) === 'text' && allYears(id)) ? [{ label: 'Formato do número…', run: () => setFormatting(id) }] : []),
      { label: 'Mudar o nome', run: () => setLabeling(id) },
      ...(place > 0 ? [{ label: 'Mover para a esquerda', run: () => shift(-1) }] : []),
      ...(place < view.columns.length - 1 ? [{ label: 'Mover para a direita', run: () => shift(1) }] : []),
      ...(view.columns.length > 1 ? [{ label: 'Ocultar coluna', run: () => hide(id) }] : []),
      ...(keyOf(id) !== null && !GENERAL.includes(id) ? [{ label: 'Tirar da base', run: () => doc.dropColumn(id) }] : []),
      ...(formulaOf(id) !== null ? [{ label: 'Excluir fórmula', danger: true, run: () => doc.removeFormula(formulaOf(id)!) }] : [])
    ]
  }
  const rowMenu = (event: React.MouseEvent, path: string, id: string) => {
    event.preventDefault()
    select({ path, id })
    showMenu({
      x: event.clientX,
      y: event.clientY,
      items: [
        { label: 'Abrir', run: () => openFile(path) },
        { label: 'Abrir em outra aba', run: () => openFile(path, true) },
        ...(cards || view.columns.includes(NAME) ? [{ label: 'Renomear', shortcut: cards ? undefined : 'F2', run: () => setNaming(path) }] : []),
        ...formulaMenu(id),
        'line',
        { label: 'Excluir', danger: true, run: () => onTrash(path) }
      ]
    })
  }
  /** Os valores de uma coluna, dos mais usados para os menos. */
  const valuesOf = (id: string) => {
    if (id === 'file.folder') return folders
    const counts = new Map<string, number>()
    for (const scope of inBase) {
      const value = valueAt(id, scope)
      if (value instanceof Error || isEmpty(value)) continue
      for (const item of Array.isArray(value) ? value : [value]) counts.set(toText(item), (counts.get(toText(item)) ?? 0) + 1)
    }
    return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 200).map(([text]) => text)
  }
  const suggestFor = (key: string) => async () => {
    if (key === 'tags') return loadTags()
    // Como está na página, para um [[link]] continuar sendo um link.
    const texts = inBase.flatMap(({ page }) => itemOf(page, key)?.value ?? [])
    return [...new Set(texts.map(String))].filter(Boolean).slice(0, 200)
  }

  const shared: Group = data.filter.join === 'and' ? { join: 'and', items: source.rest } : data.filter
  const setShared = (group: Group) => {
    const kept = data.filter.join === 'and' ? data.filter.items.filter((item) => !source.rest.includes(item)) : []
    doc.setFilter(null, group.join === 'and' ? { join: 'and', items: [...kept, ...group.items] } : kept.length ? { join: 'and', items: [...kept, ...(group.items.length ? [group] : [])] } : group, 'filtro da base')
  }
  const from = [
    ...(source.chosen ? [[source.chosen.folders.map(baseOf).join(', '), source.chosen.pages.length && plural(source.chosen.pages.length, 'página escolhida', 'páginas escolhidas')].filter(Boolean).join(' e ') || 'Nenhuma página escolhida'] : []),
    ...source.folders.map((folder) => baseOf(folder) || 'Todo o cofre'),
    ...source.tags.map((tag) => `#${tag.replace(/^#/, '')}`)
  ]
  const filters = view.filter.items.length + source.rest.length

  const cell = (scope: Scope, id: string) => {
    const { page } = scope
    const here = active?.path === page.path && active.id === id
    const item = editable(page, id)
    if (here && editing && item) {
      if (isYear(id) && !Array.isArray(item.value) && typeof item.value !== 'boolean') {
        const shown = shownAt(id, scope, data.formats.get(id))
        const text = shown === null || shown instanceof Error ? '' : toText(shown)
        return (
          <CellEditor
            item={{ ...item, type: 'text', value: text }}
            suggest={async () => []}
            onDone={(value, step) => {
              if (value === undefined || (value ?? '') === text) return done(page, item, undefined, step)
              if (value === null) return done(page, item, null, step)
              const at = parseMoment(value)
              if (!at) onError(new Error(`Não entendi o ano “${String(value)}”. Escreva como 476, 4000 a.C. ou c. 1300.`))
              const year = at ? storedYear(at) : undefined
              done(page, { ...item, type: typeof year === 'number' ? 'number' : 'text' }, year, step)
            }}
          />
        )
      }
      const percent = item.type === 'number' && isPercent(id)
      return (
        <CellEditor
          item={percent && typeof item.value === 'number' ? { ...item, value: toPercent(item.value) } : item}
          suggest={suggestFor(item.key)}
          onDone={(value, step) => done(page, item, percent && typeof value === 'number' ? fromPercent(value) : value, step)}
        />
      )
    }
    if (id === NAME) {
      const name = titleOf(page.path)
      return naming === page.path ? (
        <NameInput
          name={name}
          label="Nome da página"
          onSubmit={(next) => onRename(page.path, next)}
          onClose={() => setNaming(null)}
        />
      ) : (
        <button
          className="base-name ellipsis"
          // Na tabela, quem recebe o foco é a célula.
          tabIndex={cards ? 0 : -1}
          title={page.path}
          onClick={(event) => {
            event.stopPropagation()
            openFile(page.path, event.ctrlKey)
          }}
        >
          {name}
        </button>
      )
    }
    if (item?.type === 'check') return <CellValue id={id} value={item.value === true} onOpen={openLink} />
    if (keyOf(id) !== null && itemOf(page, keyOf(id)!)?.type === 'other') return <span className="muted">Abra a página para ver</span>
    return <CellValue id={id} value={shownAt(id, scope, data.formats.get(id))} format={data.formats.get(id)} onOpen={openLink} />
  }

  const nothing = pages && !rows.length && <Hint>{inBase.length ? 'Nenhuma página passa nos filtros.' : 'Ainda não há páginas aqui.'}</Hint>

  const startDialogs = (
    <>
      <Presence>
        {adding && <NewPropertyDialog type={adding} shown={view.columns} columns={columns} onAdd={addProperty} onClose={() => setAdding(null)} />}
      </Presence>
      <Presence>
        {open === 'folder' && <FilePicker label="Escolha a pasta das páginas" files={asFiles(folders)} recent={[]} onPick={(folder) => (doc.blank && folder ? importPages({ folders: [folder], pages: [] }) : setSource({ folder }))} onClose={() => setOpen(null)} />}
      </Presence>
      <Presence>
        {open === 'tag' && <FilePicker label="Escolha a tag das páginas" files={asFiles(tags)} recent={[]} onPick={(tag) => setSource({ tag })} onClose={() => setOpen(null)} />}
      </Presence>
      <Presence>
        {open === 'pages' && (
          <PagesDialog
            paths={[...(pages?.keys() ?? [])].filter(isNote)}
            folders={folders}
            chosen={source.chosen ?? { folders: source.folders, pages: [] }}
            action={doc.blank ? 'Importar' : 'Usar estas'}
            onDone={(chosen) => (doc.blank ? importPages(chosen) : setSource({ chosen }))}
            onClose={() => setOpen(null)}
          />
        )}
      </Presence>
      <Presence>
        {conflicts &&
          (conflicts.comparison.differences.length ? (
            <ConflictsDialog {...conflicts} action={conflicts.chosen ? 'Importar' : 'Aplicar'} onDone={settle} onClose={() => setConflicts(null)} />
          ) : (
            <Dialog title="Propriedades diferentes" onClose={() => setConflicts(null)}>
              <Hint>Todas as páginas desta base têm as mesmas propriedades.</Hint>
            </Dialog>
          ))}
      </Presence>
    </>
  )

  if (doc.blank)
    return (
      <div ref={root} className={embed ? 'base embedded' : 'base'}>
        <Empty>
          <p>Esta base está vazia. Crie as propriedades e as páginas aqui:</p>
          <MenuButton className="" showMenu={showMenu} items={propertyTypes}>
            Criar uma propriedade…
          </MenuButton>
          <button disabled={!pages} onClick={() => void newPage()}>
            Criar uma página
          </button>
          <p>Ou use páginas que já estão no cofre:</p>
          <button disabled={!pages} onClick={() => setOpen('folder')}>
            Importar uma pasta…
          </button>
          <button disabled={!pages} onClick={() => setOpen('pages')}>
            Escolher páginas do cofre…
          </button>
          <button onClick={pickTag}>Escolher uma tag…</button>
          <button onClick={() => setSource({})}>Todo o cofre</button>
        </Empty>
        {startDialogs}
      </div>
    )

  return (
    <div ref={root} className={embed ? 'base embedded' : 'base'}>
      <ViewBar
        doc={doc}
        at={at}
        onPick={pickView}
        showMenu={showMenu}
        link={
          embed && {
            name: titleOf(file.path),
            open(newTab) {
              lastViews.set(file.path, view.name)
              openFile(file.path, newTab)
            }
          }
        }
      />
      <div className="base-bar" role="toolbar" aria-label="Base">
        <MenuButton className="labeled" showMenu={showMenu} items={sourceMenu}>
          {source.tags.length && !source.folders.length ? <TagIcon /> : <FolderIcon />}
          <span className="ellipsis">{from.join(', ') || 'Todo o cofre'}</span>
        </MenuButton>
        <span className="muted base-count" role="status">
          {pages && plural(rows.length, 'página', 'páginas')}
        </span>
        <button className="labeled" aria-pressed={filters > 0} style={{ anchorName: under('filter') }} onClick={() => setOpen('filter')}>
          <FilterIcon />
          {filters ? `Filtrar (${filters})` : 'Filtrar'}
        </button>
        <button className="labeled" aria-pressed={view.sort.length > 0} style={{ anchorName: under('sort') }} onClick={() => setOpen('sort')}>
          <SortIcon />
          Ordenar
        </button>
        <button className="labeled" style={{ anchorName: under('show') }} onClick={() => setOpen('show')}>
          <EyeIcon />
          Exibir
        </button>
        {cards && (
          <MenuButton label="Nova propriedade" showMenu={showMenu} items={typeMenu}>
            <PlusIcon />
          </MenuButton>
        )}
        <span className="base-end">
          <HistoryButtons doc={doc} />
          <button className="labeled base-new" onClick={() => void newPage()}>
            <PlusIcon />
            Nova página
          </button>
        </span>
      </div>
      {wanted < 0 && <Hint>O link desta página pede a visualização “{embed!.view}”, que não existe nesta base.</Hint>}
      {view.missing.length > 0 && <Hint>Esta visualização também usa {view.missing.join(' e ')}. O app ainda não mostra isso, mas nada foi tirado do arquivo.</Hint>}
      {[...problems].slice(0, 3).map(([text, message]) => (
        <Notice key={text} text={`O filtro ${text} não valeu: ${message}.`}>
          <button onClick={() => setOpen('filter')}>Ver filtros</button>
        </Notice>
      ))}
      {broken.slice(0, 3).map(({ id, message }) => (
        <Notice key={id} text={`A fórmula “${labelOf(id, data)}” não dá certo. ${message}.`}>
          <button onClick={() => setFormula({ name: id.slice(8) })}>Editar fórmula</button>
        </Notice>
      ))}
      {cards ? (
        <Cards
          key={at}
          ref={box}
          label={titleOf(file.path)}
          rows={rows}
          options={view.cards}
          columns={view.columns.filter((id) => id !== NAME).map(columnOf)}
          formats={data.formats}
          show={show}
          imageUrl={imageUrl}
          openLink={openLink}
          nameOf={(scope) => cell(scope, NAME)}
          onOpen={(path, newTab) => naming === path || openFile(path, newTab)}
          onMenu={(event, path) => rowMenu(event, path, NAME)}
        >
          {nothing}
        </Cards>
      ) : (
        <div key={at} ref={box} className="base-table" role="grid" aria-label={titleOf(file.path)} aria-rowcount={rows.length + 1} aria-colcount={view.columns.length} style={{ '--columns': template, '--pinned': `${view.columns[0] === NAME ? widthOf(NAME) : 0}px` } as React.CSSProperties}>
          <VirtualList
            items={rows}
            rowHeight={size('control-height')}
            show={show}
            header={
              <div className="base-row base-head" role="row" aria-rowindex={1}>
                {view.columns.map((id) => {
                  const { label, type } = columnOf(id)
                  const order = view.sort.find((item) => item.id === id)
                  return (
                    <div key={id} role="columnheader" className={id === NAME && id === view.columns[0] ? 'pinned' : undefined} aria-sort={order && (order.down ? 'descending' : 'ascending')} title={label === labelOf(id) ? undefined : `Nas páginas: ${labelOf(id)}`}>
                      {labeling === id ? (
                        <NameInput
                          name={label}
                          label="Nome da coluna"
                          placeholder={labelOf(id)}
                          check={() => null}
                          // Vazio, volta o nome de origem.
                          onSubmit={async (next) => {
                            doc.setLabel(id, next && next !== labelOf(id) ? next : null)
                            return null
                          }}
                          onClose={() => setLabeling(null)}
                        />
                      ) : (
                        <MenuButton className="labeled" showMenu={showMenu} items={() => headMenu(id)} onDoubleClick={() => setLabeling(id)}>
                          <PropertyIcon name={id.slice(id.indexOf('.') + 1)} type={type} />
                          <span className="ellipsis">{label}</span>
                          {order && <span aria-hidden>{order.down ? '↓' : '↑'}</span>}
                        </MenuButton>
                      )}
                      <span
                        className="base-grip"
                        title="Arraste para mudar a largura"
                        onPointerDown={(event) => {
                          event.currentTarget.setPointerCapture(event.pointerId)
                          setSizing({ id, width: widthOf(id) })
                        }}
                        onPointerMove={(event) => {
                          if (!sizing) return
                          const { left } = event.currentTarget.parentElement!.getBoundingClientRect()
                          // Dentro de uma página, a base acompanha o zoom dela.
                          setSizing({ id, width: Math.max(size('column-min'), Math.round((event.clientX - left) / event.currentTarget.currentCSSZoom)) })
                        }}
                        onLostPointerCapture={() => {
                          if (sizing && sizing.width !== (view.widths.get(id) ?? (id === NAME ? size('column-wide') : size('column')))) doc.setWidth(at, id, sizing.width)
                          setSizing(null)
                        }}
                      />
                    </div>
                  )
                })}
                <span className="base-plus">
                  <MenuButton label="Nova propriedade" showMenu={showMenu} items={typeMenu}>
                    <PlusIcon />
                  </MenuButton>
                </span>
              </div>
            }
            render={(scope, i, start) => (
              <div key={scope.page.path} className="base-row" role="row" aria-rowindex={i + 2}>
                {view.columns.map((id, column) => {
                  const { page } = scope
                  const here = active?.path === page.path && active.id === id
                  // Sem nenhuma célula escolhida, o Tab entra na tabela por esta.
                  const entry = !active && start && column === 0
                  return (
                    <div
                      key={id}
                      role="gridcell"
                      tabIndex={here || entry ? 0 : -1}
                      data-active={here || undefined}
                      className={id === NAME && id === view.columns[0] ? 'pinned' : undefined}
                      data-editable={editable(page, id) !== null || undefined}
                      onFocus={({ target, currentTarget }) => entry && target === currentTarget && target.matches(':focus-visible') && select({ path: page.path, id })}
                      onClick={() => (here && editing) || naming === page.path || enter(page, id)}
                      onContextMenu={(event) => rowMenu(event, page.path, id)}
                    >
                      {cell(scope, id)}
                    </div>
                  )
                })}
              </div>
            )}
          />
          {nothing}
        </div>
      )}

      <Presence>
        {open === 'filter' && (
          <FilterDialog
            // Aqui valem também as tags escritas no texto.
            columns={listed.filter(({ id }) => id !== 'note.tags')}
            kindOf={kindOf}
            valuesOf={valuesOf}
            isPercent={isPercent}
            isYear={isYear}
            own={view.filter}
            shared={shared}
            onOwn={(group) => doc.setFilter(at, group, 'filtro da tabela')}
            onShared={setShared}
            under={under('filter')}
            onClose={() => setOpen(null)}
          />
        )}
      </Presence>
      <Presence>
        {open === 'sort' && <SortDialog sort={view.sort} columns={listed.filter(({ id }) => id !== 'file.tags')} under={under('sort')} onChange={(sort) => doc.setSort(at, sort)} onClose={() => setOpen(null)} />}
      </Presence>
      <Presence>
        {open === 'show' && (
          <ShowDialog
            shown={view.columns}
            columns={known.filter(({ id }) => !cards || id !== NAME)}
            required={!cards}
            under={under('show')}
            onToggle={(id, show) => (show ? doc.setColumns(at, [...view.columns, id]) : hide(id))}
            onClose={() => setOpen(null)}
          />
        )}
      </Presence>
      <Presence>
        {formatting && (
          <FormatDialog
            label={labelOf(formatting, data)}
            format={data.formats.get(formatting) ?? PLAIN}
            values={inBase.map((scope) => valueAt(formatting, scope)).filter((value) => typeof value === 'number')}
            pages={keyOf(formatting) === null ? null : numbersOf(keyOf(formatting)!).length}
            onSave={(format, divided) => saveFormat(formatting, format, divided)}
            onClose={() => setFormatting(null)}
          />
        )}
      </Presence>
      <Presence>
        {formula && (
          <FormulaDialog
            name={formula.name}
            text={(formula.name !== null && data.formulaTexts.get(formula.name)) || ''}
            taken={[...data.formulas.keys()]}
            columns={listed.filter(({ id }) => id !== `formula.${formula.name}`)}
            test={tryFormula}
            onSave={(name, text) => {
              doc.setFormula(at, name, text)
              if (formula.name === null) showLast()
            }}
            onClose={() => setFormula(null)}
          />
        )}
      </Presence>
      {startDialogs}
    </div>
  )
}
