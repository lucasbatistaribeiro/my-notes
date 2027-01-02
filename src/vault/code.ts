/** Onde há código numa nota. O que está dentro dele não é link, tag nem grifo. */
import { GFM, parser } from '@lezer/markdown'
import { frontLength } from './text'
import { wikiLink } from './wiki-link'

// O mesmo analisador do editor: só conta como código o que a página mostra como código.
const markdown = parser.configure([GFM, wikiLink])

/** O texto depois das propriedades, já lido. start: onde ele começa na nota. */
export function readBody(text: string) {
  const start = frontLength(text) || (text.startsWith('\uFEFF') ? 1 : 0)
  // O analisador só conhece "\n". As posições continuam as mesmas do arquivo.
  const body = text.slice(start).replace(/\r\n?/g, (all) => (all.length === 2 ? ' \n' : '\n'))
  return { start, body, tree: markdown.parse(body) }
}

interface Code {
  from: number
  to: number
}
/** A última nota lida: o índice procura os links e as tags da mesma. */
let last: { text: string; codes: Code[] } | null = null

/** Os trechos de código, em ordem. */
export function codesIn(text: string): Code[] {
  if (!/`|~~~/.test(text)) return []
  if (last?.text === text) return last.codes
  const codes = simpleCodes(text) ?? parsedCodes(text)
  last = { text, codes }
  return codes
}

/** Quando toda crase fecha na própria linha, não é preciso ler a nota inteira, e o índice fica bem mais rápido. null: só o analisador sabe. */
function simpleCodes(text: string): Code[] | null {
  if (/``|~~~|\\`/.test(text)) return null
  const start = frontLength(text)
  const body = text.slice(start)
  const pair = /`[^`\r\n]*`/g
  if (body.replace(pair, '').includes('`')) return null
  return [...body.matchAll(pair)].map(({ index, 0: code }) => ({ from: start + index, to: start + index + code.length }))
}

function parsedCodes(text: string): Code[] {
  const { start, tree } = readBody(text)
  const codes: Code[] = []
  tree.iterate({
    enter({ name, from, to }) {
      if (name !== 'FencedCode' && name !== 'InlineCode') return
      codes.push({ from: start + from, to: start + to })
      return false
    }
  })
  return codes
}

/** O texto com cada código trocado. */
export function mapCodes(text: string, change: (code: string) => string): string {
  let out = ''
  let done = 0
  for (const { from, to } of codesIn(text)) {
    out += text.slice(done, from) + change(text.slice(from, to))
    done = to
  }
  return out + text.slice(done)
}
