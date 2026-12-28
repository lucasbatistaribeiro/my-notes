/** Cofres abertos neste aparelho, do mais recente para o mais antigo. */
import { readFile, rename, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app } from 'electron'
import type { RecentVault } from '../src/platform/types'
import { validLook, type VaultLook } from '../src/vault/vault-look'
import { readIfExists, replaceFile, sha } from './files'

const LIMIT = 30
const file = () => join(app.getPath('userData'), 'cofres.json')

export async function knownVaults(): Promise<string[]> {
  try {
    const saved: unknown = JSON.parse(await readFile(file(), 'utf8'))
    return Array.isArray(saved) ? saved.filter((path) => typeof path === 'string') : []
  } catch {
    return []
  }
}

async function save(paths: string[]) {
  await writeFile(`${file()}.tmp`, JSON.stringify(paths, null, 2))
  await rename(`${file()}.tmp`, file())
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

export const rememberVault = async (path: string) =>
  save([path, ...(await knownVaults()).filter((other) => !same(other, path))].slice(0, LIMIT))

export const forgetVault = async (path: string) => save((await knownVaults()).filter((other) => !same(other, path)))

export const isFolder = (path: string) => stat(path).then((info) => info.isDirectory(), () => false)

/** O caminho da aparência, dentro do cofre. */
export const LOOK = '.mynotion/aparencia.json'
const readLook = async (root: string): Promise<VaultLook | null> => {
  try {
    const data = await readIfExists(join(root, LOOK))
    return data && validLook(JSON.parse(data.toString('utf8')))
  } catch {
    return null
  }
}

let saving: Promise<unknown> = Promise.resolve()
/** Uma gravação por vez: a última escolha é a que fica. */
export function saveLook(root: string, value: unknown): Promise<void> {
  const look = validLook(value)
  if (!look) throw new Error('Aparência inválida')
  const result = saving.then(async () => {
    if (!(await isFolder(root))) throw new Error('A pasta do cofre não foi encontrada')
    const file = join(root, LOOK)
    const before = await readIfExists(file)
    if (!(await replaceFile(file, Buffer.from(`${JSON.stringify(look, null, 2)}\n`), before && sha(before)))) throw new Error('A aparência mudou em outro lugar. Tente de novo.')
  })
  saving = result.catch(() => {})
  return result
}

export const listVaults = async (): Promise<RecentVault[]> =>
  Promise.all(
    (await knownVaults()).map(async (path) => {
      const available = await isFolder(path)
      return { path, available, look: available ? await readLook(path) : null }
    })
  )
