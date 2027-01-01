/** A sincronização do cofre aberto, que roda em outro processo. */
import { join } from 'node:path'
import { app, utilityProcess } from 'electron'
import { resumeDownloads, stopDownloads, stopProcess, syncOf } from './cloud'
import { currentVault, openedVault, previousSync } from './session'
import { testSync } from './startup'
import type { SyncMessage, SyncRequest } from './sync'
import { vaultId } from './vaults'
import { emit } from './window'

let connecting: Promise<void> = Promise.resolve()
/** Liga, pausa ou desliga a sincronização do cofre aberto, conforme o que está guardado. */
export function connectSync(): Promise<void> {
  connecting = connecting.then(async () => {
    const open = openedVault()
    if (!open) return
    const old = open.sync
    open.sync = null
    // Dois processos não podem usar o mesmo estado.
    if (old) await stopProcess(old)
    await previousSync()
    const start: SyncRequest | { paused: string } | null = testSync
      ? { type: 'start', root: open.root, state: join(app.getPath('userData'), 'sincronizacao', `${vaultId(open.root)}.db`), ...JSON.parse(testSync) }
      : await syncOf(open.root)
    if (openedVault() !== open) return
    if (!start) emit({ type: 'sync', state: 'off' })
    else if ('paused' in start) emit({ type: 'sync', state: 'paused', message: start.paused })
    else open.sync = startSync(start)
  }).catch((error) => emit({ type: 'sync', state: 'error', message: String(error) }))
  return connecting
}

function startSync(start: SyncRequest) {
  const sync = utilityProcess.fork(join(__dirname, 'sync.js'))
  sync.on('message', (message: SyncMessage) => {
    if (openedVault()?.sync !== sync) return
    if (message.state === 'synced') {
      const { copies, problems } = message.report
      emit({ type: 'sync', state: 'synced', copies, problems })
    } else emit({ type: 'sync', ...message })
  })
  sync.on('exit', (code) => {
    if (openedVault()?.sync === sync) emit({ type: 'sync', state: 'error', message: `A sincronização parou (código ${code})` })
  })
  sync.postMessage(start)
  return sync
}

/** O servidor mudou: tudo que depende dele começa de novo. */
export async function serverChanged() {
  await stopDownloads()
  await connectSync()
  await resumeDownloads()
  emit({ type: 'cloud' })
}

/** Desliga antes de o cofre perder a ligação com o servidor. */
export async function stopSync() {
  const open = currentVault()
  const { sync } = open
  open.sync = null
  if (sync) await stopProcess(sync)
}
