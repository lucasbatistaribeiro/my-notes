/** O app inteiro: junta o que cada parte sabe e desenha a janela. */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { EditorHandle } from '../editor/Editor'
import type { PageMode } from '../editor/lock'
import { platform, type UpdateState } from '../platform'
import { Dialog } from '../ui/Dialog'
import { ErrorBoundary } from '../ui/ErrorBoundary'
import { IconButton } from '../ui/IconButton'
import { RightPanelIcon } from '../ui/icons'
import { Menu, type MenuState } from '../ui/Menu'
import { Empty, Notice, Problem, Toast } from '../ui/messages'
import type { OpenFile } from '../ui/open-file'
import { forgetPages } from '../ui/pages-store'
import { CommandPalette, QuickOpen } from '../ui/Picker'
import { Presence } from '../ui/Presence'
import { Reveal } from '../ui/Reveal'
import { readSetting, saveSetting, useSetting } from '../ui/settings'
import { Splitter } from '../ui/Splitter'
import { ease, space, time } from '../ui/tokens'
import { canOpen, conflictOf, folderOf, joinPath, movedPath, plural, titleOf, vaultName } from '../vault/names'
import { FONTS, WIDTHS } from '../vault/vault-settings'
import { Conflicts } from './CloudSettings'
import { commandsOf, type PickerName } from './commands'
import { MoveDialog, TrashDialog, UnsavedDialog } from './dialogs'
import { FileTree, type TreeItem } from './FileTree'
import { itemMenu, newItems, pageMenu } from './menus'
import { HomeChoice } from './NewVaultDialog'
import { PathBar } from './PathBar'
import { Ribbon } from './Ribbon'
import { rightMin, RightPanel } from './RightPanel'
import { fileKey, Screen } from './Screen'
import { SearchBox, SearchResults } from './SearchPanel'
import { SettingsPage } from './SettingsPage'
import { FileToolbar, Sidebar } from './Sidebar'
import { StatusBar } from './StatusBar'
import { TabBar } from './TabBar'
import * as tabs from './tabs'
import { ThemeButton } from './ThemeButton'
import { UpdateCard } from './UpdateCard'
import { useEditorTools } from './use-editor-tools'
import { type ToastState, useFileActions } from './use-file-actions'
import { useOptionLists } from './use-option-lists'
import { usePageInsights } from './use-page-insights'
import { usePageModes } from './use-page-modes'
import { usePanels } from './use-panels'
import { useShortcuts } from './use-shortcuts'
import { useTree } from './use-tree'
import { useVaultData } from './use-vault-data'
import { useVaultSwitcher } from './use-vault-switcher'
import { useVaults } from './use-vaults'
import { messageOf, useWorkspace } from './use-workspace'

const TOAST_TIME = 8000
const RECENT = 50
/** Quanto tempo o app espera uma gravação antes de perguntar se fecha assim mesmo. */
const CLOSE_WAIT = 5000
/** O zoom das páginas, em porcentagem. */
const ZOOM = { min: 50, max: 200, step: 10 }

export function App() {
  const [vault, setVault] = useState<string | null>(null)
  const [starting, setStarting] = useState(true)
  const [error, setError] = useState('')
  const showError = useCallback((error: unknown) => setError(messageOf(error)), [])
  const [toast, setToast] = useState<ToastState | null>(null)
  const [menu, setMenu] = useState<MenuState | null>(null)
  const [picker, setPicker] = useState<PickerName | null>(null)
  const [moving, setMoving] = useState<TreeItem | null>(null)
  const [showTrash, setShowTrash] = useState(false)
  const [update, setUpdate] = useState<UpdateState>({ step: 'idle' })
  const [recent, setRecent] = useState<string[]>([])
  const [titleOfFile, setTitleOfFile] = useState<OpenFile | null>(null)

  const workspace = useWorkspace(setError)
  const { ws, file, status, shown, go, reload, checkShown, moved, relinked, unsaved, discardAll, borrow, giveBack, readNote, editNote, flushAll, settle, restart } = workspace
  const path = tabs.activeTab(ws).path
  const data = useVaultData(showError)
  const { files, folders, order, settings, index, indexed, sync, changeSettings, setSettings } = data
  const panels = usePanels()
  const tree = useTree()
  const { modes, setMode, modesMoved, loadModes } = usePageModes(vault)
  const known = useVaults(vault, showError)
  const editor = useRef<EditorHandle | null>(null)
  const content = useRef<HTMLElement>(null)

  // Acompanham o cofre. A cópia deste computador vale nos cofres em que nada foi escolhido.
  const [localCovers, setLocalCovers] = useSetting<boolean>('capas-ocultas', false)
  const coversHidden = settings.hideCovers ?? localCovers
  const setCoversHidden = (hideCovers: boolean, onError?: typeof showError) => {
    setLocalCovers(hideCovers)
    changeSettings({ hideCovers }, onError)
  }
  const toggleCovers = () => setCoversHidden(!coversHidden)
  /** Vale para todas as páginas, e só neste computador: depende da tela. */
  const [savedZoom, setPageZoom] = useSetting<number>('zoom-paginas', 100)
  const pageZoom = Math.min(ZOOM.max, Math.max(ZOOM.min, savedZoom))
  const zoomPage = (direction: 1 | -1 | 0) => setPageZoom(direction ? Math.min(ZOOM.max, Math.max(ZOOM.min, pageZoom + direction * ZOOM.step)) : 100)

  const editingTitle = file !== null && titleOfFile === file
  const editTitle = useCallback(() => setTitleOfFile(shown.current), [shown])
  const endTitle = useCallback(() => setTitleOfFile(null), [])
  /** O nome de uma página é escrito no topo dela. */
  const isPage = /\.md$/i.test(file?.path ?? '')
  const mode: PageMode = (isPage && modes[file!.path]) || 'edit'
  /** Quem vai anotar já vê a coluna dos comentários. */
  const chooseMode = (path: string, mode: PageMode) => {
    setMode(path, mode)
    if (mode === 'annotate') panels.offerRight('notes')
  }

  /** O que está na área de conteúdo. Mudar só o nome, ou reler do disco, não é abrir outro arquivo. */
  const showing = useRef({ file, path })
  useLayoutEffect(() => {
    const before = showing.current
    showing.current = { file, path }
    if (before.file === file || before.path === path || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    // Um quadro mede a própria posição ao abrir, então só a transparência muda.
    const board = !!content.current?.querySelector('.board')
    content.current?.animate([{ opacity: 0, transform: board ? 'none' : `translateY(${space('offset-s')}px)` }, { opacity: 1, transform: 'none' }], { duration: time('move'), easing: ease() })
  }, [file, path])

  const openPath = useCallback(
    (path: string, newTab = false) => {
      setError('')
      if (canOpen(path)) return go((ws) => tabs.openPath(ws, path, newTab))
      else setError(`Ainda não dá para abrir ${titleOf(path)} no app.`)
      return Promise.resolve(false)
    },
    [go]
  )
  const navigate = (change: (ws: tabs.Workspace) => tabs.Workspace) => {
    setError('')
    void go(change)
  }

  const actions = useFileActions({ files, workspace, tree, setMode, editTitle, showFiles: panels.showFiles, setError, setToast })
  const { act, run, create, createNote, rename, trash, moveInto, restore } = actions
  const tools = useEditorTools({
    files,
    folders,
    recent,
    newNotesFolder: settings.newNotesFolder,
    file,
    shown,
    editor,
    actions,
    openPath,
    editNote,
    searchTag: panels.searchTag,
    showMenu: setMenu,
    setError,
    onError: showError
  })
  const optionsDialog = useOptionLists({ vault, propertyLists: settings.propertyLists, editor, editNote, changeSettings, run, setError })
  const { headings, marked, size, backlinks, onEdit, readText } = usePageInsights({
    path,
    file,
    editor,
    busy: index.busy,
    indexed,
    wantsOutline: panels.rightOpen && panels.rightView === 'outline',
    wantsNotes: panels.rightOpen && panels.rightView === 'notes'
  })

  const { reset: resetData, receive } = data
  const { reset: resetTree, moved: treeMoved, setSelected } = tree
  const { setQuery } = panels
  /** Mostra um cofre recém-aberto, com as abas de antes. */
  const enter = useCallback(
    (root: string) => {
      const saved = (readSetting(`cofre:${root}`) ?? {}) as { workspace?: unknown; recent?: unknown }
      forgetPages()
      setVault(root)
      setRecent(Array.isArray(saved.recent) ? saved.recent.filter((path) => typeof path === 'string') : [])
      loadModes(root)
      setError('')
      setToast(null)
      setQuery('')
      setPicker(null)
      resetTree()
      resetData()
      void restart(tabs.readWorkspace(saved.workspace))
    },
    [restart, loadModes, resetTree, resetData, setQuery]
  )
  const switcher = useVaultSwitcher({
    vault,
    known,
    enter,
    leave() {
      setVault(null)
      void restart(tabs.emptyWorkspace())
    },
    settle,
    actions,
    closePicker: () => setPicker(null),
    openList: () => setPicker('vaults'),
    setMenu,
    setError,
    showError
  })
  const { askOutside, bringing } = switcher

  useEffect(() => {
    if (vault) saveSetting(`cofre:${vault}`, { workspace: tabs.saveWorkspace(ws), recent })
  }, [vault, ws, recent])
  // Pelo caminho, e não pelo arquivo: ele muda a cada gravação, e a seleção da árvore voltava sozinha para a página aberta.
  const shownPath = file?.path
  useEffect(() => {
    if (!shownPath) return
    setRecent((list) => [shownPath, ...list.filter((path) => path !== shownPath)].slice(0, RECENT))
    setSelected({ path: shownPath, folder: false })
  }, [shownPath, setSelected])

  useEffect(() => {
    const stop = platform.onVaultEvent((event) => {
      receive(event)
      if (event.type === 'moved') {
        const { from, to } = event
        moved(from, to)
        modesMoved(from, to)
        setRecent((list) => list.map((path) => movedPath(path, from, to)))
        treeMoved(from, to)
      }
      else if (event.type === 'relinked') relinked(event.path, event.from, event.to)
      // O cofre foi lido de novo por inteiro: pode ter mudado algo de que nenhum aviso falou.
      else if (event.type === 'ready') checkShown()
      else if (event.type === 'changed' && shown.current && event.paths.includes(shown.current.path)) checkShown()
      else if (event.type === 'sync' && event.copies?.length) setError(`Duas versões mudaram o mesmo trecho. A outra foi salva em ${event.copies.map(titleOf).join(', ')}. Para escolher, abra Configurações, Sincronização.`)
      else if (event.type === 'downloaded') setToast({ text: `O cofre ${vaultName(event.path)} foi baixado e está na barra.` })
      else if (event.type === 'bringing') bringing(event.done, event.total)
      else if (event.type === 'error') setError(event.message)
    })
    platform
      .openInitialVault()
      .then(async (path) => {
        if (path) enter(path)
        await askOutside()
      })
      .catch((e) => setError(messageOf(e)))
      .finally(() => setStarting(false))
    return stop
  }, [receive, moved, relinked, modesMoved, treeMoved, checkShown, shown, enter, askOutside, bringing])

  useEffect(() => {
    let live = false
    const stop = platform.onUpdate((state) => {
      live = true
      setUpdate(state)
    })
    void platform.updateState().then((state) => live || setUpdate(state), () => {})
    return stop
  }, [])

  useEffect(() => {
    const flush = () => void flushAll()
    window.addEventListener('blur', flush)
    return () => window.removeEventListener('blur', flush)
  }, [flushAll])

  /** O texto que impede o app de fechar. */
  const [stuck, setStuck] = useState<{ path: string; reason: string } | null>(null)
  useEffect(() => {
    // Fecha só depois de gravar. O que não pode ser gravado, como uma nota que também mudou por fora, é a pessoa que decide.
    const close = async () => {
      const late = new Promise<string>((done) => setTimeout(done, CLOSE_WAIT, 'A gravação está demorando mais do que devia.'))
      const reason = await Promise.race([settle(), late])
      const file = unsaved()
      if (file && reason) setStuck({ path: file.path, reason })
      else window.close()
    }
    const leave = (event: BeforeUnloadEvent) => {
      if (!unsaved()) return
      event.preventDefault()
      void close()
    }
    window.addEventListener('beforeunload', leave)
    return () => window.removeEventListener('beforeunload', leave)
  }, [settle, unsaved])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), TOAST_TIME)
    return () => clearTimeout(timer)
  }, [toast])

  const folderHere = tree.selected ? (tree.selected.folder ? tree.selected.path : folderOf(tree.selected.path)) : folderOf(path ?? '')
  const newNotes = settings.newNotesFolder ?? folderHere
  /** As cópias de conflito do cofre, venham deste computador ou de outro. */
  const copies = useMemo(() => files.map(({ path }) => path).filter((path) => conflictOf(path)), [files])
  const openSync = () => {
    saveSetting('secao-configuracoes', 'sincronizacao')
    setPicker('settings')
  }
  const installUpdate = () => {
    setPicker(null)
    void run(() => platform.installUpdate())
  }

  /** O item da árvore com o menu aberto. */
  const [menuOn, setMenuOn] = useState<string | null>(null)
  const itemTools = { actions, newNotes, searchIn: panels.searchIn, startMoving: setMoving }
  const treeMenu = (event: React.MouseEvent, item: TreeItem | null) => {
    event.preventDefault()
    event.stopPropagation()
    setMenuOn(item?.path ?? null)
    setMenu({ x: event.clientX, y: event.clientY, items: item ? itemMenu(item, () => tree.setRenaming(item.path), itemTools, 'Delete') : newItems('', actions, newNotes) })
  }
  // Um comando da paleta pode já ter aberto outra janela.
  const closePicker = useCallback(() => setPicker((now) => (now === picker ? null : now)), [picker])
  const closeMenu = useCallback(() => {
    setMenu(null)
    setMenuOn(null)
  }, [])

  const showInTree = (path: string) => {
    tree.reveal(folderOf(path))
    panels.showFiles()
    setSelected({ path, folder: false })
  }

  const commands = commandsOf({
    actions,
    panels,
    editor,
    navigate,
    openPicker: setPicker,
    openItem: file && path ? { path, folder: false } : null,
    isPage,
    mode,
    chooseMode,
    editTitle,
    startMoving: setMoving,
    showInTree,
    coversHidden,
    toggleCovers,
    zoomPage,
    folderHere,
    newNotes,
    showTrash: () => setShowTrash(true),
    createVault: switcher.create,
    changeLook: switcher.changeLook
  })
  useShortcuts({ active: vault !== null, commands, isPage, zoomPage, navigate, openSearch: panels.openSearch })

  if (starting || (!vault && known.home === undefined)) return null
  if (!vault) {
    return (
      <main className="welcome">
        <div className="window-bar" />
        <h1>My Notes</h1>
        {known.home?.available ? (
          <>
            <p>Crie um cofre para as suas notas ou abra um que você já tem.</p>
            {switcher.vaultList}
          </>
        ) : (
          <HomeChoice home={known.home ?? null} onHome={switcher.homeChosen} />
        )}
        {error && <Problem>{error}</Problem>}
        {switcher.firstDialogs}
      </main>
    )
  }

  return (
    <div
      className="shell"
      data-right={panels.rightOpen || undefined}
      spellCheck={false}
      style={
        {
          '--note-font': FONTS[settings.font].css,
          '--note-width': WIDTHS[settings.lineWidth].css
        } as React.CSSProperties
      }
    >
      <div className="left">
        <Ribbon
          open={panels.leftOpen}
          vaults={known.vaults}
          current={vault}
          onVault={switcher.choose}
          onVaultMenu={switcher.vaultMenu}
          onNewVault={switcher.create}
          onToggle={() => panels.setLeftOpen(!panels.leftOpen)}
          onSettings={() => setPicker('settings')}
        />
        <Reveal open={panels.leftOpen} width={panels.leftWidth}>
          <Sidebar
            title={vaultName(vault)}
            width={panels.leftWidth}
            onWidth={panels.setLeftWidth}
            onTrash={() => setShowTrash(true)}
          >
            <SearchBox input={panels.searchInput} query={panels.query} onQuery={panels.setQuery} />
            {panels.query ? (
              <SearchResults input={panels.searchInput} query={panels.query} folders={folders} onQuery={panels.setQuery} indexing={index.busy} onOpen={openPath} />
            ) : (
              <>
                <FileToolbar
                  onNote={() => createNote(newNotes)}
                  onCanvas={() => actions.createCanvas(folderHere)}
                  onTimeline={() => actions.createTimeline(folderHere)}
                  onBase={() => actions.createBase(folderHere)}
                  onFolder={() => actions.createFolder(folderHere)}
                  onCollapse={tree.collapse}
                />
                <FileTree
                  files={files}
                  folders={folders}
                  order={order}
                  open={tree.openFolders}
                  whole={tree.wholeFolders}
                  onToggleWhole={tree.toggleWhole}
                  current={path ?? undefined}
                  // Um arquivo escolhido é o que está aberto. Fora ele, só uma pasta fica marcada: é onde nasce o que for criado.
                  selected={menuOn ?? (tree.selected?.folder ? tree.selected.path : undefined)}
                  renaming={tree.renaming}
                  onToggle={tree.toggle}
                  onSelect={tree.setSelected}
                  onOpen={openPath}
                  onMenu={treeMenu}
                  onRename={(item) => tree.setRenaming(item?.path ?? null)}
                  onSubmitName={rename}
                  onTrash={trash}
                  onMove={moveInto}
                  onOrganize={actions.organize}
                  showMenu={setMenu}
                />
              </>
            )}
          </Sidebar>
        </Reveal>
      </div>
      <main>
        <div className="tab-row">
          <TabBar
            tabs={ws.tabs}
            active={ws.active}
            onSelect={(id) => navigate((ws) => tabs.selectTab(ws, id))}
            onClose={(id) => navigate((ws) => tabs.closeTabs(ws, (tab) => tab.id === id))}
            onNew={() => navigate((ws) => tabs.openTab(ws))}
            onMove={(id, before) => navigate((ws) => tabs.moveTab(ws, id, before))}
            onMenu={(event, id) => {
              event.preventDefault()
              setMenu({
                x: event.clientX,
                y: event.clientY,
                items: [
                  { label: 'Fechar aba', run: () => navigate((ws) => tabs.closeTabs(ws, (tab) => tab.id === id)) },
                  { label: 'Fechar outras abas', run: () => navigate((ws) => tabs.closeTabs(tabs.selectTab(ws, id), (tab) => tab.id !== id)) },
                  { label: 'Reabrir aba fechada', run: () => navigate(tabs.reopenTab) }
                ]
              })
            }}
          />
          <ThemeButton onError={showError} />
          <IconButton label="Painel direito" aria-pressed={panels.rightOpen} onClick={() => panels.setRightOpen(!panels.rightOpen)}>
            <RightPanelIcon />
          </IconButton>
        </div>
        <PathBar
          path={file && path}
          status={status}
          back={tabs.activeTab(ws).back.length > 0 && (() => navigate(tabs.goBack))}
          forward={tabs.activeTab(ws).forward.length > 0 && (() => navigate(tabs.goForward))}
          editing={editingTitle && !isPage}
          onEdit={editTitle}
          onRename={(name) => rename({ path: path!, folder: false }, name)}
          onDone={() => {
            endTitle()
            document.querySelector<HTMLElement>('.cm-content')?.focus()
          }}
          mode={isPage ? mode : null}
          onMode={(next) => chooseMode(path!, next)}
          menu={() => [...(isPage && mode === 'edit' ? pageMenu(() => editor.current, coversHidden, toggleCovers) : []), ...itemMenu({ path: path!, folder: false }, editTitle, itemTools)]}
          showMenu={setMenu}
        />
        {error && (
          <Notice text={error}>
            <button onClick={() => setError('')}>Fechar</button>
          </Notice>
        )}
        {!!sync?.gone && (
          <Notice text={`${plural(sync.gone, 'arquivo sumiu', 'arquivos sumiram')} da pasta deste cofre. Nada foi apagado no servidor.`}>
            <button onClick={openSync}>Ver o que fazer</button>
          </Notice>
        )}
        {status === 'conflict' && (
          <Notice text="Este arquivo mudou fora do app enquanto você editava.">
            <button onClick={() => void file?.keepMine()}>Manter a minha versão</button>
            <button onClick={() => file && void reload(file)}>Usar a versão de fora</button>
          </Notice>
        )}
        <section className="content" ref={content}>
          <ErrorBoundary scope={file ? String(fileKey(file)) : ''}>
            {file ? (
              <Screen
                file={file}
                files={files}
                recent={recent}
                tools={tools}
                editor={editor}
                borrow={borrow}
                giveBack={giveBack}
                readNote={readNote}
                openFile={openPath}
                showMenu={setMenu}
                onError={showError}
                mode={mode}
                zoom={pageZoom}
                onZoom={zoomPage}
                editingTitle={editingTitle}
                onTitle={(name) => rename({ path: file.path, folder: false }, name)}
                onTitleDone={endTitle}
                coversHidden={coversHidden}
                hideCovers={setCoversHidden}
                onEdit={onEdit}
              />
            ) : (
              <Empty>
                <p>Abra uma nota, um canvas, uma timeline ou uma base.</p>
                <button onClick={() => createNote(newNotes)}>
                  Criar uma nota <kbd>Ctrl+N</kbd>
                </button>
                <button onClick={() => setPicker('quick')}>
                  Procurar pelo nome <kbd>Ctrl+O</kbd>
                </button>
                <button onClick={() => setPicker('commands')}>
                  Ver os comandos <kbd>Ctrl+P</kbd>
                </button>
              </Empty>
            )}
          </ErrorBoundary>
        </section>
        <StatusBar
          index={index.text || plural(files.length, 'arquivo', 'arquivos')}
          detail={index.detail}
          sync={sync}
          onSync={openSync}
          update={update}
          onInstall={installUpdate}
          size={file && size}
          links={file && backlinks.length}
          onLinks={() => panels.showRight('links')}
          zoom={isPage ? pageZoom : null}
          onZoom={zoomPage}
        />
      </main>
      <Reveal side="right" open={panels.rightOpen} width={panels.rightWidth}>
        <aside className="right">
          <div className="window-bar" />
          <Splitter side="right" min={rightMin()} width={panels.rightWidth} onChange={panels.setRightWidth} />
          <RightPanel
            view={panels.rightView}
            marking={mode === 'annotate'}
            onView={panels.setRightView}
            path={file ? path : null}
            backlinks={backlinks}
            headings={headings}
            notes={marked}
            onNote={(note) => editor.current?.goTo(note.pos)}
            editNote={
              mode === 'view'
                ? undefined
                : (parent, note, done) =>
                    editor.current?.editNote(parent, note, (byKey) => {
                      readText()
                      done(byKey)
                    })
            }
            version={indexed}
            onOpen={openPath}
            onHeading={(heading) => editor.current?.goTo(heading.pos)}
            onTag={tools.preview.openTag}
            onLink={tools.preview.openLink}
          />
        </aside>
      </Reveal>
      <Presence>
        {picker === 'quick' && (
          <QuickOpen
            files={files}
            current={path}
            recent={recent}
            onOpen={openPath}
            onCreate={(name) => void create(joinPath(newNotes, `${name}.md`), false)}
            onClose={closePicker}
          />
        )}
      </Presence>
      <Presence>
        {picker === 'commands' && <CommandPalette commands={commands} onClose={closePicker} />}
      </Presence>
      <Presence>
        {picker === 'vaults' && (
          <Dialog title="Cofres" onClose={closePicker}>
            {switcher.vaultList}
          </Dialog>
        )}
      </Presence>
      {optionsDialog}
      {switcher.firstDialogs}
      {switcher.dialogs}
      <Presence>
        {picker === 'settings' && (
          <SettingsPage
            vault={vault}
            folders={folders}
            settings={settings}
            coversHidden={coversHidden}
            update={update}
            sync={sync}
            conflicts={
              copies.length ? (
                <Conflicts
                  copies={copies}
                  files={new Set(files.map(({ path }) => path))}
                  onOpen={(path) => {
                    setPicker(null)
                    void openPath(path)
                  }}
                  onUse={actions.applyCopy}
                  onDiscard={actions.discardCopy}
                />
              ) : null
            }
            onInstall={installUpdate}
            onSettings={setSettings}
            onSave={async () => {
              const stuck = await settle()
              if (stuck) throw new Error(stuck)
            }}
            onCoversHidden={setCoversHidden}
            onVaults={() => setPicker('vaults')}
            onHome={switcher.homeChosen}
            onLook={() => {
              setPicker(null)
              switcher.changeLook()
            }}
            onClose={closePicker}
          />
        )}
      </Presence>
      {menu && <Menu {...menu} onClose={closeMenu} />}
      <Presence>
        {stuck && (
          <UnsavedDialog
            {...stuck}
            onClose={() => {
              setStuck(null)
              if (stuck.path !== path) void openPath(stuck.path)
            }}
            onLeave={() => {
              discardAll()
              window.close()
            }}
          />
        )}
      </Presence>
      <Presence>
        {moving && (
          <MoveDialog
            item={moving}
            folders={folders}
            onClose={() => setMoving(null)}
            onMove={(folder) => {
              setMoving(null)
              moveInto(moving.path, folder)
            }}
          />
        )}
      </Presence>
      <Presence>
        {showTrash && <TrashDialog onClose={() => setShowTrash(false)} onRestore={(item) => act(() => restore(item.id))} />}
      </Presence>
      <UpdateCard update={update} onInstall={installUpdate} />
      <Presence>
        {toast && (
          <Toast text={toast.text}>
            {toast.undo && (
              <button
                onClick={() => {
                  setToast(null)
                  toast.undo?.()
                }}
              >
                Desfazer
              </button>
            )}
            <button onClick={() => setToast(null)}>Fechar</button>
          </Toast>
        )}
      </Presence>
    </div>
  )
}
