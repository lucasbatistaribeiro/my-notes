import type { PageMode } from '../editor/lock'
import { IconButton } from '../ui/IconButton'
import { BackIcon, ChevronIcon, EditIcon, EyeIcon, ForwardIcon, MarkerIcon, MoreIcon } from '../ui/icons'
import type { MenuItem, MenuState } from '../ui/Menu'
import { MenuButton } from '../ui/MenuButton'
import { NameInput } from '../ui/NameInput'
import { folderOf, titleOf } from '../vault/names'
import type { SaveStatus } from '../vault/open-file'

interface Props {
  /** null: a aba está vazia. */
  path: string | null
  status: SaveStatus
  /** false: não há para onde ir. */
  back: false | (() => void)
  forward: false | (() => void)
  /** O nome está sendo escrito aqui. O de uma página é escrito no topo dela. */
  editing: boolean
  onEdit(): void
  onRename(name: string): Promise<string | null>
  onDone(): void
  /** Só numa página. */
  mode: PageMode | null
  onMode(mode: PageMode): void
  menu(): MenuItem[]
  showMenu(menu: MenuState): void
}

export const MODES: Record<PageMode, { label: string; Icon: () => React.ReactNode }> = {
  edit: { label: 'Edição', Icon: EditIcon },
  view: { label: 'Visualização', Icon: EyeIcon },
  annotate: { label: 'Anotações', Icon: MarkerIcon }
}
/** Mostra o modo da página e troca por outro. */
function ModeButton({ mode, onMode, showMenu }: { mode: PageMode; onMode(mode: PageMode): void; showMenu(menu: MenuState): void }) {
  const { label, Icon } = MODES[mode]
  return (
    <MenuButton
      className="labeled page-mode"
      showMenu={showMenu}
      items={(Object.keys(MODES) as PageMode[]).map((key) => ({ label: MODES[key].label, checked: key === mode, run: () => onMode(key) }))}
    >
      <Icon /> {label} <ChevronIcon />
    </MenuButton>
  )
}

const textOf = (status: SaveStatus) => (status === 'saved' ? 'Salvo' : status === 'pending' ? 'Salvando…' : status === 'conflict' ? 'Não salvo' : status.error)

/** A barra de cima, igual em todo tipo de arquivo: voltar, avançar, o caminho e as opções. */
export const PathBar = ({ path, status, back, forward, editing, onEdit, onRename, onDone, mode, onMode, menu, showMenu }: Props) => (
  <header>
    <IconButton label="Voltar" shortcut="Alt+←" disabled={!back} onClick={() => back && back()}>
      <BackIcon />
    </IconButton>
    <IconButton label="Avançar" shortcut="Alt+→" disabled={!forward} onClick={() => forward && forward()}>
      <ForwardIcon />
    </IconButton>
    {path && (
      <>
        {folderOf(path) && <span className="crumbs ellipsis">{folderOf(path).replaceAll('/', ' / ')} /</span>}
        {editing ? (
          <NameInput name={titleOf(path)} label="Título" onSubmit={onRename} onClose={onDone} />
        ) : (
          <button className="title ellipsis" title={`${path}\nRenomear (F2)`} onClick={onEdit}>
            {titleOf(path)}
          </button>
        )}
        <span className="header-end">
          <span className="save-status">{textOf(status)}</span>
          {mode && <ModeButton mode={mode} onMode={onMode} showMenu={showMenu} />}
          <MenuButton label="Mais opções" showMenu={showMenu} items={menu}>
            <MoreIcon />
          </MenuButton>
        </span>
      </>
    )}
  </header>
)
