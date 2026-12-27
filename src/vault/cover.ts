/** As duas imagens de uma nota: a do card, no canvas, na timeline e nas bases, e a capa, só no topo da página. */
import { PAPERS } from './colors'
import { addProperty, type Property, readProperties, removeProperty, setProperty } from './properties'

/** A primeira é a que o app escreve. "capa" é o nome antigo, e as outras são comuns em cofres do Obsidian. */
const CARD_KEYS = ['imagem do card', 'capa', 'cover', 'banner']
const COVER_KEY = 'capa da página'
const IMAGE = /\.(png|jpe?g|gif|webp|svg)$/i

export interface NoteImage {
  key: string
  /** O arquivo, como está escrito no link. */
  target: string
}
export interface Cover {
  key: string
  target?: string
  /** Uma cor sólida no lugar da imagem, em CSS. */
  color?: string
}

/** A imagem do cofre que um texto indica, com ou sem [[ ]]. */
export function imageIn(value: string): string | null {
  const text = value.trim()
  const target = /^!?\[\[([^\]|#]+)[^\]]*\]\]$/.exec(text)?.[1].trim() ?? text
  // Imagens da internet não são carregadas.
  return IMAGE.test(target) && !/^[a-z]+:/i.test(target) ? target : null
}

/** As propriedades com um destes nomes, na ordem dos nomes. */
const named = (items: Property[], keys: string[]) => keys.flatMap((key) => items.filter((item) => item.key.toLowerCase() === key))

export function cardImageOf(items: Property[]): NoteImage | null {
  for (const { key, value } of named(items, CARD_KEYS)) {
    const target = typeof value === 'string' ? imageIn(value) : null
    if (target) return { key, target }
  }
  return null
}

/** No arquivo, a cor é o nome dela, como "azul". Também vale um código, como "#336699". */
export const colorName = (paper: string) => PAPERS.find(({ value }) => value === paper)!.label.toLowerCase()
export const colorNamed = (name: string) => PAPERS.find(({ label }) => label.toLowerCase() === name.trim().toLowerCase())

export function coverOf(items: Property[]): Cover | null {
  const [item] = named(items, [COVER_KEY])
  if (typeof item?.value !== 'string') return null
  const { key, value } = item
  const color = colorNamed(value)?.css ?? (/^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(value.trim()) ? value.trim() : undefined)
  if (color) return { key, color }
  const target = imageIn(value)
  return target ? { key, target } : null
}

/** Escreve numa propriedade que já existe ou numa nova. Devolve null se o YAML não pode ser mudado. */
function put(yaml: string, old: Property | undefined, name: string, value: string): string | null {
  if (old && old.type !== 'other') return setProperty(yaml, old.key, value, 'text')
  const base = old ? removeProperty(yaml, old.key) : yaml
  const key = old?.key ?? name
  const added = base === null ? null : addProperty(base, key, 'text')
  return added === null ? null : setProperty(added, key, value, 'text')
}

/** Uma nota que já usa outro nome continua com ele. */
export function setCardImage(yaml: string, link: string): string | null {
  const items = readProperties(yaml)
  if (!items) return null
  const shown = cardImageOf(items)?.key
  return put(yaml, items.find((item) => item.key === shown) ?? named(items, CARD_KEYS)[0], CARD_KEYS[0], link)
}

/** O valor é o link de uma imagem ou uma cor. */
export function setCover(yaml: string, value: string): string | null {
  const items = readProperties(yaml)
  return items && put(yaml, named(items, [COVER_KEY])[0], COVER_KEY, value)
}

const FRONT = /^\uFEFF?---\r?\n((?:(?!---[ \t]*\r?(?:\n|$)).*\r?\n)*)---[ \t]*(?:\r?\n|$)/

/** Aplica uma mudança ao YAML de uma nota, já só com "\n". Devolve null se ela não é possível. */
export function changeNote(text: string, change: (yaml: string) => string | null): string | null {
  const match = FRONT.exec(text)
  const body = match ? text.slice(match[0].length) : text
  const yaml = change(match?.[1] ?? '')
  if (yaml === null) return null
  return yaml.trim() ? `---\n${yaml}---\n${body}` : body
}

/** As propriedades e o texto de uma nota. As propriedades são null se o YAML tem um erro. */
export function splitNote(text: string): { items: Property[] | null; body: string } {
  const match = FRONT.exec(text)
  if (!match) return { items: [], body: text }
  return { items: readProperties(match[1].replaceAll('\r\n', '\n')), body: text.slice(match[0].length) }
}
