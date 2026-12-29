import { useEffect } from 'react'
import type { RecentVault } from '../platform'
import { vaultName } from '../vault/names'
import { VaultSquare } from './VaultSquare'

interface Props {
  vaults: RecentVault[]
  current?: string
  /** A lista pode ter mudado fora do app. */
  onShow(): void
  onOpen(path: string): void
  /** Escolhe uma pasta. Com um caminho, ela entra no lugar do cofre que sumiu. */
  onPick(instead?: string): void
  onForget(path: string): void
  onNew(): void
  /** Escolhe a pasta dos cofres. Sem isto, não há o botão. */
  onHome?(): void
}

export function VaultList({ vaults, current, onShow, onOpen, onPick, onForget, onNew, onHome }: Props) {
  // Só ao aparecer.
  useEffect(onShow, [])
  return (
    <div className="vaults">
      {vaults.map((vault) => {
        const { path, available } = vault
        return (
          <div key={path} className="vault-item">
            <VaultSquare vault={vault} />
            <button className="vault-open" disabled={!available} aria-current={path === current || undefined} title={path} onClick={() => onOpen(path)}>
              <span className="ellipsis">{vaultName(path)}</span>
              <small className="ellipsis">{available ? path : `Pasta não encontrada: ${path}`}</small>
            </button>
            {!available && <button onClick={() => onPick(path)}>Localizar</button>}
            {path !== current && (
              <button title="A pasta e as notas não são apagadas" onClick={() => onForget(path)}>
                Tirar da lista
              </button>
            )}
          </div>
        )
      })}
      <div className="vaults-actions">
        <button className="primary" onClick={onNew}>
          Criar cofre
        </button>
        <button onClick={() => onPick()}>Abrir um cofre</button>
        {onHome && <button onClick={onHome}>Escolher a pasta dos cofres</button>}
      </div>
    </div>
  )
}
