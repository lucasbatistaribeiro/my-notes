/** Páginas do cofre em ordem de data, numa pista em perspectiva. A roda do mouse anda no tempo. */
import { size as sizeOf, space } from '../ui/tokens'
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { pagesNow } from '../ui/pages-store'
import { usePagesAt } from '../ui/use-pages'
import { Bar } from '../ui/Bar'
import { Dialog } from '../ui/Dialog'
import { DRAG } from '../ui/drag'
import { HistoryButtons } from '../ui/HistoryButtons'
import { IconButton } from '../ui/IconButton'
import { BottomPanelIcon, CalendarOffIcon, ChevronIcon, NewNoteIcon, SettingsIcon } from '../ui/icons'
import type { MenuState } from '../ui/Menu'
import { MenuButton } from '../ui/MenuButton'
import { Empty, Hint } from '../ui/messages'
import { type EditorTools, Note, ToolsContext } from '../editor/NoteCard'
import { FilePicker } from '../ui/Picker'
import { Presence } from '../ui/Presence'
import { CheckSetting, Setting } from '../ui/Setting'
import { useSetting } from '../ui/settings'
import { newId } from '../canvas/operations'
import { type FileEntry, type PageInfo, platform } from '../platform'
import { type DateKeys, pagesOfBase } from '../base/base-pages'
import { STICKIES } from '../vault/colors'
import { folderOf, isBase, isNote, joinPath, titleOf } from '../vault/names'
import type { OpenFile } from '../ui/open-file'
import { isButtonClick, useScreenKeys } from '../ui/use-screen-keys'
import { endOf, isEndName, type Moment, orderOf, parseMoment, startOf, textOf, yearOf } from './dates'
import { basesIn, hiddenIn, propsOf, PropsChoice } from './card-props'
import { type LazyTexts, lazyTexts } from './lazy-texts'
import { inOrder, marksOf, marksOnRoad, placeMarks } from './marks'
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

interface Entry {
  id: string
  path: string
  /** A página, como está no índice. null: o arquivo não existe mais. undefined: o índice ainda não respondeu. */
  page: PageInfo | null | undefined
  start: Moment | null
  end: Moment | null
  /** A base que a trouxe, ou null. */
  base: string | null
}
interface Memory {
  doc: TimelineDoc
  /** O texto dos cartões já lidos, para aparecerem na hora ao voltar a esta aba. */
  texts: LazyTexts
  /** A página da frente e quanto falta para a seguinte. */
  front?: { id: string; offset: number }
}

const STRIP_GAP = 34
const markText = ({ name, start, end }: TimelineMark) => `${name}, ${start}${end ? ` – ${end}` : ''}`
const markColor = (color: string) => STICKIES.find(({ value }) => value === color)?.css ?? STICKIES[2].css
/** Quanto rolar para andar uma página. */
const WHEEL = 240

/** O texto é lido para os cartões da pista e para alguns além deles, que assim já estão prontos ao chegar. */
const BEHIND = 3
const AHEAD = 10

const rangeOf = ({ start, end }: Entry) => (start ? textOf(start) + (end ? ` – ${textOf(end)}` : '') : end ? `até ${textOf(end)}` : '')
/** Só com o fim, a página fica no lugar dele: "até c. 4000 a.C.". */
const placeOf = ({ start, end }: Entry) => orderOf((start ?? end)!)
const markOf = ({ start, end }: Entry) => (start ? yearOf(start) : `até ${yearOf(end!)}`)

/** O mesmo cartão de página do canvas, com a data em cima. text: undefined enquanto não foi lido, e o cartão mostra só o nome. null: o arquivo não pôde ser lido. */
const PageCard = memo(function PageCard({ entry, text, without }: { entry: Entry; text: string | null | undefined; without: string[] }) {
  return (
    <div className="card">
      <div className="time-date">{rangeOf(entry)}</div>
      {entry.page && text !== null ? (
        <Note path={entry.path} text={text ?? ''} without={without} />
      ) : (
        entry.page !== undefined && (
          <div className="card-missing">
            <p>Arquivo não encontrado</p>
            <small>{entry.path}</small>
          </div>
        )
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

interface Dropped {
  path: string
  pages: PageInfo[]
  dates: DateKeys
}
type Keys = Pick<TimelineItem, 'startKey' | 'endKey'>
const onlyDate = (key: string): Keys => (isEndName(key) ? { endKey: key } : { startKey: key })
const hasDate = ({ props }: PageInfo, { startKey, endKey }: Keys) => !!(startOf(props ?? [], startKey) ?? endOf(props ?? [], endKey))

/** O que a pessoa escolhe antes de as páginas de uma base entrarem: a data, se há mais de uma, e o que os cartões mostram. */
function BaseDialog({ dropped: { path, pages, dates }, hidden: before, onAdd, onClose }: { dropped: Dropped; hidden: string[]; onAdd(keys: Keys, hidden: string[]): void; onClose(): void }) {
  const { sure, maybe } = dates
  // A janela, ao abrir, põe o foco em Fechar.
  const first = useRef<HTMLSelectElement>(null)
  useEffect(() => first.current?.focus(), [])
  const [hidden, setHidden] = useState(before)
  const props = useMemo(() => propsOf(pages), [pages])
  const [start, setStart] = useState([...sure, ...maybe].find((key) => !isEndName(key)) ?? [...sure, ...maybe][0])
  const [end, setEnd] = useState(sure.find((key) => isEndName(key) && key !== start) ?? '')
  const many = sure.length + maybe.length > 1
  const keys: Keys = many ? { startKey: start, endKey: end || null } : onlyDate(start)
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
    <Dialog title={`Adicionar ${titleOf(path)}`} onClose={onClose}>
      <form
        className="time-form"
        onSubmit={(event) => {
          event.preventDefault()
          if (inside) onAdd(keys, hidden)
        }}
      >
        {many && (
          <>
            <Hint>Esta base tem mais de uma data. Qual delas põe as páginas em ordem na timeline?</Hint>
            <div className="time-pair">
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
            </div>
          </>
        )}
        <PropsChoice props={props} hidden={hidden} onChange={setHidden} />
        <Hint>A escolha vale só para os cartões desta base. Para mudar depois, abra as configurações da timeline.</Hint>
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
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- now já resume os campos, e as funções mudam a cada desenho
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
    const now = { doc, texts: before?.texts ?? lazyTexts(readNote), front: before?.front }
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

  const bases = useMemo(() => basesIn(data.bases), [data.bases])
  /** O que os cartões de cada base não mostram. null: as páginas que não vieram de uma base. */
  const hiddenBy = useMemo(() => new Map<string | null, string[]>([[null, hiddenIn(data.hiddenProps)], ...bases.map(({ id, hiddenProps }): [string, string[]] => [id, hiddenIn(hiddenProps)])]), [data.hiddenProps, bases])
  const pathOf = (item: TimelineItem) => (typeof item.file === 'string' ? item.file : '')
  /** O caminho de cada arquivo como está no cofre. No Windows, maiúsculas e minúsculas não distinguem um arquivo, mas o índice guarda o caminho como ele é. */
  const real = useMemo(() => new Map(files.map(({ path }) => [path.toLowerCase(), path])), [files])
  const realOf = useCallback(
    (path: string) => {
      // Escrito à mão, ele pode ter a outra barra ou começar com ./
      const plain = path.replaceAll('\\', '/').replace(/^\.\//, '')
      return real.get(plain.toLowerCase()) ?? plain
    },
    [real]
  )
  const paths = useMemo(() => [...new Set(data.nodes.map(pathOf).filter(isNote).map(realOf))], [data.nodes, realOf])
  // As datas vêm do índice: o texto de uma página só é lido quando o cartão dela está perto da frente.
  const pages = usePagesAt(paths, onError)
  const ready = useMemo(() => paths.every((path) => pages.has(path)), [paths, pages])

  const { dated, undated } = useMemo(() => {
    const all = data.nodes.flatMap((item): Entry[] => {
      const path = pathOf(item)
      if (!isNote(path)) return []
      const page = pages.get(realOf(path))
      const items = page?.props ?? []
      const base = typeof item.base === 'string' && hiddenBy.has(item.base) ? item.base : null
      return [{ id: item.id, path, page, base, start: parseMoment(item.date) ?? startOf(items, item.startKey ?? data.startKey), end: parseMoment(item.end) ?? endOf(items, item.endKey === undefined ? data.endKey : item.endKey) }]
    })
    return {
      dated: all.filter((entry) => entry.start || entry.end).sort((a, b) => placeOf(a) - placeOf(b) || Number(!!a.start) - Number(!!b.start) || a.path.localeCompare(b.path, 'pt-BR')),
      undated: all.filter((entry) => !entry.start && !entry.end)
    }
  }, [data, pages, realOf, hiddenBy])

  // A posição é contada em páginas. A tela segue o destino aos poucos.
  const last = Math.max(0, dated.length - 1)
  const [position, setPosition] = useState(0)
  const at = useRef({ position: 0, target: 0, last, frame: 0 })
  at.current.last = last
  /** A página da frente saiu da lista, mas continua na timeline: mudou de nome ou ficou sem data por um instante. Se ela voltar antes de alguém andar, volta para a frente. */
  const missing = useRef(false)
  const goTo = useCallback((target: number, jump = false) => {
    missing.current = false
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
  const order = useMemo(() => dated.map((entry) => entry.id).join(), [dated])
  /** A lista para a qual a posição de agora vale. */
  const placed = useRef<string | null>(null)
  useLayoutEffect(() => {
    if (!ready) return
    placed.current = order
    const find = (id?: string | null) => dated.findIndex((entry) => entry.id === id)
    const kept = find(memory.front?.id)
    goTo(kept < 0 ? at.current.position : kept + memory.front!.offset, true)
    missing.current = kept < 0 && data.nodes.some((item) => item.id === memory.front?.id)
    const added = find(wanted.current)
    if (added >= 0) {
      wanted.current = null
      goTo(added)
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- só quando a lista muda: order já resume dated, e a página da frente é lida na hora
  }, [order, ready])
  const front = dated[Math.round(position)] as Entry | undefined
  if (ready && front && placed.current === order && !missing.current) memory.front = { id: front.id, offset: position - Math.round(position) }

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
  const placedMarks = useMemo(() => placeMarks(marksOf(data), dated.map((entry) => (entry.start ?? entry.end)!)), [data, dated])
  /** Vale para todas as timelines deste aparelho. */
  const [showStrip, setShowStrip] = useSetting<boolean>('faixa-timeline', true)
  const strip = showStrip ? sizeOf('column-min') : 0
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
  const hiding = (hidden: string[]) => ({ hiddenProps: hidden.length ? hidden : undefined })
  /** Com o que não der para entender, para nada sair do arquivo. */
  const basesNow = () => (Array.isArray(doc.data.bases) ? doc.data.bases : [])
  const hide = (base: string | null, hidden: string[]) =>
    doc.apply(base === null ? { ...doc.data, ...hiding(hidden) } : { ...doc.data, bases: basesNow().map((other) => (other?.id === base ? { ...other, ...hiding(hidden) } : other)) })
  const baseAt = (path: string) => basesIn(doc.data.bases).find(({ file }) => realOf(file).toLowerCase() === path.toLowerCase())
  const known = () => new Map(doc.data.nodes.map((item) => [realOf(pathOf(item)).toLowerCase(), item.id]))
  const add = (list: string[]) => {
    const nodes = list.map((path) => ({ id: newId(), type: 'file', file: path }))
    if (nodes.length) doc.apply({ ...doc.data, nodes: [...doc.data.nodes, ...nodes] })
    return nodes
  }
  const dateOf = (page?: PageInfo | null) => startOf(page?.props ?? [], doc.data.startKey) ?? endOf(page?.props ?? [], doc.data.endKey)
  /** Uma página sem data pede a data logo, porque sem ela não há onde ficar. */
  const addPage = async (path: string) => {
    const already = () => {
      const old = known().get(path.toLowerCase())
      if (!old) return false
      const index = dated.findIndex((entry) => entry.id === old)
      setSelected(old)
      if (index < 0) setDating(old)
      else goTo(index)
      return true
    }
    try {
      if (already()) return
      const start = dateOf((await pagesNow([path])).get(path))
      // Com o índice ocupado, dá tempo de pedir a mesma página duas vezes.
      if (already()) return
      const [{ id }] = add([path])
      wanted.current = id
      setSelected(id)
      if (!start) setDating(id)
    } catch (error) {
      onError(error)
    }
  }
  const addFolder = async (folder: string) => {
    try {
      const have = known()
      const list = files.map(({ path }) => path).filter((path) => isNote(path) && path.startsWith(`${folder}/`) && !have.has(path.toLowerCase()))
      // As datas vêm do índice: nenhum texto é lido para saber quais entram.
      const found = await pagesNow(list)
      // Com o índice ocupado, dá tempo de pedir a mesma pasta duas vezes.
      const now = known()
      if (list.length && list.every((path) => now.has(path.toLowerCase()))) return
      const inside = list.filter((path) => dateOf(found.get(path)) && !now.has(path.toLowerCase()))
      add(inside)
      const out = list.length - inside.length
      if (!list.length) onError(new Error(`Não há páginas novas em ${folder}.`))
      else if (out) onError(new Error(out === 1 ? '1 página ficou de fora, porque não tem data.' : `${out} páginas ficaram de fora, porque não têm data.`))
    } catch (error) {
      onError(error)
    }
  }
  /** A base à espera da escolha da data. */
  const [dropped, setDropped] = useState<Dropped | null>(null)
  /** Entram as páginas com data. As que já estavam ficam, e passam a usar a data escolhida. */
  const addPages = ({ path, pages: found }: Dropped, keys: Keys, hidden = hiddenIn(baseAt(path)?.hiddenProps)) => {
    const before = baseAt(path)
    const base = { ...(before ?? { id: newId(), file: path }), ...hiding(hidden) }
    const list = found.filter((page) => hasDate(page, keys))
    const now = doc.data
    const same = (a: Moment | null, b: Moment | null) => (a && textOf(a)) === (b && textOf(b))
    // Se a timeline já acharia as mesmas datas sozinha, não há o que guardar em cada página.
    const usual = list.every(({ props }) => same(startOf(props ?? [], keys.startKey), startOf(props ?? [], now.startKey)) && same(endOf(props ?? [], keys.endKey), endOf(props ?? [], now.endKey)))
    const own: Keys = usual ? { startKey: undefined, endKey: undefined } : keys
    const have = known()
    const coming = new Set(list.map((page) => page.path.toLowerCase()))
    const fresh = list.filter((page) => !have.has(page.path.toLowerCase())).map((page) => ({ id: newId(), type: 'file', file: page.path, ...own, base: base.id }))
    const changed = now.nodes.some((node) => coming.has(pathOf(node).toLowerCase()) && (node.startKey !== own.startKey || node.endKey !== own.endKey || node.base !== base.id))
    const old = hiddenIn(before?.hiddenProps)
    const reveals = hidden.length !== old.length || hidden.some((key) => !old.includes(key))
    if (!fresh.length && !changed && !reveals) return onError(new Error(`As páginas de ${titleOf(path)} já estão nesta timeline.`))
    doc.apply({ ...now, bases: before ? basesNow().map((other) => (other?.id === base.id ? base : other)) : [...basesNow(), base], nodes: [...now.nodes.map((node) => (coming.has(pathOf(node).toLowerCase()) ? { ...node, ...own, base: base.id } : node)), ...fresh] })
  }
  const addBase = async (path: string) => {
    try {
      const { pages, dates } = await pagesOfBase(path, await readNote(path), resolve)
      const all = [...dates.sure, ...dates.maybe]
      if (!pages.length) throw new Error(`A base ${titleOf(path)} não tem páginas.`)
      if (!all.length) throw new Error(`As páginas de ${titleOf(path)} não têm nenhuma propriedade de data.`)
      const base = { path, pages, dates }
      // Só com a data, não há o que escolher.
      if (all.length > 1 || propsOf(pages).length > 1) return setDropped(base)
      const keys = onlyDate(all[0])
      addPages(base, keys)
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
        { label: 'Propriedades nos cartões', run: () => setShowing(entry) },
        'line',
        { label: 'Remover da timeline', danger: true, run: () => remove(entry.id) }
      ]
    })
  }

  useScreenKeys(doc, { box, skip: isButtonClick }, (event) => {
    const { key, ctrlKey } = event
    const { target } = at.current
    const steps: Record<string, number> = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 4, PageDown: -4 }
    if (ctrlKey) return false
    else if (key in steps) goTo(Math.round(target) + steps[key])
    else if (key === 'Home') goTo(0)
    else if (key === 'End') goTo(last)
    else if (key === 'Escape') setSelected(null)
    // Sem um cartão escolhido, vale o da frente, que é para onde as setas levam.
    else if (key === 'Enter' && (selected || dated[Math.round(target)])) open(selected ?? dated[Math.round(target)].id)
    else if (key === 'Delete' && selected) remove(selected)
    else return false
  })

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
  const onRoad = useMemo(() => marksOnRoad(placedMarks, position, width, height, sizeOf('row-height'), space('gap-xs')), [placedMarks, position, width, height])
  /** Onde uma bandeira termina. Numa janela estreita, a da frente não sai pela esquerda. */
  const flagEnd = (x: number) => Math.max(x, sizeOf('label-width') + 2 * space('offset-m'))
  const near = part(Math.ceil(position + NEAR), Math.floor(position + FAR) + 1)
  const { texts } = memory
  const [, redraw] = useState(0)
  useLayoutEffect(() => {
    texts.read = readNote
    texts.onChange = () => redraw((count) => count + 1)
    return () => {
      texts.onChange = () => {}
    }
  }, [texts, readNote])
  /** O que foi pedido da última vez, e para qual ponto da pista, para não refazer a conta a cada quadro. */
  const sought = useRef<{ dated: Entry[]; spot: string; key: string } | null>(null)
  // O texto dos cartões perto da frente, a começar pelos mais próximos. A posição que vale é a de at: quando a lista muda, a pista só se ajusta depois do desenho.
  useLayoutEffect(() => {
    if (!ready) return
    const { position, target } = at.current
    const goal = Math.round(target)
    // Num salto longo, só o texto do destino: as páginas do caminho passam depressa demais para valer a leitura.
    const far = Math.abs(goal - position) > AHEAD
    const spot = `${far ? '' : Math.round(position)}|${goal}`
    if (sought.current?.dated === dated && sought.current.spot === spot) return
    const center = far ? goal : position
    const list = [...new Set((far ? [goal] : [Math.round(position), goal]).flatMap((middle) => Array.from({ length: BEHIND + AHEAD + 1 }, (_, i) => middle - BEHIND + i)))]
      .filter((index) => dated[index]?.page)
      .sort((a, b) => Math.abs(a - center) - Math.abs(b - center))
      // O carimbo muda quando o arquivo muda, e é o sinal para ler o texto de novo.
      .map((index) => ({ path: dated[index].path, stamp: `${dated[index].page!.mtime}:${dated[index].page!.size}` }))
    const key = list.map(({ path, stamp }) => `${stamp}|${path}`).join('\n')
    const same = key === sought.current?.key
    sought.current = { dated, spot, key }
    if (!same) texts.want(list)
  })
  const cardScale = Math.max(0.3, Math.min(height / 1150, width * 0.0005))
  const yearSize = Math.min(height * 0.116, width * 0.042)
  const tools = useMemo(() => ({ preview, suggest, attach }), [preview, suggest, attach])
  const datingEntry = useMemo(() => (dating && ready ? [...dated, ...undated].find((entry) => entry.id === dating) : undefined), [dating, ready, dated, undated])
  const keys = useMemo(
    () => [...new Set([...pages.values()].flatMap((page) => page?.props?.map((item) => item.key) ?? []))].sort((a, b) => a.localeCompare(b, 'pt-BR')),
    [pages]
  )
  /** O cartão que abriu a escolha das propriedades. Ela vale para os que vieram da mesma base. */
  const [showing, setShowing] = useState<Entry | null>(null)
  /** Cada base que ainda tem páginas aqui, e as páginas que não vieram de uma. */
  const groups = useMemo(() => {
    if (!settings && !showing) return []
    const all = [...dated, ...undated]
    return [...bases.map(({ id, file }) => ({ id, title: `Cartões de ${titleOf(file)}` })), { id: null, title: bases.length ? 'Cartões das outras páginas' : undefined }]
      .map((group) => ({ ...group, props: propsOf(all.filter(({ base }) => base === group.id).map(({ page }) => page ?? null)) }))
      .filter(({ props }) => props.length)
  }, [settings, showing, dated, undated, bases])
  const shownGroup = showing && groups.find(({ id }) => id === showing.base)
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
              style={{ '--mark': markColor(mark.color), right: width - flagEnd(x), top: y - sizeOf('row-height') / 2, height: sizeOf('row-height'), maxWidth: flagEnd(x) - space('offset-m'), opacity: fadeAt(distance) } as React.CSSProperties}
              onClick={(event) => {
                event.stopPropagation()
                openMark(mark)
              }}
              onContextMenu={(event) => markMenu(event, mark)}
            >
              <span>{mark.name}</span>
              {/* Fica inteiro mesmo quando o nome não cabe. */}
              {end && <span className="time-flag-end"> (fim)</span>}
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
                  <div className="time-mirror">
                    <PageCard entry={entry} text={texts.get(entry.path)} without={hiddenBy.get(entry.base)!} />
                  </div>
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
            tabIndex={0}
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
            {inStrip.map(({ entry, index }) => (
              <div key={entry.id} className="time-mark" style={{ left: (index + 0.5) * gap - shift }} data-front={entry === front}>
                {index % every === 0 && <small>{markOf(entry)}</small>}
                <i style={{ top: sizeOf('row-height') + laneOf(index) * space('offset-m') }} title={`${titleOf(entry.path)}, ${rangeOf(entry)}`} />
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
      <Presence>
        {dropped && (
          <BaseDialog
            dropped={dropped}
            hidden={hiddenIn(baseAt(dropped.path)?.hiddenProps)}
            onAdd={(keys, hidden) => {
              setDropped(null)
              addPages(dropped, keys, hidden)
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
        {shownGroup && (
          <Dialog title={shownGroup.title ?? 'Cartões'} onClose={() => setShowing(null)}>
            <div className="settings">
              <PropsChoice props={shownGroup.props} hidden={hiddenBy.get(shownGroup.id)!} onChange={(hidden) => hide(shownGroup.id, hidden)} />
            </div>
          </Dialog>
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
              {groups.map(({ id, title, props }) => (
                <PropsChoice key={id} title={title} props={props} hidden={hiddenBy.get(id)!} onChange={(hidden) => hide(id, hidden)} />
              ))}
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
