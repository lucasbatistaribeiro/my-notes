/** O que canvas, timeline e base têm em comum: um arquivo aberto com desfazer, que continua na memória ao trocar de aba. */
import type { OpenFile } from './open-file'

const STEPS = 200

/** Step é o que fica guardado para desfazer: a versão inteira de antes, ou como voltar. */
export abstract class OpenDoc<Step> {
  protected past: Step[] = []
  protected future: Step[] = []

  constructor(protected file: OpenFile) {}

  /** O conteúdo como fica no arquivo. */
  protected abstract readonly text: string

  /** Se o arquivo mudou no disco, o histórico antigo não vale mais: desfazer apagaria a mudança de fora. */
  protected static reuse<Doc extends OpenDoc<unknown>>(file: OpenFile, known: Doc | undefined, create: () => Doc): Doc {
    if (!known || (known.file !== file && known.text !== file.text)) return create()
    known.file = file
    return known
  }

  get canUndo() {
    return this.past.length > 0
  }
  get canRedo() {
    return this.future.length > 0
  }

  protected record(step: Step) {
    this.past = [...this.past, step].slice(-STEPS)
    this.future = []
  }

  abstract undo(): void | Promise<void>
  abstract redo(): void | Promise<void>
}

/** Um documento em que cada passo é o conteúdo inteiro de antes. Detail é o que a mudança conta à tela além do conteúdo. */
export abstract class SnapshotDoc<Data, Detail = undefined> extends OpenDoc<Data> {
  /** Avisa a tela. */
  onChange: (detail?: Detail) => void = () => {}

  constructor(
    file: OpenFile,
    public data: Data
  ) {
    super(file)
  }

  protected abstract serialize(data: Data): string

  protected get text() {
    return this.serialize(this.data)
  }

  /** O que vai para o arquivo. Pode ter algo que ainda não entrou no histórico. */
  protected latest() {
    return this.data
  }

  protected save() {
    this.file.edit(() => this.serialize(this.latest()))
  }

  protected show(data: Data, detail?: Detail) {
    this.data = data
    this.save()
    this.onChange(detail)
  }

  /** same: continua o passo anterior, e desfazer volta os dois juntos. */
  protected commit(data: Data, same: boolean, detail?: Detail) {
    if (same) this.future = []
    else this.record(this.data)
    this.show(data, detail)
  }

  undo() {
    const data = this.past.pop()
    if (data === undefined) return
    this.future.push(this.data)
    this.show(data)
  }

  redo() {
    const data = this.future.pop()
    if (data === undefined) return
    this.past.push(this.data)
    this.show(data)
  }
}
