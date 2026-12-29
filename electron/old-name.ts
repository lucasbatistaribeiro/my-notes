/** O app já se chamou mynotion. Aqui, o que ficou com o nome antigo passa para o novo. */
import { existsSync, renameSync, rmdirSync } from 'node:fs'
import { cp, rm, stat } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { app } from 'electron'
import { renameWithRetry } from './files'

/** A pasta de configurações, de aparência e da lixeira de cada cofre. */
export const OLD_FOLDER = '.mynotion'
const FOLDER = '.mynotes'
const exists = (path: string) => stat(path).then(() => true, () => false)

/** Configurações, aparência, ordem e lixeira do cofre. Se as duas pastas existirem, vale a nova. */
export async function adoptOldFolder(root: string) {
  const [from, to] = [join(root, OLD_FOLDER), join(root, FOLDER)]
  if (!(await exists(from)) || (await exists(to))) return
  try {
    await renameWithRetry(from, to)
  } catch {
    // Alguma coisa segura a pasta, como o OneDrive. A cópia serve, e a antiga fica onde está.
    await cp(from, to, { recursive: true, preserveTimestamps: true }).catch(async (error) => {
      await rm(to, { recursive: true, force: true })
      throw error
    })
  }
}

/** Os dados do app neste computador: lista de cofres, preferências e índices. */
export function adoptOldData() {
  const data = app.getPath('userData')
  // A cópia de teste se chama my-notes-teste. Uma pasta de dados escolhida ao abrir não tem o nome do app.
  const old = join(dirname(data), basename(data).replace(/^my-notes/, 'mynotion'))
  const used = (path: string) => existsSync(join(path, 'cofres.json'))
  if (old === data || used(data) || !used(old)) return
  try {
    if (existsSync(data)) rmdirSync(data)
    renameSync(old, data)
  } catch {
    // Em uso ou sem permissão: continua na antiga, e a próxima abertura tenta de novo.
    app.setPath('userData', old)
  }
}
