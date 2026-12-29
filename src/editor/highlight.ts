import type { MarkdownConfig } from '@lezer/markdown'
import { highlightIn } from '../vault/annotations'

const EQUALS = 61

/** Reconhece ==trecho==, com a cor e o comentário que vêm depois. A marca do fim inclui os dois. */
export const highlight: MarkdownConfig = {
  defineNodes: ['Highlight', 'HighlightMark'],
  parseInline: [
    {
      name: 'Highlight',
      before: 'Emphasis',
      parse(cx, next, pos) {
        if (next !== EQUALS || cx.char(pos + 1) !== EQUALS || cx.char(pos - 1) === EQUALS) return -1
        const found = highlightIn(cx.slice(pos, cx.end))
        if (!found) return -1
        const [from, to, end] = [pos + 2, pos + 2 + found.text.length, pos + found.length]
        return cx.addElement(cx.elt('Highlight', pos, end, [cx.elt('HighlightMark', pos, from), ...cx.parser.parseInline(found.text, from), cx.elt('HighlightMark', to, end)]))
      }
    }
  ]
}
