/** Conversa com um banco do CouchDB por HTTP. Usa só fetch. */
import { isLocal } from './connection'

export type FileKind = 'text' | 'canvas' | 'binary'

export interface RemoteFile {
  _id: string
  _rev?: string
  _deleted?: boolean
  path: string
  kind: FileKind
  hash: string
  size: number
  /** Quando o arquivo mudou no aparelho de origem. Decide qual versão é a mais recente num conflito. */
  mtime: number
  /** Quando o arquivo foi criado no primeiro aparelho. Falta no que foi enviado antes de ela existir. */
  created?: number
  /** Texto de até 1 MB. O resto vai como anexo. */
  content?: string
  _attachments?: Record<string, { content_type: string; data?: string; stub?: boolean }>
}

export type SyncErrorKind = 'offline' | 'auth' | 'server' | 'mass-delete' | 'vault' | 'version'

export class SyncError extends Error {
  constructor(
    readonly kind: SyncErrorKind,
    message: string,
    /** Em mass-delete, quantos arquivos sumiram. */
    readonly count = 0
  ) {
    super(message)
  }
}

/** O formato do que fica no servidor. Sobe quando um app antigo não puder mais gravar nele. */
export const SCHEMA = 1
export const ATTACHMENT = 'conteudo'
const TIMEOUT = 60_000
/** Numa internet lenta, um anexo leva bem mais que um minuto. Depois disso, é melhor começar de novo. */
const LONGEST = 60 * 60_000
/** Daqui para cima, o envio pode demorar. */
const LARGE = 256 * 1024

interface ChangesPage {
  results: { id: string; doc: RemoteFile }[]
  last_seq: string
  pending: number
}

type BulkResult = { id: string; rev?: string; error?: string; reason?: string }

export class Couch {
  private readonly authorization: string

  constructor(
    private readonly url: string,
    user: string,
    password: string,
    private readonly timeout = TIMEOUT
  ) {
    const { protocol, hostname } = new URL(url)
    if (protocol !== 'https:' && !isLocal(hostname)) {
      throw new SyncError('server', 'O servidor precisa usar HTTPS')
    }
    const bytes = new TextEncoder().encode(`${user}:${password}`)
    this.authorization = `Basic ${btoa(String.fromCharCode(...bytes))}`
  }

  /** Um pedido ao servidor. Os códigos em accept não viram erro. */
  async send<T>(
    method: string,
    path: string,
    options: { body?: unknown; signal?: AbortSignal; read?: 'json' | 'bytes'; accept?: number[]; large?: boolean } = {}
  ): Promise<{ status: number; body: T }> {
    const { body, signal, read = 'json', accept = [] } = options
    const sent = body === undefined ? undefined : JSON.stringify(body)
    const limit = this.limit(options.large || read === 'bytes' || (sent?.length ?? 0) > LARGE)
    let response: Response
    let result: unknown
    try {
      response = await fetch(this.url + path, {
        method,
        body: sent,
        headers: { authorization: this.authorization, 'content-type': 'application/json' },
        signal: signal ? AbortSignal.any([signal, limit.signal]) : limit.signal
      })
      // Um servidor intermediário pode responder um erro que não é JSON.
      if (response.ok && read === 'bytes') result = await response.arrayBuffer()
      else {
        const text = await response.text()
        try {
          result = JSON.parse(text)
        } catch {
          if (response.ok) throw new Error('resposta incompleta')
        }
      }
    } catch (error) {
      if (signal?.aborted) throw error
      throw new SyncError('offline', `Sem conexão com o servidor (${error instanceof Error ? error.message : error})`)
    } finally {
      limit.done()
    }
    if (response.ok || accept.includes(response.status)) return { status: response.status, body: result as T }
    if (response.status === 401 || response.status === 403) throw new SyncError('auth', 'O servidor recusou o usuário ou a senha')
    const reason = (result as { reason?: string } | undefined)?.reason ?? ''
    throw new SyncError(response.status >= 500 ? 'offline' : 'server', `O servidor respondeu ${response.status} ${reason}`.trim())
  }

  /** Quanto esperar por um pedido. Um grande continua enquanto o servidor ainda responder a outros, por mais lenta que seja a internet. */
  private limit(large: boolean) {
    const control = new AbortController()
    const from = Date.now()
    let finished = false
    const check = async () => {
      const alive = large && Date.now() - from < LONGEST && (await this.answers())
      if (finished) return
      if (alive) timer = setTimeout(check, this.timeout)
      else control.abort(new DOMException('o servidor demorou demais', 'TimeoutError'))
    }
    let timer = setTimeout(check, this.timeout)
    return { signal: control.signal, done: () => ((finished = true), clearTimeout(timer)) }
  }

  private answers(): Promise<boolean> {
    return fetch(`${this.url}/vault`, { headers: { authorization: this.authorization }, signal: AbortSignal.timeout(this.timeout) }).then(
      (response) => response.arrayBuffer().then(() => true),
      () => false
    ).catch(() => false)
  }

  /** Falso se o servidor não conhece uma versão que já teve: ele voltou no tempo. */
  async knows(id: string, rev: string): Promise<boolean> {
    return !(id in (await this.send<Record<string, unknown>>('POST', '/_revs_diff', { body: { [id]: [rev] } })).body)
  }

  /** Identifica o banco. Se ele for recriado, o que o aparelho sabia deixa de valer. Para antes de tudo se o formato for de um app mais novo. */
  async instance(): Promise<string> {
    const read = () => this.send<{ instance?: string; schemaVersion?: unknown }>('GET', '/vault', { accept: [404] })
    let found = await read()
    if (found.status === 404) {
      const body = { schemaVersion: SCHEMA, instance: crypto.randomUUID() }
      await this.send('PUT', '/vault', { body, accept: [409] })
      found = await read()
    }
    const { schemaVersion = 1 } = found.body
    if (typeof schemaVersion !== 'number' || schemaVersion > SCHEMA) {
      throw new SyncError('version', 'Este cofre foi sincronizado por uma versão mais nova do My Notes. Atualize o app neste computador para continuar')
    }
    if (!found.body.instance) throw new SyncError('server', 'Este banco não é de um cofre')
    return found.body.instance
  }

  /** Configurações, ordem e aparência do cofre. */
  async configs(ids: string[]): Promise<Map<string, { rev: string; value: unknown }>> {
    const { body } = await this.send<{ rows: { doc?: { _id: string; _rev: string; value?: unknown } | null }[] }>('POST', '/_all_docs?include_docs=true', { body: { keys: ids } })
    return new Map(body.rows.flatMap(({ doc }) => (doc ? [[doc._id, { rev: doc._rev, value: doc.value }]] : [])))
  }

  /** Devolve false se outro aparelho gravou antes. */
  async saveConfig(id: string, value: unknown, rev?: string): Promise<boolean> {
    return (await this.send('PUT', `/${id}`, { body: { ...(rev && { _rev: rev }), value }, accept: [409] })).status !== 409
  }

  async changes(since: string, limit: number): Promise<ChangesPage> {
    return (await this.send<ChangesPage>('GET', `/_changes?include_docs=true&limit=${limit}&since=${encodeURIComponent(since)}`, { large: true })).body
  }

  /** Espera a próxima mudança por até 50 segundos. */
  async waitForChange(since: string, signal: AbortSignal): Promise<void> {
    await this.send('GET', `/_changes?feed=longpoll&limit=1&timeout=50000&since=${encodeURIComponent(since)}`, { signal })
  }

  /** A versão atual, mesmo se foi apagada. */
  async latest(id: string): Promise<RemoteFile | null> {
    const { body } = await this.send<{
      rows: { error?: string; value?: { rev: string; deleted?: boolean }; doc?: RemoteFile | null }[]
    }>('POST', '/_all_docs?include_docs=true', { body: { keys: [id] } })
    const row = body.rows[0]
    if (!row || row.error || !row.value) return null
    if (row.value.deleted) return { _id: id, _rev: row.value.rev, _deleted: true } as RemoteFile
    return row.doc ?? null
  }

  async attachment(id: string): Promise<Uint8Array | null> {
    const { status, body } = await this.send<ArrayBuffer>('GET', `/${id}/${ATTACHMENT}`, { read: 'bytes', accept: [404] })
    return status === 404 ? null : new Uint8Array(body)
  }

  async bulk(docs: RemoteFile[]): Promise<BulkResult[]> {
    return (await this.send<BulkResult[]>('POST', '/_bulk_docs', { body: { docs } })).body
  }

  async put(doc: RemoteFile): Promise<BulkResult> {
    const { status, body } = await this.send<BulkResult>('PUT', `/${doc._id}`, { body: doc, accept: [409, 413] })
    if (status === 409) return { id: doc._id, error: 'conflict' }
    if (status === 413) return { id: doc._id, error: 'too_large', reason: 'grande demais para o servidor' }
    return body
  }
}
