import { platform } from '../platform'
import { movedPath } from '../vault/names'
import { applyChanges, followChanges, type TextChange, toEditor, toFile } from '../vault/text'

export type SaveStatus = 'saved' | 'pending' | 'conflict' | { error: string }

const SAVE_DELAY = 800
/** De quanto em quanto tempo uma gravação que falhou é tentada de novo. O último vale daí em diante. */
const RETRY_AFTER = [1_000, 3_000, 10_000, 30_000]

/** O que o editor usa de um arquivo. O texto de um cartão do canvas também serve. */
export type Editable = Pick<OpenFile, 'path' | 'text' | 'dirty' | 'memory' | 'edit' | 'flush'> & Partial<Pick<OpenFile, 'onFollow'>>

/** Um arquivo aberto. Grava uma vez por vez e nunca por cima de uma mudança de fora. Uma imagem não tem texto e nunca é gravada. */
export class OpenFile {
  onStatus: (status: SaveStatus) => void = () => {}
  status: SaveStatus = 'saved'
  /** Cursor, rolagem e desfazer, guardados pelo editor ou pelo canvas ao sair da tela. */
  memory: { view?: unknown; moves?: [from: string, to: string][] } = {}
  /** O editor na tela troca estes trechos do texto dele. Recebe como achá-los no texto de agora, e devolve false se não deu. */
  onFollow: ((find: (now: string) => TextChange[] | null) => boolean) | null = null
  private getText: (() => string) | null = null
  private timer: ReturnType<typeof setTimeout> | undefined
  private retryTimer: ReturnType<typeof setTimeout> | undefined
  /** Quantas gravações seguidas falharam. */
  private failures = 0
  private saving: Promise<void> = Promise.resolve()
  private conflict = false
  /** As mudanças de link que o próprio app gravou neste arquivo: do hash de depois para o de antes. */
  private relinks = new Map<string, string>()
  /** As que o texto em edição já acompanhou, com o texto do arquivo antes e depois. */
  private followed: [before: string, after: string][] = []

  private constructor(
    /** Muda quando o app renomeia ou move o arquivo aberto. */
    public path: string,
    private raw: string,
    private hash: string
  ) {}

  static async open(path: string) {
    const { text, hash } = await platform.readFile(path)
    return new OpenFile(path, text, hash)
  }

  get text() {
    return toEditor(this.raw)
  }

  /** Muda quando o conteúdo muda. */
  get version() {
    return this.hash
  }

  get dirty() {
    return this.getText !== null
  }

  /** O texto só é montado na hora de gravar, para não pesar a cada tecla. */
  edit(getText: () => string) {
    if (!this.getText && !this.conflict) this.report('pending')
    this.getText = getText
    clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.flush(), SAVE_DELAY)
  }

  flush(): Promise<void> {
    clearTimeout(this.timer)
    clearTimeout(this.retryTimer)
    const getText = this.getText
    if (!getText || this.conflict) return this.saving
    this.getText = null
    // O texto é lido já, porque o editor pode fechar logo depois.
    const edited = getText()
    const seen = this.followed.length
    this.saving = this.saving.then(() => this.write(getText, edited, seen))
    return this.saving
  }

  /** seen: quantas mudanças de link o texto já tinha acompanhado quando foi lido do editor. */
  private async write(getText: () => string, edited: string, seen: number): Promise<void> {
    for (const [before, after] of this.followed.slice(seen)) edited = applyChanges(edited, followChanges(before, edited, after) ?? [])
    const next = toFile(this.raw, edited)
    if (next === this.raw) return this.settled()
    try {
      const result = await platform.writeFile(this.path, next, this.hash)
      if (!result.ok) {
        const latest = (this.getText ??= getText)
        if (await this.follow()) {
          clearTimeout(this.timer)
          this.getText = null
          return await this.write(latest, latest(), this.followed.length)
        }
        this.conflict = true
        return this.report('conflict')
      }
      this.raw = next
      this.hash = result.hash
      this.failures = 0
      this.settled()
    } catch (error) {
      this.getText ??= getText
      this.report({ error: error instanceof Error ? error.message : String(error) })
      // Sem isto, o texto só era gravado quando a pessoa escrevesse mais alguma coisa. Um arquivo ocupado costuma ficar livre logo.
      clearTimeout(this.retryTimer)
      this.retryTimer = setTimeout(() => void this.flush(), RETRY_AFTER[Math.min(this.failures++, RETRY_AFTER.length - 1)])
    }
  }

  /** O app mudou links deste arquivo por causa de outro que mudou de nome. Não é uma mudança de fora: o texto em edição acompanha. */
  relinked(from: string, to: string) {
    this.relinks.set(to, from)
    this.saving = this.saving.then(() => this.follow()).then(() => {}, () => {})
  }

  /** Falso se o arquivo tem alguma mudança que não é só dos links, ou se ela cai no trecho que está sendo escrito. */
  private async follow(): Promise<boolean> {
    if (!this.relinks.size) return false
    const { text, hash } = await platform.readFile(this.path)
    // Renomear e voltar ao nome antigo repete um hash: cada passo conta uma vez só.
    let at: string | undefined = hash
    for (let steps = this.relinks.size; at !== this.hash; steps--) {
      if (at === undefined || !steps) return false
      at = this.relinks.get(at)
    }
    if (hash === this.hash) return true
    const [before, after] = [this.text, toEditor(text)]
    if (!this.onFollow?.((now) => followChanges(before, now, after))) return false
    this.followed.push([before, after])
    this.raw = text
    this.hash = hash
    return true
  }

  /** O arquivo, ou outro que ele cita, mudou de nome ou de pasta. */
  moved(from: string, to: string) {
    this.path = movedPath(this.path, from, to)
    ;(this.memory.moves ??= []).push([from, to])
  }

  private settled() {
    if (!this.getText) this.report('saved')
  }

  private report(status: SaveStatus) {
    this.status = status
    this.onStatus(status)
  }

  /** Mantém o texto do editor e grava por cima da versão de fora. */
  async keepMine() {
    // Apagado por fora, o arquivo não tem hash: a gravação só vale se ele continuar sem existir.
    this.hash = await platform.fileHash(this.path).catch(() => '')
    this.conflict = false
    await this.flush()
  }

  /** Verdadeiro se o arquivo no disco não é mais o que está aberto. */
  async changedOutside() {
    await this.saving
    return (await platform.fileHash(this.path)) !== this.hash
  }

  discard() {
    clearTimeout(this.timer)
    clearTimeout(this.retryTimer)
    this.getText = null
    this.status = 'saved'
  }
}
