/** As páginas em cards: a Imagem do Card, o nome e as propriedades visíveis. Um clique abre a página. */
import { border, size, space } from '../ui/tokens'
import { type ReactNode, type RefObject, useLayoutEffect, useMemo, useState } from 'react'
import { PropertyIcon } from '../ui/PropertyInput'
import { VirtualList } from '../ui/VirtualList'
import { cardImageOf, imageIn } from '../vault/cover'
import type { BaseData, CardOptions } from './base-doc'
import { CellValue } from './Cell'
import { shownAt, valueAt } from './columns'
import type { Column } from './dialogs'
import { isEmpty, Link, type Scope, toText } from './expression'

// As mesmas medidas de base.css.

interface Cover {
  /** A propriedade de onde ela veio, que não precisa aparecer de novo. */
  id: string
  target?: string
  color?: string
}

function coverFor(scope: Scope, image: string | null): Cover | null {
  if (image) {
    const value = valueAt(image, scope)
    const first = Array.isArray(value) ? (value[0] ?? null) : value
    const text = first instanceof Error ? '' : first instanceof Link ? first.target : toText(first).trim()
    if (/^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(text)) return { id: image, color: text }
    const target = imageIn(text)
    if (target) return { id: image, target }
  }
  const cover = cardImageOf(scope.page.props ?? [])
  return cover && { id: `note.${cover.key}`, target: cover.target }
}

interface Props {
  ref: RefObject<HTMLDivElement | null>
  label: string
  rows: Scope[]
  options: CardOptions
  /** As propriedades visíveis, sem o nome. */
  columns: Column[]
  formats: BaseData['formats']
  /** A página que precisa estar na tela. */
  show: number
  imageUrl(target: string): string | null
  openLink(target: string, newTab: boolean): void
  nameOf(scope: Scope): ReactNode
  onOpen(path: string, newTab: boolean): void
  onMenu(event: React.MouseEvent, path: string): void
  children: ReactNode
}

export function Cards({ ref, label, rows, options, columns, formats, show, imageUrl, openLink, nameOf, onOpen, onMenu, children }: Props) {
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const box = ref.current!
    setWidth(box.clientWidth)
    const observer = new ResizeObserver(() => setWidth(box.clientWidth))
    observer.observe(box)
    return () => observer.disconnect()
  }, [ref])

  const room = Math.max(options.size, width - size('bar-height'))
  const across = Math.max(1, Math.floor((room + space('gap-l')) / (options.size + space('gap-l'))))
  const lines = useMemo(() => Array.from({ length: Math.ceil(rows.length / across) }, (_, i) => rows.slice(i * across, (i + 1) * across)), [rows, across])
  // Todos têm a mesma altura. Se nenhuma página tem imagem, o espaço dela não aparece.
  const covers = useMemo(() => rows.some((scope) => coverFor(scope, options.image)), [rows, options.image])
  const image = covers ? Math.round(((room + space('gap-l')) / across - space('gap-l')) * options.ratio) : 0
  const height = image + size('bar-height') + columns.length * size('row-height') + space('gap-s') + 2 * border()

  const card = (scope: Scope) => {
    const { path } = scope.page
    const cover = covers ? coverFor(scope, options.image) : null
    const url = cover?.target && imageUrl(cover.target)
    return (
      <div key={path} role="listitem" className="card base-card" onClick={(event) => onOpen(path, event.ctrlKey)} onContextMenu={(event) => onMenu(event, path)}>
        {covers && (
          <div className="base-card-image" style={{ height: image, background: cover?.color }}>
            {url && <img className={options.contain ? 'whole' : undefined} src={url} alt="" draggable={false} />}
          </div>
        )}
        <div className="base-card-name">{nameOf(scope)}</div>
        <dl>
          {columns.map(({ id, label, type }) => {
            const value = id === cover?.id ? null : shownAt(id, scope, formats.get(id))
            if (!(value instanceof Error) && isEmpty(value)) return null
            return (
              <div key={id}>
                <dt title={label}>
                  <PropertyIcon name={id.slice(id.indexOf('.') + 1)} type={type} />
                  <span className="ellipsis">{label}</span>
                </dt>
                <dd>
                  <CellValue id={id} value={value} format={formats.get(id)} onOpen={openLink} />
                </dd>
              </div>
            )
          })}
        </dl>
      </div>
    )
  }

  return (
    <div ref={ref} className="base-cards" role="list" aria-label={label}>
      <VirtualList
        items={lines}
        rowHeight={height + space('gap-l')}
        show={show < 0 ? -1 : Math.floor(show / across)}
        render={(line) => (
          <div key={line[0].page.path} className="base-cards-row" style={{ height: height + space('gap-l'), gridTemplateColumns: `repeat(${across}, minmax(0, 1fr))` }}>
            {line.map(card)}
          </div>
        )}
      />
      {children}
    </div>
  )
}
