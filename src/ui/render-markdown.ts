import DOMPurify from 'dompurify'
import { Marked } from 'marked'
import { highlightIn } from '../vault/annotations'

const LIMIT = 4000

const markdown = new Marked({
  gfm: true,
  breaks: true,
  extensions: [
    {
      name: 'highlight',
      level: 'inline',
      start: (text) => text.match(/==/)?.index,
      tokenizer(text) {
        const found = highlightIn(text)
        return found ? { type: 'highlight', raw: text.slice(0, found.length), color: found.color, tokens: this.lexer.inlineTokens(found.text) } : undefined
      },
      renderer(token) {
        return `<mark data-mark="${token.color}">${this.parser.parseInline(token.tokens ?? [])}</mark>`
      }
    }
  ]
})

/** HTML limpo para mostrar um texto num cartão. Cada linha escrita é uma linha, como no editor. Mostra só o começo dos longos. */
export function renderMarkdown(text: string) {
  const body = text
    .slice(0, LIMIT)
    .replace(/!?\[\[(?:[^\]|\n]*\|)?([^\]\n]+)\]\]/g, '$1')
  const html = markdown.parse(body, { async: false })
  return DOMPurify.sanitize(html, { FORBID_TAGS: ['img', 'style', 'form', 'button'], FORBID_ATTR: ['style'] })
}
