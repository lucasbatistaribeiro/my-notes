import { OpenDoc, SnapshotDoc } from '../ui/open-doc'
import type { Editable, OpenFile } from '../ui/open-file'
import { type CanvasData, type CanvasNode, type CanvasSettings, parseCanvas, serializeCanvas, settingsOf, withSettings } from './json-canvas'
import { type Ids, patchNodes, removeItems } from './operations'

type Size = Pick<CanvasNode, 'width' | 'height'>
const TOGETHER = 1000

/** O canvas aberto. Os ids que vão no aviso passam a ser a seleção. */
export class CanvasDoc extends SnapshotDoc<CanvasData, Ids> {
  private last: { tag?: string; time: number } = { time: 0 }
  /** O canvas com o texto que está sendo escrito num cartão. */
  private draft: (() => CanvasData) | null = null
  /** Guarda esse texto como um passo do histórico. */
  private endDraft: (() => void) | null = null
  /** Os cartões pelo id. Refeito só quando eles mudam: procurar um a um na lista pesava a cada quadro, com muitos cartões escolhidos. */
  private index: { nodes: CanvasNode[]; byId: Map<string, CanvasNode> } | null = null

  constructor(file: OpenFile) {
    super(file, parseCanvas(file.text))
  }

  static of(file: OpenFile, known?: CanvasDoc): CanvasDoc {
    return OpenDoc.reuse(file, known, () => new CanvasDoc(file))
  }

  protected serialize(data: CanvasData) {
    return serializeCanvas(data)
  }

  /** Com o texto que está sendo escrito num cartão. */
  protected override latest() {
    return this.draft?.() ?? this.data
  }

  nodeOf(id: string): CanvasNode | undefined {
    const { nodes } = this.data
    if (this.index?.nodes !== nodes) {
      const byId = new Map<string, CanvasNode>()
      // Com ids repetidos, num arquivo mexido à mão, vale o primeiro, como ao percorrer a lista.
      for (const node of nodes) if (!byId.has(node.id)) byId.set(node.id, node)
      this.index = { nodes, byId }
    }
    return this.index.byId.get(id)
  }

  /** Mudanças seguidas com a mesma etiqueta são desfeitas de uma vez. */
  apply(change: (data: CanvasData) => CanvasData, { select, tag }: { select?: Ids; tag?: string } = {}) {
    const next = change(this.data)
    if (next === this.data) return
    const time = Date.now()
    const same = !!tag && tag === this.last.tag && time - this.last.time <= TOGETHER
    this.last = { tag, time }
    this.commit(next, same, select)
  }

  /** O texto que está sendo escrito é o último passo: é ele que volta. */
  override undo() {
    this.endDraft?.()
    this.last = { time: 0 }
    super.undo()
  }

  override redo() {
    this.endDraft?.()
    this.last = { time: 0 }
    super.redo()
  }

  get settings() {
    return settingsOf(this.data)
  }

  /** Fica fora do histórico: desfazer um cartão não muda as configurações. */
  setSettings(settings: CanvasSettings) {
    const change = (data: CanvasData) => withSettings(data, settings)
    this.past = this.past.map(change)
    this.future = this.future.map(change)
    this.show(change(this.data))
  }

  /** Um acerto que faz parte do passo anterior, como a altura depois de mudar a letra. */
  amend(change: (data: CanvasData) => CanvasData) {
    const next = change(this.data)
    if (next !== this.data) this.show(next)
  }

  /** Tira um texto que ficou vazio. Se ele acabou de ser criado, é como se nunca tivesse existido. */
  dropEmpty(id: string) {
    const nodeIn = (data: CanvasData) => data.nodes.find((node) => node.id === id)
    // Volta para antes de ele existir, passando pelas mudanças de estilo.
    let at = this.past.length - 1
    while (at >= 0 && nodeIn(this.past[at])?.text === '') at--
    const without = (data: CanvasData) => removeItems(data, new Set([id]))
    if (at < 0 || nodeIn(this.past[at])) return this.apply(without)
    // O que mudou no resto do canvas enquanto ele existia continua, e continua podendo ser desfeito.
    const steps = this.past.slice(0, at + 1)
    for (const data of [...this.past.slice(at + 1), this.data].map(without)) if (this.serialize(data) !== this.serialize(steps.at(-1)!)) steps.push(data)
    const now = steps.pop()!
    this.past = steps
    this.future = this.future.map((data) => (nodeIn(data)?.text === '' ? without(data) : data))
    this.last = { time: 0 }
    this.show(now)
  }

  /**
   * O texto de um cartão, para o editor. Grava enquanto se escreve e vira um só passo no histórico, ao sair.
   * Num texto livre e num post-it, o tamanho acompanha o que foi escrito.
   */
  textOf(id: string, sizeOf?: () => Partial<Size>): Editable {
    let read: (() => string) | null = null
    const withText = (data: CanvasData, text: string) => patchNodes(data, (node) => (node.id === id ? { text, ...sizeOf?.() } : undefined))
    const end = () => {
      if (!read) return
      const text = read()
      read = null
      this.draft = this.endDraft = null
      this.apply((data) => withText(data, text))
    }
    return {
      path: '',
      text: this.nodeOf(id)?.text ?? '',
      dirty: false,
      memory: {},
      edit: (getText) => {
        read = getText
        this.draft = () => withText(this.data, getText())
        this.endDraft = end
        this.save()
      },
      flush: async () => end()
    }
  }
}
