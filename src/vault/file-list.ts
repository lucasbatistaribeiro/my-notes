/** A lista de arquivos de um cofre e o que muda nela. A lista inteira só atravessa os processos uma vez: num cofre grande, mandá-la a cada arquivo criado pesava. */

export interface Listed {
  path: string
  size: number
  mtime: number
}

/** files traz os arquivos novos e os que mudaram de tamanho ou de data. */
export interface ListChange<T extends Listed = Listed> {
  files: T[]
  gone: string[]
  folders: string[]
  goneFolders: string[]
}

export interface FileList<T extends Listed = Listed> {
  files: Map<string, T>
  folders: Set<string>
}

export const fileList = <T extends Listed>(files: Iterable<T>, folders: Iterable<string>): FileList<T> => {
  const list: FileList<T> = { files: new Map(), folders: new Set(folders) }
  for (const file of files) list.files.set(file.path, file)
  return list
}

/** O que leva de uma lista à outra. null: nada mudou. */
export function listChange<T extends Listed>(old: FileList<T>, next: FileList<T>): ListChange<T> | null {
  const files = [...next.files.values()].filter(({ path, size, mtime }) => {
    const was = old.files.get(path)
    return !was || was.size !== size || was.mtime !== mtime
  })
  const gone = [...old.files.keys()].filter((path) => !next.files.has(path))
  const folders = [...next.folders].filter((path) => !old.folders.has(path))
  const goneFolders = [...old.folders].filter((path) => !next.folders.has(path))
  return files.length || gone.length || folders.length || goneFolders.length ? { files, gone, folders, goneFolders } : null
}

/** Muda a própria lista. */
export function applyChange<T extends Listed>(list: FileList<T>, change: ListChange<T>) {
  for (const path of change.gone) list.files.delete(path)
  for (const file of change.files) list.files.set(file.path, file)
  for (const path of change.goneFolders) list.folders.delete(path)
  for (const path of change.folders) list.folders.add(path)
}

/** Para quem guarda os arquivos numa lista simples: devolve outra, com a mudança. O que fica não sai do lugar, e o que é novo vai para o fim. */
export function changedFiles<T extends Listed>(files: readonly T[], change: Pick<ListChange<T>, 'files' | 'gone'>): T[] {
  const gone = new Set(change.gone)
  const next = new Map(change.files.map((file) => [file.path, file]))
  const out: T[] = []
  for (const file of files) {
    if (gone.has(file.path)) continue
    const now = next.get(file.path)
    out.push(now ?? file)
    next.delete(file.path)
  }
  return [...out, ...next.values()]
}

/** O mesmo, para as pastas. */
export function changedFolders(folders: readonly string[], change: Pick<ListChange, 'folders' | 'goneFolders'>): string[] {
  const gone = new Set(change.goneFolders)
  const known = new Set(folders)
  return [...folders.filter((path) => !gone.has(path)), ...change.folders.filter((path) => !known.has(path))]
}
