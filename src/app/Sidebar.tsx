import type { ReactNode } from 'react'
import { IconButton } from '../ui/IconButton'
import { CollapseIcon, NewBaseIcon, NewCanvasIcon, NewFolderIcon, NewNoteIcon, NewTimelineIcon, QuickIcon, SortIcon, TrashIcon } from '../ui/icons'
import type { MenuState } from '../ui/Menu'
import { MenuButton } from '../ui/MenuButton'
import { Splitter } from '../ui/Splitter'
import { type Sort, SORTS } from '../vault/vault-settings'
import { vaultName } from '../vault/names'

interface SidebarProps {
  width: number
  onWidth(width: number): void
  vault: string
  onVaults(): void
  onTrash(): void
  children: ReactNode
}

/** O painel esquerdo. O conteúdo é a árvore de arquivos ou a busca. */
export const Sidebar = ({ width, onWidth, vault, onVaults, onTrash, children }: SidebarProps) => (
  <aside>
    <Splitter side="left" width={width} onChange={onWidth} />
    {children}
    <div className="side-foot">
      <button className="vault ellipsis" onClick={onVaults} title={`${vault}\nTrocar de cofre`}>
        {vaultName(vault)}
      </button>
      <IconButton label="Lixeira" onClick={onTrash}>
        <TrashIcon />
      </IconButton>
    </div>
  </aside>
)

interface ToolbarProps {
  sort: Sort
  onSort(sort: Sort): void
  onNote(): void
  onCanvas(): void
  onTimeline(): void
  onBase(): void
  onFolder(): void
  onCollapse(): void
  onSearch(): void
  showMenu(menu: MenuState): void
}

/** Os botões acima da árvore. */
export const FileToolbar = ({ sort, onSort, onNote, onCanvas, onTimeline, onBase, onFolder, onCollapse, onSearch, showMenu }: ToolbarProps) => (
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
    <MenuButton label="Ordenar" showMenu={showMenu} items={(Object.keys(SORTS) as Sort[]).map((key) => ({ label: SORTS[key], checked: key === sort, run: () => onSort(key) }))}>
      <SortIcon />
    </MenuButton>
    <IconButton label="Recolher tudo" onClick={onCollapse}>
      <CollapseIcon />
    </IconButton>
    <IconButton className="toolbar-search" label="Buscar no cofre" shortcut="Ctrl+Shift+F" onClick={onSearch}>
      <QuickIcon />
    </IconButton>
  </div>
)
