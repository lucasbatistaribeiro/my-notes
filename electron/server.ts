/** O servidor de sincronização de quem usa o app. O app não traz nenhum, e a senha nunca volta para a tela. */
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app, safeStorage } from 'electron'
import type { SyncServer } from '../src/platform/types'
import type { Login } from '../src/sync/directory'
import { serverAddress, testConnection } from '../src/sync/connection'

interface Saved {
  url: string
  user: string
  /** Só abre com a mesma conta do Windows, neste computador. */
  password: string
  admin: boolean
}

const file = () => join(app.getPath('userData'), 'servidor.json')

function read(): Saved | null {
  try {
    const saved = JSON.parse(readFileSync(file(), 'utf8')) as Saved
    return [saved?.url, saved?.user, saved?.password].every((value) => typeof value === 'string' && value) ? saved : null
  } catch {
    return null
  }
}

/** Versão, número de uso único e assinatura: o mínimo que uma senha criptografada ocupa. */
const SHORTEST = 3 + 12 + 16

async function passwordOf(saved: Saved): Promise<string | null> {
  const data = Buffer.from(saved.password, 'base64')
  // Com menos que isso, o Electron derruba o app em vez de dar erro.
  if (data.length <= SHORTEST) return null
  try {
    return (await safeStorage.decryptStringAsync(data)).result
  } catch {
    return null
  }
}

export async function syncServer(): Promise<SyncServer | null> {
  const saved = read()
  return saved && { url: saved.url, user: saved.user, admin: saved.admin === true, locked: (await passwordOf(saved)) === null }
}

/** Só guarda depois que o servidor aceitou. */
export async function connectServer(address: unknown, user: unknown, password: unknown): Promise<SyncServer> {
  if (typeof address !== 'string' || typeof user !== 'string' || typeof password !== 'string') throw new Error('Dados do servidor inválidos')
  const url = serverAddress(address)
  const name = user.trim()
  if (!name) throw new Error('Digite o usuário.')
  if (!password) throw new Error('Digite a senha.')
  if (!(await safeStorage.isAsyncEncryptionAvailable())) throw new Error('O Windows não deixou proteger a senha, então nada foi guardado.')
  const { admin } = await testConnection(url, name, password)
  const saved: Saved = { url, user: name, password: (await safeStorage.encryptStringAsync(password)).toString('base64'), admin }
  mkdirSync(app.getPath('userData'), { recursive: true })
  writeFileSync(`${file()}.tmp`, JSON.stringify(saved, null, 2))
  renameSync(`${file()}.tmp`, file())
  return { url, user: name, admin, locked: false }
}

/** Só para o processo principal. null: sem servidor, ou a senha não abre aqui. */
export async function serverLogin(): Promise<Login | null> {
  const saved = read()
  const password = saved && (await passwordOf(saved))
  return saved && password !== null ? { url: saved.url, user: saved.user, password: password! } : null
}

export async function testServer(): Promise<void> {
  if (!read()) throw new Error('Nenhum servidor conectado.')
  const login = await serverLogin()
  if (!login) throw new Error('A senha guardada não abre neste computador. Conecte de novo.')
  await testConnection(login.url, login.user, login.password)
}

export const forgetServer = () => rmSync(file(), { force: true })
