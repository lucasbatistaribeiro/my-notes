/** As marcações: um período com nome e cor. A pista anda por página, então a data de cada ponta vira um lugar entre as páginas. */
import { type Moment, parseMoment } from './dates'
import { FAR, halfAt, heightAt, NEAR, scaleAt } from './perspective'
import type { TimelineData, TimelineMark } from './timeline-doc'

/** Em anos. O fim de um ano, de um mês ou de um dia é o começo do seguinte. */
const timeOf = ({ year, month, day }: Moment) => year + ((month ?? 1) - 1) / 12 + ((day ?? 1) - 1) / 372
const spanOf = ({ month, day }: Moment) => (day !== undefined ? 1 / 372 : month !== undefined ? 1 / 12 : 1)

export const inOrder = (start: Moment, end: Moment) => timeOf(end) + spanOf(end) > timeOf(start)

/** Quanto uma marcação passa da primeira ou da última página, no máximo. */
const BEYOND = 0.5
const beyond = (years: number) => (BEYOND * years) / (years + 10)
/** O menor tamanho, em páginas, para uma marcação aparecer. */
const SMALL = 0.24

/** pages: as datas das páginas, em ordem. */
function placeAt(time: number, pages: number[]) {
  const next = pages.findIndex((page) => page >= time)
  if (next < 0) return pages.length - 1 + beyond(time - pages.at(-1)!)
  if (pages[next] === time) return next
  if (next === 0) return -beyond(pages[0] - time)
  return next - 1 + (time - pages[next - 1]) / (pages[next] - pages[next - 1])
}

export interface PlacedMark {
  mark: TimelineMark
  start: number
  end: number
  /** Sem fim: start e end são o mesmo lugar. */
  point: boolean
  /** O nome de um ponto fica antes dele na faixa de baixo, quando não cabe depois. */
  before: boolean
  /** Marcações ao mesmo tempo ficam em linhas diferentes na faixa de baixo. */
  row: number
}

export const marksOf = (data: TimelineData): TimelineMark[] => (Array.isArray(data.marks) ? data.marks : [])

/** room: quantas páginas da faixa de baixo o nome de um ponto ocupa. */
export function placeMarks(marks: TimelineMark[], moments: Moment[], room: number): PlacedMark[] {
  if (!moments.length) return []
  const pages = moments.map(timeOf)
  const placed = marks.flatMap((mark): PlacedMark[] => {
    const [from, to] = [parseMoment(mark?.start), parseMoment(mark?.end)]
    if (!from) return []
    // As páginas de dentro do ano, do mês ou do dia das pontas também fazem parte.
    const first = pages.findIndex((page) => page >= timeOf(from) && page < timeOf(from) + spanOf(from))
    let start = first < 0 ? placeAt(timeOf(from), pages) : first
    if (!mark.end) return [{ mark, start, end: start, point: true, before: start + room > pages.length - 0.5, row: 0 }]
    if (!to || !inOrder(from, to)) return []
    const until = timeOf(to) + spanOf(to)
    const last = pages.findLastIndex((page) => page >= timeOf(to) && page < until)
    let end = last < 0 ? placeAt(timeOf(to), pages) : last
    if (end - start < SMALL) [start, end] = [(start + end - SMALL) / 2, (start + end + SMALL) / 2]
    return [{ mark, start, end, point: false, before: false, row: 0 }]
  })
  const left = ({ start, before }: PlacedMark) => (before ? start - room : start)
  const right = ({ end, point, before }: PlacedMark) => (point && !before ? end + room : end)
  placed.sort((a, b) => left(a) - left(b) || right(b) - right(a))
  const rows: number[] = []
  for (const item of placed) {
    const free = rows.findIndex((end) => end <= left(item) + 0.001)
    item.row = free < 0 ? rows.length : free
    rows[item.row] = right(item)
  }
  return placed
}

export interface Flag {
  mark: TimelineMark
  end: boolean
  /** Onde a bandeira termina, encostada na pista. */
  x: number
  y: number
  size: number
  distance: number
}

const OUT = 0.024
/** O que as marcações desenham na pista: a área colorida, as linhas das pontas e as bandeiras, do lado esquerdo. */
export function marksOnRoad(placed: PlacedMark[], position: number, width: number, height: number) {
  const x = (distance: number, side: number, out = 0) => width * (0.5 + side * halfAt(distance) - out * scaleAt(distance))
  const point = (distance: number, side: number, out = 0) => `${x(distance, side, out).toFixed(1)} ${(height * heightAt(distance)).toFixed(1)}`
  const letters = Math.max(13, Math.min(17, width * 0.0105))
  const flags: Flag[] = []
  // As mais curtas por cima, para as compridas não as esconderem.
  const areas = [...placed].sort((a, b) => b.end - b.start - (a.end - a.start)).flatMap(({ mark, start, end, point: single }) => {
    const [from, to] = [start - position, end - position]
    if (to <= NEAR || from >= FAR) return []
    const add = (distance: number, isEnd: boolean) =>
      flags.push({ mark, end: isEnd, distance, x: x(distance, -1, OUT), y: height * heightAt(distance), size: letters * Math.max(0.75, Math.min(1, scaleAt(distance))) })
    if (single) {
      if (from > NEAR) add(from, false)
      return from > NEAR ? [{ mark, floor: '', edge: '', lines: `M${point(from, -1, OUT)}L${point(from, 1)}` }] : []
    }
    // Dentro do período, o nome continua à vista, ao lado da página da frente.
    // No fim, a bandeira de lá já diz o nome.
    if (to > 0.15 || from > 0) add(Math.max(from, 0), false)
    if (to < FAR) add(to, true)
    const [near, far] = [Math.max(from, NEAR), Math.min(to, FAR)]
    const steps = Array.from({ length: 17 }, (_, i) => near + ((far - near) * i) / 16)
    const lines = [from, to].filter((distance) => distance > NEAR && distance < FAR).map((distance) => `M${point(distance, -1, OUT)}L${point(distance, 1)}`)
    return [{ mark, floor: `M${steps.map((step) => point(step, -1)).join('L')}L${steps.reverse().map((step) => point(step, 1)).join('L')}Z`, edge: `M${steps.map((step) => point(step, -1)).join('L')}`, lines: lines.join('') }]
  })
  // As bandeiras no mesmo lugar ficam uma em cima da outra. Um nome vem antes do fim de outro.
  flags.sort((a, b) => b.y - a.y || Number(a.end) - Number(b.end))
  let top = Infinity
  for (const flag of flags) {
    flag.y = Math.min(flag.y, top - 3)
    top = flag.y - Math.round(flag.size * 1.9)
  }
  return { areas, flags }
}
