import { ease, space, time } from '../ui/tokens'
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { CanvasOrError } from '../canvas/Canvas'
import { BaseOrError, type BaseProps } from '../base/Base'
import { parseBase } from '../base/base-doc'
import { EmbeddedBase } from '../base/EmbeddedBase'
import { ImageView } from '../image/ImageView'
import { TimelineOrError } from '../timeline/Timeline'
import type { Suggestions } from '../editor/complete'
import { Editor, type EditorHandle } from '../editor/Editor'
import { type PageMode, readModes } from '../editor/lock'
import { type FileEntry, platform, type RecentVault, type UpdateState } from '../platform'
import { type Note, notesOf } from '../vault/annotations'
import { changedFiles, changedFolders } from '../vault/file-list'
import { LinkResolver } from '../vault/links'
import { changeNote } from '../vault/cover'
import { baseOf, canOpen, conflictOf, folderOf, isBase, isImage, isPdf, joinPath, kindOf, movedPath, opensInApp, plain, plural, titleOf, vaultName, viewOnly } from '../vault/names'
import { readProperties, setProperty } from '../vault/properties'
import { renameValue } from '../vault/property-lists'
import { toEditor } from '../vault/text'
import type { OpenFile } from '../vault/open-file'
import { ORGANIZE, type Organize, type TreeOrder } from '../vault/order'
import { DEFAULTS, FONTS, type VaultSettings, WIDTHS } from '../vault/vault-settings'
import { findPaths, toEntries } from '../vault/find'
import { withFolder } from '../vault/search'
import { countWords, type Heading, outline } from '../vault/outline'
import { MoveDialog, TrashDialog } from './dialogs'
import { FileTree, type TreeItem } from './FileTree'
import { RightPanelIcon } from '../ui/icons'
import { Dialog } from '../ui/Dialog'
import { IconButton } from '../ui/IconButton'
import { Reveal } from '../ui/Reveal'
import { Menu, type MenuState } from '../ui/Menu'
import { ErrorBoundary } from '../ui/ErrorBoundary'
import { Empty, Notice, Problem, Toast } from '../ui/messages'
import { forgetPages, freshPages, reloadPages } from '../ui/pages-store'
import { connectLists, showLists } from '../ui/property-lists'
import { type Command, CommandPalette, QuickOpen } from '../ui/Picker'
import { OptionsDialog } from '../ui/OptionsDialog'
import { Presence } from '../ui/Presence'
import { rightMin, RIGHT_VIEWS, RightPanel, type RightView } from './RightPanel'
import { SearchBox, SearchResults } from './SearchPanel'
import { readSetting, saveSetting, useSetting } from '../ui/settings'
import { FileToolbar, Sidebar } from './Sidebar'
import { MODES, PathBar } from './PathBar'
import { Ribbon } from './Ribbon'
import { StatusBar } from './StatusBar'
import { ThemeButton } from './ThemeButton'
import { SettingsPage } from './SettingsPage'
import { Splitter } from '../ui/Splitter'
import { TabBar } from './TabBar'
import * as tabs from './tabs'
import { messageOf, useWorkspace } from './use-workspace'
import { LookDialog } from './LookDialog'
import { Conflicts, type SyncInfo, syncProgress } from './CloudSettings'
import { UpdateCard } from './UpdateCard'
import { useVaults } from './use-vaults'
import { HomeChoice, NewVaultDialog } from './NewVaultDialog'
import { DeleteVaultDialog, OutsideVaultsDialog, type Outside, RenameVaultDialog } from './VaultDialogs'
import { VaultList } from './VaultList'

const TOAST_TIME = 8000
const TEXT_DELAY = 300
const RECENT = 50

/** 'Ctrl+Shift+T', como aparece na paleta. */
function shortcutOf(event: KeyboardEvent) {
  const names: Record<string, string> = { ArrowLeft: '←', ArrowRight: '→', '=': '+' }
  const key = names[event.key] ?? (event.key.length === 1 ? event.key.toUpperCase() : event.key)
  // O + fica em cima do =, então pode vir com ou sem Shift.
  return [event.ctrlKey && 'Ctrl', event.altKey && 'Alt', event.shiftKey && key !== '+' && 'Shift', key].filter(Boolean).join('+')
}

/** O zoom das páginas, em porcentagem. */
const ZOOM = { min: 50, max: 200, step: 10 }
/** As tags do cofre, das mais usadas para as menos. */
const loadTags = async () => (await platform.tags()).sort((a, b) => b.count - a.count).map(({ tag }) => tag)

const SYNC_TEXT = { syncing: 'Sincronizando…', synced: 'Sincronizado', offline: 'Sem internet', error: 'Erro ao sincronizar', paused: 'Sincronização pausada' }

/** O leitor de PDF é grande, então só é carregado quando um PDF é aberto. */
const PdfView = lazy(() => import('../pdf/PdfView').then(({ PdfView }) => ({ default: PdfView })))

export function App() {
  const [vault, setVault] = useState<string | null>(null)
  const [starting, setStarting] = useState(true)
  const [files, setFiles] = useState<FileEntry[]>([])
  const [folders, setFolders] = useState<string[]>([])
  const [order, setOrder] = useState<TreeOrder>(new Map())
  const [openFolders, setOpenFolders] = useState<ReadonlySet<string>>(new Set())
  /** As pastas com muitos itens que mostram todos. */
  const [wholeFolders, setWholeFolders] = useState<ReadonlySet<string>>(new Set())
  const [selected, setSelected] = useState<TreeItem | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [titleOfFile, setTitleOfFile] = useState<OpenFile | null>(null)
  const [menu, setMenu] = useState<MenuState | null>(null)
  const [moving, setMoving] = useState<TreeItem | null>(null)
  const [showTrash, setShowTrash] = useState(false)
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  /** Vale para todas as páginas, e só neste computador: depende da tela. */
  const [savedZoom, setPageZoom] = useSetting<number>('zoom-paginas', 100)
  const pageZoom = Math.min(ZOOM.max, Math.max(ZOOM.min, savedZoom))
  const [leftOpen, setLeftOpen] = useSetting<boolean>('painel-esquerdo', true)
  const [leftWidth, setLeftWidth] = useSetting<number>('largura-esquerda', 280)
  const [rightOpen, setRightOpen] = useSetting<boolean>('painel-direito', false)
  const [savedRight, setRightWidth] = useSetting<number>('largura-direita', rightMin())
  const rightWidth = Math.max(rightMin(), savedRight)
  const [savedView, setRightView] = useSetting<string>('vista-direita', 'links')
  const rightView: RightView = savedView in RIGHT_VIEWS ? (savedView as RightView) : 'links'
  const [picker, setPicker] = useState<'quick' | 'commands' | 'vaults' | 'settings' | null>(null)
  const [update, setUpdate] = useState<UpdateState>({ step: 'idle' })
  const [settings, setSettings] = useState<VaultSettings>(DEFAULTS)
  // Acompanham o cofre. A cópia deste computador vale nos cofres em que nada foi escolhido.
  const [localCovers, setLocalCovers] = useSetting<boolean>('capas-ocultas', false)
  const coversHidden = settings.hideCovers ?? localCovers
  const [recent, setRecent] = useState<string[]>([])
  /** As páginas fora do modo de edição. Fica neste computador, uma lista por cofre. */
  const [modes, setModes] = useState<Record<string, PageMode>>({})
  useEffect(() => {
    if (vault) saveSetting(`modos:${vault}`, modes)
  }, [vault, modes])
  const [headings, setHeadings] = useState<Heading[]>([])
  const [marked, setMarked] = useState<Note[]>([])
  const [size, setSize] = useState<{ words: number; characters: number } | null>(null)
  const [index, setIndex] = useState<{ busy: boolean; text: string }>({ busy: true, text: '' })
  const [backlinks, setBacklinks] = useState<string[]>([])
  /** Muda a cada vez que o índice lê algo de novo, para as tags e os links inversos acompanharem as edições. */
  const [indexed, setIndexed] = useState(0)
  const [sync, setSync] = useState<SyncInfo | null>(null)
  const [error, setError] = useState('')
  const { ws, file, status, shown, go, reload, moved, borrow, giveBack, readNote, editNote, flushAll, settle, restart } = useWorkspace(setError)
  const path = tabs.activeTab(ws).path
  const showError = useCallback((error: unknown) => setError(messageOf(error)), [])
  const known = useVaults(vault, showError)
  /** O cofre que está mudando de aparência. */
  const [looking, setLooking] = useState<string | null>(null)
  const lookingAt = known.vaults.find((other) => other.path === looking)
  const [newVault, setNewVault] = useState(false)
  /** Os cofres de fora da pasta dos cofres, com a pergunta aberta. */
  const [outside, setOutside] = useState<Outside | null>(null)
  /** A janela foi fechada com uma cópia em andamento. */
  const gaveUp = useRef(false)
  const [renamingVault, setRenamingVault] = useState<string | null>(null)
  const [deletingVault, setDeletingVault] = useState<string | null>(null)
  const editingTitle = file !== null && titleOfFile === file
  /** O nome de uma página é escrito no topo dela. */
  const isPage = /\.md$/i.test(file?.path ?? '')
  const mode: PageMode = (isPage && modes[file!.path]) || 'edit'
  const setMode = (path: string, mode: PageMode) => setModes(({ [path]: _, ...others }) => (mode === 'edit' ? others : { ...others, [path]: mode }))
  /** Quem vai anotar já vê a coluna dos comentários. */
  const chooseMode = (path: string, mode: PageMode) => {
    setMode(path, mode)
    if (mode === 'annotate') showRight('notes')
  }
  const zoomPage = (direction: 1 | -1 | 0) => setPageZoom(direction ? Math.min(ZOOM.max, Math.max(ZOOM.min, pageZoom + direction * ZOOM.step)) : 100)
  const editTitle = useCallback(() => setTitleOfFile(shown.current), [shown])
  const editor = useRef<EditorHandle | null>(null)
  const content = useRef<HTMLElement>(null)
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
  /** Vale na hora, antes de ser gravado no cofre. */
  const changeSettings = (changes: Partial<VaultSettings>, onError = showError) => {
    setSettings((settings) => ({ ...settings, ...changes }))
    platform.saveVaultSettings(changes).catch(onError)
  }
  const setCoversHidden = (hideCovers: boolean, onError?: typeof showError) => {
    setLocalCovers(hideCovers)
    changeSettings({ hideCovers }, onError)
  }
  const navigate = (change: (ws: tabs.Workspace) => tabs.Workspace) => {
    setError('')
    void go(change)
  }

  /** Mostra um cofre recém-aberto, com as abas de antes. */
  /** Pergunta o que fazer com os cofres de fora da pasta dos cofres, se houver algum. */
  const askOutside = useCallback(async () => {
    if (!(await platform.vaultsHome())?.available) return
    const paths = (await platform.listVaults()).filter(({ available, outside }) => available && outside).map(({ path }) => path)
    if (paths.length) setOutside({ paths, open: false, error: '', busy: null })
  }, [])
  const enter = useCallback(
    (root: string) => {
      const saved = (readSetting(`cofre:${root}`) ?? {}) as { workspace?: unknown; recent?: unknown }
      forgetPages()
      setVault(root)
      setRecent(Array.isArray(saved.recent) ? saved.recent.filter((path) => typeof path === 'string') : [])
      setModes(readModes(readSetting(`modos:${root}`)))
      setIndex({ busy: true, text: '' })
      setError('')
      setOpenFolders(new Set())
      setWholeFolders(new Set())
      setSelected(null)
      setRenaming(null)
      setToast(null)
      setQuery('')
      setPicker(null)
      setSync(null)
      setSettings(DEFAULTS)
      platform.vaultSettings().then(setSettings, showError)
      void restart(tabs.readWorkspace(saved.workspace))
    },
    [restart, showError]
  )
  useEffect(() => {
    if (vault) saveSetting(`cofre:${vault}`, { workspace: tabs.saveWorkspace(ws), recent })
  }, [vault, ws, recent])
  // Pelo caminho, e não pelo arquivo: ele muda a cada gravação, e a seleção da árvore voltava sozinha para a página aberta.
  const shownPath = file?.path
  useEffect(() => {
    if (!shownPath) return
    setRecent((list) => [shownPath, ...list.filter((path) => path !== shownPath)].slice(0, RECENT))
    setSelected({ path: shownPath, folder: false })
  }, [shownPath])

  useEffect(() => {
    /** Confere se o arquivo aberto mudou fora do app. */
    const checkShown = () => {
      const file = shown.current
      if (!file) return
      file.changedOutside().then(
        (changed) => {
          if (!changed || shown.current !== file) return
          // Com edição pendente, a gravação percebe a mudança e pergunta.
          if (file.dirty) void file.flush()
          else void reload(file)
        },
        () => shown.current === file && setError(`${titleOf(file.path)} foi apagado ou movido fora do app.`)
      )
    }
    const stop = platform.onVaultEvent((event) => {
      if (event.type === 'files' || event.type === 'files-changed' || event.type === 'indexed' || event.type === 'ready') setIndexed((count) => count + 1)
      if (event.type === 'files') {
        setFiles(event.files)
        setFolders(event.folders)
        if (event.order) setOrder(new Map(event.order))
      } else if (event.type === 'files-changed') {
        setFiles((files) => changedFiles(files, event))
        setFolders((folders) => changedFolders(folders, event))
        if (event.order) setOrder(new Map(event.order))
      } else if (event.type === 'order') setOrder(new Map(event.order))
      else if (event.type === 'moved') {
        const { from, to } = event
        moved(from, to)
        setModes((modes) => Object.fromEntries(Object.entries(modes).map(([path, mode]) => [movedPath(path, from, to), mode])))
        setRecent((list) => list.map((path) => movedPath(path, from, to)))
        setOpenFolders((open) => new Set([...open].map((path) => movedPath(path, from, to))))
        setWholeFolders((whole) => new Set([...whole].map((path) => movedPath(path, from, to))))
        setSelected((item) => item && { ...item, path: movedPath(item.path, from, to) })
        platform.vaultSettings().then(setSettings, () => {})
      }
      else if (event.type === 'settings') setSettings(event.settings)
      else if (event.type === 'progress') setIndex({ busy: true, text: `Indexando ${event.done} de ${event.total}` })
      else if (event.type === 'ready') {
        setIndex({ busy: false, text: `${event.total} arquivos, ${event.indexed} lidos em ${event.ms} ms` })
        // O cofre foi lido de novo por inteiro: pode ter mudado algo de que nenhum aviso falou.
        checkShown()
      }
      else if (event.type === 'sync') {
        if (event.state === 'off') setSync(null)
        else if (event.progress) setSync(syncProgress(event.progress))
        else {
          const { problems, gone, message } = event
          setSync({ text: gone ? 'À espera da sua escolha' : SYNC_TEXT[event.state] + (problems?.length ? `, ${problems.length} de fora` : ''), detail: message, problems, gone, refused: event.kind === 'auth' })
        }
        if (event.copies?.length) setError(`Duas versões mudaram o mesmo trecho. A outra foi salva em ${event.copies.map(titleOf).join(', ')}. Para escolher, abra Configurações, Sincronização.`)
      } else if (event.type === 'downloaded') setToast({ text: `O cofre ${vaultName(event.path)} foi baixado e está na barra.` })
      else if (event.type === 'bringing') setOutside((now) => now && { ...now, busy: now.busy && { ...now.busy, percent: event.total ? (event.done / event.total) * 100 : 100 } })
      else if (event.type === 'error') setError(event.message)
      else if (event.type === 'changed' && shown.current && event.paths.includes(shown.current.path)) checkShown()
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
  }, [reload, moved, shown, enter, askOutside])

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
    window.addEventListener('beforeunload', flush)
    window.addEventListener('blur', flush)
    return () => {
      window.removeEventListener('beforeunload', flush)
      window.removeEventListener('blur', flush)
    }
  }, [flushAll])

  // Só ao trocar de página: a cada edição a lista é lida de novo, e não pode piscar.
  useEffect(() => setBacklinks([]), [path])
  useEffect(() => {
    if (!path || index.busy) return
    let active = true
    platform.backlinks(path).then((paths) => active && setBacklinks(paths), () => {})
    return () => {
      active = false
    }
  }, [path, index.busy, indexed])

  const showsOutline = rightOpen && rightView === 'outline'
  const showsNotes = rightOpen && rightView === 'notes'
  const readText = useCallback(() => {
    const text = editor.current?.text()
    setSize(text === undefined ? null : countWords(text))
    setHeadings(text !== undefined && showsOutline ? outline(text) : [])
    setMarked(text !== undefined && showsNotes ? notesOf(text) : [])
  }, [showsOutline, showsNotes])
  useEffect(readText, [file, readText])
  const textTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const onEdit = useCallback(() => {
    clearTimeout(textTimer.current)
    textTimer.current = setTimeout(readText, TEXT_DELAY)
  }, [readText])

  /** Um link para um título espera a nota aparecer na tela. */
  const wantedHeading = useRef<{ path: string; heading: string } | null>(null)
  const goToHeading = useCallback(() => {
    const wanted = wantedHeading.current
    const view = editor.current
    if (!wanted || !view || view.file.path !== wanted.path) return
    wantedHeading.current = null
    const same = (text: string) => plain(text).replace(/[[\]|#^\s]+/g, ' ').trim()
    const found = outline(view.text()).find(({ text }) => same(text) === same(wanted.heading))
    if (found) view.goTo(found.pos)
  }, [])
  useEffect(goToHeading, [file, goToHeading])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), TOAST_TIME)
    return () => clearTimeout(timer)
  }, [toast])

  /** Grava as notas abertas e então altera a pasta. Devolve o motivo se não deu certo. */
  const act = useCallback(async (task: () => Promise<void>): Promise<string | null> => {
    const unsaved = await settle()
    if (unsaved) return unsaved
    try {
      await task()
      return null
    } catch (e) {
      return messageOf(e)
    }
  }, [settle])
  const run = useCallback(
    async (task: () => Promise<void>) => {
      setError('')
      const problem = await act(task)
      if (problem) setError(problem)
    },
    [act]
  )

  const reveal = useCallback((folder: string) => {
    setOpenFolders((open) => {
      const next = new Set(open)
      for (let path = folder; path; path = folderOf(path)) next.add(path)
      return next
    })
  }, [])

  /** Cria e abre, com o título pronto para ser escrito. */
  const create = useCallback(
    (path: string, nameIt = true, newTab = false) =>
      run(async () => {
        const created = await platform.createFile(path)
        // Um arquivo apagado pode ter tido o mesmo nome.
        setMode(created, 'edit')
        reveal(folderOf(created))
        const opened = await go((ws) => tabs.openPath(ws, created, newTab))
        setSelected({ path: created, folder: false })
        if (nameIt && opened) editTitle()
      }),
    [run, reveal, go, editTitle]
  )
  const folderHere = selected ? (selected.folder ? selected.path : folderOf(selected.path)) : folderOf(path ?? '')
  const newNotes = settings.newNotesFolder ?? folderHere
  const createNote = (folder: string) => void create(joinPath(folder, 'Sem título.md'))
  const createCanvas = (folder: string) => void create(joinPath(folder, 'Sem título.canvas'))
  const createTimeline = (folder: string) => void create(joinPath(folder, 'Sem título.timeline'))
  const createBase = (folder: string) => void create(joinPath(folder, 'Sem título.base'))
  /** Os arquivos aparecem quando não há nada escrito na busca. */
  const showFiles = () => {
    setLeftOpen(true)
    setQuery('')
  }
  /** A última busca volta selecionada, para escrever por cima. */
  const openSearch = () => {
    flushSync(() => setLeftOpen(true))
    searchInput.current?.select()
  }
  const searchIn = (folder: string) => {
    setQuery(withFolder('', folder))
    setLeftOpen(true)
    searchInput.current?.focus()
  }
  const createFolder = (folder: string) =>
    void run(async () => {
      const created = await platform.createFolder(folder)
      reveal(folder)
      showFiles()
      setSelected({ path: created, folder: true })
      setRenaming(created)
    })

  const moveTo = async (from: string, to: string, before?: string | null) => {
    if (from === to && before === undefined) return
    const { updated, failed } = await platform.move(from, to, before)
    if (failed.length) setError(`Os links não puderam ser atualizados em: ${failed.map(titleOf).join(', ')}.`)
    if (updated) setToast({ text: `Links atualizados em ${plural(updated, 'arquivo', 'arquivos')}.` })
  }
  const rename = (item: TreeItem, name: string) => {
    // A extensão não aparece e não muda. Em arquivos que não são nota nem canvas, ela faz parte do nome.
    const extension = item.folder ? '' : baseOf(item.path).slice(titleOf(item.path).length)
    return act(() => moveTo(item.path, joinPath(folderOf(item.path), name + extension)))
  }
  /** Sem before, vai para o alto da pasta. */
  const moveInto = (from: string, folder: string, before?: string | null) =>
    void run(async () => {
      await moveTo(from, joinPath(folder, baseOf(from)), before)
      reveal(folder)
    })
  const organize = (folder: string, by: Organize, before: string[]) =>
    void run(async () => {
      await platform.organize(folder, by)
      setToast({ text: `${baseOf(folder)}: ${ORGANIZE[by]}.`, undo: () => void run(() => platform.organize(folder, before)) })
    })

  const restore = async (id: string) => {
    const path = await platform.restore(id)
    reveal(folderOf(path))
    setToast({ text: `${titleOf(path)} voltou para ${folderOf(path) || 'a raiz do cofre'}.` })
  }
  const trash = (item: TreeItem) =>
    void run(async () => {
      const id = await platform.trash(item.path)
      await go((ws) => tabs.pathRemoved(ws, item.path))
      setSelected(null)
      setToast({ text: `${titleOf(item.path)} foi para a lixeira.`, undo: () => void run(() => restore(id)) })
    })

  /** As cópias de conflito do cofre, venham deste computador ou de outro. */
  const copies = useMemo(() => files.map(({ path }) => path).filter((path) => conflictOf(path)), [files])
  const discardCopy = (copy: string) =>
    act(async () => {
      await platform.trash(copy)
      await go((ws) => tabs.pathRemoved(ws, copy))
    })
  /** A versão que estava no lugar vai para a lixeira. */
  const applyCopy = (copy: string) =>
    act(async () => {
      const { original } = conflictOf(copy)!
      const id = files.some(({ path }) => path === original) ? await platform.trash(original) : null
      if (id) await go((ws) => tabs.pathRemoved(ws, original))
      try {
        await moveTo(copy, original)
      } catch (error) {
        if (id) await platform.restore(id)
        throw error
      }
    })
  const openSync = () => {
    saveSetting('secao-configuracoes', 'sincronizacao')
    setPicker('settings')
  }

  const itemMenu = (item: TreeItem, renameIt: () => void): MenuState['items'] => [
    ...(item.folder
      ? ([
          { label: 'Nova nota', run: () => createNote(item.path) },
          { label: 'Novo canvas', run: () => createCanvas(item.path) },
          { label: 'Nova timeline', run: () => createTimeline(item.path) },
          { label: 'Nova base', run: () => createBase(item.path) },
          { label: 'Nova pasta', run: () => createFolder(item.path) },
          'line',
          { label: 'Buscar nesta pasta', run: () => searchIn(item.path) }
        ] as const)
      : []),
    { label: 'Renomear', run: renameIt },
    { label: 'Mover para…', run: () => setMoving(item) },
    ...(item.folder ? [] : [{ label: 'Duplicar', run: () => void run(async () => void (await platform.duplicate(item.path))) }]),
    { label: 'Mostrar na pasta', run: () => void run(() => platform.showInFolder(item.path)) },
    'line',
    { label: 'Excluir', run: () => trash(item), danger: true }
  ]
  /** Vale para todas as páginas. A Imagem do Card continua nos cartões. */
  const coversLabel = coversHidden ? 'Mostrar capas em todas as páginas' : 'Ocultar capas em todas as páginas'
  /** Só no menu da nota aberta. */
  const pageMenu: MenuState['items'] = isPage && mode === 'edit'
    ? [
        { label: 'Adicionar ou trocar a capa', run: () => editor.current?.addCover() },
        { label: 'Adicionar ou trocar a Imagem do Card', run: () => editor.current?.addCardImage() },
        { label: coversLabel, run: () => setCoversHidden(!coversHidden) },
        { label: 'Adicionar propriedade', run: () => editor.current?.addProperty() },
        'line'
      ]
    : []
  const treeMenu = (event: React.MouseEvent, item: TreeItem | null) => {
    event.preventDefault()
    event.stopPropagation()
    if (item) setSelected(item)
    const items = item
      ? itemMenu(item, () => setRenaming(item.path))
      : [
          { label: 'Nova nota', run: () => createNote('') },
          { label: 'Novo canvas', run: () => createCanvas('') },
          { label: 'Nova timeline', run: () => createTimeline('') },
          { label: 'Nova base', run: () => createBase('') },
          { label: 'Nova pasta', run: () => createFolder('') }
        ]
    setMenu({ x: event.clientX, y: event.clientY, items })
  }
  // Um comando da paleta pode já ter aberto outra janela.
  const closePicker = useCallback(() => setPicker((now) => (now === picker ? null : now)), [picker])
  const closeMenu = useCallback(() => setMenu(null), [])

  const showInTree = (path: string) => {
    reveal(folderOf(path))
    showFiles()
    setSelected({ path, folder: false })
  }
  const showRight = (view: RightView) => {
    setRightView(view)
    setRightOpen(true)
  }
  const openItem: TreeItem | null = file && path ? { path, folder: false } : null
  const commands: Command[] = [
    { label: 'Nova nota', shortcut: 'Ctrl+N', run: () => createNote(newNotes) },
    { label: 'Novo canvas', run: () => createCanvas(folderHere) },
    { label: 'Nova timeline', run: () => createTimeline(folderHere) },
    { label: 'Nova base', run: () => createBase(folderHere) },
    { label: 'Nova pasta', run: () => createFolder(folderHere) },
    { label: 'Abrir nota', shortcut: 'Ctrl+O', run: () => setPicker('quick') },
    { label: 'Paleta de comandos', shortcut: 'Ctrl+P', run: () => setPicker('commands') },
    {
      label: 'Buscar no cofre',
      shortcut: 'Ctrl+Shift+F',
      run: openSearch
    },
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
          { label: 'Mover para…', run: () => setMoving(openItem) },
          { label: 'Duplicar', run: () => void run(async () => void (await platform.duplicate(openItem.path))) },
          ...(isPage ? (Object.keys(MODES) as PageMode[]).filter((key) => key !== mode).map((key) => ({ label: `Modo de ${MODES[key].label.toLowerCase()}`, run: () => chooseMode(openItem.path, key) })) : []),
          ...(isPage && mode === 'edit'
            ? [
                { label: 'Adicionar propriedade', shortcut: 'Ctrl+;', run: () => editor.current?.addProperty() },
                { label: 'Adicionar ou trocar a capa', run: () => editor.current?.addCover() },
                { label: 'Adicionar ou trocar a Imagem do Card', run: () => editor.current?.addCardImage() }
              ]
            : []),
          { label: 'Mostrar na árvore', run: () => showInTree(openItem.path) },
          { label: 'Mostrar na pasta', run: () => void run(() => platform.showInFolder(openItem.path)) },
          { label: 'Excluir', run: () => trash(openItem) }
        ]
      : []),
    { label: coversLabel, run: () => setCoversHidden(!coversHidden) },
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
    { label: 'Mostrar ou esconder o painel esquerdo', run: () => setLeftOpen(!leftOpen) },
    { label: 'Mostrar ou esconder o painel direito', run: () => setRightOpen(!rightOpen) },
    { label: 'Mostrar links inversos', run: () => showRight('links') },
    { label: 'Mostrar sumário', run: () => showRight('outline') },
    { label: 'Mostrar anotações', run: () => showRight('notes') },
    { label: 'Mostrar tags', run: () => showRight('tags') },
    { label: 'Abrir a lixeira', run: () => setShowTrash(true) },
    { label: 'Criar cofre', run: () => setNewVault(true) },
    { label: 'Trocar de cofre', run: () => setPicker('vaults') },
    { label: 'Mudar a aparência do cofre', run: () => setLooking(vault) },
    { label: 'Configurações', shortcut: 'Ctrl+,', run: () => setPicker('settings') }
  ]

  const onShortcut = (event: KeyboardEvent) => {
    const target = event.target as HTMLElement
    const shortcut = shortcutOf(event)
    const zoom = /^Ctrl\+(Alt\+)?([+\-0])$/.exec(shortcut)
    if (zoom) {
      // Vale em qualquer lugar, até num diálogo. Numa página, só com Alt ele muda o app inteiro.
      event.preventDefault()
      event.stopPropagation()
      const direction = zoom[2] === '+' ? 1 : zoom[2] === '-' ? -1 : 0
      if (isPage && !zoom[1] && !target.closest('dialog')) zoomPage(direction)
      else void platform.zoomApp(direction)
      return
    }
    if (!vault || target.closest('dialog, .name-input, .menu')) return
    // Na árvore e numa base, F2 renomeia o item em foco.
    if (shortcut === 'F2' && target.closest('.row, [role=gridcell]')) return
    // A barra leva à busca, menos quando se está escrevendo.
    const slash = event.key === '/' && !event.ctrlKey && !event.altKey && !event.metaKey && !target.isContentEditable && !target.closest('input, textarea, select')
    const command = slash ? { run: openSearch } : commands.find((command) => command.shortcut === shortcut)
    if (!command) return
    event.preventDefault()
    event.stopPropagation()
    command.run()
  }
  const listeners = useRef({ onShortcut, navigate })
  listeners.current = { onShortcut, navigate }
  useEffect(() => {
    const key = (event: KeyboardEvent) => listeners.current.onShortcut(event)
    // Os botões laterais do mouse.
    const mouse = (event: MouseEvent) => {
      if (event.button === 3) listeners.current.navigate(tabs.goBack)
      if (event.button === 4) listeners.current.navigate(tabs.goForward)
    }
    // Antes do editor, que usa alguns desses atalhos para mover o cursor.
    window.addEventListener('keydown', key, true)
    window.addEventListener('mouseup', mouse)
    return () => {
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('mouseup', mouse)
    }
  }, [])

  const links = useMemo(() => new LinkResolver(files.map((file) => file.path)), [files])
  const resolveLink = useCallback((target: string) => links.resolve(target.split('#')[0]), [links])
  const preview = useMemo(
    () => ({
      imageUrl: (target: string) => {
        const path = links.resolve(target)
        return path && platform.assetUrl(path)
      },
      // Um cartão de texto não tem caminho próprio: vale o do canvas.
      fromMarkdown: (url: string, source?: string) => links.target(url, source || shown.current?.path || ''),
      linkExists: (target: string) => target.trim().startsWith('#') || links.resolve(target) !== null,
      openTag: (tag: string) => {
        setQuery(`#${tag}`)
        setLeftOpen(true)
      },
      openLink: (target: string, newTab: boolean) => {
        if (/^https?:\/\//i.test(target)) return void window.open(target)
        const [name, heading] = [target.split('#')[0], target.split('#').at(-1)!.trim()]
        const path = name.trim() ? links.resolve(name) : shown.current?.path
        if (path) {
          wantedHeading.current = target.includes('#') ? { path, heading } : null
          void openPath(path, newTab).then(goToHeading)
        }
        else {
          const note = name.trim().replace(/\.md$/i, '')
          if (viewOnly(note) || kindOf(note)) setError(`${note} não está no cofre.`)
          else if (note) void create(joinPath(note.includes('/') ? '' : (settings.newNotesFolder ?? ''), `${note}.md`), false, newTab)
        }
      }
    }),
    [links, openPath, create, shown, goToHeading, settings.newNotesFolder, setLeftOpen]
  )

  const notes = useMemo(() => toEntries(files.filter(({ path }) => opensInApp(path))), [files])
  const embeds = useMemo(() => toEntries(files.filter(({ path }) => !opensInApp(path))), [files])
  // O que os cartões e as bases recebem só muda quando o cofre muda. Se mudasse a cada desenho do app, um aviso ou a barra de baixo desenhariam de novo todos os cartões.
  const suggest = useMemo<Suggestions>(
    () => ({
      paths: (text, embed) => findPaths(embed ? [...embeds, ...notes] : notes, recent, text, 50),
      linkTo: (path) => {
        const full = path.replace(/\.md$/i, '')
        const name = baseOf(full)
        return links.resolve(name) === path ? name : full
      },
      headings: async (target) => {
        const path = target.trim() ? links.resolve(target) : null
        if (target.trim() && !path) return []
        const text = path && path !== shown.current?.path ? toEditor((await platform.readFile(path)).text) : (editor.current?.text() ?? '')
        // Numa base, no lugar dos títulos vêm as visualizações.
        if (path && isBase(path)) return parseBase(text).views.map(({ name }) => name)
        return outline(text).map((heading) => heading.text)
      },
      tags: loadTags
    }),
    [embeds, notes, recent, links, shown]
  )
  /** Guarda um arquivo na pasta de anexos. Devolve o caminho. */
  const store = useCallback(async (item: File) => {
    try {
      // O que vem de uma captura de tela se chama sempre image.png.
      const pasted = item.name === 'image.png'
      const now = new Date()
      const stamp = `${new Intl.DateTimeFormat('sv-SE').format(now)} ${now.toTimeString().slice(0, 8).replaceAll(':', '')}`
      return await platform.attach(pasted ? `Imagem ${stamp}.png` : item.name, await item.arrayBuffer())
    } catch (e) {
      setError(`${item.name}: ${messageOf(e)}`)
      return null
    }
  }, [])
  const attach = useCallback(
    async (item: File) => {
      const path = await store(item)
      if (!path) return null
      // O nome basta se nenhum outro arquivo do cofre tiver o mesmo.
      const name = baseOf(path)
      const known = links.resolve(name)
      const link = !known || known === path ? name : path
      return /\.(png|jpe?g|gif|webp|svg)$/i.test(name) ? `![[${link}]]` : `[[${link}]]`
    },
    [store, links]
  )

  /** Troca o nome de uma opção em todas as páginas que a usam. */
  const renameOption = async (key: string, from: string, to: string) => {
    const uses = (item: { key: string; type: string; value: unknown }) => item.key === key && item.type === 'list' && (item.value as string[]).includes(from)
    const paths = [...(await freshPages()).values()].filter(({ props }) => props?.some(uses)).map(({ path }) => path)
    const failed: string[] = []
    for (const path of paths) {
      const change = (text: string) =>
        changeNote(text, (yaml) => {
          const item = readProperties(yaml)?.find(uses)
          return item ? setProperty(yaml, key, renameValue(item.value as string[], from, to), 'list') : yaml
        })
      const text = await (editor.current?.file.path === path ? editor.current.edit(change) : editNote(path, change)).catch(() => null)
      if (text === null) failed.push(path)
    }
    await reloadPages(paths)
    if (failed.length) setError(`A opção não mudou de nome em: ${failed.map(titleOf).join(', ')}.`)
  }
  useLayoutEffect(() => showLists(settings.propertyLists), [settings.propertyLists])
  useLayoutEffect(() => connectLists({ save: (propertyLists) => changeSettings({ propertyLists }), rename: (...change) => void run(() => renameOption(...change)), edit: (key) => setListing(key) }))

  /** A propriedade com a lista de opções aberta para mudar. */
  const [listing, setListing] = useState<string | null>(null)

  /** Renomear e excluir como estão agora, para as bases não receberem funções novas a cada desenho. */
  const acts = useRef({ rename, trash })
  acts.current = { rename, trash }
  /** O que uma base usa do app, numa aba ou dentro de uma página. */
  const baseTools = useMemo<Omit<BaseProps, 'file'>>(
    () => ({
      folders,
      newNotes: settings.newNotesFolder,
      resolve: resolveLink,
      imageUrl: preview.imageUrl,
      openLink: preview.openLink,
      loadTags,
      // A página pode ser a que está na tela, com a base dentro dela.
      editNote: (path, change) => (editor.current?.file.path === path ? editor.current.edit(change) : editNote(path, change)),
      openFile: openPath,
      onRename: (path, name) => acts.current.rename({ path, folder: false }, name),
      onTrash: (path) => acts.current.trash({ path, folder: false }),
      showMenu: setMenu,
      onError: showError
    }),
    [folders, settings.newNotesFolder, resolveLink, preview, editNote, openPath, showError]
  )

  /** Abre outro cofre. Com o que está aberto gravado antes. */
  const change = async (open: () => Promise<string | null>) => {
    try {
      const unsaved = vault && (await settle())
      if (unsaved) return setError(unsaved)
      const next = await open()
      if (next) enter(next)
      return next
    } catch (e) {
      setPicker(null)
      setError(messageOf(e))
    }
  }
  const installUpdate = () => {
    setPicker(null)
    void run(() => platform.installUpdate())
  }
  const vaultMenu = (event: React.MouseEvent, { path, available, outside }: RecentVault) => {
    event.preventDefault()
    const usable = available && !outside
    const at = known.vaults.findIndex((other) => other.path === path)
    setMenu({
      x: event.clientX,
      y: event.clientY,
      items: [
        ...(available && outside ? [{ label: 'Trazer para a pasta dos cofres…', run: () => bringIn(path) }] : []),
        ...(usable ? [{ label: 'Renomear…', run: () => setRenamingVault(path) }, { label: 'Mudar a aparência…', run: () => setLooking(path) }] : []),
        ...(at > 0 ? [{ label: 'Mover para cima', run: () => known.move(path, -1) }] : []),
        ...(at < known.vaults.length - 1 ? [{ label: 'Mover para baixo', run: () => known.move(path, 1) }] : []),
        // A pasta e as notas continuam onde estão.
        ...(path === vault ? [] : [{ label: 'Tirar da lista', run: () => known.forget(path) }]),
        ...(usable ? [{ label: 'Excluir…', danger: true, run: () => setDeletingVault(path) }] : [])
      ]
    })
  }
  /** Um nome recusado é explicado na própria janela. */
  const createVault = async (name: string) => {
    try {
      const unsaved = vault && (await settle())
      if (unsaved) return unsaved
      enter(await platform.createVault(name))
      setNewVault(false)
      return null
    } catch (e) {
      return messageOf(e)
    }
  }
  const renameVault = (from: string) => async (name: string) => {
    let next = from
    const problem = await act(async () => {
      next = await platform.renameVault(from, name)
    })
    if (problem) return problem
    setRenamingVault(null)
    if (next !== from) {
      known.renamed(from, next)
      setLooking((path) => (path === from ? next : path))
      if (from === vault) enter(next)
    }
    return null
  }
  const deleteVault = (path: string) => async () => {
    const problem = await act(() => platform.deleteVault(path))
    if (problem) return problem
    setDeletingVault(null)
    localStorage.removeItem(`cofre:${path}`)
    localStorage.removeItem(`modos:${path}`)
    if (path !== vault) {
      known.reload()
      return null
    }
    await openAnother(path)
    return null
  }
  /** Abre outro cofre da barra no lugar de path. Sem nenhum, volta para o começo. */
  const openAnother = async (path: string) => {
    for (const other of known.vaults) {
      if (other.path === path || !other.available || other.outside) continue
      try {
        enter(await platform.openVault(other.path))
        return
      } catch {
        // A pasta sumiu agora. Tenta o próximo.
      }
    }
    await platform.closeVault()
    setVault(null)
    void restart(tabs.emptyWorkspace())
  }
  const homeChosen = () => {
    setError('')
    known.reload()
    void askOutside().catch(showError)
  }
  const bringIn = (path: string) => setOutside({ paths: [path], open: true, error: '', busy: null })
  /** Um por vez. O que não der certo para a fila, e os já trazidos ficam. */
  const bringVaults = async (paths: string[], move: boolean) => {
    let next: string | null = null
    let problem: string | null = null
    gaveUp.current = false
    for (const path of paths) {
      setOutside((now) => now && { ...now, error: '', busy: { path, percent: 0 } })
      problem = await act(async () => {
        const { path: to, left } = await platform.bringVault(path, move)
        known.renamed(path, to)
        if (!next || path === vault) next = to
        if (left) setError(`O cofre foi trazido, mas a pasta antiga não pôde sair do lugar: ${left}. Ela não é mais usada pelo app.`)
      })
      if (problem) break
      setOutside((now) => now && { ...now, paths: now.paths.filter((other) => other !== path) })
    }
    const missing = outside!.paths.filter((path) => !paths.includes(path))
    setOutside((now) => now && (problem || missing.length ? { ...now, error: problem ?? '', busy: null } : null))
    known.reload()
    // Um erro ao abrir aparece na tela, e o cofre já está no lugar certo.
    if (next && (outside!.open || !vault || paths.includes(vault))) await openPlace(next)
    else if (gaveUp.current && vault && outside!.paths.includes(vault)) await openAnother(vault)
  }
  const openPlace = (path: string) => platform.openVault(path).then(enter, showError)
  const outsideDialog = outside && known.home && (
    <OutsideVaultsDialog
      home={known.home.path}
      outside={outside}
      current={vault}
      onBring={(paths, move) => void bringVaults(paths, move)}
      onCancel={() => void platform.cancelBring()}
      onClose={() => {
        setOutside(null)
        if (outside.busy) {
          gaveUp.current = true
          return void platform.cancelBring()
        }
        // Fora da pasta, nenhum cofre fica aberto.
        if (vault && outside.paths.includes(vault)) void run(() => openAnother(vault))
      }}
    />
  )
  /** Escolhe uma pasta do computador. A que está fora da pasta dos cofres precisa ser trazida antes. */
  const pickVault = async (instead?: string) => {
    try {
      const unsaved = vault && (await settle())
      if (unsaved) return setError(unsaved)
      const found = await platform.pickVault()
      if (!found) return
      if (found.opened) {
        if (instead && found.path !== instead) known.forget(instead)
        return enter(found.path)
      }
      setPicker(null)
      bringIn(found.path)
    } catch (e) {
      setPicker(null)
      showError(e)
    }
  }
  const newVaultDialog = newVault && (
    <NewVaultDialog
      onCreate={createVault}
      onPick={() => {
        setNewVault(false)
        void pickVault()
      }}
      onHome={homeChosen}
      onClose={() => setNewVault(false)}
    />
  )
  const vaultList = (
    <VaultList
      vaults={known.vaults}
      current={vault ?? undefined}
      onShow={known.reload}
      onForget={known.forget}
      onNew={() => {
        setPicker(null)
        setNewVault(true)
      }}
      onOpen={(path) => {
        if (path !== vault && !known.vaults.find((other) => other.path === path)?.outside) return void change(() => platform.openVault(path))
        setPicker(null)
        if (path !== vault) bringIn(path)
      }}
      onPick={(instead) => void pickVault(instead)}
    />
  )

  if (starting || (!vault && known.home === undefined)) return null
  if (!vault) {
    return (
      <main className="welcome">
        <div className="window-bar" />
        <h1>My Notes</h1>
        {known.home?.available ? (
          <>
            <p>Crie um cofre para as suas notas ou abra um que você já tem.</p>
            {vaultList}
          </>
        ) : (
          <HomeChoice home={known.home ?? null} onHome={homeChosen} />
        )}
        {error && <Problem>{error}</Problem>}
        <Presence>{newVaultDialog}</Presence>
        <Presence>{outsideDialog}</Presence>
      </main>
    )
  }

  return (
    <div
      className="shell"
      data-right={rightOpen || undefined}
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
          open={leftOpen}
          vaults={known.vaults}
          current={vault}
          onVault={({ path, available, outside }) => {
            if (path === vault) setLooking(path)
            else if (available && outside) bringIn(path)
            else if (available) void change(() => platform.openVault(path))
            // Na lista dá para localizar a pasta.
            else setPicker('vaults')
          }}
          onVaultMenu={vaultMenu}
          onNewVault={() => setNewVault(true)}
          onToggle={() => setLeftOpen(!leftOpen)}
          onSettings={() => setPicker('settings')}
        />
        <Reveal open={leftOpen} width={leftWidth}>
          <Sidebar
            title={vaultName(vault)}
            width={leftWidth}
            onWidth={setLeftWidth}
            onTrash={() => setShowTrash(true)}
          >
            <SearchBox input={searchInput} query={query} onQuery={setQuery} />
            {query ? (
              <SearchResults input={searchInput} query={query} folders={folders} onQuery={setQuery} indexing={index.busy} onOpen={openPath} />
            ) : (
              <>
                <FileToolbar
                  onNote={() => createNote(newNotes)}
                  onCanvas={() => createCanvas(folderHere)}
                  onTimeline={() => createTimeline(folderHere)}
                  onBase={() => createBase(folderHere)}
                  onFolder={() => createFolder(folderHere)}
                  onCollapse={() => setOpenFolders(new Set())}
                />
                <FileTree
                  files={files}
                  folders={folders}
                  order={order}
                  open={openFolders}
                  whole={wholeFolders}
                  onToggleWhole={(path) =>
                    setWholeFolders((whole) => {
                      const next = new Set(whole)
                      if (!next.delete(path)) next.add(path)
                      return next
                    })
                  }
                  current={path ?? undefined}
                  selected={selected?.path}
                  renaming={renaming}
                  onToggle={(path) =>
                    setOpenFolders((open) => {
                      const next = new Set(open)
                      if (!next.delete(path)) next.add(path)
                      return next
                    })
                  }
                  onSelect={setSelected}
                  onOpen={openPath}
                  onMenu={treeMenu}
                  onRename={(item) => setRenaming(item?.path ?? null)}
                  onSubmitName={rename}
                  onTrash={trash}
                  onMove={moveInto}
                  onOrganize={organize}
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
          <IconButton label="Painel direito" aria-pressed={rightOpen} onClick={() => setRightOpen(!rightOpen)}>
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
            setTitleOfFile(null)
            document.querySelector<HTMLElement>('.cm-content')?.focus()
          }}
          mode={isPage ? mode : null}
          onMode={(next) => chooseMode(path!, next)}
          menu={() => [...pageMenu, ...itemMenu({ path: path!, folder: false }, editTitle)]}
          showMenu={setMenu}
        />
        {error && (
          <Notice text={error}>
            <button onClick={() => setError('')}>Fechar</button>
          </Notice>
        )}
        {!!sync?.gone && (
          <Notice text={`${plural(sync.gone, 'arquivo', 'arquivos')} sumiram da pasta deste cofre. Nada foi apagado no servidor.`}>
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
          {!file ? (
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
          ) : /\.canvas$/i.test(file.path) ? (
            <CanvasOrError
              key={fileKey(file)}
              file={file}
              files={files}
              recent={recent}
              preview={preview}
              suggest={suggest}
              attach={attach}
              store={store}
              borrow={borrow}
              giveBack={giveBack}
              readNote={readNote}
              openFile={openPath}
              showMenu={setMenu}
              onError={showError}
            />
          ) : /\.timeline$/i.test(file.path) ? (
            <TimelineOrError
              key={fileKey(file)}
              file={file}
              files={files}
              recent={recent}
              preview={preview}
              suggest={suggest}
              attach={attach}
              readNote={readNote}
              resolve={resolveLink}
              openFile={openPath}
              showMenu={setMenu}
              onError={showError}
            />
          ) : isBase(file.path) ? (
            <BaseOrError key={fileKey(file)} file={file} {...baseTools} />
          ) : isImage(file.path) ? (
            <ImageView key={fileKey(file)} src={platform.assetUrl(file.path, file.version)} name={titleOf(file.path)} />
          ) : isPdf(file.path) ? (
            <Suspense>
              <PdfView key={fileKey(file)} file={file} name={titleOf(file.path)} />
            </Suspense>
          ) : (
            <Editor
              file={file}
              page={{
                name: titleOf(file.path),
                editing: editingTitle,
                onSubmit: (name) => rename({ path: file.path, folder: false }, name),
                onDone: () => setTitleOfFile(null),
                coversHidden,
                hideCovers: setCoversHidden,
                locked: mode !== 'edit'
              }}
              mode={mode}
              zoom={pageZoom}
              onZoom={zoomPage}
              preview={preview}
              suggest={suggest}
              attach={attach}
              embed={(target, onReady) => <EmbeddedBase target={target} page={file.path} borrow={borrow} giveBack={giveBack} onReady={onReady} {...baseTools} />}
              onReady={(handle) => (editor.current = handle)}
              onEdit={onEdit}
            />
          )}
          </ErrorBoundary>
        </section>
        <StatusBar
          index={index.text}
          sync={sync}
          onSync={openSync}
          update={update}
          onInstall={installUpdate}
          size={file && size}
          links={file && backlinks.length}
          onLinks={() => showRight('links')}
          zoom={isPage ? pageZoom : null}
          onZoom={zoomPage}
        />
      </main>
      <Reveal side="right" open={rightOpen} width={rightWidth}>
        <aside className="right">
          <div className="window-bar" />
          <Splitter side="right" min={rightMin()} width={rightWidth} onChange={setRightWidth} />
          <RightPanel
            view={rightView}
            onView={setRightView}
            path={file ? path : null}
            backlinks={backlinks}
            headings={headings}
            notes={marked}
            onNote={(note) => editor.current?.goTo(note.pos)}
            version={indexed}
            onOpen={openPath}
            onHeading={(heading) => editor.current?.goTo(heading.pos)}
            onTag={preview.openTag}
            onLink={preview.openLink}
          />
        </aside>
      </Reveal>
      <Presence>
        {picker === 'quick' && (
          <QuickOpen
            files={files}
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
            {vaultList}
          </Dialog>
        )}
      </Presence>
      <Presence>{listing !== null && <OptionsDialog name={listing} onClose={() => setListing(null)} />}</Presence>
      <Presence>{newVaultDialog}</Presence>
      <Presence>{outsideDialog}</Presence>
      <Presence>
        {renamingVault && <RenameVaultDialog path={renamingVault} onRename={renameVault(renamingVault)} onClose={() => setRenamingVault(null)} />}
      </Presence>
      <Presence>
        {deletingVault && <DeleteVaultDialog path={deletingVault} current={deletingVault === vault} onDelete={deleteVault(deletingVault)} onClose={() => setDeletingVault(null)} />}
      </Presence>
      <Presence>
        {lookingAt && <LookDialog vault={lookingAt} onChange={(look) => known.setLook(lookingAt.path, look)} onRename={renameVault(lookingAt.path)} onClose={() => setLooking(null)} />}
      </Presence>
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
                  onUse={applyCopy}
                  onDiscard={discardCopy}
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
            onHome={homeChosen}
            onLook={() => {
              setPicker(null)
              setLooking(vault)
            }}
            onClose={closePicker}
          />
        )}
      </Presence>
      {menu && <Menu {...menu} onClose={closeMenu} />}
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

const keys = new WeakMap<OpenFile, number>()
let nextKey = 0
function fileKey(file: OpenFile) {
  if (!keys.has(file)) keys.set(file, nextKey++)
  return keys.get(file)
}
