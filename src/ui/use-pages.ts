import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import type { PageInfo } from '../platform'
import { currentKnown, currentPages, type Pages, watchMoves, watchPages, watchSome } from './pages-store'

/** As páginas do cofre, as mesmas para todas as telas. null enquanto a primeira leitura não chega. onMoved: algo mudou de nome ou de pasta. */
export function usePages(onMoved: (from: string, to: string) => void, onError: (error: unknown) => void): Pages | null {
  const calls = useRef({ onMoved, onError })
  calls.current = { onMoved, onError }
  const watch = useRef((watcher: () => void) => watchPages(watcher, (error) => calls.current.onError(error))).current
  useEffect(() => watchMoves((from, to) => calls.current.onMoved(from, to)), [])
  return useSyncExternalStore(watch, currentPages)
}

/**
 * Só estas páginas, em dia, sem ler o cofre inteiro por causa delas. Vêm as que o índice já respondeu, e null é uma que o cofre não tem.
 * paths: a mesma lista enquanto as páginas forem as mesmas. Comparar o conteúdo a cada desenho pesaria numa lista grande.
 */
export function usePagesAt(paths: readonly string[], onError: (error: unknown) => void): ReadonlyMap<string, PageInfo | null> {
  const fail = useRef(onError)
  fail.current = onError
  const watch = useMemo(() => (watcher: () => void) => watchSome(paths, watcher, (error) => fail.current(error)), [paths])
  const known = useSyncExternalStore(watch, currentKnown)
  return useMemo(() => {
    const found = new Map<string, PageInfo | null>()
    for (const path of paths) {
      const page = known.at(path)
      if (page !== undefined) found.set(path, page)
    }
    return found
  }, [known, paths])
}
