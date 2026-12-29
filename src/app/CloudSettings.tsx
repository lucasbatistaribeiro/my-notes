import { type FormEvent, type ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import { type CloudDownload, type CloudState, type CloudVault, platform } from '../platform'
import { Problem } from '../ui/messages'
import { ProgressBar } from '../ui/ProgressBar'
import { Setting } from '../ui/Setting'
import { plural } from '../vault/names'
import { messageOf } from './use-workspace'

/** Como está a sincronização do cofre aberto. */
export interface SyncInfo {
  text: string
  detail?: string
  percent?: number
}

const percentOf = ({ done, total }: { done: number; total: number }) => (total ? Math.min(100, Math.floor((done / total) * 100)) : 0)

export function syncProgress({ kind, done, total }: { kind: 'send' | 'receive'; done: number; total: number }): SyncInfo {
  return { text: `${kind === 'send' ? 'Enviando' : 'Recebendo'} ${done} de ${total}`, percent: percentOf({ done, total }) }
}

function useCloud() {
  const [state, setState] = useState<CloudState | null>(null)
  const [error, setError] = useState('')
  const asked = useRef(0)
  useEffect(() => {
    const read = () => {
      const turn = ++asked.current
      platform.cloudState().then(
        (next) => turn === asked.current && setState(next),
        (error) => setError(messageOf(error))
      )
    }
    read()
    return platform.onVaultEvent((event) => event.type === 'cloud' && read())
  }, [])
  return { state, error, setError }
}

const Row = ({ title, children, buttons }: { title: ReactNode; children: ReactNode; buttons?: ReactNode }) => (
  <div className="setting">
    <div>
      {title}
      {children}
    </div>
    {buttons}
  </div>
)

const SHARED = 'A pasta deste cofre já é sincronizada por outro programa, como o OneDrive. Com os dois ligados, podem aparecer cópias de conflito. Prefira tirar o cofre de lá antes.'

/** Coloca o cofre aberto na nuvem, ou deixa de sincronizar. */
export function OpenVaultCloud({ sync }: { sync: SyncInfo | null }) {
  const { state, error, setError } = useCloud()
  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState(false)
  const [admin, setAdmin] = useState({ user: '', password: '' })
  if (!state?.vault) return error ? <Problem>{error}</Problem> : null
  const { vault } = state

  const run = (task: () => Promise<void>) => {
    setBusy(true)
    setError('')
    void task()
      .catch((error) => setError(messageOf(error)))
      .finally(() => setBusy(false))
  }
  const upload = (event?: FormEvent) => {
    event?.preventDefault()
    if (busy) return
    run(async () => {
      await platform.uploadVault(state.admin ? undefined : admin)
      setAsking(false)
      setAdmin({ user: '', password: '' })
    })
  }

  if (vault.cloud) {
    return (
      <Row
        title={vault.name}
        buttons={
          <button disabled={busy} onClick={() => run(() => platform.unlinkVault())}>
            Deixar de sincronizar
          </button>
        }
      >
        <small role="status">{vault.paused ? `Pausado. ${vault.paused}` : (sync?.text ?? 'Sincronizando…')}</small>
        {!vault.paused && sync?.percent !== undefined && <ProgressBar label={sync.text} percent={sync.percent} />}
        {!vault.paused && sync?.detail && <small>{sync.detail}</small>}
        <small>Se deixar de sincronizar, os arquivos continuam aqui e no servidor.</small>
        {vault.shared && <small>{SHARED}</small>}
        {error && <Problem>{error}</Problem>}
      </Row>
    )
  }
  return (
    <form className="server-form" onSubmit={upload}>
      <Row
        title={vault.name}
        buttons={
          !asking && (
            <button type="button" disabled={busy || !state.server} onClick={() => (state.admin ? upload() : setAsking(true))}>
              Colocar na nuvem
            </button>
          )
        }
      >
        <small>{state.server ? 'Está só neste computador.' : 'Está só neste computador. Conecte um servidor para colocar na nuvem.'}</small>
        {state.server && vault.shared && <small>{SHARED}</small>}
        {!asking && busy && <small role="status">Criando o cofre no servidor…</small>}
        {!asking && error && <Problem>{error}</Problem>}
      </Row>
      {asking && (
        <>
          <Setting label="Usuário administrador" hint="Só ele pode criar um cofre no servidor.">
            {(id) => <input id={id} type="text" autoComplete="off" spellCheck={false} required autoFocus disabled={busy} value={admin.user} onChange={(event) => setAdmin({ ...admin, user: event.target.value })} />}
          </Setting>
          <Setting label="Senha de administrador" hint="Usada só agora. O app não guarda.">
            {(id) => <input id={id} type="password" autoComplete="off" required disabled={busy} value={admin.password} onChange={(event) => setAdmin({ ...admin, password: event.target.value })} />}
          </Setting>
          <Row
            title={error ? <Problem>{error}</Problem> : <small role="status">{busy ? 'Criando o cofre no servidor…' : ''}</small>}
            buttons={
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setAsking(false)
                    setError('')
                    setAdmin({ user: '', password: '' })
                  }}
                >
                  Cancelar
                </button>
                <button disabled={busy}>Enviar cofre</button>
              </>
            }
          >
            {null}
          </Row>
        </>
      )}
    </form>
  )
}

/** Os cofres que estão no servidor, para baixar neste computador. */
export function RemoteVaults() {
  const { state, error, setError } = useCloud()
  const [vaults, setVaults] = useState<CloudVault[] | null>(null)
  const [failed, setFailed] = useState('')
  const [busy, setBusy] = useState('')
  const connected = state?.server
  // A lista muda quando um cofre é enviado, baixado ou deixado de lado.
  const mark = `${connected} ${state?.vault?.cloud} ${state?.downloads.map(({ id }) => id).join()}`
  const load = useCallback(() => {
    setFailed('')
    platform.cloudVaults().then(setVaults, (error) => setFailed(messageOf(error)))
  }, [])
  useEffect(() => {
    if (connected) load()
    else setVaults(null)
  }, [connected, mark, load])
  if (!state) return error ? <Problem>{error}</Problem> : null

  const run = (id: string, task: () => Promise<void>) => {
    setBusy(id)
    setError('')
    void task()
      .catch((error) => setError(messageOf(error)))
      .finally(() => setBusy(''))
  }
  const download = (id: string) =>
    run(id, async () => {
      if (!state.home && !(await platform.pickVaultsHome(true))) return
      await platform.downloadVault(id)
    })
  const arriving = (item: CloudDownload) => (
    <Row
      key={item.id}
      title={item.name}
      buttons={
        <button disabled={busy === item.id} onClick={() => run(item.id, () => platform.cancelDownload(item.id))}>
          Cancelar
        </button>
      }
    >
      <small role="status">{item.message || (item.total ? `Baixando ${item.done} de ${plural(item.total, 'arquivo', 'arquivos')}` : 'Começando a baixar…')}</small>
      <ProgressBar label={`Baixando ${item.name}`} percent={percentOf(item)} />
    </Row>
  )
  const others = (vaults ?? []).filter(({ id }) => !state.downloads.some((item) => item.id === id))
  return (
    <div className="server-form">
      {state.downloads.map(arriving)}
      {connected &&
        others.map(({ id, name, here }) => (
          <Row
            key={id}
            title={name}
            buttons={
              !here && (
                <button disabled={!!busy} onClick={() => download(id)}>
                  Baixar
                </button>
              )
            }
          >
            <small>{here ? 'Já está neste computador.' : 'Só no servidor.'}</small>
          </Row>
        ))}
      {error && (
        <Row title={<Problem>{error}</Problem>}>{null}</Row>
      )}
      {failed ? (
        <Row title={<Problem>{failed}</Problem>} buttons={<button onClick={load}>Tentar de novo</button>}>
          {null}
        </Row>
      ) : (
        !state.downloads.length &&
        !others.length && <Row title={<small>{!connected ? 'Conecte um servidor para ver os cofres dele.' : vaults ? 'Nenhum cofre no servidor ainda.' : 'Procurando…'}</small>}>{null}</Row>
      )}
    </div>
  )
}
