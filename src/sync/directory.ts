/** A lista de cofres do servidor. Fica num banco próprio, porque um usuário comum não pode listar os bancos do CouchDB. */
import { Couch, SCHEMA, SyncError } from './couch'

export interface Login {
  url: string
  user: string
  password: string
}
export interface RemoteVault {
  /** Também é o nome do banco dele. */
  id: string
  name: string
}

const LIST = '/my_notes'
const isVaultId = (id: unknown): id is string => typeof id === 'string' && /^vault_[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/.test(id)
const open = ({ url, user, password }: Login) => new Couch(url, user, password)

export async function remoteVaults(login: Login): Promise<RemoteVault[]> {
  const { status, body } = await open(login).send<{ rows: { id: string; doc?: { name?: unknown } }[] }>('GET', `${LIST}/_all_docs?include_docs=true`, { accept: [403, 404] })
  // Ainda sem nenhum cofre.
  if (status === 404) return []
  if (status === 403) throw new SyncError('auth', `O usuário ${login.user} não tem acesso aos cofres deste servidor.`)
  return body.rows
    .filter(({ id, doc }) => isVaultId(id) && typeof doc?.name === 'string')
    .map(({ id, doc }) => ({ id, name: String(doc!.name).slice(0, 200) }))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true }))
}

interface Security {
  admins?: { names?: string[]; roles?: string[] }
  members?: { names?: string[]; roles?: string[] }
}

/** Deixa o usuário do app ler e gravar num banco, sem tirar quem já pode. */
async function allow(couch: Couch, db: string, user: string) {
  const { body } = await couch.send<Security>('GET', `${db}/_security`)
  const names = body.members?.names ?? []
  if (names.includes(user)) return
  await couch.send('PUT', `${db}/_security`, { body: { ...body, members: { ...body.members, names: [...names, user] } } })
}

/** Cria o banco de um cofre. Só um administrador pode, e ele não fica guardado. */
export async function createRemoteVault(admin: Login, user: string, name: string): Promise<RemoteVault> {
  const couch = open(admin)
  await couch.send('PUT', LIST, { accept: [412] })
  await allow(couch, LIST, user)
  const id = `vault_${crypto.randomUUID()}`
  await couch.send('PUT', `/${id}`)
  try {
    await allow(couch, `/${id}`, user)
    await couch.send('PUT', `/${id}/vault`, { body: { schemaVersion: SCHEMA, instance: crypto.randomUUID(), name } })
    // Por último: um cofre só aparece na lista depois de pronto.
    await couch.send('PUT', `${LIST}/${id}`, { body: { name, created: Date.now() } })
  } catch (error) {
    await couch.send('DELETE', `/${id}`).catch(() => {})
    throw error
  }
  return { id, name }
}
