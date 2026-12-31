import { Annotation, EditorState, Facet, type Extension, StateEffect, StateField, Transaction } from '@codemirror/state'
import { Decoration, type DecorationSet, EditorView, WidgetType } from '@codemirror/view'
import { createRoot, type Root } from 'react-dom/client'
import { openMenu } from '../ui/open-menu'
import { PAPERS } from '../vault/colors'
import { cardImageOf, colorName, type Cover, coverOf, type NoteImage, setCardImage, setCover } from '../vault/cover'
import { type Property, readProperties, removeProperty } from '../vault/properties'
import { type Attach, pickFiles } from './attachments'
import { frontmatterEnd } from './live-preview'
import { fromApp } from './lock'
import type { PageHead } from './PageTitle'
import { Properties } from './Properties'

const setRaw = StateEffect.define<boolean>()
const setAdding = StateEffect.define<boolean>()
/** O nome da página mudou. */
export const refreshPage = StateEffect.define<null>()
/** Mudanças feitas pelo painel, as únicas que podem mexer nas propriedades escondidas. */
const fromPanel = Annotation.define<boolean>()

interface Panel {
  /** Fim da segunda linha ---, ou 0 se a nota não tem propriedades. */
  end: number
  yaml: string
  /** null se o YAML não pode ser editado pelo painel. */
  items: Property[] | null
  /** Aparece como texto, porque a pessoa está editando ali. */
  raw: boolean
  adding: boolean
  page: PageHead | null
  decorations: DecorationSet
}

const roots = new WeakMap<HTMLElement, Root>()
interface Options {
  /** O nome, que aparece no topo. */
  page?(): PageHead
  tags(): Promise<string[]>
  /** Endereço de uma imagem do cofre, ou null se ela não existir. */
  imageUrl(target: string): string | null
  attach: Attach
}
const options = Facet.define<Options, Options>({ combine: ([first]) => first })

class PanelWidget extends WidgetType {
  constructor(
    readonly page: PageHead | null,
    readonly yaml: string,
    readonly items: Property[] | null,
    readonly adding: boolean,
    readonly cover: (Cover & { url: string | null }) | null,
    readonly image: (NoteImage & { url: string | null }) | null
  ) {
    super()
  }
  override eq(other: PanelWidget) {
    const [page, old] = [this.page, other.page]
    return page?.name === old?.name && page?.editing === old?.editing && page?.coversHidden === old?.coversHidden && page?.locked === old?.locked && !other.items === !this.items && other.yaml === this.yaml && other.adding === this.adding && other.cover?.url === this.cover?.url && other.image?.url === this.image?.url
  }
  override get estimatedHeight() {
    return (this.page ? 140 : 40) + (this.items?.length ?? 0) * 38 + ((this.page ? this.cover && !this.page.coversHidden : this.image) ? 220 : 0)
  }
  toDOM(view: EditorView) {
    const box = document.createElement('div')
    box.className = 'page-head'
    roots.set(box, createRoot(box))
    this.updateDOM(box, view)
    return box
  }
  override updateDOM(box: HTMLElement, view: EditorView) {
    const root = roots.get(box)
    if (!root) return false
    root.render(
      <Properties
        page={this.page}
        items={this.items}
        adding={this.adding}
        cover={this.cover}
        image={this.image}
        chooseCover={(button) => chooseCover(view, button)}
        chooseImage={() => chooseCardImage(view)}
        edit={(change) => editYaml(view, change)}
        stopAdding={() => {
          view.dispatch({ effects: setAdding.of(false) })
          view.focus()
        }}
        leaveTitle={() => {
          view.state.facet(options).page?.().onDone()
          view.focus()
        }}
        editAsText={() => {
          view.dispatch({ effects: setRaw.of(true), selection: { anchor: Math.min(4, view.state.doc.length) }, annotations: fromPanel.of(true) })
          view.focus()
        }}
        onLayout={() => view.requestMeasure()}
        loadTags={() => view.state.facet(options).tags()}
      />
    )
    return true
  }
  override destroy(box: HTMLElement) {
    // O React não deixa desmontar enquanto ele mesmo está montando outra tela.
    setTimeout(() => roots.get(box)?.unmount())
  }
  override ignoreEvent() {
    return true
  }
}

class WarningWidget extends WidgetType {
  override eq() {
    return true
  }
  toDOM() {
    const box = document.createElement('div')
    box.className = 'props-warning'
    box.setAttribute('role', 'note')
    box.textContent = 'O painel não consegue ler estas propriedades. Corrija o texto abaixo.'
    return box
  }
}

/** Só o trecho que mudou, para o desfazer e o cursor continuarem certos. */
function difference(old: string, next: string, at = 0) {
  let start = 0
  while (start < old.length && old[start] === next[start]) start++
  let tail = 0
  while (tail < Math.min(old.length, next.length) - start && old.at(-1 - tail) === next.at(-1 - tail)) tail++
  return { from: at + start, to: at + old.length - tail, insert: next.slice(start, next.length - tail) }
}

/** Muda a nota aberta, também nas propriedades. Devolve o texto novo, ou null se a mudança não é possível. */
export function editText(view: EditorView, change: (text: string) => string | null): string | null {
  const text = view.state.doc.toString()
  const next = change(text)
  if (next !== null && next !== text) view.dispatch({ changes: difference(text, next), annotations: [fromPanel.of(true), fromApp.of(true)], userEvent: 'input.property' })
  return next
}

function editYaml(view: EditorView, change: (yaml: string) => string | null): boolean {
  const { end, yaml } = view.state.field(panel)
  const next = change(yaml)
  if (next === null) return false
  if (next === yaml) return true
  let changes
  if (!end) changes = { from: 0, insert: `---\n${next}---\n` }
  else if (!next.trim()) changes = { from: 0, to: Math.min(end + 1, view.state.doc.length) }
  else changes = difference(yaml, next, 4)
  view.dispatch({ changes, annotations: fromPanel.of(true), userEvent: 'input.property' })
  return true
}

const yamlOf = (state: EditorState, end: number) => (end ? state.doc.sliceString(4, state.doc.lineAt(end).from) : '')

const decorate = (value: Omit<Panel, 'decorations'>, state: EditorState): Panel => {
    const { end, items, raw, adding, yaml, page } = value
    let decorations = Decoration.none
    if (items && !raw && (end || adding || page)) {
      const { imageUrl } = state.facet(options)
      const [cover, image] = [coverOf(items), cardImageOf(items)]
      const widget = new PanelWidget(
        page,
        yaml,
        items,
        adding,
        cover && { ...cover, url: cover.target ? imageUrl(cover.target) : null },
        image && { ...image, url: imageUrl(image.target) }
      )
      decorations = Decoration.set(end ? Decoration.replace({ widget, block: true }).range(0, end) : Decoration.widget({ widget, block: true, side: -1 }).range(0))
    } else {
      const above = (widget: WidgetType, side: number) => Decoration.widget({ widget, block: true, side }).range(0)
      decorations = Decoration.set([
        ...(page ? [above(new PanelWidget(page, '', null, false, null, null), -2)] : []),
        ...(end && !items && !raw ? [above(new WarningWidget(), -1)] : [])
      ])
    }
    return { ...value, decorations }
  }
const panel = StateField.define<Panel>({
    create(state) {
      const end = frontmatterEnd(state)
      const yaml = yamlOf(state, end)
      // Uma aba que volta com o cursor nas propriedades estava com elas em texto.
      const raw = state.selection.main.from > 0 && state.selection.main.from <= end && end < state.doc.length
      return decorate({ end, yaml, items: readProperties(yaml), raw, adding: false, page: state.facet(options).page?.() ?? null }, state)
    },
    update(old, tr) {
      if (!tr.docChanged && !tr.selection && !tr.effects.length) return old
      let { end, yaml, items, raw, adding, page } = old
      if (tr.docChanged) {
        end = frontmatterEnd(tr.state)
        const next = yamlOf(tr.state, end)
        if (next !== yaml) items = readProperties(next)
        yaml = next
        // Quem escreve as linhas --- à mão continua em texto até sair dali.
        if (!old.end && end && tr.isUserEvent('input') && !tr.annotation(fromPanel)) raw = true
        if (tr.annotation(fromPanel)) adding = false
      }
      for (const effect of tr.effects) {
        if (effect.is(setRaw)) raw = effect.value
        if (effect.is(setAdding)) adding = effect.value
        if (effect.is(refreshPage)) page = tr.state.facet(options).page?.() ?? null
      }
      if (raw && (!end || tr.state.selection.main.from > end)) raw = false
      return decorate({ end, yaml, items, raw, adding, page }, tr.state)
    },
    provide: (field) => EditorView.decorations.from(field, (value) => value.decorations)
  })

const isHidden = ({ end, items, raw }: Panel) => end > 0 && items !== null && !raw

/** Com o painel na tela, o cursor e a digitação ficam fora do texto que ele esconde. */
const guard = EditorState.transactionFilter.of((tr: Transaction) => {
  const value = tr.startState.field(panel)
  if (!isHidden(value) || tr.annotation(fromPanel) || tr.isUserEvent('undo') || tr.isUserEvent('redo')) return tr
  if (tr.effects.some((effect) => effect.is(setRaw))) return tr
  const body = value.end + 1
  let touches = false
  tr.changes.iterChangedRanges((from) => (touches ||= from < body))
  if (touches) {
    // Apara a mudança em vez de recusar, para nunca perder o que foi escrito. Ao receber várias linhas
    // de uma vez, o CodeMirror relê a tela toda e pode começar na quebra de linha depois do painel.
    const changes: { from: number; to: number; insert: string }[] = []
    tr.changes.iterChanges((from, to, _, __, text) => {
      const insert = text.toString()
      changes.push({ from: Math.max(from, body), to: Math.max(to, body), insert: from < body ? insert.replace(/^\n/, '') : insert })
    })
    const set = tr.startState.changes(changes)
    // O cursor fica à mesma distância do fim.
    const place = (pos: number) => Math.min(Math.max(set.newLength - (tr.changes.newLength - pos), body), set.newLength)
    const { anchor, head } = tr.newSelection.main
    return {
      changes: set,
      selection: { anchor: place(anchor), head: place(head) },
      effects: tr.effects,
      scrollIntoView: tr.scrollIntoView,
      userEvent: tr.annotation(Transaction.userEvent)
    }
  }
  if (!tr.newSelection.ranges.some((range) => range.from < body)) return tr
  const { anchor, head } = tr.newSelection.main
  return [tr, { selection: { anchor: Math.max(anchor, body), head: Math.max(head, body) }, sequential: true }]
})

export const propertiesPanel = (given: Options): Extension => [options.of(given), panel, guard]

/** Escolhe uma imagem do computador, que é copiada para os anexos. */
function pickImage(view: EditorView, done: (link: string) => void) {
  pickFiles(async ([file]) => {
    if (!file || !/\.(png|jpe?g|gif|webp|svg)$/i.test(file.name)) return
    const link = await view.state.facet(options).attach(file)
    // A nota pode ter sido fechada enquanto isso. A imagem continua na pasta de anexos.
    if (link && view.dom.isConnected) done(link.replace(/^!/, ''))
  }, true)
}

/** A imagem que representa a página no canvas, na timeline e nas bases. */
export function chooseCardImage(view: EditorView) {
  if (view.state.field(panel).items) pickImage(view, (link) => editYaml(view, (yaml) => setCardImage(yaml, link)))
}

/** Abre as cores e as opções da capa, embaixo do botão ou no topo da página. */
export function chooseCover(view: EditorView, button?: HTMLElement) {
  const { items } = view.state.field(panel)
  if (!items) return
  const cover = coverOf(items)
  const set = (value: string) => {
    editYaml(view, (yaml) => setCover(yaml, value))
    // Quem acabou de escolher uma capa quer vê-la.
    const page = view.state.facet(options).page?.()
    if (page?.coversHidden) page.hideCovers(false)
    view.scrollDOM.scrollTop = 0
  }
  const open = () => {
    if (!view.dom.isConnected) return
    if (!button) view.scrollDOM.scrollTop = 0
    const { left, top, bottom } = (button ?? view.dom.querySelector('.page-title') ?? view.dom).getBoundingClientRect()
    openMenu({
      x: left,
      y: button ? bottom + 4 : top,
      items: [
        {
          label: 'Cor da capa',
          colors: PAPERS,
          required: true,
          current: PAPERS.find(({ css }) => css === cover?.color)?.value ?? null,
          choose: (color) => set(colorName(color!))
        },
        'line',
        { label: 'Escolher imagem…', run: () => pickImage(view, set) },
        ...(cover ? [{ label: 'Remover capa', run: () => void editYaml(view, (yaml) => removeProperty(yaml, cover.key)) }] : [])
      ]
    })
  }
  if (button) open()
  // Quem chamou pode ser outro menu, que ainda vai devolver o foco.
  else setTimeout(open)
}

/** Uma nota que termina no --- precisa de uma linha para escrever. Ela só vai para o arquivo com a primeira edição. */
export const withBody = (text: string) => (/^---\n(?:(?!---[ \t]*\n)[^\n]*\n)*---[ \t]*$/.test(text) ? `${text}\n` : text)

export function startAdding(view: EditorView) {
  const value = view.state.field(panel)
  if (!value.items) return
  view.dispatch({ effects: [setRaw.of(false), setAdding.of(true)], scrollIntoView: false })
  view.scrollDOM.scrollTop = 0
}
