import { contextBridge, ipcRenderer } from 'electron'
import type { Platform, Theme, UpdateState, VaultEvent } from '../src/platform/types'
import type { Organize } from '../src/vault/order'
import type { VaultLook } from '../src/vault/vault-look'
import type { VaultSettings } from '../src/vault/vault-settings'

/** O contrato confere a ponte: um método renomeado ou esquecido deixa de compilar. */
const bridge = {
  pickVault: () => ipcRenderer.invoke('vault:pick'),
  vaultsHome: () => ipcRenderer.invoke('vault:home'),
  pickVaultsHome: (create: boolean) => ipcRenderer.invoke('vault:pick-home', create),
  findVaultsHomes: () => ipcRenderer.invoke('vault:find-homes'),
  useVaultsHome: (path: string) => ipcRenderer.invoke('vault:use-home', path),
  saveVaultOrder: (paths: string[], changed: boolean) => ipcRenderer.invoke('vault:order', paths, changed),
  bringVault: (path: string, move: boolean) => ipcRenderer.invoke('vault:bring', path, move),
  cancelBring: () => ipcRenderer.invoke('vault:cancel-bring'),
  closeVault: () => ipcRenderer.invoke('vault:close'),
  createVault: (name: string) => ipcRenderer.invoke('vault:create', name),
  openInitialVault: () => ipcRenderer.invoke('vault:initial'),
  listVaults: () => ipcRenderer.invoke('vault:list'),
  openVault: (path: string) => ipcRenderer.invoke('vault:open', path),
  forgetVault: (path: string) => ipcRenderer.invoke('vault:forget', path),
  renameVault: (path: string, name: string) => ipcRenderer.invoke('vault:rename', path, name),
  deleteVault: (path: string) => ipcRenderer.invoke('vault:delete', path),
  setVaultLook: (path: string, look: VaultLook) => ipcRenderer.invoke('vault:look', path, look),
  readFile: (path: string) => ipcRenderer.invoke('file:read', path),
  fileHash: (path: string) => ipcRenderer.invoke('file:hash', path),
  readPart: (path: string, begin: number, end: number) => ipcRenderer.invoke('file:read-part', path, begin, end),
  writeFile: (path: string, text: string, expectedHash: string) =>
    ipcRenderer.invoke('file:write', path, text, expectedHash),
  createFile: (path: string) => ipcRenderer.invoke('file:create', path),
  looseAttachments: () => ipcRenderer.invoke('attachments:loose'),
  organizeAttachments: () => ipcRenderer.invoke('attachments:organize'),
  attach: (name: string, data: ArrayBuffer) => ipcRenderer.invoke('file:attach', name, data),
  createFolder: (parent: string) => ipcRenderer.invoke('folder:create', parent),
  duplicate: (path: string) => ipcRenderer.invoke('file:duplicate', path),
  move: (from: string, to: string, before?: string | null) => ipcRenderer.invoke('item:move', from, to, before),
  organize: (folder: string, by: Organize | string[]) => ipcRenderer.invoke('folder:organize', folder, by),
  trash: (path: string) => ipcRenderer.invoke('item:trash', path),
  listTrash: () => ipcRenderer.invoke('trash:list'),
  restore: (id: string) => ipcRenderer.invoke('trash:restore', id),
  purge: (ids: string[]) => ipcRenderer.invoke('trash:purge', ids),
  showInFolder: (path: string) => ipcRenderer.invoke('item:show', path),
  search: (query: string) => ipcRenderer.invoke('index:search', query),
  backlinks: (path: string) => ipcRenderer.invoke('index:backlinks', path),
  tags: () => ipcRenderer.invoke('index:tags'),
  pages: (paths?: string[]) => ipcRenderer.invoke('index:pages', paths),
  vaultSettings: () => ipcRenderer.invoke('settings:read'),
  saveVaultSettings: (changes: Partial<VaultSettings>) => ipcRenderer.invoke('settings:save', changes),
  showVault: () => ipcRenderer.invoke('vault:show'),
  zoomApp: (direction: 1 | -1 | 0) => ipcRenderer.invoke('app:zoom', direction),
  theme: () => ipcRenderer.invoke('theme:read'),
  setTheme: (theme: Theme) => ipcRenderer.invoke('theme:save', theme),
  canSync: process.argv.includes('--sincronizacao'),
  version: () => ipcRenderer.invoke('app:version'),
  updateState: () => ipcRenderer.invoke('update:state'),
  onUpdate: (listener: (state: UpdateState) => void) => {
    const handler = (_: unknown, state: UpdateState) => listener(state)
    ipcRenderer.on('update:event', handler)
    return () => ipcRenderer.off('update:event', handler)
  },
  checkUpdates: () => ipcRenderer.invoke('update:check'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  autoUpdate: () => ipcRenderer.invoke('update:auto'),
  setAutoUpdate: (on: boolean) => ipcRenderer.invoke('update:set-auto', on),
  syncServer: () => ipcRenderer.invoke('server:read'),
  connectServer: (url: string, user: string, password: string) => ipcRenderer.invoke('server:connect', url, user, password),
  testServer: () => ipcRenderer.invoke('server:test'),
  forgetServer: () => ipcRenderer.invoke('server:forget'),
  cloudState: () => ipcRenderer.invoke('cloud:state'),
  cloudVaults: () => ipcRenderer.invoke('cloud:vaults'),
  uploadVault: (admin?: { user: string; password: string }) => ipcRenderer.invoke('cloud:upload', admin),
  unlinkVault: () => ipcRenderer.invoke('cloud:unlink'),
  restoreMissing: () => ipcRenderer.invoke('cloud:missing', 0),
  eraseMissing: (count: number) => ipcRenderer.invoke('cloud:missing', count),
  downloadVault: (id: string) => ipcRenderer.invoke('cloud:download', id),
  cancelDownload: (id: string) => ipcRenderer.invoke('cloud:cancel', id),
  licenses: () => ipcRenderer.invoke('app:licenses'),
  onVaultEvent: (listener: (event: VaultEvent) => void) => {
    const handler = (_: unknown, event: VaultEvent) => listener(event)
    ipcRenderer.on('vault:event', handler)
    return () => ipcRenderer.off('vault:event', handler)
  }
} satisfies Omit<Platform, 'assetUrl'>

contextBridge.exposeInMainWorld('mynotes', bridge)
