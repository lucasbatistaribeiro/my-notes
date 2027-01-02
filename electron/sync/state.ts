/** O que o aparelho sabe sobre a última sincronização de cada arquivo. */
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import Database from 'better-sqlite3'

export interface Row {
  id: string
  /** Onde o arquivo está neste aparelho. */
  path: string
  /** Onde ele estava na última sincronização. */
  remotePath: string
  /** O caminho daqui quando ele só difere do de lá em maiúsculas ou acentos, e isso não deve ser enviado. Vazio: não é o caso. */
  kept: string
  /** Vazio enquanto o servidor não confirmou a criação. */
  rev: string
  /** Hash e conteúdo da última versão em comum com o servidor. */
  hash: string
  base: Buffer | null
  /** Tamanho e data de alteração (ctime) do arquivo no disco quando ele tinha esse hash. */
  size: number
  ctime: number
  /** Data de criação combinada entre os aparelhos. 0 enquanto nenhum a informou. */
  created: number
  /** Versão enviada que ainda pode não ter sido confirmada. */
  sentHash: string
  sentBase: Buffer | null
}

/** Cada sistema trata maiúsculas e acentos de um jeito. A comparação ignora isso. */
export const keyOf = (path: string) => path.normalize('NFC').toLowerCase()

const COLUMNS = 'id, path, remotePath, kept, rev, hash, base, size, ctime, created, sentHash, sentBase'
const LIGHT = COLUMNS.replace('base,', 'NULL AS base,').replace('sentBase', 'NULL AS sentBase')

/** last: a última versão vista no servidor. asked: os arquivos que sumiram e esperam uma resposta. waiting: os que outro programa não deixou gravar. */
type MetaKey = 'instance' | 'seq' | 'last' | 'asked' | 'waiting' | `config:${string}`

export class SyncState {
  private readonly db: Database.Database
  private readonly statements = new Map<string, Database.Statement>()

  constructor(file: string) {
    mkdirSync(dirname(file), { recursive: true })
    this.db = new Database(file)
    this.db.pragma('journal_mode = WAL')
    this.db.pragma('synchronous = NORMAL')
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS files (
        id TEXT PRIMARY KEY, key TEXT UNIQUE NOT NULL, path TEXT NOT NULL, remotePath TEXT NOT NULL,
        rev TEXT NOT NULL, hash TEXT NOT NULL, base BLOB, size INTEGER NOT NULL, ctime REAL NOT NULL,
        created REAL NOT NULL DEFAULT 0, kept TEXT NOT NULL DEFAULT '',
        sentHash TEXT NOT NULL, sentBase BLOB
      );
      CREATE TABLE IF NOT EXISTS writes (
        id TEXT PRIMARY KEY, disk TEXT NOT NULL, path TEXT NOT NULL, remotePath TEXT NOT NULL,
        rev TEXT NOT NULL, hash TEXT NOT NULL, base BLOB, size INTEGER NOT NULL,
        created REAL NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    `)
    // Antes guardava a data de modificação. Com o valor antigo, cada arquivo é lido de novo uma vez.
    if (this.has('files', 'mtime')) this.db.exec('ALTER TABLE files RENAME COLUMN mtime TO ctime')
    for (const table of ['files', 'writes']) if (!this.has(table, 'created')) this.db.exec(`ALTER TABLE ${table} ADD COLUMN created REAL NOT NULL DEFAULT 0`)
    if (!this.has('files', 'kept')) this.db.exec("ALTER TABLE files ADD COLUMN kept TEXT NOT NULL DEFAULT ''")
  }

  private has(table: string, column: string) {
    return (this.db.pragma(`table_info(${table})`) as { name: string }[]).some(({ name }) => name === column)
  }

  private prepare(sql: string) {
    let statement = this.statements.get(sql)
    if (!statement) this.statements.set(sql, (statement = this.db.prepare(sql)))
    return statement
  }

  get(key: MetaKey) {
    return this.prepare('SELECT value FROM meta WHERE key = ?').pluck().get(key) as string | undefined
  }

  set(key: MetaKey, value: string) {
    this.prepare('INSERT INTO meta VALUES (?, ?) ON CONFLICT DO UPDATE SET value = excluded.value').run(key, value)
  }

  byId(id: string) {
    return this.prepare(`SELECT ${COLUMNS} FROM files WHERE id = ?`).get(id) as Row | undefined
  }

  byPath(path: string) {
    return this.prepare(`SELECT ${COLUMNS} FROM files WHERE key = ?`).get(keyOf(path)) as Row | undefined
  }

  /** Todos os arquivos, sem o conteúdo. Para gravar um deles, leia de novo com byId. */
  all() {
    return this.prepare(`SELECT ${LIGHT} FROM files`).all() as Row[]
  }

  save(row: Row) {
    this
      .prepare(
        `INSERT INTO files (${COLUMNS}, key) VALUES (@id, @path, @remotePath, @kept, @rev, @hash, @base, @size, @ctime, @created, @sentHash, @sentBase, @key)
         ON CONFLICT (id) DO UPDATE SET path = @path, remotePath = @remotePath, kept = @kept, rev = @rev, hash = @hash, base = @base,
           size = @size, ctime = @ctime, created = @created, sentHash = @sentHash, sentBase = @sentBase, key = @key`
      )
      .run({ ...row, key: keyOf(row.path) })
    this.forgetWrite(row.id)
  }

  /**
   * Anota como o registro vai ficar, antes de mexer no arquivo. disk é o hash que o arquivo terá em row.path.
   * Some ao gravar o registro. Se sobrar, o app caiu entre uma coisa e outra.
   */
  willWrite(row: Row, disk: string) {
    this
      .prepare('INSERT OR REPLACE INTO writes (id, disk, path, remotePath, rev, hash, base, size, created) VALUES (@id, @disk, @path, @remotePath, @rev, @hash, @base, @size, @created)')
      .run({ ...row, disk })
  }

  unfinishedWrites(): { row: Row; disk: string }[] {
    const all = this.prepare('SELECT * FROM writes').all() as (Omit<Row, 'kept' | 'ctime' | 'sentHash' | 'sentBase'> & { disk: string })[]
    return all.map(({ disk, ...row }) => ({ disk, row: { ...row, kept: '', ctime: 0, sentHash: '', sentBase: null } }))
  }

  forgetWrite(id: string) {
    this.prepare('DELETE FROM writes WHERE id = ?').run(id)
  }

  move(id: string, path: string) {
    this.prepare('UPDATE files SET path = ?, key = ? WHERE id = ?').run(path, keyOf(path), id)
  }

  /** Uma pasta mudou só de maiúsculas ou acentos, a pedido de outro aparelho. O que já estava em dia continua em dia. */
  recase(from: string, to: string) {
    const rows = this.prepare('SELECT id, path, remotePath, kept FROM files').all() as Pick<Row, 'id' | 'path' | 'remotePath' | 'kept'>[]
    this.transaction(() => {
      for (const { id, path, remotePath, kept } of rows) {
        if (!path.startsWith(`${from}/`)) continue
        const next = to + path.slice(from.length)
        const settled = path === remotePath || path === kept
        this.prepare('UPDATE files SET path = ?, kept = ? WHERE id = ?').run(next, settled && next !== remotePath ? next : '', id)
      }
    })
  }

  /** O arquivo foi tocado, mas o conteúdo é o mesmo. */
  touch(id: string, size: number, ctime: number) {
    this.prepare('UPDATE files SET size = ?, ctime = ? WHERE id = ?').run(size, ctime, id)
  }

  remove(id: string) {
    this.prepare('DELETE FROM files WHERE id = ?').run(id)
    this.forgetWrite(id)
  }

  transaction(task: () => void) {
    this.db.transaction(task)()
  }

  reset(instance: string) {
    this.transaction(() => {
      this.db.exec('DELETE FROM files; DELETE FROM writes; DELETE FROM meta;')
      this.set('instance', instance)
    })
  }

  close() {
    this.db.close()
  }
}
