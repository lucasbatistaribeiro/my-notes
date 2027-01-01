import type { Organize } from '../vault/order'
import type { Property } from '../vault/properties'
import type { VaultLook } from '../vault/vault-look'
import type { Theme, VaultSettings } from '../vault/vault-settings'

/** Interface única entre o front-end e o aparelho. */
export interface FileEntry {
  path: string
  size: number
  mtime: number
}

/** O que as bases mostram de cada arquivo. */
export interface PageInfo extends FileEntry {
  /** Quando foi criado. */
  ctime: number
  /** Sem #, em minúsculas. */
  tags: string[]
  /** Os destinos dos [[links]]. */
  links: string[]
  /** null se o YAML tem um erro. */
  props: Property[] | null
}

export interface FileContent {
  text: string
  hash: string
}

/** Um trecho de um arquivo que não é texto. */
export interface FilePart {
  data: Uint8Array<ArrayBuffer>
  /** O tamanho do arquivo inteiro. */
  size: number
}

export type WriteResult = { ok: true; hash: string } | { ok: false; reason: 'changed' }

export interface SearchHit {
  path: string
  /** Trecho com os termos entre \u0001 e \u0002. */
  snippet: string
}

export interface TagCount {
  tag: string
  count: number
}

export interface RecentVault {
  path: string
  /** Falso se a pasta sumiu. */
  available: boolean
  /** Fica fora da pasta dos cofres. Só abre depois de ser trazido para ela. */
  outside: boolean
  /** null se nada foi escolhido. */
  look: VaultLook | null
}

/** A pasta dos cofres: cada pasta dentro dela é um cofre. */
export interface VaultsHome {
  path: string
  /** Falso se a pasta sumiu. */
  available: boolean
}

/** Uma pasta dos cofres que já existia neste computador. */
export interface FoundHome {
  path: string
  /** Quantos cofres há nela. */
  vaults: number
}

export interface SearchResult {
  hits: SearchHit[]
  ms: number
}

export type VaultEvent =
  /** A lista inteira de arquivos: a primeira de um cofre aberto. */
  | { type: 'files'; files: FileEntry[]; folders: string[]; order?: [string, string[]][] }
  /** Só o que mudou na lista desde o aviso anterior: os arquivos novos ou com outro tamanho ou data, e o que saiu. */
  | { type: 'files-changed'; files: FileEntry[]; gone: string[]; folders: string[]; goneFolders: string[]; order?: [string, string[]][] }
  /** A ordem da árvore mudou, aqui ou em outro computador. */
  | { type: 'order'; order: [string, string[]][] }
  /** Enviado antes de qualquer aviso de mudança, para a nota aberta acompanhar o arquivo. */
  | { type: 'moved'; from: string; to: string }
  /** O próprio app atualizou os links deste arquivo, depois de mover outro. from e to são os hashes de antes e de depois. */
  | { type: 'relinked'; path: string; from: string; to: string }
  | { type: 'progress'; done: number; total: number }
  | { type: 'ready'; indexed: number; removed: number; total: number; ms: number }
  | { type: 'changed'; paths: string[] }
  /** O índice já leu estes arquivos de novo: tags, links e propriedades deles estão em dia. */
  | { type: 'indexed'; paths: string[] }
  /** As configurações do cofre mudaram, aqui ou em outro computador. */
  | { type: 'settings'; settings: VaultSettings }
  /** O quadrado do cofre aberto mudou, aqui ou em outro computador. */
  | { type: 'look' }
  /** off: o cofre é só deste computador. */
  | { type: 'sync'; state: 'syncing' | 'synced' | 'offline' | 'error' | 'paused' | 'off'; message?: string; copies?: string[]; problems?: { path: string; reason: string }[]; kind?: string; gone?: number; progress?: { kind: 'send' | 'receive'; done: number; total: number } }
  /** Mudou algo em cloudState(). */
  | { type: 'cloud' }
  /** Um cofre terminou de ser baixado. */
  | { type: 'downloaded'; path: string }
  /** Um cofre está sendo copiado para a pasta dos cofres. Em bytes. */
  | { type: 'bringing'; done: number; total: number }
  /** Os anexos que já existiam estão indo para as subpastas. */
  | { type: 'organizing'; done: number; total: number }
  | { type: 'error'; message: string }

/** O que aconteceu ao organizar os anexos que já existiam. */
export interface OrganizeResult {
  moved: number
  /** Os que não puderam ser movidos. */
  stayed: string[]
  /** Arquivos cujos links não puderam ser atualizados. */
  failed: string[]
}

export interface MoveResult {
  path: string
  /** Arquivos que tinham links para o que foi movido. */
  updated: number
  /** Arquivos cujos links não puderam ser atualizados. */
  failed: string[]
}

export interface TrashItem {
  id: string
  /** Caminho de origem. */
  path: string
  folder: boolean
  deletedAt: number
}

export type { Theme }

/** Um cofre que está no servidor. */
export interface CloudVault {
  id: string
  name: string
  /** Já está neste computador, ou chegando. */
  here: boolean
}

export interface CloudDownload {
  id: string
  name: string
  path: string
  /** Em arquivos. Com total 0, ainda não se sabe. */
  done: number
  total: number
  message: string
}

export interface CloudState {
  /** Há um servidor conectado e com a senha certa para este computador. */
  server: boolean
  admin: boolean
  /** Há uma pasta dos cofres, onde os baixados ficam. */
  home: boolean
  /** O cofre aberto. shared: outro programa, como o OneDrive, também sincroniza a pasta dele. */
  vault: { name: string; cloud: boolean; paused: string | null; shared: boolean } | null
  downloads: CloudDownload[]
}

/** O servidor de quem usa o app. A senha fica só no processo principal. */
export interface SyncServer {
  url: string
  user: string
  /** O usuário também administra o servidor. */
  admin: boolean
  /** A senha guardada não abre neste computador. */
  locked: boolean
}

export type UpdateState =
  /** off: o app não está instalado. current: já é a versão mais nova. */
  | { step: 'off' | 'idle' | 'checking' | 'current' }
  | { step: 'downloading'; version: string; percent: number }
  | { step: 'ready'; version: string }
  | { step: 'error'; message: string }

export interface Platform {
  /** Escolhe uma pasta e abre o cofre dela. Com opened falso, ela está fora da pasta dos cofres e precisa ser trazida antes. */
  pickVault(): Promise<{ path: string; opened: boolean } | null>
  /** Copia ou move para a pasta dos cofres um cofre de fora, da lista ou recém-escolhido. left: a pasta antiga que não pôde sair do lugar. */
  bringVault(path: string, move: boolean): Promise<{ path: string; left: string | null }>
  cancelBring(): Promise<void>
  /** Fecha o cofre aberto, sem abrir outro. */
  closeVault(): Promise<void>
  /** null se ainda não foi definida. */
  vaultsHome(): Promise<VaultsHome | null>
  /** Escolhe a pasta dos cofres, ou o lugar onde criar uma, chamada My Notes. null se a pessoa desistir. */
  pickVaultsHome(create: boolean): Promise<VaultsHome | null>
  /** Procura no computador pastas dos cofres de uma instalação anterior. Leva alguns segundos. */
  findVaultsHomes(): Promise<FoundHome[]>
  /** Usa uma das encontradas. */
  useVaultsHome(path: string): Promise<VaultsHome>
  /** Guarda a ordem da barra na pasta dos cofres. Sem changed, só se ela ainda não tiver uma. */
  saveVaultOrder(paths: string[], changed: boolean): Promise<void>
  /** Cria um cofre vazio na pasta dos cofres e o abre. */
  createVault(name: string): Promise<string>
  /** Abre o último cofre, se ele ainda estiver acessível. */
  openInitialVault(): Promise<string | null>
  /** Os cofres já abertos neste aparelho, do mais recente para o mais antigo, e depois os da pasta dos cofres. */
  listVaults(): Promise<RecentVault[]>
  /** Só abre um cofre da lista, e da pasta dos cofres. */
  openVault(path: string): Promise<string>
  /** Tira da lista. Não apaga nada. */
  forgetVault(path: string): Promise<RecentVault[]>
  /** Muda o nome da pasta de um cofre da lista. Se ele estiver aberto, reabre. Devolve o caminho novo. */
  renameVault(path: string, name: string): Promise<string>
  /** Fecha o cofre, se estiver aberto, e manda a pasta para a Lixeira do Windows. */
  deleteVault(path: string): Promise<void>
  /** Muda o quadrado de um cofre da lista. Fica guardado no próprio cofre. */
  setVaultLook(path: string, look: VaultLook): Promise<RecentVault[]>
  readFile(path: string): Promise<FileContent>
  /** Só o hash, para saber se o arquivo mudou sem trazer o texto de novo. */
  fileHash(path: string): Promise<string>
  /** Lê um PDF por partes, para um arquivo grande não ir inteiro para a memória. O fim não entra e pode passar do tamanho. */
  readPart(path: string, begin: number, end: number): Promise<FilePart>
  /** Só grava se o arquivo ainda tiver o hash esperado. */
  writeFile(path: string, text: string, expectedHash: string): Promise<WriteResult>
  /** Cria uma nota, um canvas, uma timeline ou uma base. Se o nome estiver em uso, ganha um número. Devolve o caminho criado. */
  createFile(path: string): Promise<string>
  /** Guarda um arquivo na pasta de anexos. Devolve o caminho criado. */
  attach(name: string, data: ArrayBuffer): Promise<string>
  /** Quantos anexos ainda estão fora da subpasta do tipo deles. */
  looseAttachments(): Promise<number>
  /** Leva esses anexos para as subpastas e corrige os links. */
  organizeAttachments(): Promise<OrganizeResult>
  createFolder(parent: string): Promise<string>
  duplicate(path: string): Promise<string>
  /** Renomeia ou move um arquivo ou uma pasta e atualiza os links. before é o nome que fica logo depois dele na árvore, ou null para o fim. */
  move(from: string, to: string, before?: string | null): Promise<MoveResult>
  /** Muda a ordem do que está direto numa pasta, por um critério ou pela lista de nomes. */
  organize(folder: string, by: Organize | string[]): Promise<void>
  /** Devolve o identificador do item na lixeira. */
  trash(path: string): Promise<string>
  listTrash(): Promise<TrashItem[]>
  restore(id: string): Promise<string>
  /** Apaga de vez. */
  purge(ids: string[]): Promise<void>
  showInFolder(path: string): Promise<void>
  /** Palavras e #tags. */
  search(query: string): Promise<SearchResult>
  backlinks(path: string): Promise<string[]>
  tags(): Promise<TagCount[]>
  /** Os arquivos com as propriedades deles, já com as últimas mudanças. Sem caminhos, todos. */
  pages(paths?: string[]): Promise<PageInfo[]>
  vaultSettings(): Promise<VaultSettings>
  /** Muda só os campos dados. Devolve todos. */
  saveVaultSettings(changes: Partial<VaultSettings>): Promise<VaultSettings>
  /** Abre a pasta do cofre no Explorador de Arquivos. */
  showVault(): Promise<void>
  /** O tamanho de tudo na janela: 1 aumenta, -1 diminui, 0 volta ao normal. */
  zoomApp(direction: 1 | -1 | 0): Promise<void>
  theme(): Promise<Theme>
  /** Vale na hora e fica guardado no cofre aberto. */
  setTheme(theme: Theme): Promise<Theme>
  /** false: a sincronização com um servidor não aparece. */
  canSync: boolean
  version(): Promise<string>
  updateState(): Promise<UpdateState>
  onUpdate(listener: (state: UpdateState) => void): () => void
  checkUpdates(): Promise<void>
  /** Fecha o app, instala e abre de novo. Grave tudo antes. */
  installUpdate(): Promise<void>
  autoUpdate(): Promise<boolean>
  setAutoUpdate(on: boolean): Promise<boolean>
  /** null: nenhum servidor conectado, como o app vem. */
  syncServer(): Promise<SyncServer | null>
  /** Testa e, se o servidor aceitar, guarda. */
  connectServer(url: string, user: string, password: string): Promise<SyncServer>
  /** Testa com a senha guardada. Falha se o servidor não aceitar. */
  testServer(): Promise<void>
  /** Apaga deste computador o endereço, o usuário e a senha. */
  forgetServer(): Promise<void>
  cloudState(): Promise<CloudState>
  /** Pergunta ao servidor. */
  cloudVaults(): Promise<CloudVault[]>
  /** Coloca o cofre aberto no servidor. admin só é preciso se o usuário conectado não for administrador, e não fica guardado. */
  uploadVault(admin?: { user: string; password: string }): Promise<void>
  /** Para de sincronizar o cofre aberto. Os arquivos continuam aqui e no servidor. */
  unlinkVault(): Promise<void>
  /** Traz do servidor os arquivos que sumiram da pasta. */
  restoreMissing(): Promise<void>
  /** Apaga no servidor os que sumiram daqui, até a quantidade dada. */
  eraseMissing(count: number): Promise<void>
  /** Baixa para a pasta dos cofres. Continua em segundo plano. */
  downloadVault(id: string): Promise<void>
  cancelDownload(id: string): Promise<void>
  /** As licenças dos componentes usados no app. */
  licenses(): Promise<string>
  onVaultEvent(listener: (event: VaultEvent) => void): () => void
  /** A versão faz a imagem ser lida de novo quando ela muda. */
  assetUrl(path: string, version?: string): string
}
