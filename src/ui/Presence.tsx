import { createContext, Fragment, type ReactNode, type RefObject, useCallback, useContext, useLayoutEffect, useReducer, useRef } from 'react'

/** Quem está saindo avisa por aqui que já pode sumir. null: não está saindo. */
const Leaving = createContext<(() => void) | null>(null)

/** Segura na tela o que deixou de existir, como estava, até a animação de saída acabar. */
export function Presence({ children }: { children: ReactNode }) {
  const present = !!children
  const last = useRef<ReactNode>(null)
  const here = useRef(false)
  const turn = useRef(0)
  const [, refresh] = useReducer((n: number) => n + 1, 0)
  // Aberto de novo durante a saída, começa do zero.
  if (present && !here.current) turn.current++
  if (present) last.current = children
  here.current = present
  const gone = useCallback(() => {
    if (here.current) return
    last.current = null
    refresh()
  }, [])
  if (!last.current) return null
  return (
    <Leaving value={present ? null : gone}>
      <Fragment key={turn.current}>{last.current}</Fragment>
    </Leaving>
  )
}

/** Diz se o elemento está saindo. O CSS faz a animação, e no fim dela ele some. */
export function useLeaving(box: RefObject<HTMLElement | null>): boolean {
  const gone = useContext(Leaving)
  useLayoutEffect(() => {
    if (!gone) return
    let back = false
    void Promise.allSettled(box.current!.getAnimations().map((animation) => animation.finished)).then(() => back || gone())
    return () => void (back = true)
  }, [gone, box])
  return gone !== null
}
