/** Processo separado: sincroniza o cofre aberto sem travar a interface. */
import { Couch } from '../src/sync/couch'
import { SyncEngine, type SyncStatus } from './sync/engine'

export type SyncRequest =
  | { type: 'start'; root: string; state: string; url: string; user: string; password: string }
  | { type: 'changed' }
  /** O que fazer com os arquivos que sumiram da pasta. */
  | { type: 'restore' }
  | { type: 'delete'; count: number }

export type SyncMessage = SyncStatus

let engine: SyncEngine | null = null
const send = (message: SyncMessage) => process.parentPort.postMessage(message)

process.parentPort.on('message', ({ data }: { data: SyncRequest }) => {
  if (data.type === 'changed') engine?.poke()
  else if (data.type === 'restore') engine?.restoreMissing().catch((error) => send({ state: 'error', message: String(error) }))
  else if (data.type === 'delete') engine?.approveDelete(data.count)
  else {
    try {
      engine = new SyncEngine(data.root, data.state, new Couch(data.url, data.user, data.password), send)
      void engine.start()
    } catch (error) {
      send({ state: 'error', message: error instanceof Error ? error.message : String(error) })
    }
  }
})
