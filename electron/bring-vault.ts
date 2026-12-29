/** Traz a pasta de um cofre para dentro da pasta dos cofres, copiando ou movendo. */
import { spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { constants, createReadStream } from 'node:fs'
import { copyFile, mkdir, readdir, rename, rm, stat, statfs } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { cloudFolder } from '../src/vault/names'
import { patiently } from './vaults'

/** A cópia nasce com este nome, que a barra não mostra, e só ganha o do cofre quando está inteira. */
const PART = '.my-notes-recebendo-'
const DAY = 86_400_000

interface Entry {
  size: number
  mtime: number
  born: number
}
interface Tree {
  /** Pela ordem: uma pasta vem antes do que está nela. */
  folders: Map<string, number>
  files: Map<string, Entry>
}

async function listTree(root: string): Promise<Tree> {
  const tree: Tree = { folders: new Map(), files: new Map() }
  const walk = async (folder: string) => {
    for (const entry of await readdir(join(root, folder), { withFileTypes: true })) {
      const path = join(folder, entry.name)
      const isFile = entry.isFile()
      // Um atalho copiado como pasta levaria arquivos de outro lugar, e deixado para trás se perderia.
      if (!isFile && !entry.isDirectory()) throw new Error(`Esse cofre tem um atalho para outro lugar: ${path}. Tire-o antes de trazer o cofre.`)
      const info = await stat(join(root, path))
      if (isFile) tree.files.set(path, { size: info.size, mtime: info.mtimeMs, born: info.birthtimeMs })
      else {
        tree.folders.set(path, info.birthtimeMs)
        await walk(path)
      }
    }
  }
  await walk('')
  return tree
}
const sameTree = (a: Tree, b: Tree) =>
  a.folders.size === b.folders.size &&
  a.files.size === b.files.size &&
  [...a.folders.keys()].every((path) => b.folders.has(path)) &&
  [...a.files].every(([path, { size, mtime }]) => b.files.get(path)?.size === size && b.files.get(path)?.mtime === mtime)

async function hashOf(path: string, signal: AbortSignal) {
  const hash = createHash('sha256')
  await pipeline(createReadStream(path), hash, { signal })
  return hash.digest('hex')
}

/** O Windows dá a data de hoje a um arquivo copiado, e a árvore pode estar em ordem de criação. Se não der, a cópia vale igual. */
function keepBirth(root: string, tree: Tree): Promise<void> {
  const script =
    "$start = [DateTime]::new(1970, 1, 1, 0, 0, 0, [DateTimeKind]::Utc); while ($null -ne ($line = [Console]::In.ReadLine())) { try { $time, $path = $line.Split(' '); [IO.Directory]::SetCreationTimeUtc([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($path)), $start.AddMilliseconds([double]$time)) } catch {} }"
  return new Promise((done) => {
    const shell = spawn(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32/WindowsPowerShell/v1.0/powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command', script], {
      windowsHide: true,
      stdio: ['pipe', 'ignore', 'ignore'],
      timeout: 60_000
    })
    shell.on('error', () => done())
    shell.on('close', () => done())
    shell.stdin.on('error', () => {})
    const times = [...tree.folders, ...[...tree.files].map(([path, { born }]) => [path, born] as const)]
    shell.stdin.end(times.map(([path, born]) => `${Math.round(born)} ${Buffer.from(join(root, path)).toString('base64')}\n`).join(''))
  })
}

async function copyVault(from: string, home: string, onProgress: (done: number, total: number) => void, signal: AbortSignal): Promise<string> {
  // Sobras de uma cópia interrompida. As de agora há pouco podem ser de outro computador, numa pasta do OneDrive.
  for (const name of await readdir(home)) {
    if (!name.startsWith(PART)) continue
    const left = join(home, name)
    if (Date.now() - (await stat(left)).mtimeMs > DAY) await rm(left, { recursive: true, force: true }).catch(() => {})
  }
  const tree = await listTree(from)
  const total = [...tree.files.values()].reduce((sum, { size }) => sum + size, 0)
  const disk = await statfs(home)
  if (total > disk.bavail * disk.bsize) throw new Error('Não há espaço livre para copiar esse cofre.')
  const part = join(home, PART + randomUUID())
  await mkdir(part)
  try {
    for (const path of tree.folders.keys()) await mkdir(join(part, path))
    let done = 0
    let told = 0
    for (const [path, { size }] of tree.files) {
      signal.throwIfAborted()
      const [source, target] = [join(from, path), join(part, path)]
      try {
        await copyFile(source, target, constants.COPYFILE_EXCL)
        if ((await hashOf(source, signal)) !== (await hashOf(target, signal))) throw new Error('diferente')
      } catch {
        signal.throwIfAborted()
        throw new Error(`Não deu para copiar ${path}. Nada mudou no cofre. Feche os programas que usam esse arquivo e tente de novo.`)
      }
      done += size
      if (Date.now() - told > 100) onProgress(done, total), (told = Date.now())
    }
    onProgress(total, total)
    if (!sameTree(tree, await listTree(from))) throw new Error('O cofre mudou durante a cópia. Feche os programas que usam arquivos dele e tente de novo.')
    await keepBirth(part, tree)
    signal.throwIfAborted()
    return part
  } catch (error) {
    await rm(part, { recursive: true, force: true, maxRetries: 5 }).catch(() => {})
    throw signal.aborted ? new Error('Cancelado. O cofre continua onde estava.') : error
  }
}

async function freeName(from: string, home: string) {
  // Um nome com ponto ou cifrão no começo não apareceria na barra.
  const name = basename(from).replace(/^[.$]+/, '') || 'Cofre'
  for (let n = 1; ; n++) {
    const to = join(home, n === 1 ? name : `${name} ${n}`)
    if (!(await stat(to).then(() => true, () => false))) return to
  }
}

/**
 * Devolve onde o cofre ficou. Ao mover, a pasta antiga só sai do lugar depois que a cópia foi conferida;
 * se ela não puder sair, left é onde ela continua.
 */
export async function bringFolder(
  from: string,
  home: string,
  move: boolean,
  trash: (path: string) => Promise<void>,
  onProgress: (done: number, total: number) => void,
  signal: AbortSignal
): Promise<{ path: string; left: string | null }> {
  // Entre o OneDrive e outra pasta, os arquivos que só estão na nuvem precisam ser baixados: aí é sempre por cópia.
  if (move && cloudFolder(from) === cloudFolder(home)) {
    const to = await freeName(from, home)
    try {
      await patiently(() => rename(from, to))
      return { path: to, left: null }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EXDEV') throw new Error('Não deu para mover a pasta. Feche os programas que usam arquivos dela e tente de novo.')
    }
  }
  const part = await copyVault(from, home, onProgress, signal)
  const to = await freeName(from, home)
  try {
    await patiently(() => rename(part, to))
  } catch {
    await rm(part, { recursive: true, force: true, maxRetries: 5 }).catch(() => {})
    throw new Error(`Não deu para terminar a cópia em ${dirname(to)}. O cofre continua onde estava.`)
  }
  if (!move) return { path: to, left: null }
  return patiently(() => trash(from)).then(
    () => ({ path: to, left: null }),
    () => ({ path: to, left: from })
  )
}
