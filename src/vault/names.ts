/** Regras de nomes. Valem as do Windows em todos os aparelhos, para o cofre funcionar em qualquer um. */
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i

/** O que o sistema de arquivos não aceita, ou null se o nome serve. */
export function fileNameProblem(name: string): string | null {
  if (!name.trim()) return 'O nome não pode ficar vazio.'
  if (name.startsWith('.')) return 'O nome não pode começar com ponto.'
  if (/[\\/:*?"<>|\0-\x1f]/.test(name)) return 'O nome não pode ter \\ / : * ? " < > |'
  if (/[. ]$/.test(name)) return 'O nome não pode terminar com ponto ou espaço.'
  if (RESERVED.test(name)) return 'O Windows reserva esse nome. Escolha outro.'
  if (name.length > 200) return 'O nome é longo demais.'
  return null
}

/** Para nomes escolhidos no app: também recusa o que quebraria um [[link]]. */
export const nameProblem = (name: string) =>
  fileNameProblem(name) ?? (/[#^[\]]/.test(name) ? 'O nome não pode ter # ^ [ ], porque os links deixariam de funcionar.' : null)

export const invalidPath = (path: unknown) =>
  typeof path !== 'string' || path.split('/').some((part) => fileNameProblem(part) !== null)

/** Para comparar sem acentos nem maiúsculas. */
export const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

export const folderOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf('/')))
export const baseOf = (path: string) => path.slice(path.lastIndexOf('/') + 1)
/** A pasta do OneDrive ou de outro serviço parecido em que path está, em minúsculas. '' se não está em nenhuma. */
export const cloudFolder = (path: string) => /^.*?[\\/](?:OneDrive|Dropbox|Google Drive|iCloudDrive)[^\\/]*/i.exec(path)?.[0].toLowerCase() ?? ''
/** Um cofre está direto numa pasta do computador. O Windows não diferencia maiúsculas nos caminhos. */
export const vaultIn = (home: string, vault: string) => vault.toLowerCase().replace(/[\\/][^\\/]+[\\/]*$/, '') === home.toLowerCase().replace(/[\\/]+$/, '')
export const joinPath = (folder: string, name: string) => (folder ? `${folder}/${name}` : name)
/** Os arquivos que o app cria e edita. */
const OPENS = /\.(md|canvas|timeline|base)$/i
export const opensInApp = (path = '') => OPENS.test(path)
/** Só eles escondem a extensão. */
export const titleOf = (path: string) => baseOf(path).replace(OPENS, '')
export const isBase = (path = '') => /\.base$/i.test(path)
/** Um quadro de páginas: um canvas ou uma timeline, com o mesmo formato por dentro. */
export const isBoard = (path = '') => /\.(canvas|timeline)$/i.test(path)
/** 'CANVAS', 'TIMELINE' ou 'BASE'. Uma página não precisa dizer o que é. */
export const kindOf = (path: string) => (opensInApp(path) && !isNote(path) ? path.slice(path.lastIndexOf('.') + 1).toUpperCase() : null)
export const isNote = (path = '') => /\.md$/i.test(path)
export const isImage = (path = '') => /\.(png|jpe?g|gif|webp|svg)$/i.test(path)
export const isPdf = (path = '') => /\.pdf$/i.test(path)
/** As subpastas dos anexos, por tipo de arquivo. */
const ATTACHMENT_FOLDERS: [folder: string, type: RegExp][] = [
  ['imgs', /\.(png|jpe?g|jfif|gif|webp|svg|avif|bmp|ico|tiff?|heic|heif)$/i],
  ['PDF', /\.pdf$/i],
  ['EPUB', /\.epub$/i],
  ['word', /\.(docx?|docm|dotx?|dotm|odt|rtf)$/i],
  ['videos', /\.(mp4|m4v|mov|mkv|webm|avi|wmv|mpe?g)$/i],
  ['powerpoint', /\.(pptx?|pptm|ppsx?|ppsm|potx?|potm|odp)$/i],
  ['audio', /\.(mp3|wav|m4a|ogg|oga|opus|flac|aac|wma)$/i]
]
/** A subpasta de um anexo. Vazio: o tipo não tem uma, e ele fica direto na pasta de anexos. */
export const attachmentFolder = (name: string) => ATTACHMENT_FOLDERS.find(([, type]) => type.test(name))?.[0] ?? ''
/** O que o app só mostra. O nome aparece com a extensão. */
export const viewOnly = (path = '') => isImage(path) || isPdf(path)
/** O que tem uma aba: o que o app edita e o que ele só mostra. */
export const canOpen = (path = '') => opensInApp(path) || viewOnly(path)
/** O caminho depois que from virou to, também para o que está dentro de uma pasta movida. */
export const movedPath = (path: string, from: string, to: string) =>
  path === from ? to : path.startsWith(`${from}/`) ? to + path.slice(from.length) : path

/** De uma cópia de conflito, o arquivo que ela disputa e quando a versão foi escrita. null: não é uma cópia. */
export function conflictOf(path: string): { original: string; date: Date } | null {
  const match = /^(.*\S) \(conflito (\d{4})-(\d\d)-(\d\d) (\d\d)(\d\d)(?: \d+)?\)(\.[^./]*)?$/.exec(path)
  if (!match) return null
  const [year, month, day, hour, minute] = match.slice(2, 7).map(Number)
  return { original: match[1] + (match[7] ?? ''), date: new Date(year, month - 1, day, hour, minute) }
}

/** '1 arquivo', '2 arquivos'. */
/** O que abre fora do app: um site, um e-mail ou um telefone. */
export const opensOutside = (url: string) => /^(?:https?:\/\/|mailto:|tel:)\S+$/i.test(url)
export const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`
/** O nome da pasta de um cofre, a partir do caminho no computador. */
export const vaultName = (path: string) => path.replace(/[\\/]+$/, '').replace(/^.*[\\/]/, '') || path
