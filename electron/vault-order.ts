/** Guarda a ordem da árvore em .mynotes/ordem.json. */
import { stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { FileEntry } from '../src/platform/types'
import { baseOf, folderOf, joinPath, movedPath } from '../src/vault/names'
import { byName, type Child, inOrder, ORGANIZE, type Organize, placeName, readOrder } from '../src/vault/order'
import { readIfExists, replaceFile, requireFolder, resolveInVault, sha } from './files'

export const ORDER = '.mynotes/ordem.json'
const RETRY = 200

export class VaultOrder {
  private order = new Map<string, string[]>()
  private children = new Map<string, Map<string, Child>>()
  /** As pastas que mudaram aqui e ainda não foram gravadas. */
  private dirty = new Set<string>()
  /** O que o app tirou do lugar. Sai da ordem quando sair da lista de arquivos. */
  private leaving = new Set<string>()
  /** Onde estava cada item da lixeira, para o Desfazer. */
  private trashed = new Map<string, { path: string; before: string | null }>()
  private saving: Promise<void> | null = null
  /** Antes de o cofre ser lido por inteiro, não dá para saber o que é novo. */
  ready = false

  constructor(
    private root: string,
    private track: (saving: Promise<unknown>) => void,
    private failed: (error: unknown) => void
  ) {}

  entries = () => [...this.order]

  /** Uma leitura só: o hash é sempre o do texto que foi lido. Com o arquivo pela metade, invalid vem true e a ordem não. */
  private async read() {
    const data = await readIfExists(join(this.root, ORDER))
    const hash = data && sha(data)
    try {
      return { hash, order: data && readOrder(JSON.parse(data.toString('utf8').replace(/^\uFEFF/, ''))), invalid: false }
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error
      return { hash, order: null, invalid: true }
    }
  }

  /** Lê de novo, ao abrir ou quando outro computador grava. Um arquivo pela metade não muda nada. */
  async load() {
    // Um erro de leitura costuma ser o arquivo ocupado por um instante: tenta mais uma vez antes de desistir.
    const { order } = await this.read()
      .catch(async () => {
        await new Promise((done) => setTimeout(done, RETRY))
        return this.read()
      })
      .catch(() => ({ order: null }))
    if (!order) return
    for (const folder of this.dirty) {
      const mine = this.order.get(folder)
      if (mine) order.set(folder, mine)
      else order.delete(folder)
    }
    this.order = order
  }

  private set(folder: string, names: string[] | null) {
    if (names) this.order.set(folder, names)
    else this.order.delete(folder)
    this.dirty.add(folder)
    this.saving ??= this.save().finally(() => (this.saving = null))
    this.track(this.saving)
  }

  private async save() {
    // Junta as mudanças feitas de uma vez.
    await new Promise((done) => setTimeout(done, 100))
    try {
      await requireFolder(this.root)
      for (let attempt = 0; this.dirty.size; attempt++) {
        if (attempt === 5) throw new Error('O arquivo .mynotes/ordem.json não para de mudar.')
        const { hash, order: read, invalid } = await this.read()
        const order = invalid ? new Map(this.order) : read
        const saved = new Set(this.dirty)
        const next = order ?? new Map<string, string[]>()
        for (const folder of saved) {
          const mine = this.order.get(folder)
          if (mine) next.set(folder, mine)
          else next.delete(folder)
        }
        const text = `${JSON.stringify(Object.fromEntries(next), null, 1)}\n`
        const before = new Map([...saved].map((folder) => [folder, this.order.get(folder)]))
        if (!(await replaceFile(join(this.root, ORDER), Buffer.from(text), hash))) continue
        attempt = 0
        // O que mudou de novo durante a gravação fica para a próxima volta.
        for (const folder of saved) if (this.order.get(folder) === before.get(folder)) this.dirty.delete(folder)
      }
    } catch (error) {
      this.dirty.clear()
      this.failed(error)
    }
  }

  /** Recebe a lista de arquivos do cofre e põe o que é novo em cima. */
  listing(files: Iterable<Pick<FileEntry, 'path'>>, folders: Iterable<string>) {
    const now = new Map<string, Map<string, Child>>([['', new Map()]])
    const add = (path: string, folder: boolean) => {
      const parent = folderOf(path)
      if (!now.has(parent)) now.set(parent, new Map())
      now.get(parent)!.set(baseOf(path), { name: baseOf(path), folder })
    }
    for (const path of folders) {
      if (!now.has(path)) now.set(path, new Map())
      add(path, true)
    }
    for (const { path } of files) add(path, false)

    for (const path of this.leaving) {
      const [parent, name] = [folderOf(path), baseOf(path)]
      if (now.get(parent)?.has(name)) continue
      this.leaving.delete(path)
      const names = this.order.get(parent)
      if (names?.includes(name)) this.set(parent, names.filter((other) => other !== name))
    }
    if (this.ready) {
      for (const [folder, children] of now) {
        const before = this.children.get(folder)
        // Uma pasta que acabou de chegar fica em ordem de nome.
        if (!before) continue
        const names = this.order.get(folder) ?? this.sorted(before)
        const known = new Set(names)
        const added = [...children.values()].filter(({ name }) => !known.has(name))
        if (added.length) this.set(folder, [...added.sort(byName).map(({ name }) => name), ...names])
      }
    }
    this.children = now
  }

  private sorted = (children: Map<string, Child> | undefined) => [...(children?.values() ?? [])].sort(byName).map(({ name }) => name)

  /** Os nomes de uma pasta como estão na tela, sem os que já não existem. */
  private names(folder: string): string[] {
    const children = this.children.get(folder)
    return children ? inOrder([...children.values()], this.order.get(folder)).map(({ name }) => name) : [...(this.order.get(folder) ?? [])]
  }

  /** Um item mudou de nome ou de pasta. Sem before, um nome novo fica no mesmo lugar, e o que muda de pasta vai para cima. */
  moved(from: string, to: string, before?: string | null) {
    const [source, target] = [folderOf(from), folderOf(to)]
    if (from !== to) {
      const inside = [...this.order.keys()].filter((folder) => folder === from || folder.startsWith(`${from}/`))
      for (const folder of inside) {
        const names = this.order.get(folder)!
        this.set(folder, null)
        this.set(movedPath(folder, from, to), names)
      }
    }
    const names = this.names(source)
    if (source === target) {
      const renamed = names.map((name) => (name === baseOf(from) ? baseOf(to) : name))
      this.set(source, before === undefined ? renamed : placeName(renamed, baseOf(to), before))
    } else {
      this.set(source, names.filter((name) => name !== baseOf(from)))
      this.set(target, placeName(this.names(target), baseOf(to), before))
    }
    if (from !== to) this.leaving.add(from)
  }

  trash(id: string, path: string) {
    const names = this.names(folderOf(path))
    this.trashed.set(id, { path, before: names[names.indexOf(baseOf(path)) + 1] ?? null })
    this.set(folderOf(path), names)
    this.leaving.add(path)
  }

  /** Desfazer devolve ao mesmo lugar. */
  restored(id: string, path: string) {
    const from = this.trashed.get(id)
    this.trashed.delete(id)
    if (from?.path !== path) return
    this.leaving.delete(path)
    const names = this.names(folderOf(path))
    this.set(folderOf(path), placeName(names, baseOf(path), from.before !== null && !names.includes(from.before) ? undefined : from.before))
  }

  /** Organiza o que está direto numa pasta, ou volta a uma ordem anterior. */
  async organize(folder: string, by: unknown) {
    const children = this.children.get(folder)
    if (!children) throw new Error('A pasta não está mais no cofre.')
    if (Array.isArray(by)) return this.set(folder, by.filter((name) => typeof name === 'string' && children.has(name)))
    if (typeof by !== 'string' || !Object.hasOwn(ORGANIZE, by)) throw new Error('Ordem inválida')
    const how = by as Organize
    const list = [...children.values()].sort(byName)
    if (how === 'nameDown') list.sort((a, b) => Number(b.folder) - Number(a.folder) || byName(b, a))
    else if (how !== 'name') {
      const times = new Map<string, number>()
      for (const { name } of list) {
        const info = await stat(await resolveInVault(this.root, joinPath(folder, name))).catch(() => null)
        times.set(name, (how.startsWith('created') ? info?.birthtimeMs : info?.mtimeMs) ?? 0)
      }
      const direction = how.endsWith('Old') ? 1 : -1
      list.sort((a, b) => Number(b.folder) - Number(a.folder) || direction * (times.get(a.name)! - times.get(b.name)!))
    }
    this.set(folder, list.map(({ name }) => name))
  }
}
