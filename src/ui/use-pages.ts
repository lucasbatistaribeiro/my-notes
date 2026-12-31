import { useEffect, useRef, useSyncExternalStore } from 'react'
import { currentPages, type Pages, watchMoves, watchPages } from './pages-store'

/** As páginas do cofre, as mesmas para todas as telas. null enquanto a primeira leitura não chega. onMoved: algo mudou de nome ou de pasta. */
export function usePages(onMoved: (from: string, to: string) => void, onError: (error: unknown) => void): Pages | null {
  const calls = useRef({ onMoved, onError })
  calls.current = { onMoved, onError }
  const watch = useRef((watcher: () => void) => watchPages(watcher, (error) => calls.current.onError(error))).current
  useEffect(() => watchMoves((from, to) => calls.current.onMoved(from, to)), [])
  return useSyncExternalStore(watch, currentPages)
}
