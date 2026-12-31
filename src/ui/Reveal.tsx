import { ease, space, time } from './tokens'
import { type CSSProperties, type ReactNode, useLayoutEffect, useRef, useState } from 'react'

interface Props {
  /** O lado da janela para onde ele se esconde. */
  side?: 'left' | 'right'
  open: boolean
  /** A largura do painel, sem o espaço ao lado dele. */
  width: number
  children: ReactNode
}
// O mesmo espaço entre os painéis, em app.css.

/** Um painel que desliza ao abrir e fechar. Mudar a largura não tem animação, para acompanhar o mouse. */
export function Reveal({ side = 'left', open, width, children }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const before = useRef(open)
  const moving = useRef<Animation | null>(null)
  // Ao fechar, o painel só sai da tela no fim da animação.
  const [mounted, setMounted] = useState(open)
  if (open && !mounted) setMounted(true)

  useLayoutEffect(() => {
    if (before.current === open) return
    before.current = open
    const element = box.current!
    const full = width + space('offset-s')
    // Um clique no meio do caminho volta de onde o painel está.
    const from = moving.current ? element.getBoundingClientRect().width : open ? 0 : full
    moving.current?.cancel()
    element.dataset.moving = ''
    const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : time('move')
    const animation = element.animate([{ '--slide': `${from}px` }, { '--slide': `${open ? full : 0}px` }], { duration, easing: ease() })
    moving.current = animation
    animation.onfinish = () => {
      moving.current = null
      // Ao fechar, o corte continua até o painel sair: sem ele, o painel apareceria inteiro por um quadro.
      if (open) delete element.dataset.moving
      else setMounted(false)
    }
  }, [open, width])

  if (!mounted) return null
  return (
    <div ref={box} className={`reveal ${side}`} inert={!open} style={{ '--slide': `${open ? width + space('offset-s') : 0}px`, '--panel': `${width}px` } as CSSProperties}>
      {children}
    </div>
  )
}
