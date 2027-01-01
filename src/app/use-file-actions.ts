/** Criar, mover, renomear e excluir, com as notas abertas gravadas antes. */
import { useCallback } from 'react'
import { type FileEntry, platform } from '../platform'
import type { PageMode } from '../editor/lock'
import { baseOf, conflictOf, folderOf, joinPath, plural, titleOf } from '../vault/names'
import { ORGANIZE, type Organize } from '../vault/order'
import type { TreeItem } from './FileTree'
import * as tabs from './tabs'
import type { useTree } from './use-tree'
import { messageOf, type useWorkspace } from './use-workspace'

export interface ToastState {
  text: string
  undo?: () => void
}
interface Options {
  files: FileEntry[]
  workspace: Pick<ReturnType<typeof useWorkspace>, 'go' | 'settle'>
  tree: Pick<ReturnType<typeof useTree>, 'reveal' | 'setSelected' | 'setRenaming'>
  setMode(path: string, mode: PageMode): void
  /** O título da página aberta fica pronto para ser escrito. */
  editTitle(): void
  showFiles(): void
  setError(message: string): void
  setToast(toast: ToastState | null): void
}
export type FileActions = ReturnType<typeof useFileActions>

export function useFileActions({ files, workspace: { go, settle }, tree: { reveal, setSelected, setRenaming }, setMode, editTitle, showFiles, setError, setToast }: Options) {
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
    [act, setError]
  )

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
    [run, reveal, go, editTitle, setMode, setSelected]
  )
  const createNote = (folder: string) => void create(joinPath(folder, 'Sem título.md'))
  const createCanvas = (folder: string) => void create(joinPath(folder, 'Sem título.canvas'))
  const createTimeline = (folder: string) => void create(joinPath(folder, 'Sem título.timeline'))
  const createBase = (folder: string) => void create(joinPath(folder, 'Sem título.base'))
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
  const duplicate = (path: string) => void run(async () => void (await platform.duplicate(path)))
  const showInFolder = (path: string) => void run(() => platform.showInFolder(path))

  return { act, run, create, createNote, createCanvas, createTimeline, createBase, createFolder, rename, moveInto, organize, restore, trash, discardCopy, applyCopy, duplicate, showInFolder }
}
