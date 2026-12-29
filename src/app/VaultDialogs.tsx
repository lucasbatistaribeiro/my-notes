/** Mudar o nome de um cofre e excluí-lo. As duas ações valem para a pasta dele. */
import { useState } from 'react'
import { Dialog } from '../ui/Dialog'
import { Hint, Problem } from '../ui/messages'
import { vaultName } from '../vault/names'

interface Props {
  path: string
  /** Está aberto agora. */
  current: boolean
  onClose(): void
}

/** Uma tentativa por vez, com o motivo se não der certo. */
function useAttempt() {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const attempt = async (task: () => Promise<string | null>) => {
    if (busy) return
    setBusy(true)
    setError('')
    const problem = await task()
    if (!problem) return
    setError(problem)
    setBusy(false)
  }
  return { error, busy, attempt }
}

export function RenameVaultDialog({ path, onRename, onClose }: Omit<Props, 'current'> & { onRename(name: string): Promise<string | null> }) {
  const [name, setName] = useState(vaultName(path))
  const { error, busy, attempt } = useAttempt()
  return (
    <Dialog title="Renomear cofre" onClose={onClose}>
      <form
        className="new-vault"
        onSubmit={(event) => {
          event.preventDefault()
          if (name.trim()) void attempt(() => onRename(name.trim()))
        }}
      >
        <input aria-label="Nome do cofre" value={name} onFocus={(event) => event.target.select()} onChange={(event) => setName(event.target.value)} />
        <Hint>A pasta do cofre também muda de nome.</Hint>
        {error && <Problem>{error}</Problem>}
        <div className="confirm">
          <button type="button" onClick={onClose}>
            Cancelar
          </button>
          <button className="primary" disabled={!name.trim() || busy}>
            Renomear
          </button>
        </div>
      </form>
    </Dialog>
  )
}

export function DeleteVaultDialog({ path, current, onDelete, onClose }: Props & { onDelete(): Promise<string | null> }) {
  const { error, busy, attempt } = useAttempt()
  return (
    <Dialog title="Excluir cofre" onClose={onClose}>
      <div className="new-vault">
        <p>Mandar o cofre {vaultName(path)} para a Lixeira do Windows?</p>
        <Hint>Vai a pasta inteira, com tudo o que está nela: {path}</Hint>
        <Hint>
          {current && 'O cofre está aberto e será fechado. '}Se a pasta for sincronizada, como no OneDrive, ela também some dos outros computadores.{!current && ' Para só tirá-lo da barra, use "Tirar da lista".'}
        </Hint>
        {error && <Problem>{error}</Problem>}
        <div className="confirm">
          <button data-focus onClick={onClose}>
            Cancelar
          </button>
          <button className="danger" disabled={busy} onClick={() => void attempt(onDelete)}>
            Excluir cofre
          </button>
        </div>
      </div>
    </Dialog>
  )
}
