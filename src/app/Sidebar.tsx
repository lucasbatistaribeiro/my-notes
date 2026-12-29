import type { ReactNode } from 'react'
import { IconButton } from '../ui/IconButton'
import { CollapseIcon, NewBaseIcon, NewCanvasIcon, NewFolderIcon, NewNoteIcon, NewTimelineIcon, TrashIcon } from '../ui/icons'
import { Splitter } from '../ui/Splitter'

interface SidebarProps {
  /** O nome do cofre aberto. */
  title: string
  width: number
  onWidth(width: number): void
  onTrash(): void
  children: ReactNode
}

/** O painel esquerdo. O conteúdo é a busca e, embaixo dela, os arquivos ou os resultados. */
export const Sidebar = ({ title, width, onWidth, onTrash, children }: SidebarProps) => (
  <aside>
    <Splitter side="left" width={width} onChange={onWidth} />
    <h2 className="vault-title ellipsis" title={title}>
      {title}
    </h2>
    {children}
    <div className="side-foot">
      <IconButton label="Lixeira" onClick={onTrash}>
        <TrashIcon />
      </IconButton>
    </div>
  </aside>
)

interface ToolbarProps {
  onNote(): void
  onCanvas(): void
  onTimeline(): void
  onBase(): void
  onFolder(): void
  onCollapse(): void
}

/** Os botões acima da árvore. */
export const FileToolbar = ({ onNote, onCanvas, onTimeline, onBase, onFolder, onCollapse }: ToolbarProps) => (
  <div className="toolbar">
    <IconButton label="Nova nota" shortcut="Ctrl+N" onClick={onNote}>
      <NewNoteIcon />
    </IconButton>
    <IconButton label="Novo canvas" onClick={onCanvas}>
      <NewCanvasIcon />
    </IconButton>
    <IconButton label="Nova timeline" onClick={onTimeline}>
      <NewTimelineIcon />
    </IconButton>
    <IconButton label="Nova base" onClick={onBase}>
      <NewBaseIcon />
    </IconButton>
    <IconButton label="Nova pasta" onClick={onFolder}>
      <NewFolderIcon />
    </IconButton>
    <IconButton label="Recolher tudo" onClick={onCollapse}>
      <CollapseIcon />
    </IconButton>
  </div>
)
