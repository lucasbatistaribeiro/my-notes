/** Procura no computador as pastas dos cofres, pelo arquivo que o app deixa em cada uma. */
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'

/** Fica na pasta dos cofres. É assim que ela é reconhecida depois de reinstalar o app. */
export const HOME_FILE = 'my-notes.json'

/** Grandes, e nunca um lugar de notas. */
const SKIP = /^([.$].*|AppData|node_modules|Windows|Program Files.*|ProgramData|Recovery|System Volume Information)$/i

export interface Place {
  path: string
  /** Quantas pastas para dentro. */
  depth: number
}

/** Para no tempo dado, com o que já achou: um disco de rede desligado pode demorar muito a responder. */
export async function findHomes(places: Place[], limit = 4000): Promise<string[]> {
  const found = new Map<string, string>()
  const seen = new Set<string>()
  let over = false
  const search = async () => {
    for (const place of places) {
      // Primeiro as pastas de fora, as mais prováveis.
      let level = [place.path]
      for (let depth = 0; depth <= place.depth && level.length; depth++) {
        const next: string[] = []
        for (const folder of level) {
          if (over) return
          const key = folder.toLowerCase()
          if (seen.has(`${key} ${depth}`)) continue
          seen.add(`${key} ${depth}`)
          const entries = await readdir(folder, { withFileTypes: true }).catch(() => [])
          if (entries.some((entry) => entry.isFile() && entry.name.toLowerCase() === HOME_FILE)) {
            found.set(key, folder)
            continue
          }
          // Um cofre não tem a pasta dos cofres dentro.
          if (entries.some((entry) => entry.name === '.mynotes')) continue
          for (const entry of entries) if (entry.isDirectory() && !SKIP.test(entry.name)) next.push(join(folder, entry.name))
        }
        level = next
      }
    }
  }
  let timer: NodeJS.Timeout | undefined
  await Promise.race([search(), new Promise((done) => (timer = setTimeout(done, limit)))])
  over = true
  clearTimeout(timer)
  return [...found.values()]
}
