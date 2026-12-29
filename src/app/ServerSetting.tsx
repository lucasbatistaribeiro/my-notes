import { type FormEvent, useEffect, useState } from 'react'
import { platform, type SyncServer } from '../platform'
import { Problem } from '../ui/messages'
import { Setting } from '../ui/Setting'
import { messageOf } from './use-workspace'

const EMPTY = { url: '', user: '', password: '' }

/** Conecta o app a um servidor de quem usa. A senha digitada vai para o Windows guardar e não volta para cá. */
export function ServerSetting() {
  // undefined: ainda lendo.
  const [server, setServer] = useState<SyncServer | null | undefined>()
  const [editing, setEditing] = useState(false)
  const [fields, setFields] = useState(EMPTY)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [answered, setAnswered] = useState(false)

  const run = (task: () => Promise<void>) => {
    setBusy(true)
    setError('')
    setAnswered(false)
    void task()
      .catch((error) => setError(messageOf(error)))
      .finally(() => setBusy(false))
  }
  useEffect(() => {
    platform.syncServer().then(setServer, (error) => setError(messageOf(error)))
  }, [])

  const edit = () => {
    setFields({ url: server?.url ?? '', user: server?.user ?? '', password: '' })
    setError('')
    setEditing(true)
  }
  const connect = (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    run(async () => {
      setServer(await platform.connectServer(fields.url, fields.user, fields.password))
      setFields(EMPTY)
      setEditing(false)
      setAnswered(true)
    })
  }
  const field = (key: keyof typeof EMPTY, label: string, hint: string, more: { type?: string; placeholder?: string } = {}) => (
    <Setting label={label} hint={hint}>
      {(id) => (
        <input
          id={id}
          type="text"
          autoComplete="off"
          spellCheck={false}
          required
          disabled={busy}
          value={fields[key]}
          onChange={(event) => setFields({ ...fields, [key]: event.target.value })}
          {...more}
        />
      )}
    </Setting>
  )

  if (server === undefined) return error ? <Problem>{error}</Problem> : null
  if (!server || editing) {
    return (
      <form className="server-form" onSubmit={connect}>
        {field('url', 'Endereço', 'O da sua VPS, com HTTPS.', { placeholder: 'sync.seudominio.com' })}
        {field('user', 'Usuário', 'O que o servidor criou para o app.')}
        {field('password', 'Senha', 'Fica criptografada pelo Windows, só neste computador.', { type: 'password' })}
        <div className="setting">
          <div role="status">{error ? <Problem>{error}</Problem> : busy && <small>Conectando…</small>}</div>
          {editing && (
            <button type="button" disabled={busy} onClick={() => (setEditing(false), setError(''))}>
              Cancelar
            </button>
          )}
          <button disabled={busy}>Conectar</button>
        </div>
      </form>
    )
  }
  return (
    <div className="server-form">
      <div className="setting">
        <div>
          <span className="path">{server.url}</span>
          <small>Usuário {server.user}</small>
        </div>
        <button disabled={busy} onClick={edit}>
          Mudar
        </button>
        <button disabled={busy} onClick={() => run(async () => (await platform.forgetServer(), setServer(null)))}>
          Desconectar
        </button>
      </div>
      <div className="setting">
        <div>
          Conexão
          <small role="status">
            {busy ? 'Testando…' : answered ? 'O servidor respondeu e aceitou a senha.' : server.locked ? 'A senha guardada não abre neste computador. Clique em Mudar e digite de novo.' : 'Confere se o servidor responde e aceita a senha.'}
          </small>
          {error && <Problem>{error}</Problem>}
        </div>
        <button disabled={busy || server.locked} onClick={() => run(async () => (await platform.testServer(), setAnswered(true)))}>
          Testar conexão
        </button>
      </div>
      {server.admin && (
        <div className="setting">
          <div>
            Este usuário é administrador do servidor
            <small>Funciona, mas é mais seguro usar aqui um usuário comum, que só acessa os cofres.</small>
          </div>
        </div>
      )}
    </div>
  )
}
