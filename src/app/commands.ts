/** Os comandos da paleta, com os atalhos de cada um. */
import type { RefObject } from 'react'
import type { EditorHandle } from '../editor/Editor'
import type { PageMode } from '../editor/lock'
import { platform } from '../platform'
import type { Command } from '../ui/Picker'
import type { TreeItem } from './FileTree'
import { coversLabel } from './menus'
import { MODES } from './PathBar'
import * as tabs from './tabs'
import type { FileActions } from './use-file-actions'
import type { usePanels } from './use-panels'

export type PickerName = 'quick' | 'commands' | 'vaults' | 'settings'

export interface CommandTools {
  actions: FileActions
  panels: ReturnType<typeof usePanels>
  editor: RefObject<EditorHandle | null>
  navigate(change: (ws: tabs.Workspace) => tabs.Workspace): void
  openPicker(picker: PickerName): void
  /** O arquivo da aba, se houver um. */
  openItem: TreeItem | null
  isPage: boolean
  mode: PageMode
  chooseMode(path: string, mode: PageMode): void
  editTitle(): void
  startMoving(item: TreeItem): void
  showInTree(path: string): void
  coversHidden: boolean
  toggleCovers(): void
  zoomPage(direction: 1 | -1 | 0): void
  /** Onde nasce o que é criado sem dizer a pasta. */
  folderHere: string
  newNotes: string
  showTrash(): void
  createVault(): void
  changeLook(): void
}

export function commandsOf({
  actions,
  panels,
  editor,
  navigate,
  openPicker,
  openItem,
  isPage,
  mode,
  chooseMode,
  editTitle,
  startMoving,
  showInTree,
  coversHidden,
  toggleCovers,
  zoomPage,
  folderHere,
  newNotes,
  showTrash,
  createVault,
  changeLook
}: CommandTools): Command[] {
  return [
    { label: 'Nova nota', shortcut: 'Ctrl+N', run: () => actions.createNote(newNotes) },
    { label: 'Novo canvas', run: () => actions.createCanvas(folderHere) },
    { label: 'Nova timeline', run: () => actions.createTimeline(folderHere) },
    { label: 'Nova base', run: () => actions.createBase(folderHere) },
    { label: 'Nova pasta', run: () => actions.createFolder(folderHere) },
    { label: 'Abrir nota', shortcut: 'Ctrl+O', run: () => openPicker('quick') },
    { label: 'Paleta de comandos', shortcut: 'Ctrl+P', run: () => openPicker('commands') },
    { label: 'Buscar no cofre', shortcut: 'Ctrl+Shift+F', run: panels.openSearch },
    { label: 'Nova aba', shortcut: 'Ctrl+T', run: () => navigate((ws) => tabs.openTab(ws)) },
    { label: 'Fechar aba', shortcut: 'Ctrl+W', run: () => navigate((ws) => tabs.closeTabs(ws, (tab) => tab.id === ws.active)) },
    { label: 'Fechar outras abas', run: () => navigate((ws) => tabs.closeTabs(ws, (tab) => tab.id !== ws.active)) },
    { label: 'Reabrir aba fechada', shortcut: 'Ctrl+Shift+T', run: () => navigate(tabs.reopenTab) },
    { label: 'Próxima aba', shortcut: 'Ctrl+Tab', run: () => navigate((ws) => tabs.stepTab(ws, 1)) },
    { label: 'Aba anterior', shortcut: 'Ctrl+Shift+Tab', run: () => navigate((ws) => tabs.stepTab(ws, -1)) },
    { label: 'Voltar', shortcut: 'Alt+←', run: () => navigate(tabs.goBack) },
    { label: 'Avançar', shortcut: 'Alt+→', run: () => navigate(tabs.goForward) },
    ...(openItem
      ? [
          { label: 'Renomear', shortcut: 'F2', run: editTitle },
          { label: 'Mover para…', run: () => startMoving(openItem) },
          { label: 'Duplicar', run: () => actions.duplicate(openItem.path) },
          ...(isPage ? (Object.keys(MODES) as PageMode[]).filter((key) => key !== mode).map((key) => ({ label: `Modo de ${MODES[key].label.toLowerCase()}`, run: () => chooseMode(openItem.path, key) })) : []),
          ...(isPage && mode === 'edit'
            ? [
                { label: 'Adicionar propriedade', shortcut: 'Ctrl+;', run: () => editor.current?.addProperty() },
                { label: 'Adicionar ou trocar a capa', run: () => editor.current?.addCover() },
                { label: 'Adicionar ou trocar a Imagem do Card', run: () => editor.current?.addCardImage() }
              ]
            : []),
          { label: 'Mostrar na árvore', run: () => showInTree(openItem.path) },
          { label: 'Mostrar na pasta', run: () => actions.showInFolder(openItem.path) },
          { label: 'Excluir', run: () => actions.trash(openItem) }
        ]
      : []),
    { label: coversLabel(coversHidden), run: toggleCovers },
    ...(isPage
      ? [
          { label: 'Aumentar o zoom da página', shortcut: 'Ctrl++', run: () => zoomPage(1) },
          { label: 'Diminuir o zoom da página', shortcut: 'Ctrl+-', run: () => zoomPage(-1) },
          { label: 'Voltar a página a 100%', shortcut: 'Ctrl+0', run: () => zoomPage(0) }
        ]
      : []),
    { label: 'Aumentar o zoom do app', shortcut: isPage ? 'Ctrl+Alt++' : 'Ctrl++', run: () => void platform.zoomApp(1) },
    { label: 'Diminuir o zoom do app', shortcut: isPage ? 'Ctrl+Alt+-' : 'Ctrl+-', run: () => void platform.zoomApp(-1) },
    { label: 'Voltar o app a 100%', shortcut: isPage ? 'Ctrl+Alt+0' : 'Ctrl+0', run: () => void platform.zoomApp(0) },
    { label: 'Mostrar ou esconder o painel esquerdo', run: () => panels.setLeftOpen(!panels.leftOpen) },
    { label: 'Mostrar ou esconder o painel direito', run: () => panels.setRightOpen(!panels.rightOpen) },
    { label: 'Mostrar links inversos', run: () => panels.showRight('links') },
    { label: 'Mostrar sumário', run: () => panels.showRight('outline') },
    { label: 'Mostrar anotações', run: () => panels.showRight('notes') },
    { label: 'Mostrar tags', run: () => panels.showRight('tags') },
    { label: 'Abrir a lixeira', run: showTrash },
    { label: 'Criar cofre', run: createVault },
    { label: 'Trocar de cofre', run: () => openPicker('vaults') },
    { label: 'Mudar a aparência do cofre', run: changeLook },
    { label: 'Configurações', shortcut: 'Ctrl+,', run: () => openPicker('settings') }
  ]
}
