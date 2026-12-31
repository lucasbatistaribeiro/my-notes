import type { ReactNode } from 'react'
import { TAG_COLORS } from '../vault/colors'
import { useOptionColor } from './property-lists'

/** O mesmo texto tem sempre a mesma cor, em qualquer página. */
function colorFor(text: string) {
  let sum = 0
  for (const char of text.toLowerCase()) sum = (sum * 31 + char.codePointAt(0)!) >>> 0
  return TAG_COLORS[sum % TAG_COLORS.length].css
}

/** A cor escolhida para uma opção, ou a que sai do texto. */
export const colorOf = (text: string, color?: string) => TAG_COLORS.find(({ value }) => value === color)?.css ?? colorFor(text)

interface Props {
  text: string
  /** A propriedade de onde vem o valor. A cor escolhida para a opção vale mais que a do texto. */
  property?: string
  children?: ReactNode
}

/** Uma etiqueta: um valor de uma lista ou uma tag, na página e nos cartões. */
export function Tag({ text, property, children }: Props) {
  const color = useOptionColor(property, text)
  return (
    <span className="chip" style={{ background: colorOf(text, color) }}>
      {text}
      {children}
    </span>
  )
}
