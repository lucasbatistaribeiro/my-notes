/**
 * Grifos e comentários de uma página. Eles ficam no próprio texto: ==trecho== é um grifo amarelo, e um comentário de HTML
 * encostado nele guarda a cor, quando foi comentado e o comentário, como em ==trecho==<!--azul 2026-12-29 14:30: ver #datas-->. Outros programas não o mostram.
 */
export const MARKS = [
  { value: 'amarelo', label: 'Amarelo', css: '#fbd767' },
  { value: 'verde', label: 'Verde', css: '#85e0a3' },
  { value: 'azul', label: 'Azul', css: '#80caff' },
  { value: 'rosa', label: 'Rosa', css: '#ffbdf2' },
  { value: 'roxo', label: 'Roxo', css: '#d9b8ff' }
]

const NAMES = MARKS.map(({ value }) => value).join('|')
const PATTERN = `(?<!=)==(?![\\s=])((?:(?!==)[^\\n])*?[^\\s=])==(?!=)(?:<!--(${NAMES})(?: (\\d{4}-\\d\\d-\\d\\d \\d\\d:\\d\\d))?(?:: ([^\\n]*?))?-->)?`
const START = new RegExp(`^${PATTERN}`)

export interface Highlight {
  /** O tamanho com as marcas. */
  length: number
  /** O trecho, ainda com as marcas de dentro. */
  text: string
  color: string
  /** Quando o comentário foi escrito, ou vazio. */
  date: string
  comment: string
}
const read = (match: RegExpMatchArray): Highlight => ({ length: match[0].length, text: match[1], color: match[2] ?? 'amarelo', date: match[3] ?? '', comment: (match[4] ?? '').replaceAll('<br>', '\n') })

/** O grifo que começa no começo do texto. */
export function highlightIn(text: string): Highlight | null {
  const match = START.exec(text)
  return match && read(match)
}

/** O que vem depois do trecho: fecha o grifo e guarda a cor e o comentário. Um comentário fica sempre em uma linha. */
export function closing(color: string, comment = '', date = '') {
  if (!comment.trim()) return color === 'amarelo' ? '==' : `==<!--${color}-->`
  // Só o que fecharia o comentário antes da hora é trocado.
  const note = comment.replace(/--(!?)>/g, '—$1>').replace(/\r?\n/g, '<br>')
  return `==<!--${color} ${date || stamp()}: ${note}-->`
}

/** O texto como era antes de qualquer anotação. */
export const withoutNotes = (text: string) => (text.includes('==') ? text.replace(new RegExp(PATTERN, 'g'), '$1') : text)

/** O texto para a busca: o comentário vem depois do trecho, sem os sinais. */
export const withComments = (text: string) =>
  text.includes('==') ? text.replace(new RegExp(PATTERN, 'g'), (_, marked, _color, _date, note) => (note ? `${marked} — ${note.replaceAll('<br>', ' ')} ` : marked)) : text

export type Part = { kind: 'text'; text: string } | { kind: 'tag'; text: string } | { kind: 'link'; text: string; target: string }
const PARTS = /\[\[([^[\]|\n]+)(?:\|([^[\]\n]+))?\]\]|(?<!\S)#([\p{L}\p{N}_/-]*[\p{L}_/-][\p{L}\p{N}_/-]*)|https?:\/\/[^\s<>]+/gu
/** Um comentário em pedaços: textos, #tags e links para páginas ou sites. */
export function partsOf(comment: string): Part[] {
  const out: Part[] = []
  let end = 0
  for (const match of comment.matchAll(PARTS)) {
    const [all, target, label, tag] = match
    if (match.index > end) out.push({ kind: 'text', text: comment.slice(end, match.index) })
    out.push(tag ? { kind: 'tag', text: tag } : { kind: 'link', text: label ?? target ?? all, target: target ?? all })
    end = match.index + all.length
  }
  if (end < comment.length) out.push({ kind: 'text', text: comment.slice(end) })
  return out
}

const pad = (value: number) => String(value).padStart(2, '0')
const dayOf = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
/** A data de agora, como fica no arquivo: 2026-12-29 14:30. */
export const stamp = (now = new Date()) => `${dayOf(now)} ${pad(now.getHours())}:${pad(now.getMinutes())}`
/** Hoje, 14:30 · Ontem, 14:30 · 29 de dez., 14:30 · 29 de dez. de 2025, 14:30 */
export function readDate(date: string, now = new Date()) {
  const [day, time] = date.split(' ')
  if (day === dayOf(now)) return `Hoje, ${time}`
  if (day === dayOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))) return `Ontem, ${time}`
  const [year, month, dayNumber] = day.split('-').map(Number)
  const short = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', year: year === now.getFullYear() ? undefined : 'numeric' })
  return `${short.format(new Date(year, month - 1, dayNumber))}, ${time}`
}

export interface Note extends Highlight {
  pos: number
}
/** As anotações de uma página, fora das propriedades e dos códigos. */
export function notesOf(text: string): Note[] {
  if (!text.includes('==')) return []
  const blank = (code: string) => code.replaceAll('=', ' ')
  const clean = text
    .replace(/^---\n[\s\S]*?\n---[ \t]*(?=\n|$)/, blank)
    .replace(/^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:\n {0,3}\1[^\n]*(?=\n|$)|$(?![\s\S]))/gm, blank)
    .replace(/(`+)[^`\n]+\1/g, blank)
  return [...clean.matchAll(new RegExp(PATTERN, 'g'))].map((match) => {
    const note = read(match)
    return { ...note, pos: match.index, text: text.slice(match.index + 2, match.index + 2 + note.text.length) }
  })
}
