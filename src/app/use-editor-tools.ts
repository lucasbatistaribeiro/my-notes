/** O que as telas recebem do app: links, sugestões, anexos e o que uma base usa. */
import { type RefObject, useCallback, useEffect, useMemo, useRef } from 'react'
import type { BaseProps } from '../base/Base'
import { parseBase } from '../base/base-doc'
import type { Suggestions } from '../editor/complete'
import type { EditorHandle } from '../editor/Editor'
import { type FileEntry, platform } from '../platform'
import type { MenuState } from '../ui/Menu'
import type { OpenFile } from '../ui/open-file'
import { findPaths, toEntries } from '../vault/find'
import { LinkResolver } from '../vault/links'
import { baseOf, isBase, joinPath, kindOf, opensInApp, opensOutside, plain, viewOnly } from '../vault/names'
import { outline } from '../vault/outline'
import { toEditor } from '../vault/text'
import type { FileActions } from './use-file-actions'
import { messageOf } from './use-workspace'

/** As tags do cofre, das mais usadas para as menos. */
const loadTags = async () => (await platform.tags()).sort((a, b) => b.count - a.count).map(({ tag }) => tag)

interface Options {
  files: FileEntry[]
  folders: string[]
  recent: string[]
  newNotesFolder: string | null
  file: OpenFile | null
  shown: RefObject<OpenFile | null>
  editor: RefObject<EditorHandle | null>
  actions: Pick<FileActions, 'create' | 'rename' | 'trash'>
  openPath(path: string, newTab?: boolean): Promise<boolean>
  editNote: BaseProps['editNote']
  searchTag(tag: string): void
  showMenu(menu: MenuState): void
  setError(message: string): void
  onError(error: unknown): void
}

/** Nada aqui muda a cada desenho do app: isso desenharia de novo todos os cartões. */
export function useEditorTools({ files, folders, recent, newNotesFolder, file, shown, editor, actions: { create, rename, trash }, openPath, editNote, searchTag, showMenu, setError, onError }: Options) {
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
  }, [editor])
  useEffect(goToHeading, [file, goToHeading])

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
      openTag: searchTag,
      openLink: (target: string, newTab: boolean) => {
        if (opensOutside(target)) return void window.open(target)
        const [name, heading] = [target.split('#')[0], target.split('#').at(-1)!.trim()]
        const path = name.trim() ? links.resolve(name) : shown.current?.path
        if (path) {
          wantedHeading.current = target.includes('#') ? { path, heading } : null
          void openPath(path, newTab).then(goToHeading)
        }
        else {
          const note = name.trim().replace(/\.md$/i, '')
          if (viewOnly(note) || kindOf(note)) setError(`${note} não está no cofre.`)
          else if (note) void create(joinPath(note.includes('/') ? '' : (newNotesFolder ?? ''), `${note}.md`), false, newTab)
        }
      }
    }),
    [links, openPath, create, shown, goToHeading, newNotesFolder, searchTag, setError]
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
    [embeds, notes, recent, links, shown, editor]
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
  }, [setError])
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

  /** Renomear e excluir como estão agora, para as bases não receberem funções novas a cada desenho. */
  const acts = useRef({ rename, trash })
  acts.current = { rename, trash }
  /** O que uma base usa do app, numa aba ou dentro de uma página. */
  const baseTools = useMemo<Omit<BaseProps, 'file'>>(
    () => ({
      folders,
      newNotes: newNotesFolder,
      resolve: resolveLink,
      imageUrl: preview.imageUrl,
      openLink: preview.openLink,
      loadTags,
      // A página pode ser a que está na tela, com a base dentro dela.
      editNote: (path, change) => (editor.current?.file.path === path ? editor.current.edit(change) : editNote(path, change)),
      openFile: openPath,
      onRename: (path, name) => acts.current.rename({ path, folder: false }, name),
      onTrash: (path) => acts.current.trash({ path, folder: false }),
      showMenu,
      onError
    }),
    [folders, newNotesFolder, resolveLink, preview, editNote, openPath, showMenu, onError, editor]
  )

  return { preview, suggest, attach, store, resolveLink, baseTools }
}
