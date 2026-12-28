import type { RecentVault } from '../platform'
import { lookCss, lookOf } from '../vault/vault-look'

/** O degradê, a cor ou a imagem de um cofre. */
export const VaultSquare = ({ vault }: { vault: Pick<RecentVault, 'path' | 'look'> }) => <span className="vault-square" aria-hidden style={{ background: lookCss(lookOf(vault)) }} />
