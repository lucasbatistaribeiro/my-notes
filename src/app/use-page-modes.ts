/** As páginas fora do modo de edição. Fica neste computador, uma lista por cofre. */
import { useEffect, useMemo, useState } from 'react'
import { type PageMode, readModes } from '../editor/lock'
import { readSetting, saveSetting } from '../ui/settings'
import { movedPath } from '../vault/names'

export function usePageModes(vault: string | null) {
  const [modes, setModes] = useState<Record<string, PageMode>>({})
  useEffect(() => {
    if (vault) saveSetting(`modos:${vault}`, modes)
  }, [vault, modes])
  const actions = useMemo(
    () => ({
      setMode: (path: string, mode: PageMode) => setModes(({ [path]: _, ...others }) => (mode === 'edit' ? others : { ...others, [path]: mode })),
      modesMoved: (from: string, to: string) => setModes((modes) => Object.fromEntries(Object.entries(modes).map(([path, mode]) => [movedPath(path, from, to), mode]))),
      /** Os que outro cofre tinha da última vez. */
      loadModes: (root: string) => setModes(readModes(readSetting(`modos:${root}`)))
    }),
    []
  )
  return { modes, ...actions }
}
