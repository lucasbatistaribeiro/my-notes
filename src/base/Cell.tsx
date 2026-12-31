/** O que aparece dentro de uma célula, e o campo para mudar o valor. */
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { hasOptions, PropertyInput } from '../ui/PropertyInput'
import { Tag } from '../ui/Tag'
import type { Property, PropertyValue } from '../vault/properties'
import { formatNumber, type NumberFormat } from './number-format'
import { DateValue, formatDate, isEmpty, Link, toText, type Value } from './expression'

const URL = /^https?:\/\/\S+$/i

/** Um botão, para abrir sem começar a editar a célula. */
const LinkText = ({ target, text, onOpen }: { target: string; text: string; onOpen(target: string, newTab: boolean): void }) => (
  <button
    className="base-link ellipsis"
    tabIndex={-1}
    title={target}
    onClick={(event) => {
      event.stopPropagation()
      onOpen(target, event.ctrlKey)
    }}
  >
    {text}
  </button>
)

interface ValueProps {
  value: Value | Error
  id: string
  /** Como um número aparece. */
  format?: NumberFormat
  onOpen(target: string, newTab: boolean): void
}

export function CellValue({ value, id, format, onOpen }: ValueProps) {
  if (value instanceof Error)
    return (
      <span className="danger" title={value.message}>
        Erro
      </span>
    )
  if (typeof value === 'boolean') return <input type="checkbox" checked={value} readOnly tabIndex={-1} aria-label={id.slice(id.indexOf('.') + 1)} />
  if (isEmpty(value)) return null
  const one = (value: Value): ReactNode => {
    if (value instanceof Link) return <LinkText target={value.target} text={value.label || value.target.replace(/^.*\//, '').replace(/\.md$/i, '')} onOpen={onOpen} />
    if (typeof value === 'string' && URL.test(value)) return <LinkText target={value} text={value} onOpen={onOpen} />
    if (value instanceof DateValue) return formatDate(value, value.time ? 'DD/MM/YYYY HH:mm' : 'DD/MM/YYYY')
    if (id === 'file.size' && typeof value === 'number') return `${(value / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} KB`
    return format && typeof value === 'number' ? formatNumber(value, format) : toText(value)
  }
  if (Array.isArray(value)) return value.map((item, i) => (item instanceof Link ? <span key={i}>{one(item)}</span> : <Tag key={i} text={toText(item)} property={id.startsWith('note.') ? id.slice(5) : undefined} />))
  const shown = one(value)
  return typeof shown === 'string' ? <span className="ellipsis">{shown}</span> : shown
}

export type Step = 'down' | 'right' | 'left' | null

interface EditorProps {
  item: Property
  suggest(): Promise<string[]>
  /** Sem valor, a pessoa desistiu. step: para onde ir depois. */
  onDone(value: PropertyValue | undefined, step: Step): void
}

/** Enter, Tab e sair do campo gravam. Esc desiste, menos numa lista de opções, em que só fecha as opções. */
export function CellEditor({ item, suggest, onDone }: EditorProps) {
  const box = useRef<HTMLDivElement>(null)
  const [draft, setDraft] = useState(item.value)
  const state = useRef({ value: item.value, step: null as Step, done: false, onDone })
  state.current.onDone = onDone
  const finish = (keep: boolean) => {
    const now = state.current
    if (now.done) return
    now.done = true
    now.onDone(keep ? now.value : undefined, now.step)
  }
  useLayoutEffect(() => {
    const input = box.current!.querySelector('input')!
    input.focus()
    input.select()
  }, [])
  // Rolar para longe ou trocar de aba também grava.
  useEffect(() => () => finish(true), [])

  return (
    <div
      ref={box}
      className="base-edit"
      onClick={(event) => event.stopPropagation()}
      // O foco fica no campo ao tirar um item da lista.
      onMouseDown={(event) => !(event.target instanceof HTMLInputElement) && event.preventDefault()}
      // A lista de opções fica fora da célula, mas faz parte dela.
      onBlur={(event) => !(event.relatedTarget as HTMLElement | null)?.closest('.options') && !box.current!.contains(event.relatedTarget) && finish(true)}
      onKeyDownCapture={(event) => {
        if (event.nativeEvent.isComposing || !box.current!.contains(event.target as Node)) return
        const input = event.target as HTMLInputElement
        const adding = item.type === 'list' && (input.value.trim() !== '' || input.hasAttribute('aria-activedescendant'))
        if (event.key === 'Escape') finish(hasOptions(item))
        else if (event.key === 'Tab') state.current.step = event.shiftKey ? 'left' : 'right'
        else if (event.key === 'Enter' && !adding) state.current.step = 'down'
        else return
        event.preventDefault()
        // O que está escrito ainda vai virar uma opção.
        if (event.key === 'Tab' && adding && hasOptions(item)) return
        event.stopPropagation()
        // O campo entrega o que falta ao perder o foco.
        input.blur()
      }}
    >
      <PropertyInput
        item={{ ...item, value: draft }}
        suggest={suggest}
        onChange={(value) => {
          state.current.value = value
          setDraft(value)
        }}
      />
    </div>
  )
}
