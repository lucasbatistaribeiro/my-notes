/** O modo de anotações: grifar o texto escolhido, comentar, mudar a cor e tirar o grifo. O texto em si não muda. */
import { syntaxTree } from '@codemirror/language'
import { type ChangeSpec, type EditorState, type Extension, Prec, StateEffect, StateField } from '@codemirror/state'
import { EditorView, hoverTooltip, keymap, showTooltip, type TooltipView } from '@codemirror/view'
import { domButton, svg } from '../ui/dom'
import { closing, type Highlight, highlightIn, MARKS, withoutNotes } from '../vault/annotations'
import { selectionBar } from './format-bar'
import { frontmatterEnd } from './live-preview'
import { redoNotes, undoNotes } from './lock'
import { prefixOf } from './marks'

interface Found extends Highlight {
  from: number
  to: number
  /** Onde o trecho começa e termina, sem as marcas. */
  start: number
  end: number
}

/** Os grifos que tocam o trecho. */
function highlights(state: EditorState, from: number, to = from): Found[] {
  const out: Found[] = []
  syntaxTree(state).iterate({
    from,
    to,
    enter(node) {
      if (node.name === 'Table') return false
      if (node.name !== 'Highlight') return
      const found = highlightIn(state.sliceDoc(node.from, node.to))
      if (found) out.push({ ...found, from: node.from, to: node.to, start: node.from + 2, end: node.from + 2 + found.text.length })
    }
  })
  return out
}

/** O que não pode ser cortado ao meio: o grifo passa a incluir tudo. */
const WHOLE = /^(WikiLink|WikiEmbed|Image|InlineCode|Escape|Entity|Autolink|URL|HTMLTag|Comment|Highlight)$/
const PAIRS = /^(StrongEmphasis|Emphasis|Strikethrough|Link)$/
function widen(state: EditorState, from: number, to: number): [number, number] {
  for (;;) {
    const before = [from, to]
    syntaxTree(state).iterate({
      from,
      to,
      enter({ name, node }) {
        if (node.to <= from || node.from >= to || (node.from >= from && node.to <= to)) return
        if (WHOLE.test(name) && !(name === 'URL' && node.parent?.name === 'Link')) {
          from = Math.min(from, node.from)
          to = Math.max(to, node.to)
        } else if (PAIRS.test(name)) {
          const marks = name === 'Link' ? node.getChildren('LinkMark') : [node.firstChild!, node.lastChild!]
          const inside = marks.length > 1 && from >= marks[0].to && to <= marks[1].from
          if (inside) return
          from = Math.min(from, node.from)
          to = Math.max(to, node.to)
        }
      }
    })
    if (from === before[0] && to === before[1]) return [from, to]
  }
}

/** Um código, uma tabela ou uma linha divisória não recebe grifo por aqui. */
function canMark(state: EditorState, pos: number) {
  if (pos <= frontmatterEnd(state) && frontmatterEnd(state)) return false
  for (let node = syntaxTree(state).resolveInner(pos, 1); node.parent; node = node.parent) if (/^(FencedCode|CodeBlock|Table|HTMLBlock|CommentBlock|HorizontalRule)$/.test(node.name)) return false
  return true
}

const send = (view: EditorView, changes: ChangeSpec, more: { selection?: { anchor: number }; effects?: StateEffect<unknown> } = {}) => view.dispatch({ changes, userEvent: 'input.annotation', ...more })
const recolor = (view: EditorView, { end, to, comment }: Found, color: string) => send(view, { from: end, to, insert: closing(color, comment) })
function remove(view: EditorView, found: Found[]) {
  send(view, found.flatMap(({ from, start, end, to }) => [{ from, to: start }, { from: end, to }]), { effects: setCard.of(null) })
}

/** Grifa o que está escolhido, uma vez por linha. Os grifos que ele cobre viram um só, com os comentários juntos. */
function mark(view: EditorView, color: string | null, comment: boolean) {
  const { state } = view
  const { main } = state.selection
  const text = state.sliceDoc(main.from, main.to)
  const first = main.from + text.length - text.trimStart().length
  const last = main.to - (text.length - text.trimEnd().length)
  if (first >= last) return
  const around = highlights(state, first, last).find(({ from, to }) => from <= first && to >= last)
  if (around) {
    if (color) recolor(view, around, color)
    view.dispatch({ selection: { anchor: around.start }, effects: setCard.of(comment ? newCard(around.from, true) : null) })
    return
  }
  const [from, to] = widen(state, first, last)
  const covered = highlights(state, from, to).filter((old) => old.from < to && old.to > from)
  const changes: ChangeSpec[] = []
  let place = -1
  for (let pos = from; pos <= to; ) {
    const line = state.doc.lineAt(pos)
    pos = line.to + 1
    const start = Math.max(from, prefixOf(state, line)?.end ?? line.from)
    const part = state.sliceDoc(start, Math.min(to, line.to))
    if (!part.trim() || !canMark(state, start + part.length - part.trimStart().length)) continue
    const [a, b] = [start + part.length - part.trimStart().length, start + part.trimEnd().length]
    const old = covered.filter((other) => other.from >= a && other.to <= b)
    const note = old.map((other) => other.comment).filter(Boolean).join('\n')
    const end = closing(color ?? old[0]?.color ?? 'amarelo', note)
    const whole = `==${withoutNotes(state.sliceDoc(a, b))}${end}`
    // Um texto com sinais de = nas pontas ou no meio não formaria um grifo.
    if (highlightIn(whole)?.length !== whole.length) continue
    changes.push({ from: a, insert: '==' }, ...old.flatMap((other) => [{ from: other.from, to: other.start }, { from: other.end, to: other.to }]), { from: b, insert: end })
    if (place < 0) place = a
  }
  if (!changes.length) return
  send(view, changes, { selection: { anchor: place + 2 }, effects: setCard.of(comment ? newCard(place, true) : null) })
}

const DOT = (css: string) => `<span style="background:${css}"></span>`
const COMMENT = '<path d="M3 3.5h10a.5.5 0 0 1 .5.5v6.5a.5.5 0 0 1-.5.5H8l-3 2.5V11H3a.5.5 0 0 1-.5-.5V4a.5.5 0 0 1 .5-.5z"/>'
const ERASE = '<path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.5 8.5h6l.5-8.5"/>'

const colorButtons = (run: (color: string) => void) =>
  MARKS.map(({ value, label, css }) => {
    const dom = domButton({ label: `Grifar de ${label.toLowerCase()}`, className: 'mark-color', html: DOT(css), run: () => run(value) })
    dom.dataset.color = value
    return dom
  })
const press = (buttons: HTMLElement[], color?: string) => buttons.forEach((dom) => dom.setAttribute('aria-pressed', String(dom.dataset.color === color)))

/** Aparece sobre o texto escolhido. */
function bar(view: EditorView): TooltipView {
  const dom = document.createElement('div')
  dom.className = 'bar format-bar'
  dom.setAttribute('role', 'toolbar')
  dom.setAttribute('aria-label', 'Anotar')
  const colors = colorButtons((color) => mark(view, color, false))
  const inside = (state: EditorState) => {
    const { from, to } = state.selection.main
    return highlights(state, from, to).filter((other) => other.from < to && other.to > from)
  }
  const erase = domButton({ label: 'Tirar o grifo', html: svg(16, ERASE), run: () => remove(view, inside(view.state)) })
  dom.append(...colors, domButton({ label: 'Comentar', html: `${svg(16, COMMENT)} Comentar`, className: 'mark-comment', run: () => mark(view, null, true) }), erase)
  const show = (state: EditorState) => {
    const old = inside(state)
    press(colors, old.length === 1 ? old[0].color : undefined)
    erase.hidden = !old.length
  }
  show(view.state)
  return { dom, update: (update) => show(update.state) }
}

interface Card {
  /** Onde o grifo começa. */
  at: number
  create(view: EditorView): TooltipView
}
const setCard = StateEffect.define<Card | null>()
const newCard = (at: number, focus: boolean): Card => ({ at, create: (view) => drawCard(view, focus) })
const cardField = StateField.define<Card | null>({
  create: () => null,
  update(old, tr) {
    let now = old && tr.docChanged ? { ...old, at: tr.changes.mapPos(old.at, 1) } : old
    if (tr.selection && tr.isUserEvent('select')) {
      const { main } = tr.state.selection
      const found = main.empty ? highlights(tr.state, main.head)[0] : undefined
      now = !found ? null : found.from === now?.at ? now : newCard(found.from, false)
    }
    for (const effect of tr.effects) if (effect.is(setCard)) now = effect.value
    return now && tr.docChanged && !tr.state.sliceDoc(now.at, now.at + 2).startsWith('==') ? null : now
  },
  provide: (field) => showTooltip.from(field, (card) => card && { pos: card.at, create: card.create })
})

/** A anotação de um grifo. O que se escreve vai na hora para a página. */
function drawCard(view: EditorView, focus: boolean): TooltipView {
  const current = () => {
    const at = view.state.field(cardField, false)?.at
    return at === undefined ? undefined : highlights(view.state, at).find(({ from }) => from === at)
  }
  const dom = document.createElement('div')
  dom.className = 'note-card'
  dom.setAttribute('role', 'group')
  dom.setAttribute('aria-label', 'Anotação')
  const row = document.createElement('div')
  const colors = colorButtons((color) => {
    const found = current()
    if (found) recolor(view, found, color)
  })
  const erase = domButton({ label: 'Tirar o grifo', html: svg(16, ERASE), run: () => {
    const found = current()
    if (found) remove(view, [found])
  } })
  row.append(...colors, erase)
  const text = document.createElement('textarea')
  Object.assign(text, { rows: 1, placeholder: 'Escreva um comentário…', value: current()?.comment ?? '' })
  text.setAttribute('aria-label', 'Comentário')
  text.oninput = () => {
    const found = current()
    if (found) send(view, { from: found.end, to: found.to, insert: closing(found.color, text.value) })
  }
  text.onkeydown = (event) => {
    event.stopPropagation()
    if (event.isComposing || (event.key !== 'Escape' && !(event.key === 'Enter' && !event.shiftKey))) return
    event.preventDefault()
    view.dispatch({ effects: setCard.of(null) })
    view.focus()
  }
  dom.append(row, text)
  press(colors, current()?.color)
  return {
    dom,
    mount: () => focus && text.focus(),
    update(update) {
      if (!update.docChanged) return
      const found = current()
      press(colors, found?.color)
      // Desfazer, por exemplo.
      if (found && document.activeElement !== text) text.value = found.comment
    }
  }
}

export const annotating = (): Extension => [
  selectionBar(bar),
  cardField,
  Prec.highest(
    keymap.of([
      { key: 'Mod-z', run: undoNotes, shift: redoNotes },
      { key: 'Mod-y', run: redoNotes },
      { key: 'Escape', run: (view) => (view.state.field(cardField) ? (view.dispatch({ effects: setCard.of(null) }), true) : false) }
    ])
  )
]

/** Nos outros modos, o comentário aparece com o mouse em cima do grifo. */
export const showComments: Extension = hoverTooltip(
  (view, pos) => {
    const found = highlights(view.state, pos).find(({ comment }) => comment)
    if (!found) return null
    return {
      pos: found.from,
      end: found.to,
      above: true,
      create() {
        const dom = document.createElement('div')
        dom.className = 'note-text'
        dom.textContent = found.comment
        return { dom }
      }
    }
  },
  { hideOnChange: true, hoverTime: 200 }
)
