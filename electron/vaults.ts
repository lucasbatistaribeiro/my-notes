/** Os cofres deste aparelho e a pasta onde eles ficam. */
import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { basename, dirname, join, sep } from 'node:path'
import { app } from 'electron'
import type { FoundHome, RecentVault, VaultsHome } from '../src/platform/types'
import { fileNameProblem, vaultIn, vaultName } from '../src/vault/names'
import { lookOf, validLook, type VaultLook } from '../src/vault/vault-look'
import { readIfExists, replaceFile, sha } from './files'
import { findHomes, HOME_FILE, type Place } from './find-homes'
import { adoptOldFolder, OLD_FOLDER } from './old-name'

const LIMIT = 30
const file = () => join(app.getPath('userData'), 'cofres.json')
/** Os cofres da pasta dos cofres que foram tirados da lista. */
const hiddenFile = () => join(app.getPath('userData'), 'cofres-ocultos.json')

async function readPaths(file: string): Promise<string[]> {
  try {
    const saved: unknown = JSON.parse(await readFile(file, 'utf8'))
    return Array.isArray(saved) ? saved.filter((path) => typeof path === 'string') : []
  } catch {
    return []
  }
}
/** Os que já foram abertos, do mais recente para o mais antigo. */
const openedVaults = () => readPaths(file())

async function writeJson(file: string, value: unknown) {
  await writeFile(`${file}.tmp`, JSON.stringify(value, null, 2))
  await rename(`${file}.tmp`, file)
}
const save = (paths: string[]) => writeJson(file(), paths)

/** O nome dos arquivos que o app guarda sobre um cofre fora da pasta dele. */
export const vaultId = (root: string) => createHash('sha1').update(root.toLowerCase()).digest('hex')

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
/** path é a pasta root ou está dentro dela. */
const within = (root: string, path: string) => same(root, path) || path.toLowerCase().startsWith(`${root.replace(/[\\/]+$/, '')}${sep}`.toLowerCase())

async function setHidden(path: string, hide: boolean) {
  const hidden = await readPaths(hiddenFile())
  if (hidden.some((other) => same(other, path)) === hide) return
  await writeJson(hiddenFile(), hide ? [...hidden, path] : hidden.filter((other) => !same(other, path)))
}

export async function rememberVault(path: string) {
  await save([path, ...(await openedVaults()).filter((other) => !same(other, path))].slice(0, LIMIT))
  await setHidden(path, false)
}

const dropVault = async (path: string) => save((await openedVaults()).filter((other) => !same(other, path)))

/** Tira da lista, sem mexer na pasta. */
export async function forgetVault(path: string) {
  await dropVault(path)
  const home = await vaultsHome()
  if (home && same(dirname(path), home.path)) await setHidden(path, true)
}
/** A pasta foi para a Lixeira. Se voltar de lá, o cofre aparece de novo. */
export const vaultDeleted = dropVault

export const isFolder = (path: string) => stat(path).then((info) => info.isDirectory(), () => false)

/** O nome da pasta dos cofres, quando é o app que cria. */
const HOME = 'My Notes'
const OLD_HOME = 'mynotion'
const homeFile = () => join(app.getPath('userData'), 'pasta-dos-cofres.json')

export async function vaultsHome(): Promise<VaultsHome | null> {
  try {
    const path: unknown = JSON.parse(await readFile(homeFile(), 'utf8'))
    return typeof path === 'string' && path ? { path, available: await isFolder(path) } : null
  } catch {
    return null
  }
}

type HomeFile = { ordem?: unknown }
/** O que o arquivo da pasta dos cofres diz. Um com erro ainda marca a pasta. */
function parseHomeFile(data: Buffer): HomeFile {
  try {
    const saved: unknown = JSON.parse(data.toString('utf8'))
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}
  } catch {
    return {}
  }
}
const homeFileData = (home: string) => readIfExists(join(home, HOME_FILE))

let homeWrites: Promise<unknown> = Promise.resolve()
/**
 * Muda o arquivo da pasta dos cofres. Uma mudança por vez, para uma não apagar a outra. change devolve null para deixar
 * como está. Numa pasta em que não dá para gravar, tudo funciona, menos encontrá-la depois de reinstalar.
 */
function changeHomeFile(change: (saved: HomeFile | null, home: string) => HomeFile | null): Promise<void> {
  const run = homeWrites.then(async () => {
    const home = await vaultsHome()
    if (!home?.available) return
    // Outro computador pode gravar no meio, numa pasta do OneDrive. Aí vale ler de novo.
    for (let attempt = 0; attempt < 3; attempt++) {
      const data = await homeFileData(home.path)
      const next = change(data && parseHomeFile(data), home.path)
      if (!next) return
      const text = JSON.stringify({ sobre: 'O My Notes usa este arquivo para reconhecer a pasta dos cofres, também depois de reinstalado. Não apague.', versao: 1, ...next }, null, 2)
      if (await replaceFile(join(home.path, HOME_FILE), Buffer.from(text), data && sha(data))) return
    }
  }).catch(() => {})
  homeWrites = run
  return run
}

/** Marca a pasta dos cofres de quem já a usava antes de o arquivo existir. */
export const markHome = () => changeHomeFile((saved) => (saved ? null : {}))
export const isMarked = async (path: string) => !!(await homeFileData(path).catch(() => null))

/** Guarda a ordem da barra na pasta dos cofres. Sem changed, só se ainda não houver uma. */
export async function saveVaultOrder(paths: unknown, changed: boolean) {
  if (!Array.isArray(paths)) return
  await changeHomeFile((saved, home) => {
    const names = paths.filter((path) => typeof path === 'string' && vaultIn(home, path)).map((path) => basename(path))
    const keep = saved?.ordem && (!changed || JSON.stringify(saved.ordem) === JSON.stringify(names))
    return !names.length || keep ? null : { ...saved, ordem: names }
  })
}

const isVaultFolder = (entry: { name: string; isDirectory(): boolean }) => entry.isDirectory() && !/^[.$]/.test(entry.name)

/** Onde procurar. Os discos vêm por último, e um de cada vez, porque um de rede pode não responder. */
function places(): Place[] {
  // Os testes não olham as pastas de quem os roda.
  if (!app.isPackaged && process.env.MYNOTES_DADOS) return (process.env.MYNOTES_BUSCA ?? '').split(';').filter(Boolean).map((path) => ({ path, depth: 3 }))
  const { OneDrive, OneDriveConsumer, OneDriveCommercial } = process.env
  const near = [app.getPath('documents'), app.getPath('desktop'), OneDrive, OneDriveConsumer, OneDriveCommercial, app.getPath('home')]
  return [
    ...[...new Set(near)].filter((path) => !!path).map((path) => ({ path: path!, depth: 3 })),
    ...[...'CDEFGHIJKLMNOPQRSTUVWXYZ'].map((letter) => ({ path: `${letter}:\\`, depth: 2 }))
  ]
}
/** As pastas dos cofres que já existem neste computador, começando pela que tem mais cofres. */
export async function foundHomes(): Promise<FoundHome[]> {
  const homes = (await findHomes(places())).map(async (path) => ({ path, vaults: (await readdir(path, { withFileTypes: true }).catch(() => [])).filter(isVaultFolder).length }))
  return (await Promise.all(homes)).sort((a, b) => b.vaults - a.vaults)
}

/** Usa a pasta escolhida ou cria a My Notes dentro dela. Cada pasta de lá é um cofre. */
export async function setVaultsHome(place: string, create: boolean): Promise<VaultsHome> {
  const path = !create || [HOME, OLD_HOME].some((name) => same(basename(place), name)) || (await isMarked(place)) ? place : join(place, HOME)
  const system = [...(['home', 'documents', 'desktop', 'downloads', 'pictures', 'music', 'videos', 'userData'] as const).map((name) => app.getPath(name)), process.env.OneDrive ?? '']
  if (dirname(path) === path || system.some((other) => other && same(other, path))) throw new Error('Essa pasta guarda outras coisas do Windows, e cada pasta dela viraria um cofre. Escolha uma só para os cofres.')
  // A própria pasta pode ter sido aberta como cofre antes: ela deixa de ser um.
  const around = (await openedVaults()).find((vault) => within(vault, path) && !same(vault, path))
  if (around) throw new Error(`Esse lugar faz parte do cofre ${vaultName(around)}. Escolha outro, para um cofre não ficar dentro do outro.`)
  await mkdir(path, { recursive: true }).catch(() => {
    throw new Error(`Não deu para criar a pasta ${path}. Escolha outro lugar.`)
  })
  // Os da pasta de antes continuam na lista, para a pessoa escolher se eles vêm junto.
  await save((await knownVaults()).filter((other) => !same(other, path)))
  await writeJson(homeFile(), path)
  await markHome()
  await rm(hiddenFile(), { force: true })
  return { path, available: true }
}

/** Só um cofre que está na pasta dos cofres pode ser aberto. */
export async function isInHome(path: string): Promise<boolean> {
  const home = await vaultsHome()
  return !!home && vaultIn(home.path, path)
}
/** O último cofre aberto que ainda está na pasta dos cofres. */
export async function lastVault(): Promise<string | undefined> {
  for (const path of await openedVaults()) if ((await isInHome(path)) && (await isFolder(path))) return path
}
/** O cofre veio de outro lugar para a pasta dos cofres. */
export async function vaultBrought(from: string, to: string) {
  await save((await openedVaults()).map((path) => (same(path, from) ? to : path)))
}

/** Todos os cofres deste computador: os já abertos e os da pasta dos cofres. */
export async function knownVaults(): Promise<string[]> {
  const [opened, home] = await Promise.all([openedVaults(), vaultsHome()])
  if (!home?.available) return opened
  const entries = await readdir(home.path, { withFileTypes: true }).catch(() => null)
  if (!entries) return opened
  const order = (await homeFileData(home.path).then((data) => data && parseHomeFile(data), () => null))?.ordem
  const at = (name: string) => {
    const place = Array.isArray(order) ? order.findIndex((other) => typeof other === 'string' && same(other, name)) : -1
    return place < 0 ? Infinity : place
  }
  const inside = entries
    .filter(isVaultFolder)
    .map(({ name }) => name)
    .sort((a, b) => (at(a) === at(b) ? a.localeCompare(b, 'pt-BR', { numeric: true }) : at(a) - at(b)))
    .map((name) => join(home.path, name))
  // Fora do app, um cofre de lá pode ter mudado de nome ou sumido. O último aberto fica, porque pode estar na tela.
  const kept = opened.filter((path, index) => index === 0 || (!same(path, home.path) && (!same(dirname(path), home.path) || inside.some((other) => same(other, path)))))
  const hidden = await readPaths(hiddenFile())
  return [...kept, ...inside.filter((path) => ![...kept, ...hidden].some((other) => same(other, path)))]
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
export const LOOK = '.mynotes/aparencia.json'
const readLook = async (root: string): Promise<VaultLook | null> => {
  try {
    // O segundo é o de um cofre que ainda não foi aberto com o nome novo do app.
    const data = (await readIfExists(join(root, LOOK))) ?? (await readIfExists(join(root, OLD_FOLDER, 'aparencia.json')))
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
    await adoptOldFolder(root)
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
  if (home && within(root, home.path)) throw new Error(same(root, home.path) ? 'Essa é a pasta dos cofres. Mude-a pelo Explorador de Arquivos.' : 'A pasta dos cofres fica dentro dessa pasta.')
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
  await save((await openedVaults()).map((path) => (same(path, root) ? to : path))).catch(() => {})
  await setHidden(to, false).catch(() => {})
  return to
}

export const listVaults = async (): Promise<RecentVault[]> =>
  Promise.all(
    (await knownVaults()).map(async (path) => {
      const available = await isFolder(path)
      return { path, available, outside: !(await isInHome(path)), look: available ? await readLook(path) : null }
    })
  )
