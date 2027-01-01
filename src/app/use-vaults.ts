/** Os cofres deste computador, numa ordem que não muda ao trocar de cofre. */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { platform, type RecentVault, type VaultsHome } from '../platform'
import { readSetting, saveSetting } from '../ui/settings'
import { lookOf, type VaultLook } from '../vault/vault-look'

const ORDER = 'ordem-cofres'
// O Windows não diferencia maiúsculas nos caminhos.
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

let kept = false
/** Fica neste computador e também na pasta dos cofres, para voltar depois de reinstalar o app. */
function keepOrder(list: RecentVault[], before: unknown[]) {
  const paths = list.map(({ path }) => path)
  const changed = JSON.stringify(paths) !== JSON.stringify(before)
  if (changed) saveSetting(ORDER, paths)
  // Sem mudança, uma vez basta: dois computadores com a mesma pasta não podem disputar o arquivo.
  if (changed || !kept) platform.saveVaultOrder(paths, changed).catch(() => {})
  kept = true
}

/** Os novos vão para o fim. */
function arrange(vaults: RecentVault[]): RecentVault[] {
  const saved = readSetting(ORDER)
  const order: unknown[] = Array.isArray(saved) ? saved : []
  const at = ({ path }: RecentVault) => {
    const place = order.findIndex((other) => typeof other === 'string' && same(other, path))
    return place < 0 ? order.length : place
  }
  const list = [...vaults].sort((a, b) => at(a) - at(b))
  keepOrder(list, order)
  return list
}

export function useVaults(current: string | null, onError: (error: unknown) => void) {
  const [vaults, setVaults] = useState<RecentVault[]>([])
  /** undefined: ainda não se sabe. null: falta escolher. */
  const [home, setHome] = useState<VaultsHome | null>()
  const show = useCallback((list: RecentVault[]) => setVaults(arrange(list)), [])
  const reload = useCallback(() => {
    void platform.listVaults().then(show, () => {})
    void platform.vaultsHome().then(setHome, () => setHome(null))
  }, [show])
  useEffect(reload, [reload, current])
  useEffect(() => {
    // Uma pasta pode ter sumido, ou um cofre ter mudado em outro computador.
    window.addEventListener('focus', reload)
    const stop = platform.onVaultEvent((event) => (event.type === 'look' || event.type === 'downloaded') && reload())
    return () => {
      window.removeEventListener('focus', reload)
      stop()
    }
  }, [reload])
  return useMemo(
    () => ({
      vaults,
      home,
      reload,
      forget: (path: string) => void platform.forgetVault(path).then(show, onError),
      /** O cofre renomeado fica no mesmo lugar da barra, com as mesmas abas. */
      renamed: (from: string, to: string) => {
        const order = readSetting(ORDER)
        if (Array.isArray(order)) {
          const next = order.filter((path) => typeof path === 'string').map((path) => (same(path, from) ? to : path))
          saveSetting(ORDER, next)
          platform.saveVaultOrder(next, true).catch(() => {})
        }
        for (const kind of ['cofre', 'modos']) {
          const saved = readSetting(`${kind}:${from}`)
          localStorage.removeItem(`${kind}:${from}`)
          if (saved) saveSetting(`${kind}:${to}`, saved)
        }
        // Na hora, para a janela aberta sobre ele não perder o cofre de vista. Sem aparência lida ainda, a cor sairia do nome novo e piscaria.
        setVaults((list) => list.map((vault) => (vault.path === from ? { ...vault, path: to, look: lookOf(vault) } : vault)))
        reload()
      },
      /** Vale na hora, antes de ser gravado no cofre. */
      setLook: (path: string, look: VaultLook) => {
        setVaults((list) => list.map((vault) => (vault.path === path ? { ...vault, look } : vault)))
        platform.setVaultLook(path, look).catch((error) => {
          reload()
          onError(error)
        })
      },
      move: (path: string, by: 1 | -1) =>
        setVaults((list) => {
          const from = list.findIndex((vault) => vault.path === path)
          const next = [...list]
          next.splice(from + by, 0, ...next.splice(from, 1))
          keepOrder(next, [])
          return next
        })
    }),
    [vaults, home, reload, show, onError]
  )
}
