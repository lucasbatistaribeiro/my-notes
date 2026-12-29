/**
 * Grifos e comentários de uma página. Eles ficam no próprio texto: ==trecho== é um grifo amarelo, e um comentário de HTML
 * encostado nele guarda a cor e o que foi anotado, como em ==trecho==<!--azul: conferir a data-->. Outros programas não o mostram.
 */
export const MARKS = [
  { value: 'amarelo', label: 'Amarelo', css: '#fbd767' },
  { value: 'verde', label: 'Verde', css: '#85e0a3' },
  { value: 'azul', label: 'Azul', css: '#80caff' },
  { value: 'rosa', label: 'Rosa', css: '#ffbdf2' },
  { value: 'roxo', label: 'Roxo', css: '#d9b8ff' }
]

const NAMES = MARKS.map(({ value }) => value).join('|')
const PATTERN = `(?<!=)==(?![\\s=])((?:(?!==)[^\\n])*?[^\\s=])==(?!=)(?:<!--(${NAMES})(?:: ([^\\n]*?))?-->)?`
const START = new RegExp(`^${PATTERN}`)

export interface Highlight {
  /** O tamanho com as marcas. */
  length: number
  /** O trecho, ainda com as marcas de dentro. */
  text: string
  color: string
  comment: string
}
const read = (match: RegExpMatchArray): Highlight => ({ length: match[0].length, text: match[1], color: match[2] ?? 'amarelo', comment: (match[3] ?? '').replaceAll('<br>', '\n') })

/** O grifo que começa no começo do texto. */
export function highlightIn(text: string): Highlight | null {
  const match = START.exec(text)
  return match && read(match)
}

/** O que vem depois do trecho: fecha o grifo e guarda a cor e o comentário. Um comentário fica sempre em uma linha. */
export function closing(color: string, comment = '') {
  const note = comment.replace(/--+/g, '—').replace(/\r?\n/g, '<br>')
  return color === 'amarelo' && !note.trim() ? '==' : `==<!--${color}${note.trim() ? `: ${note}` : ''}-->`
}

/** O texto como era antes de qualquer anotação. */
export const withoutNotes = (text: string) => (text.includes('==') ? text.replace(new RegExp(PATTERN, 'g'), '$1') : text)

/** Um trecho de busca pode cortar uma anotação ao meio. */
export const readableNotes = (text: string) =>
  text
    .replace(new RegExp(`<!--(?:${NAMES})-->`, 'g'), '')
    .replace(new RegExp(`<!--(?:${NAMES}): ([^\\n]*?)-->`, 'g'), ' ($1)')
    .replace(/(?<!=)==(?!=)/g, '')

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
