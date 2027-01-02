import { parse } from 'yaml'
import { withComments } from '../src/vault/annotations'
import { mapCodes } from '../src/vault/code'
import { wikiLinks } from '../src/vault/links'
import { markdownLinks } from '../src/vault/markdown-links'
import { frontOf } from '../src/vault/text'

export interface ParsedNote {
  body: string
  links: Set<string>
  /** Os caminhos dos links [texto](nota.md), que podem ser relativos à nota. */
  addresses: Set<string>
  tags: Set<string>
  props: [string, string][]
}

const asText = (value: unknown) => (typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value))

export function parseNote(raw: string): ParsedNote {
  const text = raw.replace(/^\uFEFF/, '')
  const front = frontOf(text)
  const start = front?.length ?? 0
  const body = withComments(text.slice(start))
  const props: [string, string][] = []
  const tags = new Set<string>()

  if (front) {
    try {
      const data: unknown = parse(front.yaml)
      if (data && typeof data === 'object' && !Array.isArray(data)) {
        for (const [key, value] of Object.entries(data)) {
          for (const item of Array.isArray(value) ? value : [value]) {
            if (item === null || item === undefined) continue
            props.push([key, asText(item)])
            if (key === 'tags') tags.add(asText(item).replace(/^#/, '').toLowerCase())
          }
        }
      }
    } catch {
      // Propriedades com erro de digitação não impedem a busca no texto.
    }
  }

  const prose = withComments(mapCodes(text, () => '').slice(start))
  for (const m of prose.matchAll(/(?:^|\s)#([\p{L}\p{N}_/-]*[\p{L}_/-][\p{L}\p{N}_/-]*)/gu)) tags.add(m[1].toLowerCase())
  return { body, links: wikiLinks(text), addresses: markdownLinks(text), tags, props }
}

/** Um canvas liga às notas dos cartões e às citadas nos textos. */
export function parseCanvasFile(raw: string): ParsedNote {
  const links = new Set<string>()
  const addresses = new Set<string>()
  const texts: string[] = []
  try {
    const data = JSON.parse(raw)
    // As bases de uma timeline também acompanham uma mudança de nome.
    if (Array.isArray(data.bases)) for (const base of data.bases) if (typeof base?.file === 'string') links.add(base.file)
    for (const node of data.nodes ?? []) {
      if (typeof node?.file === 'string') links.add(node.file)
      // A imagem de fundo de um grupo.
      if (typeof node?.background === 'string') links.add(node.background)
      if (typeof node?.text !== 'string') continue
      texts.push(node.text)
      for (const link of wikiLinks(node.text)) links.add(link)
      for (const path of markdownLinks(node.text)) addresses.add(path)
    }
  } catch {
    // Um canvas com erro entra no índice só pelo nome.
  }
  return { body: withComments(texts.join('\n\n')), links, addresses, tags: new Set(), props: [] }
}
