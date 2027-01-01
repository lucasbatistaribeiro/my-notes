import { type ReactNode, useEffect, useInsertionEffect, useRef } from 'react'
import { useLeaving } from './Presence'

interface Props {
  title: string
  onClose(): void
  children: ReactNode
}
interface DialogProps extends Props {
  /** O anchor-name do botão que a abriu: ela fica embaixo dele, e o que ela muda continua à vista. */
  under?: string
}

/** Uma janela sobre o app. Dentro de Presence, ela sai com animação. */
export function useModal(onClose: () => void) {
  const box = useRef<HTMLDialogElement>(null)
  const leaving = useLeaving(box)
  useEffect(() => {
    box.current!.showModal()
    // showModal leva o foco para o primeiro botão.
    box.current!.querySelector<HTMLElement>('input, textarea, [data-focus]')?.focus()
  }, [])
  // Fecha antes de qualquer campo novo pedir o foco: com ela aberta, o resto do app não o recebe.
  useInsertionEffect(() => {
    if (leaving) box.current!.close()
  }, [leaving])
  return { ref: box, onClose: () => leaving || onClose() }
}

/** Uma página sobre a janela inteira. Esc fecha. */
export const PageDialog = ({ title, onClose, children }: Props) => (
  <dialog {...useModal(onClose)} className="page" aria-label={title}>
    <div className="window-bar">{title}</div>
    {children}
  </dialog>
)

export const Dialog = ({ title, under, onClose, children }: DialogProps) => (
  <dialog {...useModal(onClose)} className={under && 'under'} style={{ positionAnchor: under }} aria-label={title} onClick={(event) => event.target === event.currentTarget && onClose()}>
    <div className="dialog">
      <div className="dialog-title">
        <h2>{title}</h2>
        <button onClick={onClose}>Fechar</button>
      </div>
      {children}
    </div>
  </dialog>
)
