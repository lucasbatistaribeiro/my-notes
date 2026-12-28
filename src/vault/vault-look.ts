/** O quadrado de um cofre na barra da esquerda: um degradê, uma cor ou uma imagem. Fica em .mynotion/aparencia.json. */
import { PAPERS } from './colors'
import { vaultName } from './names'

interface Spot {
  color: string
  /** De 0 a 100, a partir do canto de cima, à esquerda. */
  x: number
  y: number
  /** Até onde a cor vai, de 0 a 100. */
  size: number
}
export type VaultLook =
  | { type: 'gradient'; base: string; spots: Spot[] }
  /** O valor é o de uma das cores da paleta. */
  | { type: 'color'; color: string }
  /** Uma cópia pequena da imagem, que vai junto com o cofre. */
  | { type: 'image'; data: string }

/** O lado da cópia da imagem. */
export const LOOK_SIZE = 192
const LONGEST = 400_000

const isColor = (value: unknown): value is string => typeof value === 'string' && /^#[\da-f]{6}$/i.test(value)
const isPercent = (value: unknown): value is number => typeof value === 'number' && value >= 0 && value <= 100

/** O arquivo pode vir de outra pessoa: só passa o que o app escreve. */
export function validLook(value: unknown): VaultLook | null {
  if (typeof value !== 'object' || !value) return null
  const look = value as Record<string, unknown>
  if (look.type === 'color') return PAPERS.some(({ value }) => value === look.color) ? { type: 'color', color: look.color as string } : null
  if (look.type === 'image') {
    const { data } = look
    return typeof data === 'string' && data.length <= LONGEST && /^data:image\/(?:webp|png|jpeg);base64,[a-z\d+/]+=*$/i.test(data) ? { type: 'image', data } : null
  }
  if (look.type !== 'gradient' || !isColor(look.base) || !Array.isArray(look.spots) || !look.spots.length || look.spots.length > 8) return null
  const spots = look.spots.map((spot: Partial<Spot> | null): Spot | null =>
    spot && isColor(spot.color) && isPercent(spot.x) && isPercent(spot.y) && isPercent(spot.size) ? { color: spot.color, x: spot.x, y: spot.y, size: spot.size } : null
  )
  return spots.every((spot) => spot !== null) ? { type: 'gradient', base: look.base, spots } : null
}

/** Cores que ficam bem juntas. A ordem e o lugar delas são sorteados. */
const SETS = [
  ['#1fb6ff', '#7a5cff', '#ffffff', '#ff5fa2'],
  ['#ffb3f4', '#f7a8ff', '#3a2be0', '#ffd6f8'],
  ['#ff2d2d', '#ff7a00', '#ffc7b8', '#ff4f9a'],
  ['#8b5cf6', '#d8c4ff', '#4c6fff', '#f4ecff'],
  ['#0f1f1d', '#7f9a93', '#e8efec', '#2f4a45'],
  ['#0077b6', '#ff7a1a', '#ffd23f', '#ff8fb1'],
  ['#ff1e1e', '#c026ff', '#ff9ecf', '#ff5a36'],
  ['#00c2a8', '#0b4f8a', '#b8fff0', '#5ee0ff'],
  ['#12b76a', '#d4ff5c', '#05603a', '#a6f4c5'],
  ['#111111', '#6b6b6b', '#f2f2f2', '#2b2b2b'],
  ['#ffd84d', '#ff9a3d', '#fff3c4', '#ff6f61'],
  ['#1b1464', '#5b3df5', '#ff6ec7', '#12c2e9']
]

/** random: de 0 a 1, como Math.random. */
export function makeGradient(random: () => number = Math.random): VaultLook {
  const left = [...SETS[Math.floor(random() * SETS.length)]]
  const next = () => left.splice(Math.floor(random() * left.length), 1)[0]
  const between = (from: number, to: number) => Math.round(from + random() * (to - from))
  const base = next()
  // Cada cor num canto, para nenhuma cobrir as outras.
  const turn = Math.floor(random() * 4)
  const corners = [[10, 10], [90, 15], [85, 90], [10, 85]]
  return {
    type: 'gradient',
    base,
    spots: Array.from({ length: 3 }, (_, i) => {
      const [x, y] = corners[(turn + i) % 4]
      return { color: next(), x: Math.min(100, Math.max(0, x + between(-15, 15))), y: Math.min(100, Math.max(0, y + between(-15, 15))), size: between(60, 95) }
    })
  }
}

/** Sempre o mesmo sorteio para o mesmo nome. */
function randomOf(name: string) {
  let state = 2166136261
  for (const char of name.toLowerCase()) state = Math.imul(state ^ char.codePointAt(0)!, 16777619)
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

/** Um cofre em que nada foi escolhido tem um degradê que vem do nome. Nada é gravado nele. */
export const lookOf = ({ path, look }: { path: string; look: VaultLook | null }) => look ?? makeGradient(randomOf(vaultName(path)))

/** O fundo do quadrado, em CSS. */
export function lookCss(look: VaultLook): string {
  if (look.type === 'color') return PAPERS.find(({ value }) => value === look.color)!.css
  if (look.type === 'image') return `center / cover url("${look.data}")`
  return [...look.spots.map(({ color, x, y, size }) => `radial-gradient(circle at ${x}% ${y}%, ${color}, ${color}00 ${size}%)`), look.base].join(', ')
}
