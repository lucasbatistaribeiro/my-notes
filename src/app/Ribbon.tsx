import { useEffect, useRef } from 'react'
import type { RecentVault } from '../platform'
import { IconButton } from '../ui/IconButton'
import { CommandIcon, LeftPanelIcon, NewBaseIcon, NewCanvasIcon, NewTimelineIcon, PlusIcon, QuickIcon } from '../ui/icons'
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
  onOpen(): void
  onCanvas(): void
  onTimeline(): void
  onBase(): void
  onCommands(): void
}

/** A barra na ponta esquerda da janela: os cofres e, embaixo, as ações. */
export const Ribbon = ({ open, vaults, current, onToggle, onVault, onVaultMenu, onNewVault, onOpen, onCanvas, onTimeline, onBase, onCommands }: Props) => {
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
              data-missing={!vault.available || undefined}
              title={here ? `${name}\nClique para mudar a aparência` : vault.available ? name : `${name}\nPasta não encontrada`}
              onClick={() => onVault(vault)}
              onContextMenu={(event) => onVaultMenu(event, vault)}
            >
              <VaultSquare vault={vault} />
            </button>
          )
        })}
      </nav>
      <IconButton className="ribbon-square" label="Abrir outro cofre" onClick={onNewVault}>
        <PlusIcon />
      </IconButton>
      <div className="ribbon-actions" role="toolbar" aria-label="Ações" aria-orientation="vertical">
        <IconButton label="Abrir nota" shortcut="Ctrl+O" onClick={onOpen}>
          <QuickIcon />
        </IconButton>
        <IconButton label="Novo canvas" name="Criar canvas" onClick={onCanvas}>
          <NewCanvasIcon />
        </IconButton>
        <IconButton label="Nova timeline" name="Criar timeline" onClick={onTimeline}>
          <NewTimelineIcon />
        </IconButton>
        <IconButton label="Nova base" name="Criar base" onClick={onBase}>
          <NewBaseIcon />
        </IconButton>
        <IconButton label="Paleta de comandos" shortcut="Ctrl+P" onClick={onCommands}>
          <CommandIcon />
        </IconButton>
      </div>
    </div>
  )
}
