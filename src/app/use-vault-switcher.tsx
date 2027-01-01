/** Trocar, criar, trazer, renomear e excluir cofres, com as janelas de cada um. */
import { useCallback, useRef, useState } from 'react'
import { platform, type RecentVault } from '../platform'
import type { MenuState } from '../ui/Menu'
import { Presence } from '../ui/Presence'
import { LookDialog } from './LookDialog'
import { NewVaultDialog } from './NewVaultDialog'
import type { FileActions } from './use-file-actions'
import type { useVaults } from './use-vaults'
import { messageOf } from './use-workspace'
import { DeleteVaultDialog, type Outside, OutsideVaultsDialog, RenameVaultDialog } from './VaultDialogs'
import { VaultList } from './VaultList'

interface Options {
  vault: string | null
  known: ReturnType<typeof useVaults>
  /** Mostra um cofre recém-aberto. */
  enter(root: string): void
  /** Não há mais nenhum cofre aberto. */
  leave(): void
  settle(): Promise<string | null>
  actions: Pick<FileActions, 'act' | 'run'>
  closePicker(): void
  /** Abre a lista de cofres. */
  openList(): void
  setMenu(menu: MenuState): void
  setError(message: string): void
  showError(error: unknown): void
}

export function useVaultSwitcher({ vault, known, enter, leave, settle, actions: { act, run }, closePicker, openList, setMenu, setError, showError }: Options) {
  /** O cofre que está mudando de aparência. */
  const [looking, setLooking] = useState<string | null>(null)
  const lookingAt = known.vaults.find((other) => other.path === looking)
  const [newVault, setNewVault] = useState(false)
  /** Os cofres de fora da pasta dos cofres, com a pergunta aberta. */
  const [outside, setOutside] = useState<Outside | null>(null)
  /** A janela foi fechada com uma cópia em andamento. */
  const gaveUp = useRef(false)
  const [renamingVault, setRenamingVault] = useState<string | null>(null)
  const [deletingVault, setDeletingVault] = useState<string | null>(null)

  /** Pergunta o que fazer com os cofres de fora da pasta dos cofres, se houver algum. */
  const askOutside = useCallback(async () => {
    if (!(await platform.vaultsHome())?.available) return
    const paths = (await platform.listVaults()).filter(({ available, outside }) => available && outside).map(({ path }) => path)
    if (paths.length) setOutside({ paths, open: false, error: '', busy: null })
  }, [])
  /** Quanto já foi copiado do cofre que está sendo trazido. */
  const bringing = useCallback((done: number, total: number) => setOutside((now) => now && { ...now, busy: now.busy && { ...now.busy, percent: total ? (done / total) * 100 : 100 } }), [])

  /** Abre outro cofre. Com o que está aberto gravado antes. */
  const switchTo = async (open: () => Promise<string | null>) => {
    try {
      const unsaved = vault && (await settle())
      if (unsaved) return setError(unsaved)
      const next = await open()
      if (next) enter(next)
      return next
    } catch (e) {
      closePicker()
      setError(messageOf(e))
    }
  }
  const vaultMenu = (event: React.MouseEvent, { path, available, outside }: RecentVault) => {
    event.preventDefault()
    const usable = available && !outside
    const at = known.vaults.findIndex((other) => other.path === path)
    setMenu({
      x: event.clientX,
      y: event.clientY,
      items: [
        ...(available && outside ? [{ label: 'Trazer para a pasta dos cofres…', run: () => bringIn(path) }] : []),
        ...(usable ? [{ label: 'Renomear…', run: () => setRenamingVault(path) }, { label: 'Mudar a aparência…', run: () => setLooking(path) }] : []),
        ...(at > 0 ? [{ label: 'Mover para cima', run: () => known.move(path, -1) }] : []),
        ...(at < known.vaults.length - 1 ? [{ label: 'Mover para baixo', run: () => known.move(path, 1) }] : []),
        // A pasta e as notas continuam onde estão.
        ...(path === vault ? [] : [{ label: 'Tirar da lista', run: () => known.forget(path) }]),
        ...(usable ? [{ label: 'Excluir…', danger: true, run: () => setDeletingVault(path) }] : [])
      ]
    })
  }
  /** Um nome recusado é explicado na própria janela. */
  const createVault = async (name: string) => {
    try {
      const unsaved = vault && (await settle())
      if (unsaved) return unsaved
      enter(await platform.createVault(name))
      setNewVault(false)
      return null
    } catch (e) {
      return messageOf(e)
    }
  }
  const renameVault = (from: string) => async (name: string) => {
    let next = from
    const problem = await act(async () => {
      next = await platform.renameVault(from, name)
    })
    if (problem) return problem
    setRenamingVault(null)
    if (next !== from) {
      known.renamed(from, next)
      setLooking((path) => (path === from ? next : path))
      if (from === vault) enter(next)
    }
    return null
  }
  const deleteVault = (path: string) => async () => {
    const problem = await act(() => platform.deleteVault(path))
    if (problem) return problem
    setDeletingVault(null)
    localStorage.removeItem(`cofre:${path}`)
    localStorage.removeItem(`modos:${path}`)
    if (path !== vault) {
      known.reload()
      return null
    }
    await openAnother(path)
    return null
  }
  /** Abre outro cofre da barra no lugar de path. Sem nenhum, volta para o começo. */
  const openAnother = async (path: string) => {
    for (const other of known.vaults) {
      if (other.path === path || !other.available || other.outside) continue
      try {
        enter(await platform.openVault(other.path))
        return
      } catch {
        // A pasta sumiu agora. Tenta o próximo.
      }
    }
    await platform.closeVault()
    leave()
  }
  const homeChosen = () => {
    setError('')
    known.reload()
    void askOutside().catch(showError)
  }
  const bringIn = (path: string) => setOutside({ paths: [path], open: true, error: '', busy: null })
  /** Um por vez. O que não der certo para a fila, e os já trazidos ficam. */
  const bringVaults = async (paths: string[], move: boolean) => {
    let next: string | null = null
    let problem: string | null = null
    gaveUp.current = false
    for (const path of paths) {
      setOutside((now) => now && { ...now, error: '', busy: { path, percent: 0 } })
      problem = await act(async () => {
        const { path: to, left } = await platform.bringVault(path, move)
        known.renamed(path, to)
        if (!next || path === vault) next = to
        if (left) setError(`O cofre foi trazido, mas a pasta antiga não pôde sair do lugar: ${left}. Ela não é mais usada pelo app.`)
      })
      if (problem) break
      setOutside((now) => now && { ...now, paths: now.paths.filter((other) => other !== path) })
    }
    const missing = outside!.paths.filter((path) => !paths.includes(path))
    setOutside((now) => now && (problem || missing.length ? { ...now, error: problem ?? '', busy: null } : null))
    known.reload()
    // Um erro ao abrir aparece na tela, e o cofre já está no lugar certo.
    if (next && (outside!.open || !vault || paths.includes(vault))) await openPlace(next)
    else if (gaveUp.current && vault && outside!.paths.includes(vault)) await openAnother(vault)
  }
  const openPlace = (path: string) => platform.openVault(path).then(enter, showError)
  const outsideDialog = outside && known.home && (
    <OutsideVaultsDialog
      home={known.home.path}
      outside={outside}
      current={vault}
      onBring={(paths, move) => void bringVaults(paths, move)}
      onCancel={() => void platform.cancelBring()}
      onClose={() => {
        setOutside(null)
        if (outside.busy) {
          gaveUp.current = true
          return void platform.cancelBring()
        }
        // Fora da pasta, nenhum cofre fica aberto.
        if (vault && outside.paths.includes(vault)) void run(() => openAnother(vault))
      }}
    />
  )
  /** Escolhe uma pasta do computador. A que está fora da pasta dos cofres precisa ser trazida antes. */
  const pickVault = async (instead?: string) => {
    try {
      const unsaved = vault && (await settle())
      if (unsaved) return setError(unsaved)
      const found = await platform.pickVault()
      if (!found) return
      if (found.opened) {
        if (instead && found.path !== instead) known.forget(instead)
        return enter(found.path)
      }
      closePicker()
      bringIn(found.path)
    } catch (e) {
      closePicker()
      showError(e)
    }
  }
  const newVaultDialog = newVault && (
    <NewVaultDialog
      onCreate={createVault}
      onPick={() => {
        setNewVault(false)
        void pickVault()
      }}
      onHome={homeChosen}
      onClose={() => setNewVault(false)}
    />
  )
  const vaultList = (
    <VaultList
      vaults={known.vaults}
      current={vault ?? undefined}
      onShow={known.reload}
      onForget={known.forget}
      onNew={() => {
        closePicker()
        setNewVault(true)
      }}
      onOpen={(path) => {
        if (path !== vault && !known.vaults.find((other) => other.path === path)?.outside) return void switchTo(() => platform.openVault(path))
        closePicker()
        if (path !== vault) bringIn(path)
      }}
      onPick={(instead) => void pickVault(instead)}
    />
  )

  /** O clique num cofre da barra. */
  const choose = ({ path, available, outside }: RecentVault) => {
    if (path === vault) setLooking(path)
    else if (available && outside) bringIn(path)
    else if (available) void switchTo(() => platform.openVault(path))
    // Na lista dá para localizar a pasta.
    else openList()
  }

  return {
    askOutside,
    bringing,
    homeChosen,
    choose,
    vaultMenu,
    vaultList,
    create: () => setNewVault(true),
    changeLook: () => setLooking(vault),
    /** As que também aparecem sem nenhum cofre aberto. */
    firstDialogs: (
      <>
        <Presence>{newVaultDialog}</Presence>
        <Presence>{outsideDialog}</Presence>
      </>
    ),
    dialogs: (
      <>
        <Presence>
          {renamingVault && <RenameVaultDialog path={renamingVault} onRename={renameVault(renamingVault)} onClose={() => setRenamingVault(null)} />}
        </Presence>
        <Presence>
          {deletingVault && <DeleteVaultDialog path={deletingVault} current={deletingVault === vault} onDelete={deleteVault(deletingVault)} onClose={() => setDeletingVault(null)} />}
        </Presence>
        <Presence>
          {lookingAt && <LookDialog vault={lookingAt} onChange={(look) => known.setLook(lookingAt.path, look)} onRename={renameVault(lookingAt.path)} onClose={() => setLooking(null)} />}
        </Presence>
      </>
    )
  }
}
