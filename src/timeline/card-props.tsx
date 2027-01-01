/** Quais propriedades das páginas aparecem nos cartões de uma timeline. */
import { useId } from 'react'
import type { PageInfo } from '../platform'
import { PropertyIcon } from '../ui/PropertyInput'
import { cardImageOf, coverOf } from '../vault/cover'
import type { Property } from '../vault/properties'
import type { TimelineBase } from './timeline-doc'

type Prop = Pick<Property, 'key' | 'type'>

/** As propriedades que os cartões destas páginas podem mostrar, na ordem do alfabeto. As imagens têm o lugar delas. */
export function propsOf(pages: Iterable<PageInfo | null>): Prop[] {
  const found = new Map<string, Prop>()
  for (const page of pages) {
    const items = page?.props ?? []
    const images = [cardImageOf(items)?.key, coverOf(items)?.key]
    for (const { key, type } of items) if (!found.has(key) && !images.includes(key)) found.set(key, { key, type })
  }
  return [...found.values()].sort((a, b) => a.key.localeCompare(b.key, 'pt-BR'))
}

/** O arquivo pode ter sido escrito à mão. */
export const hiddenIn = (value: unknown): string[] => (Array.isArray(value) ? value.filter((key) => typeof key === 'string') : [])

/** As bases guardadas na timeline, sem o que não der para entender. */
export const basesIn = (value: unknown): TimelineBase[] => (Array.isArray(value) ? value.filter((base) => typeof base?.id === 'string' && typeof base.file === 'string') : [])

interface Props {
  title?: string
  props: Prop[]
  hidden: string[]
  onChange(hidden: string[]): void
}
export function PropsChoice({ title: name = 'Propriedades nos cartões', props, hidden, onChange }: Props) {
  const title = useId()
  const keys = props.map(({ key }) => key)
  const all = !keys.some((key) => hidden.includes(key))
  /** O que está oculto e não aparece nesta lista continua oculto. */
  const others = hidden.filter((key) => !keys.includes(key))
  return (
    <div className="time-props" role="group" aria-labelledby={title}>
      <div>
        <span id={title} className="ellipsis">
          {name}
        </span>
        <button type="button" onClick={() => onChange(all ? [...others, ...keys] : others)}>
          {all ? 'Ocultar todas' : 'Mostrar todas'}
        </button>
      </div>
      <div className="time-choices">
        {props.map(({ key, type }) => (
          <label key={key} title={key}>
            <input type="checkbox" checked={!hidden.includes(key)} onChange={({ target }) => onChange(target.checked ? hidden.filter((other) => other !== key) : [...hidden, key])} />
            <PropertyIcon name={key} type={type} />
            <span className="ellipsis">{key}</span>
          </label>
        ))}
      </div>
    </div>
  )
}
