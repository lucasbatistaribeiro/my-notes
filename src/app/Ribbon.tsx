import { useEffect, useRef } from 'react'
import type { RecentVault } from '../platform'
import { IconButton } from '../ui/IconButton'
import { LeftPanelIcon, PlusIcon, SettingsIcon } from '../ui/icons'
import { vaultName } from '../vault/names'
import { VaultSquare } from './VaultSquare'

interface Props {
  /** O painel esquerdo está aberto. */
  open: boolean
  vaults: RecentVault[]
  current: string
  onToggle(): void
  /** Um clique num cofre, também no que já está aberto. */
  onVault(vault: RecentVault): void
  onVaultMenu(event: React.MouseEvent, vault: RecentVault): void
  onNewVault(): void
  onSettings(): void
}

/** A barra na ponta esquerda da janela: os cofres e, embaixo, as configurações. */
export const Ribbon = ({ open, vaults, current, onToggle, onVault, onVaultMenu, onNewVault, onSettings }: Props) => {
  const list = useRef<HTMLElement>(null)
  // Com muitos cofres, a lista rola até o que está aberto.
  useEffect(() => {
    list.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' })
  }, [current, vaults.length])
  return (
    <div className="ribbon">
      <IconButton className="ribbon-toggle" label="Painel esquerdo" aria-pressed={open} onClick={onToggle}>
        <LeftPanelIcon />
      </IconButton>
      <nav ref={list} className="ribbon-vaults" aria-label="Cofres">
        {vaults.map((vault) => {
          const name = vaultName(vault.path)
          const here = vault.path === current
          return (
            <button
              key={vault.path}
              className="ribbon-vault"
              aria-label={`Cofre ${name}`}
              aria-current={here || undefined}
              data-missing={!vault.available || vault.outside || undefined}
              title={here ? `${name}\nClique para mudar a aparência` : !vault.available ? `${name}\nPasta não encontrada` : vault.outside ? `${name}\nFora da pasta dos cofres. Clique para trazer` : name}
              onClick={() => onVault(vault)}
              onContextMenu={(event) => onVaultMenu(event, vault)}
            >
              <VaultSquare vault={vault} />
            </button>
          )
        })}
      </nav>
      <IconButton className="ribbon-square" label="Novo cofre" onClick={onNewVault}>
        <PlusIcon />
      </IconButton>
      <IconButton className="ribbon-settings" label="Configurações" shortcut="Ctrl+," onClick={onSettings}>
        <SettingsIcon />
      </IconButton>
    </div>
  )
}
