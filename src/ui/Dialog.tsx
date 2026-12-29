import { type ReactNode, useEffect, useRef } from 'react'

interface Props {
  title: string
  onClose(): void
  children: ReactNode
}

function useModal() {
  const box = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    box.current!.showModal()
    // showModal leva o foco para o primeiro botão.
    box.current!.querySelector<HTMLElement>('input, textarea, [data-focus]')?.focus()
  }, [])
  return box
}

interface PageProps extends Omit<Props, 'children'> {
  /** leave fecha com a animação. Com uma ação, ela acontece no lugar de onClose. */
  children(leave: (then?: () => void) => void): ReactNode
}

/** Uma página sobre a janela inteira. Esc fecha. */
export function PageDialog({ title, onClose, children }: PageProps) {
  const box = useModal()
  const next = useRef<(() => void) | undefined>(undefined)
  const leave = (then?: () => void) => {
    next.current = then
    box.current!.close()
  }
  // O CSS mantém a página na tela enquanto ela some, já sem receber cliques.
  const closed = async () => {
    await Promise.allSettled(box.current!.getAnimations().map((animation) => animation.finished))
    ;(next.current ?? onClose)()
  }
  return (
    <dialog ref={box} className="page" aria-label={title} onClose={() => void closed()}>
      <div className="window-bar">{title}</div>
      {children(leave)}
    </dialog>
  )
}

export function Dialog({ title, onClose, children }: Props) {
  const box = useModal()
  return (
    <dialog ref={box} aria-label={title} onClose={onClose} onClick={(event) => event.target === box.current && onClose()}>
      <div className="dialog">
        <div className="dialog-title">
          <h2>{title}</h2>
          <button onClick={onClose}>Fechar</button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
