import { size } from './tokens'
import { useRef } from 'react'


/** Borda que muda a largura de um painel, com o mouse ou com as setas. */
export function Splitter({ side, width, min = size('column'), onChange }: { side: 'left' | 'right'; width: number; min?: number; onChange(width: number): void }) {
  const clamp = (width: number) => Math.min(size('panel-max'), Math.max(min, Math.round(width)))
  const start = useRef<{ x: number; width: number } | null>(null)
  const direction = side === 'left' ? 1 : -1
  return (
    <div
      className={`splitter ${side}`}
      role="separator"
      aria-orientation="vertical"
      aria-label="Largura do painel"
      aria-valuenow={width}
      aria-valuemin={min}
      aria-valuemax={size('panel-max')}
      tabIndex={0}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId)
        start.current = { x: event.clientX, width }
      }}
      onPointerMove={(event) => start.current && onChange(clamp(start.current.width + direction * (event.clientX - start.current.x)))}
      onLostPointerCapture={() => (start.current = null)}
      onKeyDown={(event) => {
        const step = event.key === 'ArrowRight' ? 16 : event.key === 'ArrowLeft' ? -16 : 0
        if (step && !event.altKey) onChange(clamp(width + direction * step))
      }}
    />
  )
}
