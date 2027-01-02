import { syntaxTree } from '@codemirror/language'
import { type EditorState, type Range, StateEffect, type Text } from '@codemirror/state'
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate, WidgetType } from '@codemirror/view'
import type { SyntaxNodeRef } from '@lezer/common'
import { highlightIn } from '../vault/annotations'
import { isBase } from '../vault/names'
import { plainText } from '../vault/outline'
import { isFront } from '../vault/text'
import { svg } from '../ui/dom'
import { cleanUrl } from './links'
import type { PageMode } from './lock'
import { RowWidget, type TableOptions, typingTable } from './table'
import { cellsOf } from './table-text'

/** Refaz a formatação quando os arquivos do cofre mudam: um link ou uma imagem pode ter passado a existir. */
export const refresh = StateEffect.define<null>()

export interface PreviewOptions {
  /** Endereço de uma imagem do cofre, ou null se ela não existir. */
  imageUrl(target: string): string | null
  linkExists(target: string): boolean
  mode?(): PageMode
  openLink(target: string, newTab: boolean): void
  openTag(tag: string): void
  /** O endereço de um [texto](nota.md) na forma que as funções acima usam. Sem source, vale o arquivo na tela. */
  fromMarkdown(url: string, source?: string): string
  /** Sem ele, uma base dentro do texto aparece como um link. */
  embeds?: Embeds
}

/** As bases dentro do texto. O editor cuida do lugar, e o React desenha. */
export interface Embeds {
  add(box: HTMLElement, target: string, view: EditorView): void
  remove(box: HTMLElement): void
}

class EmbedWidget extends WidgetType {
  constructor(
    readonly target: string,
    readonly embeds: Embeds
  ) {
    super()
  }
  override eq(other: EmbedWidget) {
    return other.target === this.target
  }
  toDOM(view: EditorView) {
    const box = document.createElement('div')
    box.className = 'lp-embed'
    this.embeds.add(box, this.target, view)
    return box
  }
  override destroy(box: HTMLElement) {
    this.embeds.remove(box)
  }
  override ignoreEvent() {
    return true
  }
}

/** Menor que isto, uma imagem fica no tamanho dela: um ícone esticado só mostraria os pontos. */
const SMALL = 200

class ImageWidget extends WidgetType {
  constructor(
    readonly url: string | null,
    readonly label: string,
    /** Sozinha na linha, ela ocupa a largura do texto. */
    readonly alone: boolean
  ) {
    super()
  }
  override eq(other: ImageWidget) {
    return other.url === this.url && other.label === this.label && other.alone === this.alone
  }
  toDOM(view: EditorView) {
    if (!this.url) {
      const missing = document.createElement('span')
      missing.className = 'lp-missing'
      missing.textContent = `Imagem não encontrada: ${this.label}`
      return missing
    }
    const image = document.createElement('img')
    image.className = 'lp-image'
    image.alt = this.label
    image.src = this.url
    image.onload = () => {
      image.classList.toggle('lp-image-wide', this.alone && image.naturalWidth >= SMALL)
      view.requestMeasure()
    }
    return image
  }
}

class CheckboxWidget extends WidgetType {
  /** label: o texto da tarefa, que o leitor de tela diz junto com a caixa. */
  constructor(
    readonly checked: boolean,
    readonly label: string
  ) {
    super()
  }
  override eq(other: CheckboxWidget) {
    return other.checked === this.checked && other.label === this.label
  }
  toDOM(view: EditorView) {
    const box = document.createElement('input')
    box.type = 'checkbox'
    box.className = 'lp-checkbox'
    box.checked = this.checked
    box.ariaLabel = this.label
    const toggle = (event: Event) => {
      event.preventDefault()
      const from = view.posAtDOM(box)
      view.dispatch({ changes: { from: from + 1, to: from + 2, insert: box.checked ? ' ' : 'x' } })
    }
    box.onmousedown = toggle
    box.onkeydown = (event) => event.key === ' ' && !event.repeat && toggle(event)
    // Quem marca a caixa é o texto. Sem isto, o navegador a mudaria outra vez, sem gravar.
    box.onclick = (event) => event.preventDefault()
    return box
  }
  /** A caixa continua a mesma, para não perder o foco do teclado. */
  override updateDOM(box: HTMLElement) {
    ;(box as HTMLInputElement).checked = this.checked
    box.ariaLabel = this.label
    return true
  }
  override ignoreEvent() {
    return true
  }
}

class BulletWidget extends WidgetType {
  override eq() {
    return true
  }
  toDOM() {
    const bullet = document.createElement('span')
    bullet.className = 'lp-bullet'
    bullet.textContent = '•'
    return bullet
  }
}

/** Fica no fim de um grifo com comentário. */
class CommentWidget extends WidgetType {
  override eq() {
    return true
  }
  toDOM() {
    const dom = document.createElement('span')
    dom.className = 'lp-comment'
    dom.innerHTML = svg(16, '<path d="M3 3.5h10a.5.5 0 0 1 .5.5v6.5a.5.5 0 0 1-.5.5H8l-3 2.5V11H3a.5.5 0 0 1-.5-.5V4a.5.5 0 0 1 .5-.5z"/>')
    return dom
  }
  override ignoreEvent() {
    return false
  }
}
const commented = Decoration.replace({ widget: new CommentWidget() })

const hide = Decoration.replace({})
const line = (name: string) => Decoration.line({ class: name })
/** O texto de uma tarefa, sem as marcas do Markdown. */
const taskText = (doc: Text, from: number) => plainText(doc.sliceString(from, doc.lineAt(from).to)).trim() || 'Tarefa'
/** Um título também é título para o leitor de tela. */
const titleLine = (level: string, hint?: string) => Decoration.line({ class: `lp-h lp-h${level}`, attributes: { role: 'heading', 'aria-level': level, ...(hint && { 'data-hint': hint }) } })
const quoteLine = line('lp-quote')
const codeLine = line('lp-code')
const propsLine = line('lp-props')
const ruleLine = line('lp-rule')

/** Fim do bloco de propriedades no topo da nota, ou 0. */
export function frontmatterEnd(state: EditorState): number {
  if (state.doc.line(1).text !== '---') return 0
  const last = Math.min(state.doc.lines, 300)
  const first = state.doc.line(1).to + 1
  for (let i = 2; i <= last; i++) {
    const current = state.doc.line(i)
    if (/^---[ \t]*$/.test(current.text)) return isFront(state.doc.sliceString(first, current.from)) ? current.to : 0
  }
  return 0
}

/** O que é uma coisa só para o cursor: ele passa por cima, e apagar tira tudo. */
const whole = Decoration.mark({})

function build(view: EditorView, options: TableOptions): { shown: DecorationSet; atomic: DecorationSet } {
  const { state } = view
  const { doc } = state
  const out: Range<Decoration>[] = []
  const atomic: Range<Decoration>[] = []
  // As marcas ficam sempre escondidas. Só as pontas de um código aparecem como texto onde está o cursor.
  const touched = (from: number, to: number) =>
    state.selection.ranges.some((r) => r.to >= doc.lineAt(from).from && r.from <= doc.lineAt(to).to)
  const alone = (from: number, to: number) => doc.lineAt(from).text.trim() === doc.sliceString(from, to)
  const eachLine = (from: number, to: number, decoration: Decoration) => {
    for (const range of view.visibleRanges) {
      let pos = Math.max(from, range.from)
      const end = Math.min(to, range.to)
      while (pos <= end) {
        const current = doc.lineAt(pos)
        out.push(decoration.range(current.from))
        pos = current.to + 1
      }
    }
  }
  const front = frontmatterEnd(state)
  if (front) eachLine(0, front, propsLine)

  const visit = (node: SyntaxNodeRef): boolean | void => {
    const { from, to, name } = node
    if (front && from < front && name !== 'Document') return false
    const heading = /^ATXHeading(\d)$/.exec(name)
    if (heading) {
      const current = doc.lineAt(from)
      // Um # sozinho ainda pode virar uma tag.
      if (doc.sliceString(from + +heading[1], from + +heading[1] + 1) !== ' ') return
      const empty = !current.text.slice(from - current.from + +heading[1]).trim()
      out.push(titleLine(heading[1], empty ? `Título ${heading[1]}` : undefined).range(current.from))
      return
    }
    switch (name) {
      case 'HeaderMark': {
        const parent = node.node.parent
        if (!parent || parent.name.startsWith('Setext')) return
        if (from !== parent.from) out.push(hide.range(from, to))
        else if (doc.sliceString(to, to + 1) === ' ') out.push(hide.range(from, to + 1))
        return
      }
      case 'EmphasisMark':
      case 'StrikethroughMark':
        out.push(hide.range(from, to))
        return
      case 'Highlight': {
        const found = highlightIn(doc.sliceString(from, to))
        if (!found) return
        const end = from + 2 + found.text.length
        out.push(hide.range(from, from + 2), Decoration.mark({ class: 'lp-mark', attributes: { 'data-mark': found.color } }).range(from + 2, end), (found.comment.trim() ? commented : hide).range(end, to))
        return
      }
      case 'Escape':
        out.push(hide.range(from, from + 1))
        atomic.push(whole.range(from, to))
        return
      case 'InlineCode':
        out.push(Decoration.mark({ class: 'lp-inline-code' }).range(from, to))
        return
      case 'CodeMark':
        if (node.node.parent?.name === 'InlineCode' || !touched(from, to)) out.push(hide.range(from, to))
        return
      case 'FencedCode':
      case 'CodeBlock':
        eachLine(from, to, codeLine)
        return
      case 'Blockquote':
        eachLine(from, to, quoteLine)
        return
      case 'QuoteMark':
        out.push(hide.range(from, doc.sliceString(to, to + 1) === ' ' ? to + 1 : to))
        return
      case 'HorizontalRule':
        out.push(ruleLine.range(doc.lineAt(from).from), hide.range(from, to))
        return
      case 'ListMark': {
        const mark = doc.sliceString(from, from + 6)
        // Sem o espaço, ainda pode virar outra coisa.
        if (!/^[-*+] /.test(mark)) return
        const task = /^[-*+] \[[ xX]\] /.test(mark)
        out.push(task ? hide.range(from, to + 1) : Decoration.replace({ widget: new BulletWidget() }).range(from, to))
        if (task) out.push(Decoration.replace({ widget: new CheckboxWidget(/x/i.test(mark), taskText(doc, from + 5)) }).range(from + 2, from + 5))
        return
      }
      case 'TaskMarker':
        // Numa lista sem número, a caixa já foi posta com o marcador.
        if (/^[-*+] $/.test(doc.sliceString(from - 2, from))) return
        out.push(
          Decoration.replace({
            widget: new CheckboxWidget(/x/i.test(doc.sliceString(from, to)), taskText(doc, to))
          }).range(from, to)
        )
        return
      case 'WikiEmbed':
      case 'WikiLink': {
        const embed = name === 'WikiEmbed'
        const open = embed ? 3 : 2
        const inner = doc.sliceString(from + open, to - 2)
        const bar = inner.indexOf('|')
        const target = bar < 0 ? inner : inner.slice(0, bar)
        if (embed || bar < 0) atomic.push(whole.range(from, to))
        if (embed && /\.(png|jpe?g|gif|webp|svg)$/i.test(target)) {
          out.push(Decoration.replace({ widget: new ImageWidget(options.imageUrl(target), target, alone(from, to)) }).range(from, to))
        } else if (embed && options.embeds && isBase(target.split('#')[0].trim())) {
          out.push(Decoration.replace({ widget: new EmbedWidget(target, options.embeds) }).range(from, to))
        } else {
          const start = from + open + (bar < 0 ? 0 : bar + 1)
          if (start >= to - 2) return false
          out.push(
            hide.range(from, start),
            Decoration.mark({
              class: options.linkExists(target) ? 'lp-link' : 'lp-link lp-link-missing',
              attributes: { 'data-target': target }
            }).range(start, to - 2),
            hide.range(to - 2, to)
          )
        }
        return false
      }
      case 'Image': {
        const match = /^!\[([^\]]*)\]\(<?([^)>]+?)>?(?:\s+"[^"]*")?\)$/.exec(doc.sliceString(from, to))
        if (!match) return false
        const url = /^[a-z]+:/i.test(match[2]) ? null : options.imageUrl(options.fromMarkdown(match[2]))
        atomic.push(whole.range(from, to))
        out.push(Decoration.replace({ widget: new ImageWidget(url, match[1] || match[2], alone(from, to)) }).range(from, to))
        return false
      }
      case 'Link': {
        const url = node.node.getChild('URL')
        const marks = node.node.getChildren('LinkMark')
        if (!url || marks.length < 2) return
        if (marks[0].to >= marks[1].from) return false
        out.push(
          hide.range(from, marks[0].to),
          Decoration.mark({
            class: 'lp-link',
            attributes: { 'data-target': options.fromMarkdown(cleanUrl(doc.sliceString(url.from, url.to))) }
          }).range(marks[0].to, marks[1].from),
          hide.range(marks[1].from, to)
        )
        return
      }
      case 'Table': {
        if (state.field(typingTable, false) && touched(from, to)) return false
        const first = doc.lineAt(from).number
        const last = doc.lineAt(to).number
        const width = cellsOf(doc.line(first).text).length
        for (const range of view.visibleRanges) {
          let pos = Math.max(from, range.from)
          while (pos <= Math.min(to, range.to)) {
            const current = doc.lineAt(pos)
            if (current.number === first + 1) {
              out.push(line('lp-row-divider').range(current.from))
              if (current.length) out.push(hide.range(current.from, current.to))
            } else if (current.length) {
              const cells = cellsOf(current.text).map(({ text }) => text)
              while (cells.length < width) cells.push('')
              const widget = new RowWidget(cells, current.number === first, current.number === last || (last === first + 1 && current.number === first), options)
              out.push(Decoration.replace({ widget }).range(current.from, current.to))
            }
            pos = current.to + 1
          }
        }
        return false
      }
    }
  }

  for (const { from, to } of view.visibleRanges) syntaxTree(state).iterate({ from, to, enter: visit })
  return { shown: Decoration.set(out, true), atomic: Decoration.set(atomic, true) }
}

export function livePreview(options: TableOptions) {
  const plugin = ViewPlugin.fromClass(
      class {
        drawn: ReturnType<typeof build>
        constructor(view: EditorView) {
          this.drawn = build(view, options)
        }
        update(update: ViewUpdate) {
          if (
            update.docChanged ||
            update.viewportChanged ||
            update.selectionSet ||
            update.transactions.some((tr) => tr.effects.some((effect) => effect.is(refresh))) ||
            syntaxTree(update.state) !== syntaxTree(update.startState)
          ) {
            this.drawn = build(update.view, options)
          }
        }
      },
      { decorations: (plugin) => plugin.drawn.shown }
    )
  return [
    plugin,
    EditorView.atomicRanges.of((view) => view.plugin(plugin)?.drawn.atomic ?? Decoration.none),
    EditorView.domEventHandlers({
      mousedown(event) {
        const target = (event.target as HTMLElement).closest<HTMLElement>('[data-target]')?.dataset.target
        if (!target || event.button > 1) return false
        // Ao anotar, o clique pode ser o começo de uma escolha de texto.
        if (options.mode?.() === 'annotate' && !event.button && !event.ctrlKey) return false
        event.preventDefault()
        options.openLink(target, event.ctrlKey || event.button === 1)
        return true
      },
      click(event, view) {
        const at = event.target as HTMLElement
        const target = at.closest<HTMLElement>('[data-target]')?.dataset.target
        if (!target || event.ctrlKey || options.mode?.() !== 'annotate' || !view.state.selection.main.empty || at.closest('.lp-mark')) return false
        options.openLink(target, false)
        return true
      }
    })
  ]
}
