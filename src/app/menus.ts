/** Os itens dos menus de um arquivo, de uma pasta e da página aberta. */
import type { EditorHandle } from '../editor/Editor'
import type { MenuItem, MenuState } from '../ui/Menu'
import type { TreeItem } from './FileTree'
import type { FileActions } from './use-file-actions'

interface ItemTools {
  actions: FileActions
  /** A pasta das notas novas, onde o Ctrl+N cria. */
  newNotes: string
  searchIn(folder: string): void
  /** Abre a janela que pergunta para onde vai. */
  startMoving(item: TreeItem): void
}

/** Vale para todas as páginas. A Imagem do Card continua nos cartões. */
export const coversLabel = (hidden: boolean) => (hidden ? 'Mostrar capas em todas as páginas' : 'Ocultar capas em todas as páginas')

export const newItems = (folder: string, { createNote, createCanvas, createTimeline, createBase, createFolder }: FileActions, newNotes: string): MenuItem[] => [
  { label: 'Nova nota', shortcut: folder === newNotes ? 'Ctrl+N' : undefined, run: () => createNote(folder) },
  { label: 'Novo canvas', run: () => createCanvas(folder) },
  { label: 'Nova timeline', run: () => createTimeline(folder) },
  { label: 'Nova base', run: () => createBase(folder) },
  { label: 'Nova pasta', run: () => createFolder(folder) }
]

/** trashKey só vale na árvore: numa página aberta, Delete apaga texto. */
export const itemMenu = (item: TreeItem, renameIt: () => void, { actions, newNotes, searchIn, startMoving }: ItemTools, trashKey?: string): MenuState['items'] => [
  ...(item.folder ? ([...newItems(item.path, actions, newNotes), 'line', { label: 'Buscar nesta pasta', run: () => searchIn(item.path) }] satisfies MenuItem[]) : []),
  { label: 'Renomear', shortcut: 'F2', run: renameIt },
  { label: 'Mover para…', run: () => startMoving(item) },
  ...(item.folder ? [] : [{ label: 'Duplicar', run: () => actions.duplicate(item.path) }]),
  { label: 'Mostrar na pasta', run: () => actions.showInFolder(item.path) },
  'line',
  { label: 'Excluir', shortcut: trashKey, run: () => actions.trash(item), danger: true }
]

/** Vêm antes, no menu da página aberta no modo de edição. */
export const pageMenu = (editor: () => EditorHandle | null, coversHidden: boolean, toggleCovers: () => void): MenuItem[] => [
  { label: 'Adicionar ou trocar a capa', run: () => editor()?.addCover() },
  { label: 'Adicionar ou trocar a Imagem do Card', run: () => editor()?.addCardImage() },
  { label: coversLabel(coversHidden), run: toggleCovers },
  { label: 'Adicionar propriedade', run: () => editor()?.addProperty() },
  'line'
]
