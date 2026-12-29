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

/** Uma página sobre a janela inteira. Esc fecha. */
export const PageDialog = ({ title, onClose, children }: Props) => (
  <dialog ref={useModal()} className="page" aria-label={title} onClose={onClose}>
    <div className="window-bar">{title}</div>
    {children}
  </dialog>
)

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
