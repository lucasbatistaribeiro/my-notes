/** Cofres abertos neste aparelho, do mais recente para o mais antigo. */
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import { basename, dirname, join, sep } from 'node:path'
import { app } from 'electron'
import type { RecentVault, VaultsHome } from '../src/platform/types'
import { fileNameProblem, vaultName } from '../src/vault/names'
import { lookOf, validLook, type VaultLook } from '../src/vault/vault-look'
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

async function writeJson(file: string, value: unknown) {
  await writeFile(`${file}.tmp`, JSON.stringify(value, null, 2))
  await rename(`${file}.tmp`, file)
}
const save = (paths: string[]) => writeJson(file(), paths)

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
/** path é a pasta root ou está dentro dela. */
const within = (root: string, path: string) => same(root, path) || path.toLowerCase().startsWith(`${root.replace(/[\\/]+$/, '')}${sep}`.toLowerCase())

export const rememberVault = async (path: string) =>
  save([path, ...(await knownVaults()).filter((other) => !same(other, path))].slice(0, LIMIT))

export const forgetVault = async (path: string) => save((await knownVaults()).filter((other) => !same(other, path)))

export const isFolder = (path: string) => stat(path).then((info) => info.isDirectory(), () => false)

/** A pasta que guarda os cofres criados no app. */
const HOME = 'mynotion'
const homeFile = () => join(app.getPath('userData'), 'pasta-dos-cofres.json')

export async function vaultsHome(): Promise<VaultsHome | null> {
  try {
    const path: unknown = JSON.parse(await readFile(homeFile(), 'utf8'))
    return typeof path === 'string' && path ? { path, available: await isFolder(path) } : null
  } catch {
    return null
  }
}

/** Cria a pasta mynotion no lugar escolhido, ou usa a que já está lá. */
export async function setVaultsHome(place: string): Promise<VaultsHome> {
  const path = same(basename(place), HOME) ? place : join(place, HOME)
  const around = (await knownVaults()).find((vault) => within(vault, path))
  if (around) throw new Error(`Esse lugar faz parte do cofre ${vaultName(around)}. Escolha outro, para um cofre não ficar dentro do outro.`)
  await mkdir(path, { recursive: true }).catch(() => {
    throw new Error(`Não deu para criar a pasta ${path}. Escolha outro lugar.`)
  })
  await writeJson(homeFile(), path)
  return { path, available: true }
}

/** Cria a pasta de um cofre novo, vazia. Nunca usa uma que já existe. */
export async function createVault(value: unknown): Promise<string> {
  const name = String(value).trim()
  const problem = fileNameProblem(name)
  if (problem) throw new Error(problem)
  const home = await vaultsHome()
  if (!home?.available) throw new Error('A pasta dos cofres não foi encontrada. Escolha de novo onde ela fica.')
  const path = join(home.path, name)
  await mkdir(path).catch((error: NodeJS.ErrnoException) => {
    throw new Error(error.code === 'EEXIST' ? `Já existe ${name} na pasta dos cofres. Escolha outro nome.` : `Não deu para criar a pasta ${path}.`)
  })
  return path
}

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

/** Mexer na pasta de um cofre não pode levar junto o que não é dele. */
export async function guardVault(root: string) {
  if (!(await isFolder(root))) throw new Error('A pasta do cofre não foi encontrada')
  const important = (['home', 'documents', 'desktop', 'downloads', 'userData'] as const).map((name) => app.getPath(name))
  if (dirname(root) === root || important.some((path) => within(root, path))) throw new Error('Esse cofre é uma pasta do Windows ou do app. Mude-a pelo Explorador de Arquivos.')
  const inside = (await knownVaults()).find((other) => !same(other, root) && within(root, other))
  if (inside) throw new Error(`O cofre ${vaultName(inside)} fica dentro dessa pasta. Tire-o de lá antes.`)
  const home = await vaultsHome()
  if (home && within(root, home.path)) throw new Error('A pasta mynotion, com os seus cofres, fica dentro dessa pasta.')
}

/** O antivírus ou o OneDrive podem segurar a pasta por um instante. */
export async function patiently(task: () => Promise<void>) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await task()
    } catch (error) {
      if (attempt === 10) throw error
      await new Promise((done) => setTimeout(done, 200))
    }
  }
}

/** Muda o nome da pasta de um cofre. Devolve o caminho novo. */
export async function renameVault(root: string, value: string): Promise<string> {
  const to = join(dirname(root), value)
  // No Windows, mudar só as maiúsculas é a mesma pasta.
  if (!same(root, to) && (await stat(to).then(() => true, () => false))) throw new Error(`Já existe ${value} nesse lugar. Escolha outro nome.`)
  // O degradê que vem do nome mudaria junto.
  const look = await readLook(root)
  if (!look) await saveLook(root, lookOf({ path: root, look })).catch(() => {})
  await patiently(() => rename(root, to)).catch(() => {
    throw new Error('Não deu para mudar o nome da pasta. Feche os programas que usam arquivos dela e tente de novo.')
  })
  await save((await knownVaults()).map((path) => (same(path, root) ? to : path))).catch(() => {})
  return to
}

export const listVaults = async (): Promise<RecentVault[]> =>
  Promise.all(
    (await knownVaults()).map(async (path) => {
      const available = await isFolder(path)
      return { path, available, look: available ? await readLook(path) : null }
    })
  )
