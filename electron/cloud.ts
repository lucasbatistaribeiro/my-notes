/** Quais cofres deste computador estão num servidor, e os que ainda estão sendo baixados. */
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { app, shell, utilityProcess, type UtilityProcess } from 'electron'
import type { CloudDownload, CloudState, CloudVault } from '../src/platform/types'
import { createRemoteVault, type Login, remoteVaults } from '../src/sync/directory'
import { cloudFolder, fileNameProblem, vaultName } from '../src/vault/names'
import { testConnection } from '../src/sync/connection'
import { serverLogin, syncServer } from './server'
import type { SyncMessage, SyncRequest } from './sync'
import { createVault, isFolder, patiently, vaultsHome } from './vaults'

interface Link {
  /** A pasta neste computador. */
  path: string
  id: string
  name: string
  /** O endereço do servidor em que ele está. */
  url: string
  /** O arquivo com o que já foi sincronizado. */
  state: string
  /** Falso enquanto a primeira cópia não chega inteira. */
  ready: boolean
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
const file = () => join(app.getPath('userData'), 'nuvem.json')

function links(): Link[] {
  try {
    const saved: unknown = JSON.parse(readFileSync(file(), 'utf8'))
    return Array.isArray(saved) ? saved.filter((link) => link && [link.path, link.id, link.name, link.url, link.state].every((value) => typeof value === 'string')) : []
  } catch {
    return []
  }
}
function save(list: Link[]) {
  mkdirSync(app.getPath('userData'), { recursive: true })
  writeFileSync(`${file()}.tmp`, JSON.stringify(list, null, 2))
  renameSync(`${file()}.tmp`, file())
}
const linkOf = (path: string) => links().find((link) => same(link.path, path))
const stateFile = (link: Link) => join(app.getPath('userData'), 'sincronizacao', `${link.state}.db`)

/** O cofre mudou de pasta pelo app. Uma ligação que sobrou no lugar novo era de um cofre apagado por fora. */
export async function moveLink(from: string, to: string) {
  if (!same(from, to)) await dropLink(to)
  if (linkOf(from)) save(links().map((link) => (same(link.path, from) ? { ...link, path: to } : link)))
}

/** Deixa de sincronizar. Não mexe nos arquivos nem no servidor. O processo que sincroniza já precisa ter parado. */
export async function dropLink(path: string) {
  const link = linkOf(path)
  if (!link) return
  save(links().filter((other) => other !== link && !same(other.path, path)))
  // O estado tem uma cópia do texto das notas.
  for (const end of ['', '-wal', '-shm']) await rm(stateFile(link) + end, { force: true, maxRetries: 5 }).catch(() => {})
}

type Start = Extract<SyncRequest, { type: 'start' }>
/** O que falta para sincronizar um cofre. null: ele é só deste computador. */
export async function syncOf(path: string): Promise<Start | { paused: string } | null> {
  const link = linkOf(path)
  if (!link) return null
  const server = await syncServer()
  if (!server) return { paused: 'Nenhum servidor conectado.' }
  if (server.url !== link.url) return { paused: `Este cofre está em outro servidor: ${link.url}` }
  const login = await serverLogin()
  if (!login) return { paused: 'A senha do servidor precisa ser digitada de novo.' }
  return { type: 'start', root: link.path, state: stateFile(link), url: `${link.url}/${link.id}`, user: login.user, password: login.password }
}

const stopping = new WeakMap<UtilityProcess, Promise<void>>()
/** Para um processo e espera ele sair. Um que ainda está nascendo ignora kill(), então a ordem espera por ele. */
export function stopProcess(process: UtilityProcess): Promise<void> {
  let stopped = stopping.get(process)
  if (!stopped) {
    stopped = new Promise((done) => {
      process.once('exit', () => done())
      if (process.pid === undefined) process.once('spawn', () => process.kill())
      else if (!process.kill()) done()
    })
    stopping.set(process, stopped)
  }
  return stopped
}

async function login(): Promise<Login> {
  const found = await serverLogin()
  if (!found) throw new Error('Conecte um servidor primeiro.')
  return found
}

export async function cloudState(open: string | null): Promise<CloudState> {
  const [server, home, start] = await Promise.all([syncServer(), vaultsHome(), open ? syncOf(open) : null])
  const link = open && linkOf(open)
  return {
    server: !!server && !server.locked,
    admin: server?.admin === true,
    home: home?.available === true,
    vault: open ? { name: vaultName(open), cloud: !!link, paused: start && 'paused' in start ? start.paused : null, shared: !!cloudFolder(open) } : null,
    downloads: links().filter((link) => !link.ready).map((link) => ({ id: link.id, name: vaultName(link.path), path: link.path, done: 0, total: 0, message: 'Esperando o servidor.', ...downloads.get(link.id)?.progress }))
  }
}

export async function cloudVaults(): Promise<CloudVault[]> {
  const found = await remoteVaults(await login())
  const mine = await Promise.all(links().map(async (link) => ({ id: link.id, here: await isFolder(link.path) })))
  return found.map(({ id, name }) => ({ id, name, here: mine.some((link) => link.id === id && link.here) }))
}

/** Cria no servidor o lugar de um cofre daqui. Os arquivos vão depois, pela sincronização. */
export async function uploadVault(root: string, admin: unknown) {
  const app = await login()
  if (linkOf(root)) throw new Error('Este cofre já está na nuvem.')
  let creator = app
  if (!(await syncServer())?.admin) {
    const { user, password } = (admin ?? {}) as { user?: unknown; password?: unknown }
    if (typeof user !== 'string' || !user.trim() || typeof password !== 'string' || !password) throw new Error('Digite o usuário e a senha de administrador do servidor.')
    creator = { url: app.url, user: user.trim(), password }
    if (!(await testConnection(creator.url, creator.user, creator.password)).admin) throw new Error(`${creator.user} não é administrador do servidor.`)
  }
  const name = vaultName(root)
  if ((await remoteVaults(creator)).some((other) => same(other.name, name))) throw new Error(`Já existe um cofre ${name} no servidor. Mude o nome deste ou baixe aquele.`)
  const { id } = await createRemoteVault(creator, app.user, name)
  save([...links(), { path: root, id, name, url: app.url, state: randomUUID(), ready: true }])
}

// Baixar

/** Uma cópia por vez para cada cofre. Ele só aparece na barra quando chega inteiro. */
const downloads = new Map<string, { process: UtilityProcess; progress: Pick<CloudDownload, 'done' | 'total' | 'message'> }>()
let changed = () => {}
let finished: (path: string) => void = () => {}

export function watchCloud(onChange: () => void, onFinish: (path: string) => void) {
  changed = onChange
  finished = onFinish
}

export const isDownloading = (path: string) => linkOf(path)?.ready === false

async function run(link: Link) {
  if (downloads.has(link.id)) return
  const start = await syncOf(link.path)
  if (!start || 'paused' in start || downloads.has(link.id)) return
  const process = utilityProcess.fork(join(__dirname, 'sync.js'))
  const current = { process, progress: { done: 0, total: 0, message: '' } }
  downloads.set(link.id, current)
  const mine = () => downloads.get(link.id) === current
  process.on('message', async (message: SyncMessage) => {
    if (!mine()) return
    if (message.state === 'syncing') current.progress = { ...current.progress, ...message.progress, message: '' }
    else if (message.state === 'offline') current.progress.message = 'Sem internet. O download continua quando ela voltar.'
    else if (message.state === 'error') current.progress.message = message.message
    else {
      downloads.delete(link.id)
      await stopProcess(process)
      save(links().map((other) => (other.id === link.id ? { ...other, ready: true } : other)))
      finished(link.path)
    }
    changed()
  })
  process.on('exit', () => {
    if (!mine()) return
    current.progress.message = 'O download parou. Ele continua quando o app abrir de novo.'
    changed()
  })
  process.postMessage(start)
}

/** Continua o que ficou pela metade. */
export async function resumeDownloads() {
  for (const link of links()) if (!link.ready && (await isFolder(link.path))) await run(link)
}

export async function stopDownloads() {
  const running = [...downloads.values()]
  downloads.clear()
  await Promise.all(running.map(({ process }) => stopProcess(process)))
}

let turn: Promise<unknown> = Promise.resolve()
/** Um pedido por vez: dois cliques não baixam o mesmo cofre duas vezes. */
export function downloadVault(id: unknown): Promise<void> {
  const result = turn.then(async () => {
    const server = await login()
    const remote = (await remoteVaults(server)).find((vault) => vault.id === id)
    if (!remote) throw new Error('Esse cofre não está mais no servidor.')
    const home = await vaultsHome()
    if (!home?.available) throw new Error('Escolha primeiro onde fica a pasta dos cofres.')
    const old = links().find((link) => link.id === id)
    if (old && (await isFolder(old.path))) throw new Error('Esse cofre já está neste computador.')
    // A pasta dele foi apagada ou movida por fora do app.
    if (old) await abandon(old)
    const wanted = fileNameProblem(remote.name) ? 'Cofre' : remote.name
    let name = wanted
    for (let n = 2; await isFolder(join(home.path, name)); n++) name = `${wanted} ${n}`
    const path = await createVault(name)
    await dropLink(path)
    const link: Link = { path, id: remote.id, name: remote.name, url: server.url, state: randomUUID(), ready: false }
    save([...links(), link])
    await run(link)
  })
  turn = result.catch(() => {})
  return result
}

/** Esquece a ligação e para o download, se houver um. */
async function abandon(link: Link) {
  const current = downloads.get(link.id)
  downloads.delete(link.id)
  if (current) await stopProcess(current.process)
  await dropLink(link.path)
}

/** Desiste de um download. O que já chegou vai para a Lixeira do Windows. */
export async function cancelDownload(id: unknown) {
  const link = links().find((other) => other.id === id && !other.ready)
  if (!link) return
  await abandon(link)
  if (await isFolder(link.path)) await patiently(() => shell.trashItem(link.path))
}
