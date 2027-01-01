import { useEffect, useLayoutEffect, useRef, useState } from 'react'

interface ColorItem {
  label: string
  colors: { value: string; label: string; css: string }[]
  /** undefined: sem cor. null: os itens têm cores diferentes. */
  current: string | undefined | null
  /** Sem a opção de ficar sem cor. */
  required?: boolean
  choose(value: string | undefined): void
}
export type MenuItem = { label: string; run(): void; danger?: boolean; checked?: boolean; shortcut?: string } | ColorItem | 'line'
export interface MenuState {
  x: number
  y: number
  /** Abre para cima do ponto. */
  above?: boolean
  items: MenuItem[]
}

export function Menu({ x, y, above, items, onClose }: MenuState & { onClose(): void }) {
  const box = useRef<HTMLDivElement>(null)
  /** Onde estava o foco antes de o menu abrir. */
  const opener = useRef<HTMLElement | null>(null)
  const [place, setPlace] = useState({ left: x, top: y })

  useLayoutEffect(() => {
    opener.current ??= document.activeElement as HTMLElement | null
    const { width, height } = box.current!.getBoundingClientRect()
    setPlace({ left: Math.max(4, Math.min(x, innerWidth - width - 4)), top: Math.max(4, Math.min(above ? y - height : y, innerHeight - height - 4)) })
    box.current!.querySelector('button')?.focus()
  }, [x, y, above])

  // Quando fecha, o foco volta para o que a abriu, a não ser que o item escolhido já o tenha levado para outro lugar.
  useLayoutEffect(() => {
    const menu = box.current!
    const before = opener.current
    return () => {
      const now = document.activeElement
      if ((!now || now === document.body || menu.contains(now)) && before?.isConnected) before.focus({ preventScroll: true })
    }
  }, [])

  useEffect(() => {
    const outside = (event: PointerEvent) => !box.current?.contains(event.target as Node) && onClose()
    window.addEventListener('pointerdown', outside, true)
    window.addEventListener('blur', onClose)
    return () => {
      window.removeEventListener('pointerdown', outside, true)
      window.removeEventListener('blur', onClose)
    }
  }, [onClose])

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape' || event.key === 'Tab') {
      event.preventDefault()
      return onClose()
    }
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
    if (!step) return
    event.preventDefault()
    const buttons = [...box.current!.querySelectorAll('button')]
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement)
    buttons[(at + step + buttons.length) % buttons.length].focus()
  }

  return (
    <div className="menu surface" role="menu" ref={box} style={place} onKeyDown={onKeyDown}>
      {items.map((item, i) =>
        item === 'line' ? (
          <hr key={i} />
        ) : 'colors' in item ? (
          <div key={item.label} className={item.required ? 'swatches many' : 'swatches'} role="group" aria-label={item.label}>
            {[...(item.required ? [] : [{ value: undefined, label: 'Sem cor', css: 'transparent' }]), ...item.colors].map(({ value, label, css }) => (
              <button
                key={label}
                role="menuitemradio"
                aria-checked={item.current === value}
                aria-label={label}
                title={label}
                style={{ background: css }}
                onClick={() => {
                  onClose()
                  item.choose(value)
                }}
              />
            ))}
          </div>
        ) : (
          <button
            key={item.label}
            role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
            aria-checked={item.checked}
            aria-keyshortcuts={item.shortcut?.replace('Ctrl', 'Control')}
            className={item.danger ? 'danger' : undefined}
            onClick={() => {
              onClose()
              item.run()
            }}
          >
            {item.label}
            {/* O atalho vem do CSS para não fazer parte do nome do item. */}
            {item.shortcut && <kbd data-keys={item.shortcut} />}
          </button>
        )
      )}
    </div>
  )
}
