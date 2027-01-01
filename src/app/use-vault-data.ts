/** O que o app sabe do cofre aberto: a lista de arquivos, as configurações, o índice e a sincronização. */
import { useCallback, useMemo, useState } from 'react'
import { type FileEntry, platform, type VaultEvent } from '../platform'
import { changedFiles, changedFolders } from '../vault/file-list'
import type { TreeOrder } from '../vault/order'
import { DEFAULTS, type VaultSettings } from '../vault/vault-settings'
import { type SyncInfo, syncProgress } from './CloudSettings'

const SYNC_TEXT = { syncing: 'Sincronizando…', synced: 'Sincronizado', offline: 'Sem internet', error: 'Erro ao sincronizar', paused: 'Sincronização pausada' }

export function useVaultData(onError: (error: unknown) => void) {
  const [files, setFiles] = useState<FileEntry[]>([])
  const [folders, setFolders] = useState<string[]>([])
  const [order, setOrder] = useState<TreeOrder>(new Map())
  const [settings, setSettings] = useState<VaultSettings>(DEFAULTS)
  const [index, setIndex] = useState<{ busy: boolean; text: string; detail?: string }>({ busy: true, text: '' })
  /** Muda a cada vez que o índice lê algo de novo, para as tags e os links inversos acompanharem as edições. */
  const [indexed, setIndexed] = useState(0)
  const [sync, setSync] = useState<SyncInfo | null>(null)

  const actions = useMemo(
    () => ({
      setSettings,
      /** Guarda o que um aviso do processo principal conta. */
      receive(event: VaultEvent) {
        if (event.type === 'files' || event.type === 'files-changed' || event.type === 'indexed' || event.type === 'ready') setIndexed((count) => count + 1)
        if (event.type === 'files') {
          setFiles(event.files)
          setFolders(event.folders)
          if (event.order) setOrder(new Map(event.order))
        } else if (event.type === 'files-changed') {
          setFiles((files) => changedFiles(files, event))
          setFolders((folders) => changedFolders(folders, event))
          if (event.order) setOrder(new Map(event.order))
        } else if (event.type === 'order') setOrder(new Map(event.order))
        // As pastas escolhidas nas configurações acompanham a mudança.
        else if (event.type === 'moved') platform.vaultSettings().then(setSettings, () => {})
        else if (event.type === 'settings') setSettings(event.settings)
        else if (event.type === 'progress') setIndex({ busy: true, text: `Indexando ${event.done} de ${event.total}` })
        else if (event.type === 'ready') setIndex({ busy: false, text: '', detail: `${event.total} arquivos, ${event.indexed} lidos em ${event.ms} ms` })
        else if (event.type === 'sync') {
          if (event.state === 'off') setSync(null)
          else if (event.progress) setSync(syncProgress(event.progress))
          else {
            const { problems, gone, message } = event
            setSync({ text: gone ? 'À espera da sua escolha' : SYNC_TEXT[event.state] + (problems?.length ? `, ${problems.length} de fora` : ''), detail: message, problems, gone, refused: event.kind === 'auth' })
          }
        }
      },
      /** Começa de novo, em outro cofre. A lista de arquivos fica até chegar a dele. */
      reset() {
        setIndex({ busy: true, text: '' })
        setSync(null)
        setSettings(DEFAULTS)
        platform.vaultSettings().then(setSettings, onError)
      }
    }),
    [onError]
  )
  /** Vale na hora, antes de ser gravado no cofre. */
  const changeSettings = useCallback(
    (changes: Partial<VaultSettings>, failed = onError) => {
      setSettings((settings) => ({ ...settings, ...changes }))
      platform.saveVaultSettings(changes).catch(failed)
    },
    [onError]
  )
  return { files, folders, order, settings, index, indexed, sync, changeSettings, ...actions }
}
