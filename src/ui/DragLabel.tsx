import { space } from './tokens'
import { type ReactNode, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'

/** No lugar da imagem do sistema, que é transparente demais e não segue o tema. */
const nothing = new Image()
nothing.src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'
export const hideDragImage = (data: DataTransfer) => data.setDragImage(nothing, 0, 0)

/** A etiqueta que acompanha o mouse enquanto algo é arrastado. Chama onEnd quando o arrasto acaba. */
export function DragLabel({ children, onEnd }: { children: ReactNode; onEnd(): void }) {
  const box = useRef<HTMLDivElement>(null)
  const end = useRef(onEnd)
  end.current = onEnd
  useEffect(() => {
    const listening = new AbortController()
    const on = <K extends keyof WindowEventMap>(kind: K, run: (event: WindowEventMap[K]) => void) =>
      window.addEventListener(kind, run, { capture: true, signal: listening.signal })
    const hide = (hidden: boolean) => box.current!.toggleAttribute('hidden', hidden)
    on('dragover', ({ clientX, clientY }) => {
      box.current!.style.translate = `${clientX + space('offset-l')}px ${clientY - space('offset-l')}px`
      hide(false)
    })
    // Sem destino, o mouse saiu da janela.
    on('dragleave', (event) => event.relatedTarget === null && hide(true))
    on('drop', () => end.current())
    on('dragend', () => end.current())
    // A lista pode ter desmontado a linha de origem, e aí o dragend não chega. O mouse só volta a andar depois do arrasto.
    on('pointermove', () => end.current())
    return () => listening.abort()
  }, [])
  return createPortal(
    <div ref={box} className="drag-label" hidden aria-hidden="true">
      {children}
    </div>,
    document.body
  )
}
