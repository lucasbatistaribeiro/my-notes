/** Sincroniza as configurações, a ordem da árvore e a aparência do cofre, que ficam em .mynotes. */
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import type { Couch } from '../../src/sync/couch'
import { readIfExists, replaceFile, requireFolder, sha } from '../files'
import type { SyncState } from './state'

type Json = Record<string, unknown>

/** whole: os campos só fazem sentido juntos. */
const FILES = [
  { id: 'config_settings', file: 'settings.json', whole: false },
  { id: 'config_ordem', file: 'ordem.json', whole: false },
  { id: 'config_aparencia', file: 'aparencia.json', whole: true }
]

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)

/** O que mudou só aqui vale. Se mudou nos dois lados, vale o que já está no servidor, para todos terminarem iguais. */
export function mergeConfig(local: Json | null, base: Json | null, remote: Json | null, whole = false): Json | null {
  if (!local || !remote) return local ?? remote
  if (whole) return isDeepStrictEqual(remote, base) ? local : remote
  const [mine, before, theirs] = [local, base ?? {}, remote].map((value) => new Map(Object.entries(value)))
  const merged = new Map<string, unknown>()
  for (const key of new Set([...mine.keys(), ...theirs.keys()])) {
    const from = isDeepStrictEqual(theirs.get(key), before.get(key)) ? mine : theirs
    if (from.has(key)) merged.set(key, from.get(key))
  }
  return Object.fromEntries(merged)
}

export async function syncConfig(root: string, couch: Couch, state: SyncState) {
  await requireFolder(root)
  let waiting = FILES
  for (let attempt = 0; waiting.length && attempt < 5; attempt++) {
    const remote = await couch.configs(waiting.map(({ id }) => id))
    const again: typeof FILES = []
    for (const entry of waiting) {
      const { id, whole } = entry
      const file = join(root, '.mynotes', entry.file)
      const data = await readIfExists(file)
      let local: unknown = null
      try {
        if (data) local = JSON.parse(data.toString('utf8').replace(/^\uFEFF/, ''))
      } catch {
        continue // Com um erro no arquivo, não dá para saber o que mudou.
      }
      if (local !== null && !isObject(local)) continue
      const found = remote.get(id)
      const theirs = isObject(found?.value) ? found.value : null
      const base = JSON.parse(state.get(`config:${id}`) ?? 'null') as Json | null
      const next = mergeConfig(local, base, theirs, whole)
      if (!next) continue
      if (!isDeepStrictEqual(next, local) && !(await replaceFile(file, Buffer.from(`${JSON.stringify(next, null, 2)}\n`), data && sha(data)))) again.push(entry)
      else if (!isDeepStrictEqual(next, theirs) && !(await couch.saveConfig(id, next, found?.rev))) again.push(entry)
      else state.set(`config:${id}`, JSON.stringify(next))
    }
    waiting = again
  }
}
