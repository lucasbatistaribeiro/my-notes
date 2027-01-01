/** O que está aberto, escolhido e sendo renomeado na árvore de arquivos. */
import { useMemo, useState } from 'react'
import { folderOf, movedPath } from '../vault/names'
import type { TreeItem } from './FileTree'

type Paths = ReadonlySet<string>

const toggled = (path: string) => (paths: Paths) => {
  const next = new Set(paths)
  if (!next.delete(path)) next.add(path)
  return next
}

export function useTree() {
  const [openFolders, setOpenFolders] = useState<Paths>(new Set())
  /** As pastas com muitos itens que mostram todos. */
  const [wholeFolders, setWholeFolders] = useState<Paths>(new Set())
  const [selected, setSelected] = useState<TreeItem | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)

  const actions = useMemo(
    () => ({
      setSelected,
      setRenaming,
      toggle: (path: string) => setOpenFolders(toggled(path)),
      toggleWhole: (path: string) => setWholeFolders(toggled(path)),
      collapse: () => setOpenFolders(new Set()),
      /** Abre a pasta e as de cima dela. */
      reveal: (folder: string) =>
        setOpenFolders((open) => {
          const next = new Set(open)
          for (let path = folder; path; path = folderOf(path)) next.add(path)
          return next
        }),
      moved(from: string, to: string) {
        const follow = (paths: Paths) => new Set([...paths].map((path) => movedPath(path, from, to)))
        setOpenFolders(follow)
        setWholeFolders(follow)
        setSelected((item) => item && { ...item, path: movedPath(item.path, from, to) })
      },
      /** Começa de novo, em outro cofre. */
      reset() {
        setOpenFolders(new Set())
        setWholeFolders(new Set())
        setSelected(null)
        setRenaming(null)
      }
    }),
    []
  )
  return { openFolders, wholeFolders, selected, renaming, ...actions }
}
