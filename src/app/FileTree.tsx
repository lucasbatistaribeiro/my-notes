import { size } from '../ui/tokens'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { FileEntry } from '../platform'
import { baseOf, folderOf, joinPath, kindOf, titleOf } from '../vault/names'
import { type Child, inOrder, ORGANIZE, type Organize, type TreeOrder } from '../vault/order'
import type { MenuState } from '../ui/Menu'
import { MenuButton } from '../ui/MenuButton'
import { NameInput } from '../ui/NameInput'
import { DRAG } from '../ui/drag'
import { DragLabel, hideDragImage } from '../ui/DragLabel'
import { iconOf } from '../ui/file-icon'
import { ChevronIcon, ChevronUpIcon, FolderIcon, SortIcon } from '../ui/icons'
import { VirtualList } from '../ui/VirtualList'

interface TreeNode extends Child {
  path: string
  /** Só numa pasta, já na ordem da tela. */
  children: TreeNode[]
}
export interface TreeItem {
  path: string
  folder: boolean
}
type Row = TreeItem & {
  name: string
  depth: number
  open: boolean
  count: number
  /** Só na linha que mostra ou esconde o resto de uma pasta grande. first é o primeiro escondido, e before, o nome que vem depois do último à vista. */
  more?: { folder: string; hidden: number; first: string; before: string | null }
}

/** Uma pasta com mais itens do que MANY mostra só os primeiros. */
const [MANY, FIRST] = [100, 50]

/** As pastas, por caminho. A raiz é ''. */
function buildTree(files: FileEntry[], folders: string[], order: TreeOrder) {
  const all = new Map<string, TreeNode>([['', { name: '', path: '', folder: true, children: [] }]])
  const folderAt = (path: string): TreeNode => {
    let node = all.get(path)
    if (!node) {
      node = { name: baseOf(path), path, folder: true, children: [] }
      all.set(path, node)
      folderAt(folderOf(path)).children.push(node)
    }
    return node
  }
  for (const path of folders) folderAt(path)
  for (const { path } of files) folderAt(folderOf(path)).children.push({ name: baseOf(path), path, folder: false, children: [] })
  for (const node of all.values()) node.children = inOrder(node.children, order.get(node.path))
  return all
}

/** Onde o item arrastado vai ficar: antes de um nome da pasta, ou no fim dela. */
interface Place {
  folder: string
  before: string | null
  /** A linha da árvore em que o traço aparece, em cima dela, e o nível dele. null: a pasta está fechada. */
  line: { index: number; depth: number } | null
}

const [LEFT, STEP] = [8, 20]

/** x e y são a posição do mouse na linha: x em pixels, y de 0 a 1. Sem linha, é o vazio embaixo da árvore. */
function placeAt(rows: Row[], tree: Map<string, TreeNode>, from: string, index: number, x: number, y: number): Place | null {
  const row = rows[index]
  let place: Place
  if (!row) place = { folder: '', before: null, line: { index: rows.length, depth: 0 } }
  else if (row.more) place = { folder: row.more.folder, before: row.more.before, line: { index, depth: row.depth } }
  else if (row.folder && y >= 0.25 && (row.open || y <= 0.75)) {
    place = { folder: row.path, before: tree.get(row.path)!.children[0]?.name ?? null, line: row.open ? { index: index + 1, depth: row.depth + 1 } : null }
  } else if (y < 0.5) place = { folder: folderOf(row.path), before: baseOf(row.path), line: { index, depth: row.depth } }
  else {
    // No fim de uma pasta, levar o mouse para a esquerda sai dela.
    const least = Math.min(row.depth, rows[index + 1]?.depth ?? 0)
    const depth = Math.min(row.depth, Math.max(least, Math.floor((x - LEFT) / STEP)))
    let above = row.path
    for (let level = row.depth; level > depth; level--) above = folderOf(above)
    const around = tree.get(folderOf(above))!.children
    place = { folder: folderOf(above), before: around[around.findIndex(({ path }) => path === above) + 1]?.name ?? null, line: { index: index + 1, depth } }
  }
  // Uma pasta não entra nela mesma.
  if (place.folder === from || place.folder.startsWith(`${from}/`)) return null
  if (place.folder === folderOf(from)) {
    // Antes ou depois dele mesmo é onde ele já está.
    const around = tree.get(place.folder)!.children
    const next = around[around.findIndex(({ path }) => path === from) + 1]?.name ?? null
    if (place.before === baseOf(from) || place.before === next) return null
  }
  return place
}

/** Com o mouse parado em cima, uma pasta fechada abre depois deste tempo. */
const OPEN_AFTER = 700

interface Props {
  files: FileEntry[]
  folders: string[]
  order: TreeOrder
  open: ReadonlySet<string>
  /** As pastas grandes que mostram tudo. */
  whole: ReadonlySet<string>
  current?: string
  selected?: string
  renaming: string | null
  onToggle(path: string): void
  onToggleWhole(path: string): void
  onSelect(item: TreeItem): void
  onOpen(path: string, newTab: boolean): void
  onMenu(event: React.MouseEvent, item: TreeItem | null): void
  onRename(item: TreeItem | null): void
  onSubmitName(item: TreeItem, name: string): Promise<string | null>
  onTrash(item: TreeItem): void
  /** before é o nome que fica logo depois dele, ou null para o fim. */
  onMove(from: string, folder: string, before: string | null): void
  /** before é a ordem de antes, para desfazer. */
  onOrganize(folder: string, by: Organize, before: string[]): void
  showMenu(menu: MenuState): void
}

export function FileTree(props: Props) {
  const { files, folders, order, open, whole, current, selected, renaming } = props
  const [place, setPlace] = useState<Place | null>(null)
  const dropOn = place?.folder ?? null
  const [dragged, setDragged] = useState<TreeItem | null>(null)
  /** O mesmo que dragged, para os eventos que chegam antes de a tela ser refeita. */
  const from = useRef<string | null>(null)
  /** O último item solto na árvore. Ele fica à vista onde a pessoa o deixou. */
  const [dropped, setDropped] = useState('')
  const tree = useMemo(() => buildTree(files, folders, order), [files, folders, order])
  const rows = useMemo(() => {
    const out: Row[] = []
    const add = (parent: TreeNode, depth: number) => {
      const large = parent.children.length > MANY
      const all = whole.has(parent.path)
      let [hidden, first, last] = [0, '', 0]
      for (const [i, { path, name, folder, children }] of parent.children.entries()) {
        // O que a pessoa está usando aparece sempre, mesmo no meio do que está escondido.
        const inUse = [current, renaming, dropped].some((used) => used && (used === path || (folder && used.startsWith(`${path}/`))))
        if (large && !all && i >= FIRST && !inUse) {
          hidden++
          first ||= path
          continue
        }
        last = i
        const isOpen = folder && open.has(path)
        out.push({ path, name: folder ? name : titleOf(path), depth, folder, open: isOpen, count: children.length })
        if (isOpen) add(tree.get(path)!, depth + 1)
      }
      if (!large) return
      const more = { folder: parent.path, hidden, first, before: parent.children[last + 1]?.name ?? null }
      out.push({ path: `${parent.path}//`, name: hidden ? `Ver todos os ${hidden.toLocaleString('pt-BR')} restantes` : 'Mostrar menos', depth, folder: false, open: all, count: 0, more })
    }
    add(tree.get('')!, 0)
    return out
  }, [tree, open, whole, current, renaming, dropped])
  /**
   * A árvore traz para a tela o arquivo aberto e a linha que está sendo renomeada, uma vez cada.
   * Depois disso a linha pode mudar de lugar, como ao abrir uma pasta acima dela, sem a lista pular de volta.
   */
  const [shownFile, setShownFile] = useState<string | null>(null)
  const [shownInput, setShownInput] = useState<string | null>(null)
  const file = current ?? null
  const target = renaming ?? file
  const at = useMemo(() => rows.findIndex((row) => row.path === target), [rows, target])
  // Dentro de uma pasta fechada, não fica devendo: abrir a pasta depois também não rola. O que ainda não chegou à lista de arquivos fica para quando chegar.
  const arrived = useMemo(
    () => at >= 0 || target === null || tree.has(target) || !!tree.get(folderOf(target))?.children.some((child) => child.path === target),
    [at, target, tree]
  )
  useLayoutEffect(() => {
    if (!renaming) setShownInput(null)
    if (!arrived) return
    if (renaming) setShownInput(renaming)
    else setShownFile(file)
  }, [arrived, renaming, file])
  const show = (renaming ? renaming !== shownInput : file !== shownFile) ? at : -1

  // Mostrar tudo não rola a árvore. Mostrar menos mantém a linha clicada embaixo do mouse.
  const box = useRef<HTMLDivElement>(null)
  const toggled = useRef<{ path: string; index: number; top: number; focus: string } | null>(null)
  const toggleWhole = (row: Row, index: number, byKey: boolean) => {
    toggled.current = { path: row.path, index, top: box.current!.querySelector('.list')!.scrollTop, focus: byKey ? row.more!.first : '' }
    props.onToggleWhole(row.more!.folder)
  }
  useLayoutEffect(() => {
    const before = toggled.current
    if (!before) return
    toggled.current = null
    const moved = rows.findIndex(({ path }) => path === before.path) - before.index
    box.current!.querySelector('.list')!.scrollTop = before.top + Math.min(0, moved) * size('row-height')
    // Pelo teclado, o foco segue no primeiro que apareceu.
    if (before.focus) [...box.current!.querySelectorAll<HTMLElement>('.row')].find(({ title }) => title === before.focus)?.focus({ preventScroll: true })
  }, [whole, rows])

  const line = place?.line
  const lineOf = (row: Row) => {
    if (!line) return undefined
    if (rows[line.index] === row) return 'before'
    return line.index === rows.length && rows.at(-1) === row ? 'after' : undefined
  }
  const { onToggle } = props
  useEffect(() => {
    if (!dropOn || open.has(dropOn)) return
    const timer = setTimeout(() => onToggle(dropOn), OPEN_AFTER)
    return () => clearTimeout(timer)
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- onToggle muda a cada desenho, e isso não pode recomeçar a contagem
  }, [dropOn, open])

  const placeOf = (event: React.DragEvent, path: string, index: number) => {
    const { left, top, height } = event.currentTarget.getBoundingClientRect()
    return placeAt(rows, tree, path, index, event.clientX - left, (event.clientY - top) / height)
  }
  /** O índice é o da linha embaixo do mouse. Fora delas, -1. */
  const dropTarget = (index: number) => ({
    onDragOver: (event: React.DragEvent) => {
      if (!event.dataTransfer.types.includes(DRAG) || from.current === null) return
      event.stopPropagation()
      const next = placeOf(event, from.current, index)
      setPlace((now) => (JSON.stringify(now) === JSON.stringify(next) ? now : next))
      if (!next) return
      event.preventDefault()
      event.dataTransfer.dropEffect = 'move'
    },
    onDrop: (event: React.DragEvent) => {
      event.preventDefault()
      event.stopPropagation()
      setPlace(null)
      const path = event.dataTransfer.getData(DRAG)
      const to = path && placeOf(event, path, index)
      if (!to) return
      setDropped(joinPath(to.folder, baseOf(path)))
      props.onMove(path, to.folder, to.before)
    }
  })

  // A árvore é uma parada só do Tab: a última linha em foco, ou o arquivo aberto. Dentro dela, andam as setas.
  const [focused, setFocused] = useState<string | null>(null)
  const atFocus = rows.findIndex((row) => row.path === focused)
  const entry = atFocus < 0 ? rows.findIndex((row) => row.path === current) : atFocus
  const focusRow = (path: string) => box.current!.querySelector<HTMLElement>(`.row[data-path="${CSS.escape(path)}"]`)?.focus()

  const onKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, row: Row) => {
    const { currentTarget: button, key } = event
    if (key === 'F2' && !row.more) props.onRename(row)
    else if (key === 'Delete' && !row.more) props.onTrash(row)
    else if (key === 'ArrowDown') button.parentElement!.nextElementSibling?.querySelector<HTMLElement>('.row')?.focus()
    else if (key === 'ArrowUp') button.parentElement!.previousElementSibling?.querySelector<HTMLElement>('.row')?.focus()
    else if (key === 'ArrowLeft' && !row.open && row.depth) focusRow(folderOf(row.path))
    else if ((key === 'ArrowRight' && row.folder && !row.open) || (key === 'ArrowLeft' && row.open)) props.onToggle(row.path)
    else return
    event.preventDefault()
    event.stopPropagation()
  }

  const DraggedIcon = dragged && (dragged.folder ? FolderIcon : iconOf(dragged.path))
  return (
    <div
      className="tree"
      role="tree"
      aria-label="Arquivos"
      ref={box}
      onContextMenu={(event) => props.onMenu(event, null)}
      onDragLeave={(event) => !event.currentTarget.contains(event.relatedTarget as Node) && setPlace(null)}
      {...dropTarget(-1)}
    >
      <VirtualList
        items={rows}
        rowHeight={size('row-height')}
        show={show}
        entry={entry}
        render={(row, index, start) => {
          const stop = { role: 'treeitem', 'aria-level': row.depth + 1, tabIndex: start ? 0 : -1, onFocus: () => setFocused(row.path) }
          const style = { '--depth': row.depth, '--line-depth': line?.depth } as React.CSSProperties
          const { more } = row
          if (more) {
            return (
              <div key={row.path} className="tree-row" {...dropTarget(index)}>
                <button
                  {...stop}
                  className="row more"
                  style={style}
                  data-line={lineOf(row)}
                  aria-expanded={!more.hidden}
                  onClick={(event) => toggleWhole(row, index, !event.detail)}
                  onContextMenu={(event) => props.onMenu(event, more.folder ? { path: more.folder, folder: true } : null)}
                  onKeyDown={(event) => onKeyDown(event, row)}
                >
                  {more.hidden ? <ChevronIcon /> : <ChevronUpIcon />}
                  <span className="ellipsis">{row.name}</span>
                </button>
              </div>
            )
          }
          const Icon = row.folder ? FolderIcon : iconOf(row.path)
          // O ícone de um arquivo fica embaixo do ícone da pasta dele, por isso não há espaço para a seta.
          const lead = (
            <>
              {row.folder && (
                <span className="chevron" data-open={row.open || undefined}>
                  <ChevronIcon />
                </span>
              )}
              <Icon />
            </>
          )
          if (row.path === renaming) {
            return (
              <div key={row.path} className="row" style={style}>
                {lead}
                <NameInput
                  name={row.name}
                  label="Novo nome"
                  onSubmit={(name) => props.onSubmitName(row, name)}
                  onClose={() => props.onRename(null)}
                />
              </div>
            )
          }
          const kind = !row.folder && kindOf(row.path)
          const holds = row.folder && !row.open && !!current?.startsWith(`${row.path}/`)
          const classes = ['row', row.folder && 'folder', row.path === current && 'current', holds && 'holds', row.path === selected && 'selected', row.folder && dropOn === row.path && 'drop']
          return (
            <div key={row.path} className="tree-row" {...dropTarget(index)}>
              <button
                {...stop}
                data-path={row.path}
                aria-current={row.path === current ? 'page' : undefined}
                className={classes.filter(Boolean).join(' ')}
                style={style}
                title={row.path}
                data-line={lineOf(row)}
                data-dragged={dragged?.path === row.path || undefined}
                aria-expanded={row.folder ? row.open : undefined}
                draggable
                onDragStart={(event) => {
                  event.dataTransfer.setData(DRAG, row.path)
                  event.dataTransfer.effectAllowed = 'copyMove'
                  hideDragImage(event.dataTransfer)
                  from.current = row.path
                  setDragged(row)
                }}
                onClick={(event) => {
                  props.onSelect(row)
                  // No duplo clique, a pasta volta a como estava e o arquivo não abre de novo.
                  if (row.folder) props.onToggle(row.path)
                  else if (event.detail < 2) props.onOpen(row.path, event.ctrlKey)
                }}
                onDoubleClick={() => props.onRename(row)}
                onMouseDown={(event) => event.button === 1 && event.preventDefault()}
                onAuxClick={(event) => event.button === 1 && !row.folder && props.onOpen(row.path, true)}
                onContextMenu={(event) => props.onMenu(event, row)}
                onKeyDown={(event) => onKeyDown(event, row)}
              >
                {lead}
                <span className="ellipsis">{row.name}</span>
                {kind && <span className="file-kind" data-kind={kind} />}
              </button>
              {row.folder && row.count > 1 && (
                <MenuButton
                  label={`Organizar ${row.name}`}
                  tabIndex={start ? 0 : -1}
                  showMenu={props.showMenu}
                  items={(Object.keys(ORGANIZE) as Organize[]).map((by) => ({
                    label: ORGANIZE[by],
                    run: () => props.onOrganize(row.path, by, tree.get(row.path)!.children.map(({ name }) => name))
                  }))}
                >
                  <SortIcon />
                </MenuButton>
              )}
            </div>
          )
        }}
      />
      {dragged && (
        <DragLabel
          onEnd={() => {
            from.current = null
            setDragged(null)
            setPlace(null)
          }}
        >
          {DraggedIcon && <DraggedIcon />}
          <span className="ellipsis">{dragged.folder ? baseOf(dragged.path) : titleOf(dragged.path)}</span>
        </DragLabel>
      )}
    </div>
  )
}
