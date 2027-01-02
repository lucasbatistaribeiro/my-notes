/**
 * Sincroniza a pasta do cofre com um banco do CouchDB.
 *
 * A pasta é a fonte da verdade. Cada rodada compara a pasta com a última versão sincronizada, recebe o que mudou
 * no servidor e envia o que mudou aqui. O servidor recusa um envio feito sobre uma versão antiga, e então as duas
 * versões são juntadas neste aparelho.
 */
import { randomUUID } from 'node:crypto'
import { mkdir, readdir, realpath, rename, rm, rmdir, stat } from 'node:fs/promises'
import { dirname, extname, join, relative, sep } from 'node:path'
import { ATTACHMENT, type Couch, type FileKind, type RemoteFile, SyncError, type SyncErrorKind } from '../../src/sync/couch'
import { mergeCanvas, mergeText } from '../../src/sync/merge'
import { baseOf, conflictOf, folderOf, invalidPath, isBase, isBoard, isNote, joinPath } from '../../src/vault/names'
import { setBirths } from '../birth'
import { isTemp, missing, readIfExists, renameWithRetry, replaceFile, resolveInVault, sha } from '../files'
import { moveToTrash } from '../vault-files'
import { syncConfig } from './config'
import { keyOf, type Row, SyncState } from './state'

export interface SyncReport {
  sent: number
  received: number
  /** Cópias criadas porque as duas versões mudaram o mesmo trecho. */
  copies: string[]
  /** Arquivos que ficaram de fora, com o motivo. */
  problems: { path: string; reason: string }[]
}

export interface SyncProgress {
  kind: 'send' | 'receive'
  done: number
  total: number
}

export type SyncStatus =
  | { state: 'syncing'; progress?: SyncProgress }
  | { state: 'offline' }
  | { state: 'synced'; report: SyncReport }
  /** gone: quantos arquivos sumiram da pasta, à espera de uma escolha. */
  | { state: 'error'; message: string; kind?: SyncErrorKind; gone?: number }

interface Found {
  path: string
  size: number
  mtime: number
  /** Muda também ao renomear, e nenhum programa consegue mantê-la igual. */
  ctime: number
  /** Data de criação. */
  born: number
}

interface Local extends Found {
  data: Buffer
  hash: string
}

/** Um arquivo daqui que mudou. */
interface Entry {
  id: string
  size: number
}

interface Outgoing {
  doc: RemoteFile
  local: Local | null
  /** Estado a guardar antes de enviar. */
  row?: Row
}

const PAGE = 200
/** Com menos arquivos que isso, a barra só piscaria. */
const SHOW_FROM = 10
const PARALLEL = 16
const INLINE_LIMIT = 1024 * 1024
const BATCH_BYTES = 4 * 1024 * 1024
export const MAX_SIZE = 20 * 1024 * 1024

const kindOf = (path: string): FileKind => (isNote(path) || isBase(path) ? 'text' : isBoard(path) ? 'canvas' : 'binary')
/** O servidor pode não ter a data, ou ter qualquer coisa no lugar. 0: desconhecida. */
const createdOf = ({ created }: RemoteFile) => (typeof created === 'number' && created > 0 && created < 8.64e15 ? created : 0)
/** Nem todo disco guarda os milésimos. */
const SAME_DATE = 2000
const isUtf8 = (data: Buffer) => Buffer.from(data.toString('utf8'), 'utf8').equals(data)
/** Espera todas terminarem, mesmo se uma falhar, para nada continuar gravando depois do erro. */
async function inParallel<T>(items: T[], task: (item: T) => Promise<void>) {
  const queue = [...items]
  const workers = Array.from({ length: PARALLEL }, async () => {
    for (let item; (item = queue.shift()) !== undefined; ) await task(item)
  })
  const failed = (await Promise.allSettled(workers)).find((result) => result.status === 'rejected')
  if (failed) throw failed.reason
}

/** Outro programa está com o arquivo, ou o Windows não deixa mexer nele. */
const isBusy = (error: unknown) => ['EBUSY', 'EPERM', 'EACCES'].includes((error as NodeJS.ErrnoException)?.code ?? '')
const BUSY_WAIT = 2000
const nfc = (path: string) => path.normalize('NFC')
/** Nada a enviar sobre o nome. */
const placeKept = ({ path, remotePath, kept }: Row) => path === remotePath || path === kept
/** O Windows aceita o mesmo nome acentuado gravado de dois jeitos, e cada sistema prefere um. */
function spellings(path: string): Set<string> {
  const forms = (text: string) => [text, nfc(text), text.normalize('NFD')]
  return new Set(forms(folderOf(path)).flatMap((folder) => forms(baseOf(path)).map((name) => joinPath(folder, name))))
}

/** O arquivo mudou enquanto era sincronizado. Basta refazer. */
class Changed extends Error {}

export class SyncEngine {
  private readonly state: SyncState
  private report: SyncReport = { sent: 0, received: 0, copies: [], problems: [] }
  private running: Promise<unknown> = Promise.resolve()
  private stopped = false
  private wake: (() => void) | null = null
  private poked = false
  /** Algum arquivo ficou para depois, porque outro programa estava com ele. */
  private busy = false

  constructor(
    private readonly root: string,
    stateFile: string,
    private readonly couch: Couch,
    private readonly onStatus: (status: SyncStatus) => void = () => {}
  ) {
    this.state = new SyncState(stateFile)
  }

  /** Uma rodada completa. Só roda uma por vez. allowMassDelete: quantos arquivos podem ser apagados no servidor. */
  syncOnce(options: { allowMassDelete?: boolean | number } = {}): Promise<SyncReport> {
    const run = this.running.then(() => this.round(Number(options.allowMassDelete === true ? Infinity : options.allowMassDelete || 0)))
    this.running = run.catch(() => {})
    return run
  }

  /** Mantém o cofre sincronizado até stop(). */
  async start() {
    let delay = 1000
    let wait = BUSY_WAIT
    let failed = false
    while (!this.stopped) {
      this.poked = false
      let next: (signal: AbortSignal) => Promise<unknown>
      try {
        // Um erro continua na tela até dar certo.
        if (!failed && !this.busy) this.onStatus({ state: 'syncing' })
        const report = await this.syncOnce()
        failed = false
        this.onStatus({ state: 'synced', report })
        delay = 1000
        wait = this.busy ? Math.min(wait * 2, 60_000) : BUSY_WAIT
        // Ninguém avisa quando um arquivo é liberado.
        const until = this.busy ? [AbortSignal.timeout(wait)] : []
        next = (signal) => this.couch.waitForChange(this.state.get('seq') ?? '0', AbortSignal.any([signal, ...until]))
      } catch (error) {
        const offline = error instanceof SyncError && error.kind === 'offline'
        const { kind, count } = error instanceof SyncError ? error : { kind: undefined, count: 0 }
        failed = true
        this.onStatus(offline ? { state: 'offline' } : { state: 'error', message: error instanceof Error ? error.message : String(error), kind, gone: count })
        const pause = delay
        delay = Math.min(delay * 2, 30_000)
        next = (signal) =>
          new Promise<void>((done) => {
            const timer = setTimeout(done, pause)
            signal.addEventListener('abort', () => (clearTimeout(timer), done()))
          })
      }
      if (this.stopped) break
      if (this.poked) continue
      const controller = new AbortController()
      this.wake = () => controller.abort()
      await next(controller.signal).catch(() => {})
      this.wake = null
    }
  }

  /** Avisa que algo mudou na pasta ou que a internet voltou. */
  poke() {
    this.poked = true
    this.wake?.()
  }

  /** Os arquivos que a pessoa deixou apagar no servidor. */
  private readonly approved = new Set<string>()

  private ids(key: 'asked' | 'waiting'): Set<string> {
    return new Set(JSON.parse(this.state.get(key) ?? '[]') as string[])
  }

  /** Aceita que os count arquivos da pergunta sejam apagados no servidor. Se já forem outros, pergunta de novo. */
  approveDelete(count: number) {
    const asked = this.ids('asked')
    if (asked.size <= count) for (const id of asked) this.approved.add(id)
    this.onStatus({ state: 'syncing' })
    this.poke()
  }

  /** Traz de volta o que sumiu da pasta e continua no servidor. */
  restoreMissing(): Promise<void> {
    this.onStatus({ state: 'syncing' })
    const run = this.running.then(async () => {
      const { gone } = await this.scan()
      // Sem registro, eles chegam como novos quando a lista do servidor é lida desde o começo.
      this.state.transaction(() => {
        for (const { id } of gone) this.state.remove(id)
        this.state.set('seq', '0')
        this.state.set('asked', '[]')
      })
      this.approved.clear()
    })
    this.running = run.catch(() => {})
    return run.finally(() => this.poke())
  }

  async stop() {
    this.stopped = true
    this.wake?.()
    await this.running
    this.state.close()
  }

  private progress: SyncProgress = { kind: 'receive', done: 0, total: 0 }
  private toldAt = 0

  private expect(kind: SyncProgress['kind'], total: number, done = 0) {
    this.progress = { kind, done, total }
  }

  private advance() {
    const { progress } = this
    progress.done++
    if (progress.total < SHOW_FROM || (progress.done < progress.total && Date.now() - this.toldAt < 100)) return
    this.toldAt = Date.now()
    this.onStatus({ state: 'syncing', progress: { ...progress } })
  }

  private async round(allowed: number): Promise<SyncReport> {
    this.report = { sent: 0, received: 0, copies: [], problems: [] }
    this.busy = false
    if (!(await stat(this.root).catch(() => null))?.isDirectory()) throw new SyncError('vault', 'A pasta do cofre não foi encontrada')
    if (this.approved.size) {
      // Antes de falar com o servidor: o que voltou à pasta sem internet não pode sumir depois com a mesma permissão.
      const gone = new Set((await this.scan()).gone.map(({ id }) => id))
      for (const id of this.approved) if (!gone.has(id)) this.approved.delete(id)
    }
    const instance = await this.couch.instance()
    const last = JSON.parse(this.state.get('last') ?? 'null') as { id: string; rev: string } | null
    // Banco novo, recriado ou devolvido a um dia anterior: o que se sabia não vale. Os arquivos são comparados de novo, sem apagar nada.
    if (this.state.get('instance') !== instance || (last && !(await this.couch.knows(last.id, last.rev)))) this.state.reset(instance)
    await this.recover()
    // Antes dos arquivos, para eles já encontrarem o lugar na árvore.
    await syncConfig(this.root, this.couch, this.state)

    await this.retryWaiting()

    for (let attempt = 0; attempt < 8; attempt++) {
      // Antes de receber, para reconhecer o que foi renomeado aqui e para uma pasta vazia não parecer em uso com o que chega.
      this.checkGone((await this.scan()).gone, allowed, true)
      await this.pull()
      const { gone, dirty } = await this.scan()
      this.checkGone(gone, allowed)
      if (!(await this.push(gone, dirty))) continue
      this.state.set('asked', '[]')
      this.approved.clear()
      await this.fixDates()
      return this.report
    }
    throw new SyncError('server', 'Alguns arquivos continuam mudando. A sincronização tenta de novo em seguida')
  }

  /** Para se sumiu o cofre inteiro, de qualquer tamanho, ou boa parte de um cofre grande. Pode ser a pasta que falhou. */
  private checkGone(gone: Row[], allowed: number, onlyWhole = false) {
    if (gone.length <= allowed || gone.every(({ id }) => this.approved.has(id))) return
    // Uma pergunta sem resposta continua valendo, mesmo que alguns tenham voltado e o resto pareça pouco.
    const asked = this.ids('asked')
    const open = gone.some(({ id }) => asked.has(id))
    const known = this.state.all().filter((row) => row.rev).length
    const whole = known > 0 && gone.filter((row) => row.rev).length === known
    if (!open && !whole && (onlyWhole || gone.length <= 20 || gone.length <= known / 2)) return
    this.state.set('asked', JSON.stringify(gone.map(({ id }) => id)))
    const what = gone.length === 1 ? '1 arquivo sumiu' : `${gone.length} arquivos sumiram`
    throw new SyncError('mass-delete', `${what} da pasta. Nada foi apagado no servidor`, gone.length)
  }

  private misdated: { id: string; path: string; born: number; created: number }[] = []
  /** A data que o arquivo tinha na última tentativa. Se ela não muda, o disco não aceita, e insistir seria à toa. */
  private readonly tried = new Map<string, number>()

  /** Um arquivo que chega nasce com a data de hoje. Dá a ele a de quando foi criado no outro aparelho. */
  private async fixDates() {
    const wrong = this.misdated.filter(({ id, born }) => this.tried.get(id) !== born)
    if (!wrong.length) return
    for (const { id, born } of wrong) this.tried.set(id, born)
    await setBirths(await Promise.all(wrong.map(async ({ path, created }) => [await resolveInVault(this.root, path), created] as const)))
  }

  /**
   * Termina o registro das gravações que uma queda interrompeu. Sem isso, a versão que veio do servidor pareceria
   * uma edição feita aqui e viraria uma cópia de conflito quando chegasse outra.
   */
  private async recover() {
    for (const { row, disk } of this.state.unfinishedWrites()) {
      let local: Local | null
      try {
        local = await this.read(row.path)
      } catch (error) {
        if (isBusy(error)) continue
        throw error
      }
      const occupant = this.state.byPath(row.path)
      // Só vale se o arquivo é exatamente o que ia ser gravado. Senão, ele não chegou a mudar ou foi editado depois.
      if (local?.hash === disk && (!occupant || occupant.id === row.id)) this.state.save(await this.placed(row))
      else this.state.forgetWrite(row.id)
    }
  }

  // Pasta

  private async walk(folder = '', found: Found[] = []): Promise<Found[]> {
    // Um erro ao ler uma pasta interrompe tudo. Senão, os arquivos dela pareceriam apagados.
    const entries = await readdir(join(this.root, folder), { withFileTypes: true })
    await Promise.all(
      entries.map(async (entry) => {
        if (isTemp(entry.name)) return this.removeOldTemp(join(this.root, folder, entry.name))
        if (entry.name.startsWith('.')) return
        const path = folder ? `${folder}/${entry.name}` : entry.name
        if (entry.isDirectory()) return void (await this.walk(path, found))
        if (!entry.isFile()) return
        const info = await stat(join(this.root, path)).catch((error) => {
          if (error.code === 'ENOENT') return null
          throw error
        })
        if (info) found.push({ path, size: info.size, mtime: info.mtimeMs, ctime: info.ctimeMs, born: info.birthtimeMs })
      })
    )
    return found
  }

  /** Um temporário recente pode ser de uma gravação em andamento. */
  private async removeOldTemp(file: string) {
    const info = await stat(file).catch(() => null)
    if (info && Date.now() - info.mtimeMs > 60_000) await rm(file, { force: true }).catch(() => {})
  }

  private async statOf(path: string) {
    return stat(await resolveInVault(this.root, path)).catch((error) => {
      if (missing(error)) return null
      throw error
    })
  }

  /** O arquivo nesse caminho, mesmo que o acento esteja gravado de outro jeito. O path devolvido é o do disco. */
  private async read(path: string): Promise<Local | null> {
    for (const name of spellings(path)) {
      // A data é lida antes: se o arquivo mudar no meio, a próxima conferência percebe.
      const info = await this.statOf(name)
      const data = info?.isFile() ? await readIfExists(await resolveInVault(this.root, name)) : null
      if (info && data) return { path: name, size: info.size, mtime: info.mtimeMs, ctime: info.ctimeMs, born: info.birthtimeMs, data, hash: sha(data) }
    }
    return null
  }

  /**
   * O registro com o caminho que ficou no disco. Numa pasta que já existe como projetos, o que chega para Projetos fica em projetos,
   * e isso não é uma mudança de nome feita aqui: enviá-la faria o outro aparelho responder, sem fim.
   */
  private async placed(row: Row): Promise<Row> {
    const real = await realpath(await resolveInVault(this.root, row.path)).catch(() => null)
    const found = real && relative(await realpath(this.root), real).replaceAll(sep, '/')
    const path = found && keyOf(found) === keyOf(row.path) ? found : row.path
    return { ...row, path, kept: path !== row.remotePath && keyOf(path) === keyOf(row.remotePath) ? path : '' }
  }

  private skipBusy(path: string) {
    this.busy = true
    this.problem(path, 'está em uso por outro programa. Ele sincroniza quando for liberado')
  }

  /** Compara a pasta com a última sincronização. */
  private async scan(): Promise<{ gone: Row[]; dirty: Entry[] }> {
    const rows = this.state.all()
    const known = new Set(rows.map(({ path }) => path))
    const found = new Map<string, Found>()
    // O que já sincroniza vem antes, e a ordem é sempre a mesma: entre dois nomes iguais, o escolhido não pode variar.
    const files = (await this.walk()).sort((a, b) => Number(known.has(b.path)) - Number(known.has(a.path)) || (a.path < b.path ? -1 : 1))
    for (const file of files) {
      if (found.has(keyOf(file.path))) this.problem(file.path, 'outro arquivo tem o mesmo nome, com maiúsculas ou acentos diferentes')
      else found.set(keyOf(file.path), file)
    }
    const gone: Row[] = []
    const dirty: Entry[] = []
    this.misdated = []
    for (const row of rows) {
      const file = found.get(keyOf(row.path))
      if (!file) {
        gone.push(row)
        continue
      }
      found.delete(keyOf(row.path))
      if (file.path !== row.path) this.state.move(row.id, file.path)
      if (row.created && Math.abs(file.born - row.created) > SAME_DATE) this.misdated.push({ id: row.id, path: file.path, born: file.born, created: row.created })
      let edited = file.size !== row.size || file.ctime !== row.ctime
      if (edited && row.hash) {
        try {
          const local = await this.read(file.path)
          if (local?.hash === row.hash) {
            this.state.touch(row.id, local.size, local.ctime)
            edited = false
          }
        } catch (error) {
          if (!isBusy(error)) throw error
          this.skipBusy(file.path)
          continue
        }
      }
      if (this.badName(file.path) ? edited && row.rev : edited || !row.rev || !placeKept({ ...row, path: file.path })) dirty.push({ id: row.id, size: file.size })
    }

    // Um arquivo que sumiu e outro igual que apareceu: foi renomeado ou movido.
    const bySize = Map.groupBy(found.values(), (file) => file.size)
    const missing: Row[] = []
    for (const row of gone) {
      let renamed = false
      // Um nome que os outros aparelhos não aceitam só serve se não houver outro. Mesmo assim, o arquivo não foi apagado.
      const same = row.hash ? (bySize.get(row.size) ?? []).toSorted((a, b) => Number(invalidPath(a.path)) - Number(invalidPath(b.path))) : []
      for (const file of same) {
        if (!found.has(keyOf(file.path))) continue
        try {
          if ((await this.read(file.path))?.hash !== row.hash) continue
        } catch (error) {
          if (!isBusy(error)) throw error
          // Pode ser este, com outro nome. Só dá para saber quando ele for liberado.
          this.skipBusy(file.path)
          renamed = true
          continue
        }
        this.state.move(row.id, file.path)
        found.delete(keyOf(file.path))
        if (!this.badName(file.path)) dirty.push({ id: row.id, size: file.size })
        renamed = true
        break
      }
      if (!renamed) missing.push(row)
    }

    this.created = [...found.values()]
    return { gone: missing, dirty }
  }

  private created: Found[] = []

  /** Um arquivo que já sincroniza e ganhou por fora um nome que os outros não aceitam. Lá, ele continua com o de antes. */
  private badName(path: string): boolean {
    if (!invalidPath(path)) return false
    this.problem(path, 'o nome é longo demais ou não é aceito no Windows. Nos outros aparelhos, fica o nome de antes')
    return true
  }

  private problem(path: string, reason: string) {
    if (!this.report.problems.some((p) => p.path === path && p.reason === reason)) this.report.problems.push({ path, reason })
  }

  // Receber

  private async pull() {
    let received = 0
    for (;;) {
      const page = await this.couch.changes(this.state.get('seq') ?? '0', PAGE)
      const docs = page.results.filter(({ id, doc }) => id.startsWith('file_') && doc).map(({ doc }) => doc)
      // O que este aparelho enviou também volta na lista.
      const news = new Set(docs.filter((doc) => this.state.byId(doc._id)?.rev !== doc._rev))
      this.expect('receive', received + news.size + (news.size ? page.pending : 0), received)
      received += news.size
      const apply = async (doc: RemoteFile) => {
        await this.receive(doc)
        if (news.has(doc)) this.advance()
      }
      // Arquivos novos em caminhos livres não dependem uns dos outros. É o caso da primeira cópia do cofre.
      const keys = new Map<string, number>()
      const keyFor = (doc: RemoteFile) => (typeof doc.path === 'string' ? keyOf(doc.path) : '')
      const folders = new Set<string>()
      for (const doc of docs) {
        const key = keyFor(doc)
        keys.set(key, (keys.get(key) ?? 0) + 1)
        for (let folder = folderOf(key); folder; folder = folderOf(folder)) folders.add(folder)
      }
      // O lugar precisa estar livre também no disco. Tirar um arquivo dali escolhe outro nome, que pode ser o de um que está chegando.
      const free: RemoteFile[] = []
      await inParallel(docs, async (doc) => {
        if (doc._deleted || keys.get(keyFor(doc)) !== 1 || invalidPath(doc.path)) return
        if (this.state.byId(doc._id) || this.state.byPath(doc.path) || conflictOf(doc.path)) return
        // Um arquivo não pode ter o nome de uma pasta que também está chegando.
        if (folders.has(keyFor(doc))) return
        for (let folder = folderOf(keyFor(doc)); folder; folder = folderOf(folder)) if (keys.has(folder)) return
        try {
          if (await this.blocked(doc.path)) return
          const local = await this.read(doc.path)
          if (!local || local.hash === doc.hash) free.push(doc)
        } catch (error) {
          if (!isBusy(error)) throw error
        }
      })
      // O que foi apagado vem antes: uma pasta que virou arquivo precisa sair para ele entrar.
      const others = docs.filter((doc) => !free.includes(doc)).sort((a, b) => Number(!!b._deleted) - Number(!!a._deleted))
      await inParallel(free, apply)
      for (const doc of others) await apply(doc)
      // Só avança depois de gravar tudo. Se o app cair no meio, a página é recebida de novo.
      this.state.set('seq', page.last_seq)
      const last = page.results.findLast(({ doc }) => doc?._rev)
      if (last) this.seen(last.id, last.doc._rev!)
      if (!page.pending) return
    }
  }

  private seen(id: string, rev: string) {
    this.state.set('last', JSON.stringify({ id, rev }))
  }

  /** Um arquivo preso por outro programa fica para depois, e os outros seguem. */
  private async receive(doc: RemoteFile) {
    const waiting = this.ids('waiting')
    try {
      await this.applySafely(doc)
      if (waiting.delete(doc._id)) this.state.set('waiting', JSON.stringify([...waiting]))
    } catch (error) {
      if (!isBusy(error)) throw error
      this.skipBusy(this.state.byId(doc._id)?.path ?? doc.path)
      // A lista do servidor já passou por ele: sem anotar, a versão nova nunca mais seria pedida.
      this.state.set('waiting', JSON.stringify([...this.ids('waiting').add(doc._id)]))
    }
  }

  private async retryWaiting() {
    for (const id of this.ids('waiting')) {
      const latest = await this.couch.latest(id)
      if (latest) await this.receive(latest)
    }
  }

  private async applySafely(doc: RemoteFile, visiting = new Set<string>()) {
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.apply(doc, visiting)
      } catch (error) {
        if (!(error instanceof Changed) || attempt >= 10) throw error
      }
    }
  }

  private async content(doc: RemoteFile): Promise<Buffer> {
    let data: Uint8Array | null
    if (doc.content !== undefined) data = Buffer.from(doc.content, 'utf8')
    else data = await this.couch.attachment(doc._id)
    const buffer = data && Buffer.from(data)
    if (!buffer || sha(buffer) !== doc.hash) {
      const latest = await this.couch.latest(doc._id)
      if (latest?._rev !== doc._rev) throw new Superseded(latest)
      throw new SyncError('server', `O conteúdo de ${doc.path} chegou diferente do que foi enviado`)
    }
    return buffer
  }

  private async apply(doc: RemoteFile, visiting: Set<string>): Promise<void> {
    try {
      await this.applyVersion(doc, visiting)
    } catch (error) {
      if (!(error instanceof Superseded)) throw error
      if (error.latest) await this.apply(error.latest, visiting)
    }
  }

  /** Traz para a pasta uma versão do servidor, juntando com o que mudou aqui. */
  private async applyVersion(doc: RemoteFile, visiting: Set<string>) {
    const row = this.state.byId(doc._id)
    if (row?.rev === doc._rev) return // foi este aparelho que enviou
    if (doc._deleted) return this.applyDelete(doc, row)
    if (invalidPath(doc.path)) return this.problem(String(doc.path), 'o nome não é aceito no Windows')
    if (!row) return this.applyNew(doc, visiting)

    // O envio anterior chegou ao servidor, mas a resposta se perdeu.
    if (row.sentHash && row.sentHash === doc.hash) {
      Object.assign(row, { hash: row.sentHash, base: row.sentBase, size: doc.size, ctime: 0 })
    }
    const kind = kindOf(doc.path)
    const local = await this.read(row.path)
    const moved = doc.path !== row.remotePath
    let target = moved ? nfc(doc.path) : row.path
    const next: Row = { ...row, rev: doc._rev!, remotePath: doc.path, kept: moved ? '' : row.kept, created: createdOf(doc) || row.created, sentHash: '', sentBase: null }
    let disk = local?.hash ?? ''

    if (!local) {
      if (doc.hash === row.hash) return this.state.save(next) // apagado aqui e só movido lá: continua apagado
      // Apagado aqui e editado lá: o arquivo volta.
      const data = await this.content(doc)
      target = await this.claim(target, doc, visiting)
      return this.write(target, data, null, { ...next, path: target }, kind)
    }

    if (doc.hash !== row.hash) {
      const data = local.hash === doc.hash ? local.data : await this.content(doc)
      let result = data
      if (local.hash !== row.hash && local.hash !== doc.hash) {
        result = await this.merge(doc, row, local, data)
      }
      // Grava com a revisão antiga. Se o app cair antes de mover, esta versão é recebida de novo.
      const synced = { hash: doc.hash, base: kind === 'binary' ? null : data, size: data.length, ctime: 0 }
      const half: Row = { ...row, ...synced, sentHash: '', sentBase: null }
      if (result !== local.data) {
        disk = sha(result)
        this.state.willWrite(half, disk)
        await this.replace(local.path, result, local.hash)
      }
      this.state.save(half)
      Object.assign(next, synced)
      this.report.received++
    }

    if (target !== row.path) {
      if (keyOf(target) !== keyOf(row.path)) target = await this.claim(target, doc, visiting)
      // Liberar o caminho pode ter tirado este arquivo do lugar, quando dois trocam de nome.
      if (this.state.byId(row.id)?.path !== row.path) throw new Changed()
      next.path = target
      // Se só mudam maiúsculas ou acentos, os dois nomes levam ao mesmo arquivo, e a conferência da pasta já percebe.
      if (keyOf(target) !== keyOf(row.path)) this.state.willWrite(next, disk)
      await this.moveFile(row.path, target)
      this.report.received++
    }
    if (moved) Object.assign(next, await this.placed(next))
    this.state.save(next)
    await this.settle(next.id)
  }

  /** Guarda tamanho e data se o arquivo no disco já é a versão sincronizada, para não ler de novo depois. */
  private async settle(id: string) {
    const row = this.state.byId(id)
    const local = row && (await this.read(row.path))
    if (row && local?.hash === row.hash) this.state.touch(id, local.size, local.ctime)
  }

  private async applyNew(doc: RemoteFile, visiting: Set<string>) {
    const row: Row = {
      ...{ id: doc._id, path: nfc(doc.path), remotePath: doc.path, kept: '', rev: doc._rev!, hash: doc.hash },
      ...{ base: null, size: -1, ctime: 0, created: createdOf(doc), sentHash: '', sentBase: null }
    }
    const kind = kindOf(doc.path)
    const occupant = this.state.byPath(doc.path)
    const local = await this.read(doc.path)
    // O mesmo arquivo já está aqui, sem nunca ter sido sincronizado.
    if (local?.hash === doc.hash && !occupant?.rev) {
      if (occupant) this.state.remove(occupant.id)
      const { path, size, ctime, data } = local
      return this.state.save(await this.placed({ ...row, path, size, ctime, base: kind === 'binary' ? null : data }))
    }
    if (!local && !occupant && (await this.adoptCopy(doc))) throw new Changed()
    const data = await this.content(doc)
    row.path = await this.claim(row.path, doc, visiting)
    await this.write(row.path, data, null, row, kind)
  }

  /**
   * Quando o servidor volta no tempo, cada aparelho guarda a mesma versão numa cópia de conflito, com a hora dele no nome.
   * A que chega primeiro dá o nome a todas. Devolve true se uma daqui passou a ser ela.
   */
  private async adoptCopy(doc: RemoteFile): Promise<boolean> {
    const original = conflictOf(doc.path)?.original
    if (!original) return false
    const folder = folderOf(doc.path)
    for (const name of await readdir(await resolveInVault(this.root, original).then(dirname)).catch(() => [])) {
      const path = joinPath(folder, name)
      if (keyOf(conflictOf(path)?.original ?? '') !== keyOf(original) || this.state.byPath(path)) continue
      if ((await this.read(path))?.hash !== doc.hash) continue
      await this.moveFile(path, nfc(doc.path))
      return true
    }
    return false
  }

  private async applyDelete(doc: RemoteFile, row: Row | undefined) {
    if (!row) return
    const local = await this.read(row.path)
    if (!local) return this.state.remove(row.id)
    // Um envio sem resposta só conta se foi essa versão que o outro aparelho apagou. Senão, ela nunca chegou lá.
    if (local.hash === row.hash || (row.sentHash && local.hash === row.sentHash && doc.hash === row.sentHash)) {
      await moveToTrash(this.root, row.path)
      this.state.remove(row.id)
      this.report.received++
      return
    }
    // Apagado lá e editado aqui: o arquivo volta no próximo envio. O CouchDB só aceita recriar sem citar a revisão.
    this.state.save({ ...row, rev: '', hash: '', base: null, size: -1, sentHash: '', sentBase: null })
  }

  private async merge(doc: RemoteFile, row: Row, local: Local, theirs: Buffer): Promise<Buffer> {
    const mineIsNewer = local.mtime >= doc.mtime
    const kind = kindOf(doc.path)
    const texts = kind !== 'binary' && row.base && isUtf8(local.data) && isUtf8(theirs)
    if (texts && kind === 'text') {
      const text = mergeText(local.data.toString('utf8'), row.base!.toString('utf8'), theirs.toString('utf8'))
      if (text !== null) return Buffer.from(text, 'utf8')
    }
    const [winner, loser] = mineIsNewer ? [local.data, theirs] : [theirs, local.data]
    if (texts && kind === 'canvas') {
      const merged = mergeCanvas(winner.toString('utf8'), row.base!.toString('utf8'), loser.toString('utf8'))
      if (merged) {
        if (merged.clash) await this.copy(row.path, loser, mineIsNewer ? doc.mtime : local.mtime)
        return Buffer.from(merged.text, 'utf8')
      }
    }
    await this.copy(row.path, loser, mineIsNewer ? doc.mtime : local.mtime)
    return winner
  }

  /** Salva a versão que perdeu ao lado do arquivo. */
  private async copy(path: string, data: Buffer, mtime: number) {
    for (;;) {
      const name = await this.freeName(path, mtime, sha(data))
      const existing = await this.read(name)
      // Já foi salva numa tentativa que parou no meio.
      if (!existing && !(await replaceFile(await resolveInVault(this.root, name), data, null))) continue
      if (!this.report.copies.includes(name)) this.report.copies.push(name)
      return
    }
  }

  /** "Nome (conflito AAAA-MM-DD HHmm).md", com um número se já existir com outro conteúdo. */
  private async freeName(path: string, mtime: number, reuse = ''): Promise<string> {
    const extension = extname(path)
    const date = new Date(mtime)
    const pad = (value: number) => String(value).padStart(2, '0')
    const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
    const stem = path.slice(0, path.length - extension.length).replace(/ \(conflito \d{4}-\d\d-\d\d \d{4}( \d+)?\)$/, '')
    for (let n = 1; ; n++) {
      const name = `${stem} (conflito ${day} ${pad(date.getHours())}${pad(date.getMinutes())}${n > 1 ? ` ${n}` : ''})${extension}`
      // Num conflito dentro de uma cópia de conflito, o nome pode ser o do próprio arquivo.
      if (keyOf(name) === keyOf(path)) continue
      const local = await this.read(name)
      if (local ? local.hash === reuse : !this.state.byPath(name)) return name
    }
  }

  /**
   * Libera o caminho para o arquivo que chega e devolve onde ele deve ficar.
   * Dois arquivos com o mesmo caminho são mantidos, e um deles muda de nome.
   */
  private async claim(path: string, doc: RemoteFile, visiting: Set<string>): Promise<string> {
    if (!(await this.makeRoom(path))) return this.freeName(path, doc.mtime)
    let occupant = this.state.byPath(path)
    if (occupant?.id === doc._id) occupant = undefined
    if (occupant?.rev && !visiting.has(occupant.id)) {
      // Talvez o ocupante também tenha saído daqui, numa mudança que ainda não chegou.
      visiting.add(occupant.id).add(doc._id)
      const latest = await this.couch.latest(occupant.id)
      if (latest && latest._rev !== occupant.rev) {
        await this.applySafely(latest, visiting)
        occupant = this.state.byPath(path)
      }
      // Os aparelhos precisam escolher o mesmo arquivo para mudar de nome.
      if (occupant && occupant.id < doc._id && placeKept(occupant)) return this.freeName(path, doc.mtime)
    }
    const local = await this.read(path)
    if (local) {
      const name = await this.freeName(path, local.mtime)
      await this.moveFile(local.path, name)
      if (occupant) this.state.move(occupant.id, name)
    } else if (occupant) {
      // Apagado aqui e ainda não enviado: guarda o registro sem segurar o caminho.
      this.state.move(occupant.id, await this.freeName(path, doc.mtime))
    }
    return path
  }

  /** Há um arquivo no lugar de uma das pastas do caminho, ou uma pasta no lugar do arquivo. */
  private async blocked(path: string): Promise<boolean> {
    if ((await this.statOf(path))?.isDirectory()) return true
    for (let folder = folderOf(path); folder; folder = folderOf(folder)) if ((await this.statOf(folder))?.isFile()) return true
    return false
  }

  /**
   * Um aparelho tem um arquivo com o nome de uma pasta do outro. A pasta fica, e o arquivo muda de nome.
   * Devolve false se é o arquivo que chega que precisa de outro nome.
   */
  private async makeRoom(path: string): Promise<boolean> {
    for (let folder = folderOf(path); folder; folder = folderOf(folder)) {
      const file = await this.read(folder)
      if (!file) continue
      const row = this.state.byPath(folder)
      const name = await this.freeName(folder, file.mtime)
      await this.moveFile(file.path, name)
      if (row) this.state.move(row.id, name)
    }
    if (!(await this.statOf(path))?.isDirectory()) return true
    // Uma pasta que ficou vazia não segura o nome. Com algo dentro, o Windows recusa.
    return rmdir(await resolveInVault(this.root, path)).then(() => true, () => false)
  }

  /** Muda as maiúsculas e os acentos das pastas, como no outro aparelho. Devolve como a pasta ficou. */
  private async recase(from: string, to: string): Promise<string> {
    const wanted = to.split('/')
    let folder = ''
    for (const [i, name] of from.split('/').entries()) {
      const [now, next] = [joinPath(folder, name), joinPath(folder, wanted[i])]
      folder = now
      if (now === next) continue
      const [source, target] = [await resolveInVault(this.root, now), await resolveInVault(this.root, next)]
      // Se outro programa está com a pasta, ela fica como está.
      if (await rename(source, target).then(() => true, () => false)) {
        this.state.recase(now, next)
        folder = next
      }
    }
    return folder
  }

  private async moveFile(from: string, to: string) {
    if (from === to) return
    if (keyOf(from) === keyOf(to)) {
      const folder = await this.recase(folderOf(from), folderOf(to))
      from = joinPath(folder, baseOf(from))
      to = joinPath(folder, baseOf(to))
      if (from === to) return
    }
    const [source, target] = [await resolveInVault(this.root, from), await resolveInVault(this.root, to)]
    if (keyOf(from) !== keyOf(to) && (await stat(target).catch(() => null))) throw new Changed()
    await mkdir(dirname(target), { recursive: true })
    await renameWithRetry(source, target)
  }

  private async replace(path: string, data: Buffer, expected: string | null) {
    if (!(await replaceFile(await resolveInVault(this.root, path), data, expected))) throw new Changed()
  }

  private async write(path: string, data: Buffer, expected: string | null, row: Row, kind: FileKind) {
    const hash = sha(data)
    let written: Row = {
      ...{ ...row, path, hash, base: kind === 'binary' ? null : data },
      ...{ size: data.length, ctime: 0, sentHash: '', sentBase: null }
    }
    this.state.willWrite(written, hash)
    await this.replace(path, data, expected)
    written = await this.placed(written)
    const info = await stat(join(this.root, path))
    this.state.save({ ...written, size: info.size, ctime: info.size === data.length ? info.ctimeMs : 0 })
    this.report.received++
  }

  // Enviar

  /** Devolve false se o servidor tinha versões mais novas e é preciso mais uma rodada. */
  private async push(gone: Row[], dirty: Entry[]): Promise<boolean> {
    let moved = false
    this.expect('send', gone.length + dirty.length + this.created.length)
    let batch: Outgoing[] = []
    let bytes = 0
    const flush = async () => {
      if (!batch.length) return
      const sending = batch
      batch = []
      bytes = 0
      // Registra antes de enviar. Se a resposta se perder, dá para reconhecer o próprio envio.
      this.state.transaction(() => sending.forEach(({ row }) => row && this.state.save(row)))
      const results = await this.couch.bulk(sending.map(({ doc }) => doc))
      const conflicts: string[] = []
      this.state.transaction(() =>
        results.forEach((result, i) => {
          if (!this.sent(result, sending[i])) conflicts.push(result.id)
        })
      )
      for (const id of conflicts) await this.resolve(id)
      if (conflicts.length) moved = true
    }
    const add = async ({ doc, local, row }: Outgoing) => {
      if (local && doc.content === undefined) {
        // Um anexo grande pode demorar: o que já está pronto vai antes.
        if (local.size > INLINE_LIMIT) await flush()
        if (moved) return
        // Arquivo grande ou binário: vai sozinho, com o conteúdo anexado.
        doc._attachments = { [ATTACHMENT]: { content_type: 'application/octet-stream', data: local.data.toString('base64') } }
        if (row) this.state.save(row)
        if (!this.sent(await this.couch.put(doc), { doc, local })) {
          await this.resolve(doc._id)
          moved = true
        }
        return
      }
      batch.push({ doc, local, row })
      bytes += local?.size ?? 0
      if (batch.length >= PAGE || bytes >= BATCH_BYTES) await flush()
    }

    // Há uma versão mais nova destes, que ainda não pôde ser gravada aqui.
    const waiting = this.ids('waiting')
    for (const row of gone) {
      if (moved) break
      if (waiting.has(row.id)) continue
      // Nunca chegou ao servidor.
      if (!row.rev) this.state.remove(row.id)
      else {
        const deleted = { _id: row.id, _rev: row.rev, _deleted: true, path: row.remotePath, kind: kindOf(row.path) }
        await add({ doc: { ...deleted, hash: row.hash, size: 0, mtime: Date.now() }, local: null })
      }
    }

    const files: { id?: string; file?: Found; size: number }[] = [...dirty.filter(({ id }) => !waiting.has(id)), ...this.created.map((file) => ({ file, size: file.size }))]
    files.sort((a, b) => Number(a.size > INLINE_LIMIT) - Number(b.size > INLINE_LIMIT))
    // Resolver um conflito pode mover arquivos que já estavam preparados. Por isso o resto fica para outra rodada.
    for (let start = 0; start < files.length && !moved; start += PARALLEL) {
      const ready = await Promise.all(files.slice(start, start + PARALLEL).map((entry) => this.prepare(entry)))
      for (const outgoing of ready) {
        if (outgoing) await add(outgoing)
        if (moved) break
      }
    }
    if (!moved) await flush()
    return !moved
  }

  /** Lê um arquivo e monta o envio. */
  private async prepare(entry: { id?: string; file?: Found }): Promise<Outgoing | null> {
    let row = entry.id ? this.state.byId(entry.id) : undefined
    const path = row?.path ?? entry.file?.path
    if (!path) return null
    if (!row?.rev && invalidPath(path)) {
      this.problem(path, 'o nome é longo demais ou não é aceito no Windows')
      return null
    }
    const size = entry.file?.size ?? ((await stat(join(this.root, path)).catch(() => null))?.size ?? 0)
    if (size > MAX_SIZE) {
      this.problem(path, 'passa de 20 MB e ficou só neste aparelho')
      return null
    }
    let local: Local | null
    try {
      local = await this.read(path)
    } catch (error) {
      if (!isBusy(error)) throw error
      this.skipBusy(path)
      return null
    }
    if (!local) return null // saiu do lugar agora: a próxima conferência resolve
    const kind = kindOf(path)
    row ??= {
      ...{ id: `file_${randomUUID()}`, path, remotePath: path, kept: '', rev: '', hash: '', base: null, size: -1, ctime: 0 },
      ...{ created: 0, sentHash: '', sentBase: null }
    }
    const created = row.created || Math.max(0, Math.round(local.born))
    const pending: Row = { ...row, created, sentHash: local.hash, sentBase: kind === 'binary' ? null : local.data }
    // Uma diferença só daqui não vai junto com a edição.
    const there = row.rev && (row.kept === path || invalidPath(path)) ? row.remotePath : path
    const doc: RemoteFile = { _id: row.id, path: there, kind, hash: local.hash, size: local.size, mtime: Math.round(local.mtime) }
    if (created) doc.created = created
    if (row.rev) doc._rev = row.rev
    if (local.size <= INLINE_LIMIT && isUtf8(local.data)) doc.content = local.data.toString('utf8')
    return { doc, local, row: pending }
  }

  private sent(result: { id: string; rev?: string; error?: string; reason?: string }, { doc, local }: Outgoing) {
    if (result.error === 'conflict') return false
    if (!result.rev) {
      this.problem(doc.path, result.reason ?? result.error ?? 'o servidor recusou')
      return true
    }
    this.report.sent++
    this.seen(doc._id, result.rev)
    this.advance()
    const row = this.state.byId(doc._id)
    if (!local || !row) this.state.remove(doc._id)
    else {
      this.state.save({
        ...{ ...row, remotePath: doc.path, kept: row.path !== doc.path && keyOf(row.path) === keyOf(doc.path) ? row.path : '', rev: result.rev, hash: local.hash, size: local.size, ctime: local.ctime },
        ...{ base: doc.kind === 'binary' ? null : local.data, sentHash: '', sentBase: null }
      })
    }
    return true
  }

  private async resolve(id: string) {
    const latest = await this.couch.latest(id)
    if (latest) await this.receive(latest)
  }
}

/** Outro aparelho enviou uma versão mais nova enquanto esta era recebida. */
class Superseded extends Error {
  constructor(readonly latest: RemoteFile | null) {
    super()
  }
}
