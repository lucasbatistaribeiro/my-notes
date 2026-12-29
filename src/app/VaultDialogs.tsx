/** Mudar o nome de um cofre e excluí-lo. As duas ações valem para a pasta dele. */
import { useState } from 'react'
import { Dialog } from '../ui/Dialog'
import { Hint, Problem } from '../ui/messages'
import { ProgressBar } from '../ui/ProgressBar'
import { cloudFolder, vaultName } from '../vault/names'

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

/** Os cofres de fora da pasta dos cofres, à espera de uma escolha. */
export interface Outside {
  paths: string[]
  /** A pessoa pediu para abrir: o cofre abre quando chegar. */
  open: boolean
  error: string
  /** O que está sendo trazido agora. */
  busy: { path: string; percent: number } | null
}

/** Traz para a pasta dos cofres os que ficam em outros lugares. */
export function OutsideVaultsDialog({
  home,
  outside: { paths, error, busy },
  current,
  onBring,
  onCancel,
  onClose
}: {
  home: string
  outside: Outside
  current: string | null
  onBring(paths: string[], move: boolean): void
  onCancel(): void
  onClose(): void
}) {
  const one = paths.length === 1
  const leavesCloud = paths.some((path) => cloudFolder(path) && cloudFolder(path) !== cloudFolder(home))
  return (
    <Dialog title={one ? 'Trazer o cofre' : 'Trazer os cofres'} onClose={onClose}>
      <div className="new-vault">
        <p>
          {one ? 'Este cofre fica' : `Estes ${paths.length} cofres ficam`} fora da pasta {home}. Para {one ? 'abrir, traga-o' : 'abrir, traga-os'} para ela.
        </p>
        <ul className="other-vaults">
          {paths.map((path) => (
            <li key={path} title={path}>
              <div>
                {vaultName(path)}
                <small className="ellipsis">{path}</small>
                {busy?.path === path && <ProgressBar label={`Trazendo ${vaultName(path)}`} percent={busy.percent} />}
              </div>
              {!one && !busy && (
                <>
                  <button aria-label={`Copiar ${vaultName(path)}`} onClick={() => onBring([path], false)}>
                    Copiar
                  </button>
                  <button aria-label={`Mover ${vaultName(path)}`} onClick={() => onBring([path], true)}>
                    Mover
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
        <Hint>
          <b>Copiar</b> deixa a pasta antiga onde está. O app passa a usar a cópia, e a antiga não muda mais.
        </Hint>
        <Hint>
          <b>Mover</b> tira a pasta do lugar antigo.{leavesCloud && ' No OneDrive ou em outro serviço parecido, ela também some dos outros computadores.'}
        </Hint>
        {current && paths.includes(current) && !busy && <Hint>{vaultName(current)} está aberto e será fechado se você deixar para depois.</Hint>}
        {error && <Problem>{error}</Problem>}
        <div className="confirm">
          {busy ? (
            <button onClick={onCancel}>Cancelar</button>
          ) : (
            <>
              <button onClick={onClose}>Agora não</button>
              <button onClick={() => onBring(paths, true)}>{one ? 'Mover' : 'Mover todos'}</button>
              <button className="primary" data-focus onClick={() => onBring(paths, false)}>
                {one ? 'Copiar' : 'Copiar todos'}
              </button>
            </>
          )}
        </div>
      </div>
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
