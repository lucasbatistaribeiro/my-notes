/** Links no formato [texto](nota.md) e ![texto](imagem.png). */
import { GFM, parser } from '@lezer/markdown'
import { wikiLink } from '../editor/wiki-link'
import { baseOf } from './names'
import { frontLength } from './text'

// O mesmo analisador do editor: só conta como link o que a página mostra como link. Código fica de fora.
const markdown = parser.configure([GFM, wikiLink])

/** Troca o endereço de cada link do texto, sem os sinais < e >. Com null, o link fica como está, byte a byte. */
export function mapMarkdownLinks(text: string, change: (url: string, angle: boolean) => string | null): string {
  if (!text.includes('](')) return text
  const start = frontLength(text) || (text.startsWith('\uFEFF') ? 1 : 0)
  // O analisador só conhece "\n". As posições continuam as mesmas do arquivo.
  const body = text.slice(start).replace(/\r\n?/g, (all) => (all.length === 2 ? ' \n' : '\n'))
  const edits: { from: number; to: number; next: string }[] = []
  markdown.parse(body).iterate({
    enter({ name, node }) {
      if (name !== 'Link' && name !== 'Image') return
      const marks = node.getChildren('LinkMark')
      const url = node.getChildren('URL').at(-1)
      // [texto][referência] não tem os parênteses, e o texto de um link também pode ter um endereço.
      if (marks.length < 4 || !url || url.from < marks[2].to) return
      const angle = body[url.from] === '<'
      const [from, to] = angle ? [url.from + 1, url.to - 1] : [url.from, url.to]
      const next = change(body.slice(from, to), angle)
      if (next !== null) edits.push({ from: start + from, to: start + to, next })
    }
  })
  // Uma imagem dentro de um link termina antes do endereço do link, mas aparece depois dele na árvore.
  edits.sort((a, b) => a.from - b.from)
  let out = ''
  let done = 0
  for (const { from, to, next } of edits) {
    out += text.slice(done, from) + next
    done = to
  }
  return out + text.slice(done)
}

/** Desfaz os códigos (%20) e as barras (\_) de um endereço. */
const decode = (text: string) =>
  text.replace(/\\([!-/:-@[-`{-~])/g, '$1').replace(/(?:%[\da-f]{2})+/gi, (codes) => {
    try {
      return decodeURIComponent(codes)
    } catch {
      return codes
    }
  })

export interface Address {
  /** O caminho como está no texto e já sem códigos. */
  written: string
  path: string
  /** O que vem a partir de #, como está no texto. */
  rest: string
}

/** Null se o endereço não pode ser de um arquivo do cofre. */
export function readAddress(url: string): Address | null {
  if (/^(?:[a-z][a-z\d+.-]*:|[/#]|$)/i.test(url)) return null
  const hash = url.indexOf('#')
  const written = hash < 0 ? url : url.slice(0, hash)
  return { written, path: decode(written), rest: hash < 0 ? '' : url.slice(hash) }
}

export const readRest = ({ rest }: Address) => decode(rest)

const percent = (text: string) => encodeURIComponent(text).replace(/[()]/g, (char) => (char === '(' ? '%28' : '%29'))

/** Escreve o caminho novo do jeito que o antigo estava escrito. */
export function writeAddress(path: string, { written, path: old, rest }: Address, angle: boolean): string {
  const always = angle ? /[%#<>[\]\\`\0-\x1f]/g : /[%#<>()[\]\\`\s\0-\x1f]/g
  const encode = (name: string) => {
    let text = name.replace(always, percent)
    if (angle && written.includes('%20')) text = text.replaceAll(' ', '%20')
    return /%[89a-f][\da-f]/i.test(written) ? text.replace(/[^\0-\x7f]+/g, percent) : text
  }
  const split = (text: string) => [text.slice(0, text.lastIndexOf('/') + 1), baseOf(text)]
  const [[folder, name], [oldFolder, oldName], [asFolder, asName]] = [path, old, written].map(split)
  // O que não mudou continua igual, letra por letra.
  return (folder === oldFolder ? asFolder : folder.split('/').map(encode).join('/')) + (name === oldName ? asName : encode(name)) + rest
}

/** Junta um caminho relativo à pasta. Null se ele sai do cofre. */
export function joinRelative(folder: string, path: string): string | null {
  const parts = folder ? folder.split('/') : []
  for (const part of path.split('/')) {
    if (part === '..') {
      if (!parts.pop()) return null
    } else if (part && part !== '.') parts.push(part)
  }
  return parts.join('/')
}

/** O caminho até um arquivo, visto de uma pasta. */
export function relativeTo(folder: string, path: string): string {
  const from = folder ? folder.split('/') : []
  const to = path.split('/')
  let same = 0
  while (same < from.length && same < to.length - 1 && from[same] === to[same]) same++
  return '../'.repeat(from.length - same) + to.slice(same).join('/')
}

/** Os arquivos citados, sem códigos nem o trecho depois de #. */
export function markdownLinks(text: string): Set<string> {
  const links = new Set<string>()
  mapMarkdownLinks(text, (url) => {
    const address = readAddress(url)
    if (address) links.add(address.path)
    return null
  })
  return links
}
