/** O modo de anotações: grifar o texto escolhido, comentar, mudar a cor e tirar o grifo. O texto em si não muda. */
import { defaultKeymap, history, historyKeymap, insertNewline } from '@codemirror/commands'
import { syntaxTree } from '@codemirror/language'
import { Annotation, type ChangeSpec, EditorState, type Extension, Facet, Prec, StateEffect, StateField } from '@codemirror/state'
import { drawSelection, EditorView, hoverTooltip, keymap, placeholder, showTooltip, tooltips, type TooltipView } from '@codemirror/view'
import { domButton, svg } from '../ui/dom'
import { space } from '../ui/tokens'
import { closing, type Highlight, highlightIn, MARKS, type Note, notesOf, partsOf, readDate, withoutNotes } from '../vault/annotations'
import { selectionBar } from './format-bar'
import { frontmatterEnd, type PreviewOptions } from './live-preview'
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
const recolor = (view: EditorView, { end, to, comment, date }: Found, color: string) => send(view, { from: end, to, insert: closing(color, comment, date) })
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
    const end = closing(color ?? old[0]?.color ?? 'amarelo', note, old.find((other) => other.date)?.date)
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
  focus: boolean
}
/** O que o campo do comentário tem além do texto: links, tags e sugestões. */
const commentField = Facet.define<Extension, Extension>({ combine: ([first]) => first ?? [] })
const setCard = StateEffect.define<Card | null>()
const newCard = (at: number, focus: boolean): Card => ({ at, focus })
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
  provide: (field) => showTooltip.from(field, (card) => card && { pos: card.at, create: card.focus ? openCard : showCard })
})

// Sempre as mesmas funções: a caixa não é refeita enquanto se escreve.
const openCard = (view: EditorView) => drawCard(view, true)
const showCard = (view: EditorView) => drawCard(view, false)

/** No painel, a lista de sugestões não encosta na borda da janela. */
const windowSpace = () => {
  const gap = space('gap-s')
  return { top: gap, left: gap, bottom: innerHeight - gap, right: innerWidth - gap }
}

const fromPage = Annotation.define<boolean>()
/** O campo de um comentário, igual na caixa sobre o grifo e no painel. */
function commentText(doc: string, extensions: Extension, write: (text: string) => void, close: () => boolean) {
  const text = new EditorView({
    state: EditorState.create({
      doc,
      extensions: [
        extensions,
        keymap.of([{ key: 'Enter', run: close, shift: insertNewline }, { key: 'Escape', run: close }, ...historyKeymap, ...defaultKeymap]),
        history(),
        // O editor da página esconde o cursor do sistema também aqui dentro.
        drawSelection(),
        EditorView.lineWrapping,
        placeholder('Comente. Use # para tags e páginas'),
        EditorView.contentAttributes.of({ 'aria-label': 'Comentário', spellcheck: 'true' }),
        tooltips({ parent: document.body, tooltipSpace: windowSpace }),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !update.transactions.some((tr) => tr.annotation(fromPage))) write(update.state.doc.toString())
        })
      ]
    })
  })
  // Os atalhos do app e da página não valem enquanto se escreve aqui.
  text.dom.addEventListener('keydown', (event) => event.stopPropagation())
  return text
}
const focusEnd = (text: EditorView) => {
  text.focus()
  text.dispatch({ selection: { anchor: text.state.doc.length } })
}

function inTable(state: EditorState, pos: number) {
  for (let node = syntaxTree(state).resolveInner(pos, 1); node.parent; node = node.parent) if (node.name === 'Table') return true
  return false
}

/** Edita o comentário de um grifo fora da página, no lugar dado. Chama o fim ao sair, e devolve como desmontar. */
export function editNote(view: EditorView, parent: HTMLElement, note: Note, extensions: Extension, done: (byKey: boolean) => void): () => void {
  let now = note
  // Numa tabela, uma barra sem escape abriria outra coluna.
  const table = inTable(view.state, note.pos)
  const write = (value: string) => {
    const comment = table ? value.replace(/\\?\|/g, '\\|') : value
    const same = notesOf(view.state.doc.toString()).filter((other) => other.text === now.text && other.color === now.color && other.comment === now.comment && other.date === now.date)
    const [found] = same.sort((a, b) => Math.abs(a.pos - now.pos) - Math.abs(b.pos - now.pos))
    // O grifo saiu da página: melhor não escrever do que escrever no lugar errado.
    if (!found) return done(false)
    send(view, { from: found.pos + 2 + found.text.length, to: found.pos + found.length, insert: closing(found.color, comment, found.date) })
    now = notesOf(view.state.doc.toString()).find(({ pos }) => pos === found.pos) ?? found
  }
  // A caixa sobre o grifo, aberta pelo primeiro clique, mostraria o mesmo campo duas vezes.
  view.dispatch({ effects: setCard.of(null) })
  const close = () => {
    done(true)
    return true
  }
  const text = commentText(table ? note.comment.replaceAll('\\|', '|') : note.comment, extensions, write, close)
  // Trocar de janela também tira o foco, mas quem volta quer continuar.
  text.contentDOM.addEventListener('blur', () => document.hasFocus() && done(false))
  parent.append(text.dom)
  focusEnd(text)
  return () => text.destroy()
}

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
  const date = document.createElement('small')
  const close = () => {
    view.dispatch({ effects: setCard.of(null) })
    view.focus()
    return true
  }
  const write = (comment: string) => {
    const found = current()
    if (found) send(view, { from: found.end, to: found.to, insert: closing(found.color, comment, found.date) })
  }
  const text = commentText(current()?.comment ?? '', view.state.facet(commentField), write, close)
  dom.append(row, text.dom, date)
  const show = () => {
    const found = current()
    press(colors, found?.color)
    date.textContent = found?.date ? readDate(found.date) : ''
    // Desfazer, por exemplo.
    if (found && !text.hasFocus && found.comment !== text.state.doc.toString()) text.dispatch({ changes: { from: 0, to: text.state.doc.length, insert: found.comment }, annotations: fromPage.of(true) })
  }
  show()
  return {
    dom,
    mount() {
      if (focus) focusEnd(text)
    },
    update: (update) => update.docChanged && show(),
    destroy: () => text.destroy()
  }
}

export const annotating = (field: Extension): Extension => [
  commentField.of(field),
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
export const showComments = (options: Pick<PreviewOptions, 'openLink' | 'openTag'>): Extension =>
  hoverTooltip(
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
          for (const part of partsOf(found.comment)) {
            if (part.kind === 'text') dom.append(part.text)
            else if (part.kind === 'tag') dom.append(domButton({ label: `#${part.text}`, className: 'note-tag', run: () => options.openTag(part.text) }))
            else dom.append(domButton({ label: part.text, className: 'note-link', run: (event) => options.openLink(part.target, event.ctrlKey) }))
          }
          if (found.date) dom.append(Object.assign(document.createElement('small'), { textContent: readDate(found.date) }))
          return { dom }
        }
      }
    },
    { hideOnChange: true, hoverTime: 200 }
  )
