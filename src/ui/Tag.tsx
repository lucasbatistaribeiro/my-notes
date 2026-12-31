import type { ReactNode } from 'react'
import { TAGS } from '../vault/colors'

/** O mesmo texto tem sempre a mesma cor, em qualquer página. */
function colorFor(text: string) {
  let sum = 0
  for (const char of text.toLowerCase()) sum = (sum * 31 + char.codePointAt(0)!) >>> 0
  const [light, dark] = TAGS[sum % TAGS.length]
  return `light-dark(${light}, ${dark})`
}

/** Uma etiqueta: um valor de uma lista ou uma tag, na página e nos cartões. */
export const Tag = ({ text, children }: { text: string; children?: ReactNode }) => (
  <span className="chip" style={{ background: colorFor(text) }}>
    {text}
    {children}
  </span>
)
