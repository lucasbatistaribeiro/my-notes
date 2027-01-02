/** O editor trabalha só com "\n". Estas funções devolvem ao arquivo o que era dele. */

const BOM = '\uFEFF'

/** O que está entre duas linhas --- só é de propriedades se alguma linha tem um nome e dois-pontos. Senão, é um título ou um texto entre duas linhas divisórias. */
export const isFront = (yaml: string) => !yaml.trim() || /^(?![#\s]|- )[^\n]*:(?:\s|$)/m.test(yaml)

/** As propriedades no topo da nota e o tamanho do bloco, com as linhas ---. null se a nota não as tem. */
export function frontOf(text: string): { yaml: string; length: number } | null {
  const start = /^\uFEFF?---\r?\n/.exec(text)?.[0].length
  if (!start) return null
  const close = /^---[ \t]*(?:\r?\n|(?![\s\S]))/gm
  close.lastIndex = start
  const end = close.exec(text)
  if (!end) return null
  const yaml = text.slice(start, end.index)
  return isFront(yaml) ? { yaml, length: close.lastIndex } : null
}
export const frontLength = (text: string) => frontOf(text)?.length ?? 0

function split(raw: string) {
  const lines: string[] = []
  const breaks: string[] = []
  let start = 0
  for (const m of raw.matchAll(/\r\n|\r|\n/g)) {
    lines.push(raw.slice(start, m.index))
    breaks.push(m[0])
    start = m.index + m[0].length
  }
  lines.push(raw.slice(start))
  return { lines, breaks }
}

export const toEditor = (raw: string) => (raw.startsWith(BOM) ? raw.slice(1) : raw).replace(/\r\n?/g, '\n')

export interface TextChange {
  from: number
  to: number
  insert: string
}

/**
 * Leva para um texto em edição o que mudou dentro das linhas do original, como um link renomeado.
 * As posições são as do texto em edição. null se a mudança e a edição caem no mesmo trecho, ou se o número de linhas mudou.
 */
export function followChanges(before: string, edited: string, after: string): TextChange[] | null {
  const [old, next] = [before.split('\n'), after.split('\n')]
  if (old.length !== next.length) return null
  const shared = (a: string, b: string, limit = Math.min(a.length, b.length)) => {
    let size = 0
    while (size < limit && a[size] === b[size]) size++
    return size
  }
  const sharedEnd = (a: string, b: string, limit: number) => {
    let size = 0
    while (size < limit && a[a.length - 1 - size] === b[b.length - 1 - size]) size++
    return size
  }
  // O que foi editado fica entre head e o fim que continua igual.
  const head = shared(before, edited)
  const tail = before.length - sharedEnd(before, edited, Math.min(before.length, edited.length) - head)
  const moved = edited.length - before.length
  // Encostar já é mexer: quem escreve no meio de um link que muda de nome é perguntado.
  const same = before === edited
  const changes: TextChange[] = []
  let at = 0
  for (const [i, line] of old.entries()) {
    if (line !== next[i]) {
      const start = shared(line, next[i])
      const end = sharedEnd(line, next[i], Math.min(line.length, next[i].length) - start)
      const [from, to] = [at + start, at + line.length - end]
      const insert = next[i].slice(start, next[i].length - end)
      if (to < head || same) changes.push({ from, to, insert })
      else if (from > tail) changes.push({ from: from + moved, to: to + moved, insert })
      else return null
    }
    at += line.length + 1
  }
  return changes
}

export const applyChanges = (text: string, changes: TextChange[]) => changes.reduceRight((out, { from, to, insert }) => out.slice(0, from) + insert + out.slice(to), text)

/** Junta o texto editado ao original: BOM e quebras das linhas que não mudaram ficam como estavam. */
export function toFile(original: string, edited: string): string {
  const bom = original.startsWith(BOM) ? BOM : ''
  const body = original.slice(bom.length)
  if (!body.includes('\r')) return bom + edited

  const old = split(body)
  const lines = edited.split('\n')
  const crlf = old.breaks.filter((b) => b === '\r\n').length
  const usual = crlf * 2 >= old.breaks.length ? '\r\n' : '\n'

  const shared = Math.min(old.lines.length, lines.length)
  let head = 0
  while (head < shared && old.lines[head] === lines[head]) head++
  let tail = 0
  while (tail < shared - head && old.lines[old.lines.length - 1 - tail] === lines[lines.length - 1 - tail]) tail++

  const offset = old.breaks.length - (lines.length - 1)
  let out = bom
  for (let i = 0; i < lines.length; i++) {
    out += lines[i]
    if (i === lines.length - 1) break
    if (i < head) out += old.breaks[i] ?? usual
    else if (i >= lines.length - 1 - tail) out += old.breaks[i + offset] ?? usual
    else out += usual
  }
  return out
}
