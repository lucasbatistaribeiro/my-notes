import { useEffect, useState } from 'react'
import { platform, type VaultsHome } from '../platform'
import { Dialog } from '../ui/Dialog'
import { Hint, Problem } from '../ui/messages'
import { messageOf } from './use-workspace'

/** Pergunta qual é a pasta dos cofres. Sem ela, nenhum cofre abre. */
export function HomeChoice({ home, onHome }: { home: VaultsHome | null; onHome(home: VaultsHome): void }) {
  const [error, setError] = useState('')
  const choose = (create: boolean) => {
    setError('')
    platform.pickVaultsHome(create).then(
      (next) => next && onHome(next),
      (e) => setError(messageOf(e))
    )
  }
  return (
    <div className="new-vault">
      <p>{home ? `A pasta ${home.path} não foi encontrada. Qual usar agora?` : 'Qual é a pasta dos seus cofres?'}</p>
      <Hint>Todos os cofres ficam nela: cada pasta dentro dela é um cofre, e os novos são criados lá. Os que estão em outros lugares podem ser trazidos depois.</Hint>
      {error && <Problem>{error}</Problem>}
      <div className="new-vault-choices">
        <button className="primary" onClick={() => choose(false)}>
          Usar uma pasta que já tenho…
        </button>
        <button onClick={() => choose(true)}>Criar a pasta My Notes…</button>
      </div>
    </div>
  )
}

interface Props {
  /** Devolve o que deu errado, ou null se o cofre abriu. */
  onCreate(name: string): Promise<string | null>
  /** Abre ou traz uma pasta que já existe, em vez de criar um cofre. */
  onPick(): void
  /** A pasta dos cofres mudou, e a barra pode ter outros. */
  onHome(home: VaultsHome): void
  onClose(): void
}

/** Cria um cofre. Na primeira vez, pergunta antes qual é a pasta dos cofres. */
export function NewVaultDialog({ onCreate, onPick, onHome, onClose }: Props) {
  const [home, setHome] = useState<VaultsHome | null>()
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => void platform.vaultsHome().then(setHome, (e) => setError(messageOf(e))), [])

  const chosen = (next: VaultsHome) => {
    setError('')
    setHome(next)
    onHome(next)
  }
  const change = () =>
    void platform.pickVaultsHome(false).then(
      (next) => next && chosen(next),
      (e) => setError(messageOf(e))
    )
  const create = async () => {
    setBusy(true)
    setError('')
    const problem = await onCreate(name.trim())
    if (!problem) return
    setError(problem)
    setBusy(false)
    // A pasta dos cofres pode ter sumido nesse meio-tempo.
    platform.vaultsHome().then(setHome, () => {})
  }

  return (
    <Dialog title="Novo cofre" onClose={onClose}>
      {home === undefined ? null : home?.available ? (
        <form
          className="new-vault"
          onSubmit={(event) => {
            event.preventDefault()
            if (name.trim() && !busy) void create()
          }}
        >
          <input autoFocus placeholder="Nome do cofre" aria-label="Nome do cofre" value={name} onChange={(event) => setName(event.target.value)} />
          <div className="new-vault-row">
            <Hint>Fica em {home.path}</Hint>
            <button type="button" onClick={change}>
              Mudar…
            </button>
          </div>
          {error && <Problem>{error}</Problem>}
          <div className="new-vault-row">
            <button type="button" className="new-vault-open" onClick={onPick}>
              Trazer um cofre que já existe…
            </button>
            <button className="primary" disabled={!name.trim() || busy}>
              Criar cofre
            </button>
          </div>
        </form>
      ) : (
        <HomeChoice home={home} onHome={chosen} />
      )}
    </Dialog>
  )
}
