import { type ReactNode, useLayoutEffect, useRef, useState } from 'react'

const MARGIN = 10

interface Props<T> {
  items: T[]
  rowHeight: number
  /** start: a linha por onde o Tab entra, que é a de entry ou, se ela não está montada, a primeira que está. */
  render(item: T, index: number, start: boolean): ReactNode
  /** Traz esta linha para a tela quando ela muda. */
  show?: number
  entry?: number
  /** Fica parado no alto, com a altura de uma linha. */
  header?: ReactNode
}

/** Lista que monta só as linhas visíveis. */
export function VirtualList<T>({ items, rowHeight, render, show = -1, entry = -1, header }: Props<T>) {
  const box = useRef<HTMLDivElement>(null)
  const [top, setTop] = useState(0)
  const [height, setHeight] = useState(600)
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => setHeight(entry.contentRect.height))
    observer.observe(box.current!)
    return () => observer.disconnect()
  }, [])
  const headerHeight = header ? rowHeight : 0
  useLayoutEffect(() => {
    if (show < 0) return
    const list = box.current!
    const y = show * rowHeight
    const room = list.clientHeight - headerHeight
    if (y < list.scrollTop || y + rowHeight > list.scrollTop + room) list.scrollTop = y - room / 2
  }, [show, rowHeight, headerHeight])
  const first = Math.max(0, Math.floor(top / rowHeight) - MARGIN)
  const last = Math.min(items.length, Math.ceil((top + height) / rowHeight) + MARGIN)
  const way = entry >= first && entry < last ? entry : first
  return (
    <div className="list" ref={box} onScroll={(event) => setTop(event.currentTarget.scrollTop)}>
      {header}
      <div style={{ height: items.length * rowHeight, position: 'relative' }}>
        <div style={{ position: 'absolute', inset: 0, top: first * rowHeight, bottom: 'auto' }}>
          {items.slice(first, last).map((item, i) => render(item, first + i, first + i === way))}
        </div>
      </div>
    </div>
  )
}
