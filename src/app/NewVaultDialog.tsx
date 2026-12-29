import { useEffect, useState } from 'react'
import { platform, type VaultsHome } from '../platform'
import { Dialog } from '../ui/Dialog'
import { Hint, Problem } from '../ui/messages'
import { messageOf } from './use-workspace'

interface Props {
  /** Já há cofres na barra. */
  others: boolean
  /** Devolve o que deu errado, ou null se o cofre abriu. */
  onCreate(name: string): Promise<string | null>
  /** Abre uma pasta que já existe, em vez de criar um cofre. */
  onPick(): void
  onClose(): void
}

/** Cria um cofre. Na primeira vez, pergunta antes onde fica a pasta mynotion, que guarda todos. */
export function NewVaultDialog({ others, onCreate, onPick, onClose }: Props) {
  const [home, setHome] = useState<VaultsHome | null>()
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => void platform.vaultsHome().then(setHome, (e) => setError(messageOf(e))), [])

  const chooseHome = async () => {
    setError('')
    try {
      const next = await platform.pickVaultsHome()
      if (next) setHome(next)
    } catch (e) {
      setError(messageOf(e))
    }
  }
  const create = async () => {
    setBusy(true)
    setError('')
    const problem = await onCreate(name.trim())
    if (!problem) return
    setError(problem)
    setBusy(false)
    // A pasta mynotion pode ter sumido nesse meio-tempo.
    platform.vaultsHome().then(setHome, () => {})
  }

  const openInstead = (
    <button type="button" className="new-vault-open" onClick={onPick}>
      Abrir uma pasta que já existe…
    </button>
  )
  return (
    <Dialog title="Novo cofre" onClose={onClose}>
      <div className="new-vault">
        {home === undefined ? null : home?.available ? (
          <form
            onSubmit={(event) => {
              event.preventDefault()
              if (name.trim() && !busy) void create()
            }}
          >
            <input autoFocus placeholder="Nome do cofre" aria-label="Nome do cofre" value={name} onChange={(event) => setName(event.target.value)} />
            <div className="new-vault-row">
              <Hint>Fica em {home.path}</Hint>
              <button type="button" onClick={chooseHome}>
                Mudar…
              </button>
            </div>
            {error && <Problem>{error}</Problem>}
            <div className="new-vault-row">
              {openInstead}
              <button className="primary" disabled={!name.trim() || busy}>
                Criar cofre
              </button>
            </div>
          </form>
        ) : (
          <>
            <p>{home ? `A pasta ${home.path} não foi encontrada. Onde ela deve ficar agora?` : 'Onde você quer criar a pasta mynotion?'}</p>
            <Hint>Os cofres que você criar ficam dentro dela.{others && ' Os que já estão na barra continuam onde estão.'}</Hint>
            {error && <Problem>{error}</Problem>}
            <div className="new-vault-row">
              {openInstead}
              <button className="primary" onClick={chooseHome}>
                Escolher o lugar…
              </button>
            </div>
          </>
        )}
      </div>
    </Dialog>
  )
}
