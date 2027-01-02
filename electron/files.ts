import { createHash, randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { link, mkdir, open, readFile, realpath, rename, rm, stat, unlink } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { cloudFolder } from '../src/vault/names'
import type { FileContent, FilePart, WriteResult } from '../src/platform/types'

export const sha = (data: Buffer) => createHash('sha1').update(data).digest('hex')

export const missing = (error: unknown) => {
  const code = (error as NodeJS.ErrnoException)?.code
  return code === 'ENOENT' || code === 'ENOTDIR'
}

/** Lê um arquivo que pode não existir. Outros erros, como arquivo em uso, não são confundidos com ausência. */
export async function readIfExists(file: string): Promise<Buffer | null> {
  try {
    return await readFile(file)
  } catch (error) {
    if (missing(error)) return null
    throw error
  }
}

/** Renomeada ou movida por fora com o cofre aberto, a pasta não pode nascer de novo só com os arquivos do app. */
export async function requireFolder(root: string) {
  if (!(await stat(root).then((info) => info.isDirectory(), () => false))) throw new Error('A pasta do cofre não foi encontrada. Ela pode ter mudado de nome ou de lugar. Abra o cofre de novo.')
}

/** A pasta de um arquivo que vai nascer. Um arquivo no lugar dela tem o mesmo código de erro de um nome em uso, e quem procura um nome livre não pararia mais. */
export async function folderOfNew(file: string) {
  try {
    await mkdir(dirname(file), { recursive: true })
  } catch (error) {
    if (!['EEXIST', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error
    throw new Error('Há um arquivo com o nome de uma das pastas desse caminho. Mude o nome dele ou escolha outra pasta.')
  }
}

/** O próprio caminho ou, se ele ainda não existe, a primeira pasta acima que existe. */
async function existingAncestor(path: string): Promise<string> {
  for (;;) {
    try {
      await realpath(path)
      return path
    } catch (error) {
      if (!missing(error) || dirname(path) === path) throw error
      path = dirname(path)
    }
  }
}

/** Converte um caminho do cofre em caminho do disco e recusa o que sai do cofre. */
export async function resolveInVault(root: string, path: unknown): Promise<string> {
  if (typeof path !== 'string' || !path || path.includes('\0') || isAbsolute(path)) {
    throw new Error('Caminho inválido')
  }
  const full = resolve(root, path)
  const rel = relative(root, full)
  if (!rel || isAbsolute(rel) || rel.split(sep).some((part) => part.startsWith('.'))) {
    throw new Error('Caminho fora do cofre')
  }
  // Um atalho dentro do cofre também não pode levar para fora dele.
  // O caminho real também desfaz os nomes curtos do Windows, como GIT~1, que chegariam a uma pasta com ponto.
  const realRel = relative(await realpath(root), await realpath(await existingAncestor(full)))
  if (isAbsolute(realRel) || realRel.split(sep).some((part) => part.startsWith('.'))) throw new Error('Caminho fora do cofre')
  return full
}

/** De uma imagem ou de um PDF, o app só precisa saber se mudou. Lê aos poucos, porque o arquivo pode ser enorme. */
export async function readStamp(file: string): Promise<FileContent> {
  const hash = createHash('sha1')
  for await (const chunk of createReadStream(file, { highWaterMark: 2 ** 20 })) hash.update(chunk)
  return { text: '', hash: hash.digest('hex') }
}

/** Abre e fecha a cada trecho, para outro programa poder trocar o arquivo enquanto ele está na tela. */
export async function readPart(file: string, begin: number, end: number): Promise<FilePart> {
  if (!Number.isSafeInteger(begin) || !Number.isSafeInteger(end) || begin < 0 || end < begin) throw new Error('Trecho inválido')
  const handle = await open(file, 'r')
  try {
    const { size } = await handle.stat()
    const data = new Uint8Array(Math.max(0, Math.min(end, size) - begin))
    for (let done = 0; done < data.length; ) {
      const { bytesRead } = await handle.read(data, done, data.length - done, begin + done)
      if (!bytesRead) throw new Error('O arquivo mudou durante a leitura')
      done += bytesRead
    }
    return { data, size }
  } finally {
    await handle.close()
  }
}

export async function readText(file: string): Promise<FileContent> {
  const data = await readFile(file)
  try {
    // ignoreBOM mantém o BOM no texto, para ele voltar ao arquivo ao salvar.
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(data)
    return { text, hash: sha(data) }
  } catch {
    throw new Error('O arquivo não está em UTF-8. Ele não foi aberto para não ser corrompido.')
  }
}

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))

/**
 * O antivírus e o backup podem segurar o arquivo por um instante no Windows.
 * stillValid é conferido antes de cada tentativa: com false, nada é trocado.
 */
export async function renameWithRetry(from: string, to: string, stillValid: () => Promise<boolean> = async () => true) {
  for (let attempt = 0; ; attempt++) {
    if (!(await stillValid())) return false
    try {
      await rename(from, to)
      return true
    } catch (error) {
      if (attempt >= 5 || missing(error)) throw error
      await wait(40 * 2 ** attempt)
    }
  }
}

/** Arquivos temporários do app. Só sobram se ele for encerrado no meio de uma gravação. */
export const isTemp = (name: string) => /^\.(mynotes|mynotion)-[\da-f-]{36}\.tmp$/.test(name)

/**
 * O Windows devolve a data de criação a um arquivo que nasce com um nome que acabou de sair da pasta. Um segundo nome,
 * criado e tirado em seguida, passa a data do original ao temporário, que fica no lugar dele.
 * Numa pasta de nuvem não: o OneDrive não aceita arquivos com dois nomes.
 */
async function tempFor(file: string, replaces: boolean): Promise<string> {
  const name = () => join(dirname(file), `.mynotes-${randomUUID()}.tmp`)
  const temp = name()
  if (!replaces || cloudFolder(file) || !(await link(file, temp).then(() => true, () => false))) return temp
  // Se o nome não sai, ele ainda é o arquivo original, e nada pode ser gravado nele.
  return unlink(temp).then(() => temp, name)
}

/**
 * Grava num arquivo temporário e troca, para uma queda no meio não corromper o arquivo.
 * Só troca se o arquivo ainda tiver o hash esperado. Com null, ele não pode existir.
 */
export async function replaceFile(file: string, data: Buffer, expectedHash: string | null): Promise<boolean> {
  await mkdir(dirname(file), { recursive: true })
  const temp = await tempFor(file, expectedHash !== null)
  try {
    const handle = await open(temp, 'wx')
    try {
      await handle.writeFile(data)
      await handle.sync()
    } finally {
      await handle.close()
    }
    // Confere no último instante e de novo a cada tentativa, para não passar por cima de quem gravou enquanto isso.
    const unchanged = async () => {
      const current = await readIfExists(file)
      return (current && sha(current)) === expectedHash
    }
    if (await renameWithRetry(temp, file, unchanged)) return true
    await rm(temp, { force: true })
    return false
  } catch (error) {
    await rm(temp, { force: true })
    throw error
  }
}

/** Sem hash esperado, o arquivo não pode existir: é como a tela pede para recriar um arquivo apagado por fora. */
export async function writeText(file: string, text: string, expectedHash: string): Promise<WriteResult> {
  const data = Buffer.from(text, 'utf8')
  return (await replaceFile(file, data, expectedHash || null)) ? { ok: true, hash: sha(data) } : { ok: false, reason: 'changed' }
}
