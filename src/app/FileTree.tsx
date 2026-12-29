import { useEffect, useMemo, useRef, useState } from 'react'
import type { FileEntry } from '../platform'
import { baseOf, folderOf, isImage, isNote, kindOf, titleOf } from '../vault/names'
import type { Sort } from '../vault/vault-settings'
import { NameInput } from '../ui/NameInput'
import { DRAG } from '../ui/drag'
import { DragLabel, hideDragImage } from '../ui/DragLabel'
import { ChevronIcon, FileIcon, FolderIcon, ImageIcon, NewBaseIcon, NewCanvasIcon, NewTimelineIcon, NoteIcon } from '../ui/icons'
import { VirtualList } from '../ui/VirtualList'

interface Folder {
  name: string
  path: string
  folders: Map<string, Folder>
  files: FileEntry[]
}
export interface TreeItem {
  path: string
  folder: boolean
}
type Row = TreeItem & { name: string; depth: number; open: boolean }

const order = new Intl.Collator('pt-BR', { numeric: true })
const byName = (a: string, b: string) => order.compare(titleOf(a), titleOf(b))
const COMPARE: Record<Sort, (a: FileEntry, b: FileEntry) => number> = {
  name: (a, b) => byName(a.path, b.path),
  nameDown: (a, b) => byName(b.path, a.path),
  newest: (a, b) => b.mtime - a.mtime,
  oldest: (a, b) => a.mtime - b.mtime
}

function buildTree(files: FileEntry[], folders: string[], sort: Sort) {
  const root: Folder = { name: '', path: '', folders: new Map(), files: [] }
  const all = new Map([['', root]])
  const folderAt = (path: string): Folder => {
    let folder = all.get(path)
    if (!folder) {
      const name = path.slice(path.lastIndexOf('/') + 1)
      folder = { name, path, folders: new Map(), files: [] }
      all.set(path, folder)
      folderAt(folderOf(path)).folders.set(name, folder)
    }
    return folder
  }
  for (const path of folders) folderAt(path)
  for (const file of files) folderAt(folderOf(file.path)).files.push(file)
  const direction = sort === 'nameDown' ? -1 : 1
  for (const folder of all.values()) {
    folder.files.sort(COMPARE[sort])
    folder.folders = new Map([...folder.folders].sort(([a], [b]) => direction * order.compare(a, b)))
  }
  return root
}

const KINDS: Record<string, typeof NoteIcon> = { CANVAS: NewCanvasIcon, TIMELINE: NewTimelineIcon, BASE: NewBaseIcon }
const iconOf = (path: string) => KINDS[kindOf(path) ?? ''] ?? (isNote(path) ? NoteIcon : isImage(path) ? ImageIcon : FileIcon)

/** Uma pasta não entra nela mesma, e o que já está na pasta não precisa ir para lá. */
const canMove = (from: string, folder: string) => folderOf(from) !== folder && folder !== from && !folder.startsWith(`${from}/`)

/** A linha da árvore antes da qual o item vai aparecer, pela ordem escolhida. null: a pasta está fechada. */
function landing(rows: Row[], tree: Folder, files: FileEntry[], sort: Sort, item: TreeItem, target: string) {
  const at = rows.findIndex((row) => row.path === target)
  if (target && !rows[at]?.open) return null
  const depth = target ? rows[at].depth + 1 : 0
  let folder = tree
  for (const name of target ? target.split('/') : []) folder = folder.folders.get(name)!
  let next: string | undefined
  if (item.folder) {
    const direction = sort === 'nameDown' ? -1 : 1
    next = [...folder.folders.values()].find(({ name }) => direction * order.compare(baseOf(item.path), name) < 0)?.path ?? folder.files[0]?.path
  } else {
    const file = files.find(({ path }) => path === item.path)
    next = file && folder.files.find((other) => COMPARE[sort](file, other) < 0)?.path
  }
  let index = next === undefined ? -1 : rows.findIndex((row) => row.path === next)
  if (index < 0) index = rows.findIndex((row, i) => i > at && row.depth < depth)
  return { index: index < 0 ? rows.length : index, depth }
}

/** Com o mouse parado em cima, uma pasta fechada abre depois deste tempo. */
const OPEN_AFTER = 700

interface Props {
  files: FileEntry[]
  folders: string[]
  sort: Sort
  open: ReadonlySet<string>
  current?: string
  selected?: string
  renaming: string | null
  onToggle(path: string): void
  onSelect(item: TreeItem): void
  onOpen(path: string, newTab: boolean): void
  onMenu(event: React.MouseEvent, item: TreeItem | null): void
  onRename(item: TreeItem | null): void
  onSubmitName(item: TreeItem, name: string): Promise<string | null>
  onTrash(item: TreeItem): void
  onMove(from: string, folder: string): void
}

export function FileTree(props: Props) {
  const { files, folders, sort, open, current, selected, renaming } = props
  const [dropOn, setDropOn] = useState<string | null>(null)
  const [dragged, setDragged] = useState<TreeItem | null>(null)
  /** O mesmo que dragged, para os eventos que chegam antes de a tela ser refeita. */
  const from = useRef<string | null>(null)
  const tree = useMemo(() => buildTree(files, folders, sort), [files, folders, sort])
  const rows = useMemo(() => {
    const out: Row[] = []
    const add = (folder: Folder, depth: number) => {
      for (const child of folder.folders.values()) {
        const isOpen = open.has(child.path)
        out.push({ path: child.path, name: child.name, depth, folder: true, open: isOpen })
        if (isOpen) add(child, depth + 1)
      }
      for (const { path } of folder.files) out.push({ path, name: titleOf(path), depth, folder: false, open: false })
    }
    add(tree, 0)
    return out
  }, [tree, open])
  const show = useMemo(() => rows.findIndex((row) => row.path === (renaming ?? current)), [rows, renaming, current])

  const line = useMemo(
    () => (dragged && dropOn !== null ? landing(rows, tree, files, sort, dragged, dropOn) : null),
    [dragged, dropOn, rows, tree, files, sort]
  )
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
    // onToggle muda a cada desenho, e isso não pode recomeçar a contagem.
  }, [dropOn, open])

  /** Soltar numa pasta, ou num arquivo dela, move para lá. */
  const dropTarget = (folder: string) => ({
    onDragOver: (event: React.DragEvent) => {
      if (!event.dataTransfer.types.includes(DRAG)) return
      event.stopPropagation()
      if (from.current && !canMove(from.current, folder)) return setDropOn(null)
      event.preventDefault()
      event.dataTransfer.dropEffect = 'move'
      setDropOn(folder)
    },
    onDrop: (event: React.DragEvent) => {
      event.preventDefault()
      event.stopPropagation()
      setDropOn(null)
      const path = event.dataTransfer.getData(DRAG)
      if (path && canMove(path, folder)) props.onMove(path, folder)
    }
  })

  const onKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, row: Row) => {
    const { currentTarget: button, key } = event
    if (key === 'F2') props.onRename(row)
    else if (key === 'Delete') props.onTrash(row)
    else if (key === 'ArrowDown') (button.nextElementSibling as HTMLElement | null)?.focus()
    else if (key === 'ArrowUp') (button.previousElementSibling as HTMLElement | null)?.focus()
    else if ((key === 'ArrowRight' && row.folder && !row.open) || (key === 'ArrowLeft' && row.open)) props.onToggle(row.path)
    else return
    event.preventDefault()
    event.stopPropagation()
  }

  const DraggedIcon = dragged && (dragged.folder ? FolderIcon : iconOf(dragged.path))
  return (
    <div
      className={dropOn === '' ? 'tree drop' : 'tree'}
      onContextMenu={(event) => props.onMenu(event, null)}
      onDragLeave={(event) => !event.currentTarget.contains(event.relatedTarget as Node) && setDropOn(null)}
      {...dropTarget('')}
    >
      <VirtualList
        items={rows}
        rowHeight={28}
        show={show}
        render={(row) => {
          const style = { '--depth': row.depth, '--line-depth': line?.depth } as React.CSSProperties
          const Icon = row.folder ? FolderIcon : iconOf(row.path)
          // O ícone de um arquivo fica embaixo do ícone da pasta dele, por isso não há espaço para a seta.
          const start = (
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
                {start}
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
          const target = row.folder ? row.path : folderOf(row.path)
          const classes = ['row', row.folder && 'folder', row.path === current && 'current', row.path === selected && 'selected', row.folder && dropOn === row.path && 'drop']
          return (
            <button
              key={row.path}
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
              {...dropTarget(target)}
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
              {start}
              <span className="ellipsis">{row.name}</span>
              {kind && <span className="file-kind" data-kind={kind} />}
            </button>
          )
        }}
      />
      {dragged && (
        <DragLabel
          onEnd={() => {
            from.current = null
            setDragged(null)
            setDropOn(null)
          }}
        >
          {DraggedIcon && <DraggedIcon />}
          <span className="ellipsis">{dragged.folder ? baseOf(dragged.path) : titleOf(dragged.path)}</span>
        </DragLabel>
      )}
    </div>
  )
}
