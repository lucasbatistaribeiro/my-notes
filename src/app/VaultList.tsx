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
}

export function VaultList({ vaults, current, onShow, onOpen, onPick, onForget, onNew }: Props) {
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- só ao aparecer
  useEffect(onShow, [])
  return (
    <div className="vaults">
      {vaults.map((vault) => {
        const { path, available, outside } = vault
        return (
          <div key={path} className="vault-item">
            <VaultSquare vault={vault} />
            <button className="vault-open" disabled={!available} aria-current={path === current || undefined} title={path} onClick={() => onOpen(path)}>
              <span className="ellipsis">{vaultName(path)}</span>
              <small className="ellipsis">{available ? (outside ? `Fora da pasta dos cofres: ${path}` : path) : `Pasta não encontrada: ${path}`}</small>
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
        <button onClick={() => onPick()}>Trazer um cofre que já existe</button>
      </div>
    </div>
  )
}
