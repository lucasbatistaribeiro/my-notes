/** Páginas do cofre em ordem de data, numa pista em perspectiva. A roda do mouse anda no tempo. */
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Bar } from '../ui/Bar'
import { Dialog, useModal } from '../ui/Dialog'
import { DRAG } from '../ui/drag'
import { HistoryButtons } from '../ui/HistoryButtons'
import { IconButton } from '../ui/IconButton'
import { BottomPanelIcon, CalendarOffIcon, ChevronIcon, NewNoteIcon, SettingsIcon } from '../ui/icons'
import type { MenuState } from '../ui/Menu'
import { MenuButton } from '../ui/MenuButton'
import { Empty, Hint } from '../ui/messages'
import { type EditorTools, Note, ToolsContext } from '../ui/NoteCard'
import { FilePicker } from '../ui/Picker'
import { Presence } from '../ui/Presence'
import { ProgressBar } from '../ui/ProgressBar'
import { CheckSetting, Setting } from '../ui/Setting'
import { useSetting } from '../ui/settings'
import { newId } from '../canvas/operations'
import { type FileEntry, type PageInfo, platform } from '../platform'
import { splitNote } from '../vault/cover'
import { type DateKeys, pagesOfBase } from '../base/base-pages'
import { STICKIES } from '../vault/colors'
import { folderOf, isBase, isNote, joinPath, titleOf } from '../vault/names'
import type { OpenFile } from '../vault/open-file'
import type { Property } from '../vault/properties'
import { endOf, isEndName, type Moment, orderOf, parseMoment, startOf, textOf, yearOf } from './dates'
import { FLAG, inOrder, marksOf, marksOnRoad, placeMarks } from './marks'
import { fadeAt, FAR, halfAt, heightAt, laneOf, NEAR, roadAt, scaleAt } from './perspective'
import { parseTimeline, TimelineDoc, type TimelineItem, type TimelineMark } from './timeline-doc'

export interface TimelineProps extends EditorTools {
  file: OpenFile
  files: FileEntry[]
  recent: string[]
  openFile(path: string, newTab?: boolean): void
  readNote(path: string): Promise<string>
  /** O caminho para onde um link leva. */
  resolve(target: string): string | null
  showMenu(menu: MenuState): void
  onError(error: unknown): void
}

/** null: o arquivo não existe mais ou não pôde ser lido. */
type Page = { text: string; items: Property[] } | null
interface Entry {
  id: string
  path: string
  page: Page
  start: Moment | null
  end: Moment | null
}
interface Memory {
  doc: TimelineDoc
  pages: Map<string, Page>
  /** A página da frente e quanto falta para a seguinte. */
  front?: { id: string; offset: number }
}

const STRIP = 60
const STRIP_GAP = 34
/** As marcações ficam embaixo dos pontos, em até quatro linhas. */
const MARK_ROW = 18
const MARK_ROWS = 4

/** O maior nome de um ponto na faixa de baixo. */
const POINT_NAME = 96
const markText = ({ name, start, end }: TimelineMark) => `${name}, ${start}${end ? ` – ${end}` : ''}`
const markColor = (color: string) => STICKIES.find(({ value }) => value === color)?.css ?? STICKIES[2].css
/** Quanto rolar para andar uma página. */
const WHEEL = 240

/** Quantas páginas são lidas ao mesmo tempo ao trazer uma base ou uma pasta. */
const AT_ONCE = 16
/** O progresso só aparece se a leitura demorar mais do que isto. */
const PATIENCE = 250

const readPage = async (path: string, readNote: (path: string) => Promise<string>): Promise<Page> => {
  const text = await readNote(path).catch(() => null)
  return text === null ? null : { text, items: splitNote(text).items ?? [] }
}

function usePages(paths: string[], known: Map<string, Page>, readNote: (path: string) => Promise<string>) {
  const [pages, setPages] = useState(known)
  const latest = useRef({ paths, readNote })
  latest.current = { paths, readNote }
  const load = useCallback(async (list: string[]) => {
    const read = await Promise.all(list.map(async (path): Promise<[string, Page]> => [path, await readPage(path, latest.current.readNote)]))
    setPages((old) => new Map([...old, ...read]))
  }, [])
  /** Páginas que já foram lidas antes de entrar na timeline. */
  const put = useCallback((read: Map<string, Page>) => setPages((old) => new Map([...old, ...read])), [])
  const have = useRef(pages)
  have.current = pages
  const opened = useRef(false)
  const key = paths.join('\n')
  useEffect(() => {
    // Lidas de novo ao abrir: podem ter mudado enquanto a timeline estava fechada.
    // Depois disso, só faltam as que entraram agora.
    const list = key ? key.split('\n').filter((path) => !opened.current || !have.current.has(path)) : []
    opened.current = true
    if (list.length) void load(list)
  }, [key, load])
  useEffect(
    () =>
      platform.onVaultEvent((event) => {
        if (event.type !== 'changed') return
        const inside = new Set(latest.current.paths)
        const changed = event.paths.filter((path) => inside.has(path))
        if (changed.length) void load(changed)
        // Uma que saiu da timeline é lida de novo se voltar.
        const old = event.paths.filter((path) => !inside.has(path) && have.current.has(path))
        if (old.length) setPages((pages) => new Map([...pages].filter(([path]) => !old.includes(path))))
      }),
    [load]
  )
  return { pages, put, ready: paths.every((path) => pages.has(path)) }
}

const rangeOf = ({ start, end }: Entry) => (start ? textOf(start) + (end ? ` – ${textOf(end)}` : '') : end ? `até ${textOf(end)}` : '')
/** Só com o fim, a página fica no lugar dele: "até c. 4000 a.C.". */
const placeOf = ({ start, end }: Entry) => orderOf((start ?? end)!)
const markOf = ({ start, end }: Entry) => (start ? yearOf(start) : `até ${yearOf(end!)}`)

/** O mesmo cartão de página do canvas, com a data em cima. */
const PageCard = memo(function PageCard({ entry }: { entry: Entry }) {
  return (
    <div className="card">
      <div className="time-date">{rangeOf(entry)}</div>
      {entry.page ? (
        <Note path={entry.path} text={entry.page.text} />
      ) : (
        <div className="card-missing">
          <p>Arquivo não encontrado</p>
          <small>{entry.path}</small>
        </div>
      )}
    </div>
  )
})

function DateDialog({ entry, item, onSave, onRemove, onClose }: { entry: Entry; item: TimelineItem; onSave(date?: string, end?: string): void; onRemove(): void; onClose(): void }) {
  const [date, setDate] = useState(String(item.date ?? ''))
  const [end, setEnd] = useState(String(item.end ?? ''))
  const wrong = [date, end].some((text) => text.trim() && !parseMoment(text))
  const field = (label: string, value: string, set: (value: string) => void, found: Moment | null) => (
    <label>
      {label}
      <input value={value} placeholder={found ? `Da página: ${textOf(found)}` : 'Sem data'} spellCheck={false} onChange={(event) => set(event.target.value)} />
    </label>
  )
  return (
    <Dialog title={`Data de ${titleOf(entry.path)}`} onClose={onClose}>
      <form
        className="time-form"
        onSubmit={(event) => {
          event.preventDefault()
          if (!wrong) onSave(date.trim() || undefined, end.trim() || undefined)
        }}
      >
        {field('Início', date, setDate, item.date ? null : entry.start)}
        {field('Fim (se tiver)', end, setEnd, item.end ? null : entry.end)}
        <Hint role={wrong ? 'alert' : undefined}>
          {wrong ? 'Não entendi essa data. ' : ''}Escreva como 1796, 07/1796, 02/07/1796, 44 a.C. ou c. 1300, para uma data aproximada. A data fica só nesta timeline, e a página não muda. Vazio, vale a data
          da página.
        </Hint>
        <div className="time-buttons">
          <button type="button" className="danger" onClick={onRemove}>
            Remover da timeline
          </button>
          <button type="submit" disabled={wrong}>
            Salvar
          </button>
        </div>
      </form>
    </Dialog>
  )
}

/** Nada entra na timeline antes do fim, então cancelar a deixa como estava. */
function LoadingDialog({ name, done, total, onCancel }: { name: string; done: number; total: number; onCancel(): void }) {
  const percent = Math.floor((100 * done) / total)
  return (
    <dialog {...useModal(onCancel)} aria-label={`Trazendo ${name}`}>
      <div className="dialog time-loading">
        <div className="dialog-title">
          <h2>Trazendo {name}</h2>
          <strong>{percent}%</strong>
        </div>
        <ProgressBar label={`Trazendo ${name}`} percent={percent} />
        <div className="time-buttons">
          <Hint>
            {done.toLocaleString('pt-BR')} de {total.toLocaleString('pt-BR')} páginas
          </Hint>
          <button data-focus onClick={onCancel}>
            Cancelar
          </button>
        </div>
      </div>
    </dialog>
  )
}

interface Dropped {
  path: string
  pages: PageInfo[]
  dates: DateKeys
}
type Keys = Pick<TimelineItem, 'startKey' | 'endKey'>
const hasDate = ({ props }: PageInfo, { startKey, endKey }: Keys) => !!(startOf(props ?? [], startKey) ?? endOf(props ?? [], endKey))

/** A base tem mais de uma data: qual delas põe as páginas em ordem? */
function BaseDatesDialog({ dropped: { path, pages, dates }, onAdd, onClose }: { dropped: Dropped; onAdd(keys: Keys): void; onClose(): void }) {
  const { sure, maybe } = dates
  // A janela, ao abrir, põe o foco em Fechar.
  const first = useRef<HTMLSelectElement>(null)
  useEffect(() => first.current!.focus(), [])
  const [start, setStart] = useState([...sure, ...maybe].find((key) => !isEndName(key)) ?? [...sure, ...maybe][0])
  const [end, setEnd] = useState(sure.find((key) => isEndName(key) && key !== start) ?? '')
  const keys: Keys = { startKey: start, endKey: end || null }
  const inside = pages.filter((page) => hasDate(page, keys)).length
  const out = pages.length - inside
  const options = (skip?: string) => {
    const list = (keys: string[]) => keys.filter((key) => key !== skip).map((key) => <option key={key}>{key}</option>)
    return (
      <>
        {list(sure)}
        {maybe.length > 0 && <optgroup label="Números que podem ser anos">{list(maybe)}</optgroup>}
      </>
    )
  }
  return (
    <Dialog title={`Datas de ${titleOf(path)}`} onClose={onClose}>
      <form
        className="time-form"
        onSubmit={(event) => {
          event.preventDefault()
          if (inside) onAdd(keys)
        }}
      >
        <Hint>Esta base tem mais de uma data. Qual delas põe as páginas em ordem na timeline?</Hint>
        <label>
          Data na timeline
          <select
            ref={first}
            value={start}
            onChange={({ target }) => {
              setStart(target.value)
              if (target.value === end) setEnd('')
            }}
          >
            {options()}
          </select>
        </label>
        <label>
          Fim (se tiver)
          <select value={end} onChange={({ target }) => setEnd(target.value)}>
            <option value="">Nenhum</option>
            {options(start)}
          </select>
        </label>
        <Hint role="status">
          {inside === 1 ? 'Entra 1 página' : `Entram ${inside} páginas`}
          {out > 0 && (out === 1 ? '. 1 fica de fora, porque não tem essa data' : `. ${out} ficam de fora, porque não têm essa data`)}.
        </Hint>
        <div className="time-buttons">
          <span />
          <button type="submit" className="primary" disabled={!inside}>
            Adicionar
          </button>
        </div>
      </form>
    </Dialog>
  )
}

type MarkFields = Pick<TimelineMark, 'name' | 'color' | 'start' | 'end' | 'background'>
/** onAdd: a marcação é nova. Numa que já existe, cada mudança vale na hora. */
function MarkDialog({ mark, onAdd, onChange, onRemove, onClose }: { mark: Partial<TimelineMark>; onAdd?(fields: MarkFields): void; onChange(fields: MarkFields): void; onRemove(): void; onClose(): void }) {
  const [name, setName] = useState(mark.name ?? '')
  const [start, setStart] = useState(mark.start ?? '')
  const [end, setEnd] = useState(mark.end ?? '')
  const [color, setColor] = useState(mark.color ?? STICKIES[2].value)
  const [background, setBackground] = useState(mark.background !== false)
  const [from, to] = [parseMoment(start), parseMoment(end)]
  const unknown = (start.trim() && !from) || (end.trim() && !to)
  const backwards = !!from && !!to && !inOrder(from, to)
  const field = (label: string, value: string, set: (value: string) => void, placeholder: string) => (
    <label>
      {label}
      <input value={value} placeholder={placeholder} spellCheck={false} onChange={(event) => set(event.target.value)} />
    </label>
  )
  const good = !!name.trim() && !!from && !unknown && !backwards
  const fields: MarkFields = { name: name.trim(), color, start: start.trim(), end: end.trim() || undefined, background: background || !end.trim() ? undefined : false }
  const now = JSON.stringify(fields)
  const applied = useRef(now)
  useEffect(() => {
    // Uma data pela metade não vale: fica a última que deu certo.
    if (onAdd || !good || applied.current === now) return
    applied.current = now
    onChange(fields)
  }, [now, good])
  return (
    <Dialog title={onAdd ? 'Nova marcação' : 'Mudar a marcação'} onClose={onClose}>
      <form
        className={onAdd ? 'time-form' : 'time-form time-live'}
        onKeyDown={(event) => {
          const { target } = event
          if (event.key !== 'Enter' || !(target instanceof HTMLInputElement) || target.type === 'checkbox') return
          event.preventDefault()
          if (!onAdd) onClose()
          else if (good) onAdd(fields)
        }}
        onSubmit={(event) => {
          event.preventDefault()
          if (good) onAdd?.(fields)
        }}
      >
        {field('Nome', name, setName, 'Era espacial')}
        <div className="time-pair">
          {field('Início', start, setStart, '1957')}
          {field('Fim (se tiver)', end, setEnd, 'Sem fim')}
        </div>
        <Hint role={unknown || backwards ? 'alert' : undefined}>
          {backwards ? 'O fim vem antes do início.' : `${unknown ? 'Não entendi essa data. ' : ''}Escreva como 1796, 07/1796, 02/07/1796, 44 a.C. ou c. 1300. Sem fim, a marcação é só uma linha com o nome.`}
        </Hint>
        <div className="time-colors" role="radiogroup" aria-label="Cor">
          {STICKIES.map(({ value, label, css }) => (
            <button key={value} type="button" role="radio" aria-checked={value === color} title={label} aria-label={label} style={{ background: css }} onClick={() => setColor(value)} />
          ))}
        </div>
        {end.trim() && <CheckSetting label="Fundo colorido" hint="Sem ele, ficam só as linhas e as bandeiras com o nome." checked={background} onChange={setBackground} />}
        <div className="time-buttons">
          {onAdd ? (
            <>
              <span />
              <button type="submit" className="primary" disabled={!good}>
                Adicionar
              </button>
            </>
          ) : (
            <button type="button" className="danger" onClick={onRemove}>
              Excluir
            </button>
          )}
        </div>
      </form>
    </Dialog>
  )
}

export function TimelineOrError(props: TimelineProps) {
  const { file } = props
  const wrong = useMemo(() => {
    try {
      parseTimeline(file.text)
      return false
    } catch {
      return true
    }
  }, [file])
  return wrong ? <Empty>Esta timeline tem um erro no arquivo e não pôde ser aberta. O arquivo não foi alterado.</Empty> : <Timeline {...props} />
}

function Timeline({ file, files, recent, openFile, readNote, resolve, showMenu, onError, preview, suggest, attach }: TimelineProps) {
  const [memory] = useState<Memory>(() => {
    const before = file.memory.view as Memory | undefined
    const doc = TimelineDoc.of(file, before?.doc)
    const now = { doc, pages: before?.pages ?? new Map(), front: before?.front }
    file.memory.view = now
    return now
  })
  const { doc } = memory
  const [data, setData] = useState(doc.data)
  useEffect(() => {
    doc.onChange = () => setData(doc.data)
    return () => {
      doc.onChange = () => {}
      void file.flush()
    }
  }, [doc, file])

  const pathOf = (item: TimelineItem) => (typeof item.file === 'string' ? item.file : '')
  const paths = useMemo(() => [...new Set(data.nodes.map(pathOf))].filter(isNote), [data])
  const { pages, put, ready } = usePages(paths, memory.pages, readNote)
  memory.pages = pages

  const { dated, undated } = useMemo(() => {
    const all = data.nodes.flatMap((item): Entry[] => {
      const path = pathOf(item)
      if (!isNote(path)) return []
      const page = pages.get(path) ?? null
      const items = page?.items ?? []
      return [{ id: item.id, path, page, start: parseMoment(item.date) ?? startOf(items, item.startKey ?? data.startKey), end: parseMoment(item.end) ?? endOf(items, item.endKey === undefined ? data.endKey : item.endKey) }]
    })
    return {
      dated: all.filter((entry) => entry.start || entry.end).sort((a, b) => placeOf(a) - placeOf(b) || Number(!!a.start) - Number(!!b.start) || a.path.localeCompare(b.path, 'pt-BR')),
      undated: all.filter((entry) => !entry.start && !entry.end)
    }
  }, [data, pages])

  // A posição é contada em páginas. A tela segue o destino aos poucos.
  const last = Math.max(0, dated.length - 1)
  const [position, setPosition] = useState(0)
  const at = useRef({ position: 0, target: 0, last, frame: 0 })
  at.current.last = last
  const goTo = useCallback((target: number, jump = false) => {
    const now = at.current
    now.target = Math.max(0, Math.min(now.last, target))
    if (jump || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      cancelAnimationFrame(now.frame)
      now.frame = 0
      setPosition((now.position = now.target))
      return
    }
    if (now.frame) return
    let before = performance.now()
    const step = (time: number) => {
      const gap = now.target - now.position
      const passed = Math.min(50, Math.max(0, time - before))
      before = time
      const done = Math.abs(gap) < 0.002
      now.position = done ? now.target : now.position + gap * (1 - Math.exp(-passed / 90))
      now.frame = done ? 0 : requestAnimationFrame(step)
      setPosition(now.position)
    }
    now.frame = requestAnimationFrame(step)
  }, [])
  useEffect(() => () => cancelAnimationFrame(at.current.frame), [])

  // Quando a lista muda, a mesma página continua na frente. Uma recém-adicionada vem para a frente.
  const wanted = useRef<string | null>(null)
  const order = dated.map((entry) => entry.id).join()
  /** A lista para a qual a posição de agora vale. */
  const placed = useRef<string | null>(null)
  useLayoutEffect(() => {
    if (!ready) return
    placed.current = order
    const find = (id?: string | null) => dated.findIndex((entry) => entry.id === id)
    const kept = find(memory.front?.id)
    goTo(kept < 0 ? at.current.position : kept + memory.front!.offset, true)
    const added = find(wanted.current)
    if (added >= 0) {
      wanted.current = null
      goTo(added)
    }
  }, [order, ready])
  const front = dated[Math.round(position)] as Entry | undefined
  if (ready && front && placed.current === order) memory.front = { id: front.id, offset: position - Math.round(position) }

  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  useLayoutEffect(() => {
    const measure = () => setSize({ width: box.current!.clientWidth, height: box.current!.clientHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(box.current!)
    return () => observer.disconnect()
  }, [])
  const { width } = size
  // A faixa de baixo mostra tudo. Com muitas páginas, ela anda junto.
  const gap = Math.max(STRIP_GAP, width / Math.max(1, dated.length))
  const placedMarks = useMemo(() => placeMarks(marksOf(data), dated.map((entry) => (entry.start ?? entry.end)!), POINT_NAME / gap), [data, dated, gap])
  const markRows = Math.min(MARK_ROWS, Math.max(0, ...placedMarks.map(({ row }) => row + 1)))
  /** Vale para todas as timelines deste aparelho. */
  const [showStrip, setShowStrip] = useSetting<boolean>('faixa-timeline', true)
  const strip = showStrip ? STRIP + (markRows && markRows * MARK_ROW + 4) : 0
  const height = Math.max(0, size.height - strip)

  const [selected, setSelected] = useState<string | null>(null)
  const [dating, setDating] = useState<string | null>(null)
  const [settings, setSettings] = useState(false)
  /** A marcação aberta. Sem id, é uma nova. */
  const [marking, setMarking] = useState<Partial<TimelineMark> | null>(null)
  const [picking, setPicking] = useState<{ label: string; files: FileEntry[]; run(path: string): void } | null>(null)

  const remove = (id: string) => {
    setSelected(null)
    setDating(null)
    doc.apply({ ...doc.data, nodes: doc.data.nodes.filter((item) => item.id !== id) })
  }
  const setMarks = (change: (marks: TimelineMark[]) => TimelineMark[], same = false) => {
    const marks = change(marksOf(doc.data))
    doc.apply({ ...doc.data, marks: marks.length ? marks : undefined }, same)
  }
  const changeMark = (id: string, fields: Partial<TimelineMark>, same = false) => setMarks((marks) => marks.map((mark) => (mark.id === id ? { ...mark, ...fields } : mark)), same)
  /** Já houve uma mudança na janela aberta. Tudo o que se muda nela é um passo só ao desfazer. */
  const markTouched = useRef(false)
  const openMark = (mark: Partial<TimelineMark>) => {
    markTouched.current = false
    setMarking(mark)
  }
  const removeMark = (id: string) => setMarks((marks) => marks.filter((mark) => mark.id !== id))
  const newMark = () => openMark({ start: front?.start ? textOf(front.start) : '' })
  const markMenu = (event: React.MouseEvent, mark: TimelineMark) => {
    event.preventDefault()
    const at = placedMarks.find((placed) => placed.mark.id === mark.id)
    showMenu({
      x: event.clientX,
      y: event.clientY,
      items: [
        { label: 'Mudar a marcação', run: () => openMark(mark) },
        ...(at
          ? [
              { label: mark.end ? 'Ir para o início' : 'Ir para a marcação', run: () => goTo(Math.round(at.start)) },
              ...(mark.end ? [{ label: 'Ir para o fim', run: () => goTo(Math.round(at.end)) }] : [])
            ]
          : []),
        { label: 'Cor', colors: STICKIES, required: true, current: mark.color, choose: (color) => color && changeMark(mark.id, { color }) },
        ...(mark.end ? [{ label: 'Fundo colorido', checked: mark.background !== false, run: () => changeMark(mark.id, { background: mark.background === false ? undefined : false }) }] : []),
        'line',
        { label: 'Excluir a marcação', danger: true, run: () => removeMark(mark.id) }
      ]
    })
  }
  const known = () => new Map(doc.data.nodes.map((item) => [pathOf(item).toLowerCase(), item.id]))
  const add = (list: string[]) => {
    const nodes = list.map((path) => ({ id: newId(), type: 'file', file: path }))
    if (nodes.length) doc.apply({ ...doc.data, nodes: [...doc.data.nodes, ...nodes] })
    return nodes
  }
  const dateOf = (page: Page) => startOf(page?.items ?? [], doc.data.startKey) ?? endOf(page?.items ?? [], doc.data.endKey)
  const [loading, setLoading] = useState<{ name: string; done: number; total: number } | null>(null)
  const job = useRef<{ stopped: boolean } | null>(null)
  const cancel = () => {
    if (job.current) job.current.stopped = true
    job.current = null
    setLoading(null)
  }
  useEffect(() => () => void (job.current && (job.current.stopped = true)), [])
  /** Lê as páginas antes de elas entrarem na timeline. null: a pessoa cancelou. */
  const bring = async (name: string, paths: string[]): Promise<Map<string, Page> | null> => {
    if (job.current) return null
    const mine = (job.current = { stopped: false })
    const read = new Map<string, Page>()
    const total = paths.length
    const began = performance.now()
    let shown = 0
    const show = () => {
      const now = performance.now()
      if (mine.stopped || now - began < PATIENCE || now - shown < 50) return
      shown = now
      setLoading({ name, done: read.size, total })
    }
    // Um arquivo parado, à espera da nuvem, também precisa mostrar a janela.
    const late = setTimeout(show, PATIENCE + 10)
    const changed = new Set<string>()
    const stop = platform.onVaultEvent((event) => event.type === 'changed' && event.paths.forEach((path) => changed.add(path)))
    const take = async (left: string[]) => {
      for (let path = left.pop(); path !== undefined && !mine.stopped; path = left.pop()) {
        read.set(path, await readPage(path, readNote))
        show()
      }
    }
    const all = (list: string[]) => Promise.all(Array.from({ length: AT_ONCE }, () => take(list)))
    try {
      await all([...paths].reverse())
      // As que mudaram enquanto as outras eram lidas.
      await all(paths.filter((path) => changed.has(path)))
      return mine.stopped ? null : read
    } finally {
      clearTimeout(late)
      stop()
      if (job.current === mine) cancel()
    }
  }
  /** Uma página sem data pede a data logo, porque sem ela não há onde ficar. */
  const addPage = async (path: string) => {
    try {
      const old = known().get(path.toLowerCase())
      if (old) {
        const index = dated.findIndex((entry) => entry.id === old)
        setSelected(old)
        return index < 0 ? setDating(old) : goTo(index)
      }
      const start = dateOf(await readPage(path, readNote))
      const [{ id }] = add([path])
      wanted.current = id
      setSelected(id)
      if (!start) setDating(id)
    } catch (error) {
      onError(error)
    }
  }
  const addFolder = async (folder: string) => {
    const have = known()
    const list = files.map(({ path }) => path).filter((path) => isNote(path) && path.startsWith(`${folder}/`) && !have.has(path.toLowerCase()))
    const read = await bring(titleOf(folder), list)
    if (!read) return
    const inside = list.filter((path) => dateOf(read.get(path)!))
    put(new Map(inside.map((path) => [path, read.get(path)!])))
    add(inside)
    const out = list.length - inside.length
    if (!list.length) onError(new Error(`Não há páginas novas em ${folder}.`))
    else if (out) onError(new Error(out === 1 ? '1 página ficou de fora, porque não tem data.' : `${out} páginas ficaram de fora, porque não têm data.`))
  }
  /** A base à espera da escolha da data. */
  const [dropped, setDropped] = useState<Dropped | null>(null)
  /** Entram as páginas com data. As que já estavam ficam, e passam a usar a data escolhida. */
  const addPages = async ({ path, pages: found }: Dropped, keys: Keys) => {
    const list = found.filter((page) => hasDate(page, keys))
    const read = await bring(titleOf(path), list.map((page) => page.path).filter((path) => !pages.has(path)))
    if (!read) return false
    const now = doc.data
    const same = (a: Moment | null, b: Moment | null) => (a && textOf(a)) === (b && textOf(b))
    // Se a timeline já acharia as mesmas datas sozinha, não há o que guardar em cada página.
    const usual = list.every(({ props }) => same(startOf(props ?? [], keys.startKey), startOf(props ?? [], now.startKey)) && same(endOf(props ?? [], keys.endKey), endOf(props ?? [], now.endKey)))
    const own: Keys = usual ? { startKey: undefined, endKey: undefined } : keys
    const have = known()
    const coming = new Set(list.map((page) => page.path.toLowerCase()))
    const fresh = list.filter((page) => !have.has(page.path.toLowerCase())).map((page) => ({ id: newId(), type: 'file', file: page.path, ...own }))
    const changed = now.nodes.some((node) => coming.has(pathOf(node).toLowerCase()) && (node.startKey !== own.startKey || node.endKey !== own.endKey))
    if (!fresh.length && !changed) {
      onError(new Error(`As páginas de ${titleOf(path)} já estão nesta timeline.`))
      return true
    }
    put(read)
    doc.apply({ ...now, nodes: [...now.nodes.map((node) => (coming.has(pathOf(node).toLowerCase()) ? { ...node, ...own } : node)), ...fresh] })
    return true
  }
  const addBase = async (path: string) => {
    try {
      const { pages, dates } = await pagesOfBase(path, await readNote(path), resolve)
      const all = [...dates.sure, ...dates.maybe]
      if (!pages.length) throw new Error(`A base ${titleOf(path)} não tem páginas.`)
      if (!all.length) throw new Error(`As páginas de ${titleOf(path)} não têm nenhuma propriedade de data.`)
      const base = { path, pages, dates }
      if (all.length > 1) return setDropped(base)
      const [key] = all
      const keys: Keys = isEndName(key) ? { endKey: key } : { startKey: key }
      if (!(await addPages(base, keys))) return
      const out = pages.filter((page) => !hasDate(page, keys)).length
      if (out) onError(new Error(out === 1 ? '1 página ficou de fora, porque não tem data.' : `${out} páginas ficaram de fora, porque não têm data.`))
    } catch (error) {
      onError(error)
    }
  }
  const pickBase = () => setPicking({ label: 'Escolha uma base: entram as páginas que têm data', files: files.filter(({ path }) => isBase(path)), run: (path) => void addBase(path) })
  const newPage = async () => {
    try {
      await addPage(await platform.createFile(joinPath(folderOf(file.path), 'Sem título.md')))
    } catch (error) {
      onError(error)
    }
  }
  const pickPage = () => setPicking({ label: 'Escolha uma página do cofre', files: files.filter(({ path }) => isNote(path)), run: (path) => void addPage(path) })
  const pickFolder = () => {
    const folders = new Set<string>()
    for (const { path } of files) if (isNote(path)) for (let folder = folderOf(path); folder; folder = folderOf(folder)) folders.add(folder)
    setPicking({ label: 'Escolha uma pasta: entram as páginas que têm data', files: [...folders].sort().map((path) => ({ path, size: 0, mtime: 0 })), run: (path) => void addFolder(path) })
  }
  const open = (id: string) => {
    const entry = dated.find((entry) => entry.id === id)
    if (entry?.page) openFile(entry.path, true)
  }
  const choose = (id: string) => {
    setSelected(id)
    goTo(dated.findIndex((entry) => entry.id === id))
  }
  const cardMenu = (event: React.MouseEvent, entry: Entry) => {
    event.preventDefault()
    setSelected(entry.id)
    showMenu({
      x: event.clientX,
      y: event.clientY,
      items: [
        ...(entry.page
          ? [
              { label: 'Abrir', run: () => openFile(entry.path) },
              { label: 'Abrir em outra aba', run: () => openFile(entry.path, true) }
            ]
          : []),
        { label: 'Mudar a data', run: () => setDating(entry.id) },
        'line',
        { label: 'Remover da timeline', danger: true, run: () => remove(entry.id) }
      ]
    })
  }
  /** O menu abaixo de um botão. */

  const onKey = (event: KeyboardEvent) => {
    const { key, ctrlKey, shiftKey, altKey, metaKey } = event
    if (altKey || metaKey) return
    const { target } = at.current
    const steps: Record<string, number> = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 4, PageDown: -4 }
    if (ctrlKey && key.toLowerCase() === 'z') shiftKey ? doc.redo() : doc.undo()
    else if (ctrlKey && key.toLowerCase() === 'y') doc.redo()
    else if (ctrlKey) return
    else if (key in steps) goTo(Math.round(target) + steps[key])
    else if (key === 'Home') goTo(0)
    else if (key === 'End') goTo(last)
    else if (key === 'Escape') setSelected(null)
    else if (key === 'Enter' && selected) open(selected)
    else if (key === 'Delete' && selected) remove(selected)
    else return
    event.preventDefault()
  }
  const listener = useRef(onKey)
  listener.current = onKey
  useEffect(() => {
    const listen = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement
      if (document.querySelector('dialog[open], .menu')) return
      if (event.key === 'Enter' && target.closest('button')) return
      if (target === document.body || box.current!.contains(target)) listener.current(event)
    }
    window.addEventListener('keydown', listen)
    return () => window.removeEventListener('keydown', listen)
  }, [])

  const long = gap * dated.length - width
  const natural = Math.max(0, Math.min(long, (position + 2) * gap - width / 2))
  /** Enquanto se arrasta, a faixa fica parada. */
  const [held, setHeld] = useState<number | null>(null)
  const shift = held ?? natural
  const seek = (event: React.PointerEvent, from: number) => goTo((event.clientX - box.current!.getBoundingClientRect().left + from) / gap - 0.5)
  /** Só o que está à vista, para o tamanho da lista não pesar em cada quadro. */
  const part = (from: number, to: number) => {
    const start = Math.max(0, from)
    return dated.slice(start, Math.max(start, to)).map((entry, i) => ({ entry, index: start + i, distance: start + i - position }))
  }
  const inStrip = part(Math.floor(shift / gap) - 1, Math.ceil((shift + width) / gap) + 1)
  const every = Math.ceil(90 / gap)

  const road = useMemo(() => roadAt(position, width, height), [position, width, height])
  const onRoad = useMemo(() => marksOnRoad(placedMarks, position, width, height), [placedMarks, position, width, height])
  const near = part(Math.ceil(position + NEAR), Math.floor(position + FAR) + 1)
  const cardScale = Math.max(0.3, Math.min(height / 1150, width * 0.0005))
  const yearSize = Math.min(height * 0.116, width * 0.042)
  const tools = useMemo(() => ({ preview, suggest, attach }), [preview, suggest, attach])
  const entryOf = (id: string) => [...dated, ...undated].find((entry) => entry.id === id)
  const datingEntry = dating && ready ? entryOf(dating) : undefined
  const keys = useMemo(
    () => [...new Set([...pages.values()].flatMap((page) => page?.items.map((item) => item.key) ?? []))].sort((a, b) => a.localeCompare(b, 'pt-BR')),
    [pages]
  )
  const lastClick = useRef<string | null>(null)
  const keyPicker = (id: string, name: 'startKey' | 'endKey') => (
    <select id={id} value={data[name] ?? ''} onChange={(event) => doc.apply({ ...doc.data, [name]: event.target.value || undefined, nodes: doc.data.nodes.map((node) => (node[name] === undefined ? node : { ...node, [name]: undefined })) })}>
      <option value="">Automática</option>
      {[...new Set([...(data[name] ? [data[name]] : []), ...keys])].map((key) => (
        <option key={key}>{key}</option>
      ))}
    </select>
  )

  return (
    <ToolsContext value={tools}>
      <div
        ref={box}
        className="board timeline"
        data-status-bar="false"
        tabIndex={-1}
        onWheel={(event) => goTo(at.current.target - event.deltaY / WHEEL)}
        onDragOver={(event) => {
          if (!event.dataTransfer.types.includes(DRAG)) return
          event.preventDefault()
          event.dataTransfer.dropEffect = 'copy'
        }}
        onDrop={(event) => {
          const path = event.dataTransfer.getData(DRAG)
          if (!path) return
          event.preventDefault()
          if (isNote(path)) void addPage(path)
          else if (isBase(path)) void addBase(path)
          else if (!files.some((item) => item.path === path)) void addFolder(path)
          else onError(new Error('Uma timeline aceita páginas, pastas e bases.'))
        }}
        onClick={(event) => {
          // No segundo clique o cartão já está andando, então vale o do primeiro.
          if (event.detail === 2 && lastClick.current) return open(lastClick.current)
          if (event.detail > 1) return
          const target = event.target as HTMLElement
          lastClick.current = target.closest<HTMLElement>('.time-card')?.dataset.id ?? null
          if (lastClick.current) choose(lastClick.current)
          else if (target.closest('.time-road')) setSelected(null)
        }}
      >
        <div className="time-road" style={{ height }}>
          <svg width={width} height={height} aria-hidden="true">
            <path className="time-floor" d={road.floor} />
            {onRoad.areas.filter(({ mark, floor }) => floor && mark.background !== false).map(({ mark, floor }) => (
              <g key={mark.id} style={{ '--mark': markColor(mark.color) } as React.CSSProperties}>
                <path className="time-area-floor" d={floor} />
              </g>
            ))}
            <path className="time-lines" d={road.rungs + road.lanes} />
            <path className="time-ticks" d={road.ticks} />
            <path className="time-edges" d={road.edges} />
            {onRoad.areas.map(({ mark, edge, lines }) => (
              <g key={mark.id} style={{ '--mark': markColor(mark.color) } as React.CSSProperties}>
                {edge && mark.background !== false && <path className="time-area-edge" d={edge} />}
                <path className="time-area-lines" d={lines} />
              </g>
            ))}
            {near.map(({ entry, distance }) => {
              const year = yearOf((entry.start ?? entry.end)!)
              const x = width * (0.5 + halfAt(distance) + 0.056 * scaleAt(distance))
              const size = yearSize * scaleAt(distance)
              return (
                <text
                  key={entry.id}
                  className="time-year"
                  x={x}
                  y={height * heightAt(distance)}
                  // Um ano comprido, como c. 4000 a.C., encolhe para caber ao lado da pista.
                  fontSize={Math.max(size * 0.4, Math.min(size, (width - x - 12) / (year.length * 0.5)))}
                  opacity={fadeAt(distance)}
                  dominantBaseline="middle"
                >
                  {year}
                </text>
              )
            })}
          </svg>
          {onRoad.flags.map(({ mark, end, x, y, distance }) => (
            <button
              key={mark.id + end}
              className="time-flag"
              data-end={end}
              title={markText(mark)}
              style={{ '--mark': markColor(mark.color), right: width - x, top: y - FLAG / 2, height: FLAG, maxWidth: Math.max(96, x - 10), opacity: fadeAt(distance) } as React.CSSProperties}
              onClick={(event) => {
                event.stopPropagation()
                openMark(mark)
              }}
              onContextMenu={(event) => markMenu(event, mark)}
            >
              <span>{end ? `Fim de ${mark.name}` : mark.name}</span>
            </button>
          ))}
          {near.map(({ entry, index, distance }) => {
            const [scale, fade] = [scaleAt(distance), fadeAt(distance)]
            return (
              <div
                key={entry.id}
                data-id={entry.id}
                className={`time-card ${selected === entry.id ? 'selected' : ''} ${distance < 2.5 ? 'mirrored' : ''}`}
                title="Dois cliques abrem a página em outra aba"
                style={{
                  transform: `translate(${width * (0.5 + laneOf(index) * halfAt(distance))}px, ${height * heightAt(distance)}px) scale(${scale * cardScale})`,
                  opacity: fade,
                  zIndex: 1000 - Math.round(distance * 100),
                  pointerEvents: fade < 0.3 ? 'none' : undefined
                }}
                onContextMenu={(event) => cardMenu(event, entry)}
              >
                <div className="time-face">
                  <PageCard entry={entry} />
                </div>
              </div>
            )
          })}
        </div>
        {front && (
          <div className="time-now">
            <strong>{markOf(front)}</strong>
            <span>
              {Math.round(position) + 1} de {dated.length}
            </span>
          </div>
        )}
        {ready && !dated.length && (
          <p className="time-empty">{undated.length ? 'As páginas daqui ainda não têm data.' : data.marks?.length ? 'As marcações aparecem quando houver páginas com data.' : 'Adicione páginas que tenham uma data, ou arraste da árvore uma página, uma pasta ou uma base.'}</p>
        )}
        <Bar label="Timeline" className="time-bar">
          <MenuButton
            className="labeled"
            showMenu={showMenu}
            items={[
              { label: 'Página do cofre', run: pickPage },
              { label: 'Páginas de uma pasta', run: pickFolder },
              { label: 'Páginas de uma base', run: pickBase },
              { label: 'Página nova', run: () => void newPage() },
              'line',
              { label: 'Marcação', run: newMark }
            ]}
          >
            <NewNoteIcon /> Adicionar <ChevronIcon />
          </MenuButton>
          <IconButton label="Linha de baixo" aria-pressed={showStrip} onClick={() => setShowStrip(!showStrip)}>
            <BottomPanelIcon />
          </IconButton>
          {ready && undated.length > 0 && (
            <MenuButton className="labeled" showMenu={showMenu} items={() => undated.map((entry) => ({ label: titleOf(entry.path), run: () => setDating(entry.id) }))}>
              <CalendarOffIcon /> {undated.length} sem data
            </MenuButton>
          )}
          <HistoryButtons doc={doc} />
          <IconButton label="Configurações da timeline" onClick={() => setSettings(true)}>
            <SettingsIcon />
          </IconButton>
        </Bar>
        {showStrip && (
          <div
            className="time-strip"
            style={{ height: strip }}
            role="slider"
            aria-label="Posição na timeline"
            aria-valuemin={1}
            aria-valuemax={Math.max(1, dated.length)}
            aria-valuenow={Math.round(position) + 1}
            aria-valuetext={front && `${markOf(front)}, ${titleOf(front.path)}`}
            onPointerDown={(event) => {
              if (event.button !== 0 || !dated.length) return
              event.currentTarget.setPointerCapture(event.pointerId)
              setHeld(natural)
              seek(event, natural)
            }}
            onPointerMove={(event) => held !== null && seek(event, held)}
            onPointerUp={() => setHeld(null)}
            onPointerCancel={() => setHeld(null)}
          >
            {front && <div className="time-window" style={{ left: position * gap - shift, width: gap * Math.min(FAR, dated.length - position) }} />}
            {placedMarks.map(({ mark, start, end, row, point, before }) => {
              const left = (start + 0.5) * gap - shift
              const right = (end + 0.5) * gap - shift
              const top = STRIP + Math.min(row, MARK_ROWS - 1) * MARK_ROW
              const events = { title: markText(mark), onContextMenu: (event: React.MouseEvent) => markMenu(event, mark), onDoubleClick: () => openMark(mark) }
              if (point) {
                if (left < -POINT_NAME || left > width + POINT_NAME) return null
                return (
                  <div
                    key={mark.id}
                    className="time-point"
                    data-before={before}
                    style={{ '--mark': markColor(mark.color), top, maxWidth: POINT_NAME, left: before ? undefined : left, right: before ? width - left : undefined } as React.CSSProperties}
                    {...events}
                  >
                    <span>{mark.name}</span>
                  </div>
                )
              }
              if (right < 0 || left > width) return null
              // O nome continua à vista quando o começo já saiu da tela.
              const from = Math.max(left, -4)
              return (
                <div
                  key={mark.id}
                  className="time-span"
                  style={{ '--mark': markColor(mark.color), left: from, width: Math.max(4, right - from), top } as React.CSSProperties}
                  {...events}
                >
                  {mark.name}
                </div>
              )
            })}
            {inStrip.map(({ entry, index }) => (
              <div key={entry.id} className="time-mark" style={{ left: (index + 0.5) * gap - shift }} data-front={entry === front}>
                {index % every === 0 && <small>{markOf(entry)}</small>}
                <i style={{ top: 28 + laneOf(index) * 10 }} title={`${titleOf(entry.path)}, ${rangeOf(entry)}`} />
              </div>
            ))}
          </div>
        )}
      </div>
      <Presence>
        {picking && <FilePicker label={picking.label} files={picking.files} recent={recent} onPick={picking.run} onClose={() => setPicking(null)} />}
      </Presence>
      <Presence>
        {marking && (
          <MarkDialog
            key={marking.id ?? 'nova'}
            mark={marking}
            onAdd={
              marking.id
                ? undefined
                : (fields) => {
                    setMarking(null)
                    setMarks((marks) => [...marks, { id: newId(), ...fields }])
                  }
            }
            onChange={(fields) => {
              changeMark(marking.id!, fields, markTouched.current)
              markTouched.current = true
            }}
            onRemove={() => {
              setMarking(null)
              removeMark(marking.id!)
            }}
            onClose={() => setMarking(null)}
          />
        )}
      </Presence>
      <Presence>{loading && <LoadingDialog {...loading} onCancel={cancel} />}</Presence>
      <Presence>
        {dropped && (
          <BaseDatesDialog
            dropped={dropped}
            onAdd={(keys) => {
              setDropped(null)
              void addPages(dropped, keys).catch(onError)
            }}
            onClose={() => setDropped(null)}
          />
        )}
      </Presence>
      <Presence>
        {datingEntry && (
          <DateDialog
            key={datingEntry.id}
            entry={datingEntry}
            item={data.nodes.find((item) => item.id === datingEntry.id)!}
            onSave={(date, end) => {
              wanted.current = datingEntry.id
              setSelected(datingEntry.id)
              setDating(null)
              doc.change(datingEntry.id, { date, end })
            }}
            onRemove={() => remove(datingEntry.id)}
            onClose={() => setDating(null)}
          />
        )}
      </Presence>
      <Presence>
        {settings && (
          <Dialog title="Configurações da timeline" onClose={() => setSettings(false)}>
            <div className="settings">
              <Setting label="Propriedade do início" hint="Automática procura nomes como data, início, nascimento e ano.">
                {(id) => keyPicker(id, 'startKey')}
              </Setting>
              <Setting label="Propriedade do fim" hint="Automática procura nomes como fim e morte.">
                {(id) => keyPicker(id, 'endKey')}
              </Setting>
              <Hint>
                Vale só para esta timeline.
                {data.nodes.some((node) => node.startKey !== undefined || node.endKey !== undefined) && ' Há páginas que vieram de uma base com outra data. Uma escolha aqui passa a valer também para elas.'}
              </Hint>
            </div>
          </Dialog>
        )}
      </Presence>
    </ToolsContext>
  )
}
