import DOMPurify from 'dompurify'
import { Marked } from 'marked'
import { highlightIn } from '../vault/annotations'

const LIMIT = 4000

/**
 * Só passa o que o Markdown produz. Com uma lista do que é proibido, uma nota conseguia pôr na tela
 * uma classe do app, uma janela aberta ou um campo, e com isso roubar o foco e os atalhos.
 */
const TAGS = ['p', 'br', 'hr', 'strong', 'b', 'em', 'i', 'u', 'del', 's', 'sub', 'sup', 'kbd', 'code', 'pre', 'blockquote', 'mark', 'a']
  .concat(['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'input', 'table', 'thead', 'tbody', 'tr', 'th', 'td'])
const ATTRIBUTES = ['href', 'title', 'data-mark', 'align', 'start', 'type', 'checked', 'disabled']

// O único campo que o Markdown produz é a caixa de uma tarefa, sempre desligada.
DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.nodeName !== 'INPUT') return
  if (node.getAttribute('type') === 'checkbox') node.setAttribute('disabled', '')
  else node.remove()
})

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
  return DOMPurify.sanitize(html, { ALLOWED_TAGS: TAGS, ALLOWED_ATTR: ATTRIBUTES, ALLOW_DATA_ATTR: false, ALLOW_ARIA_ATTR: false })
}
