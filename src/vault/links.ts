import { joinRelative, mapMarkdownLinks, readAddress, readRest, relativeTo, writeAddress } from './markdown-links'
import { baseOf, folderOf, movedPath } from './names'
import { frontLength } from './text'

const depth = (path: string) => path.split('/').length
/** Com nomes repetidos, vale o mais perto da raiz e depois a ordem alfabética, para o resultado ser sempre o mesmo. */
const isBetter = (path: string, other: string) => depth(path) - depth(other) || (path < other ? -1 : 1)

/** Encontra o arquivo de um link pelo caminho completo ou pelo nome. */
export class LinkResolver {
  private byPath = new Map<string, string>()
  private byName = new Map<string, string>()

  constructor(paths: Iterable<string>) {
    for (const path of paths) {
      const key = path.toLowerCase()
      const name = baseOf(key)
      for (const k of new Set([key, key.replace(/\.md$/, '')])) this.byPath.set(k, path)
      for (const k of new Set([name, name.replace(/\.md$/, '')])) {
        const other = this.byName.get(k)
        if (other === undefined || isBetter(path, other) < 0) this.byName.set(k, path)
      }
    }
  }

  resolve(target: string) {
    return this.find(target.split('#')[0].trim())
  }

  private find(path: string) {
    const key = path.toLowerCase()
    return this.byPath.get(key) ?? this.byName.get(key) ?? null
  }

  file(path: string) {
    return this.byPath.get(path.toLowerCase()) ?? null
  }

  /** O arquivo de um caminho relativo à nota que tem o link. */
  near(path: string, source: string) {
    const full = joinRelative(folderOf(source), path)
    return full === null ? null : this.file(full)
  }

  /** O arquivo de um [texto](caminho): primeiro o relativo à nota, depois como num [[link]]. */
  markdown(path: string, source: string) {
    return this.near(path, source) ?? (/^\.\.?\//.test(path) ? null : this.find(path))
  }

  /** O endereço de um link Markdown na forma que um [[link]] usa. Os de fora do cofre ficam como estão. */
  target(url: string, source: string) {
    const address = readAddress(url)
    return address ? (this.markdown(address.path, source) ?? address.path) + readRest(address) : url
  }
}

// Código fica de fora. Em tabelas, a barra do apelido vem escapada: [[Nota\|apelido]].
const TOKEN = /^(```|~~~)[\s\S]*?^\1|`[^`\n]*`|\[\[([^\]|#\n]+?)(\\?[|#][^\]\n]*)?\]\]/gm

/** Troca o destino de cada [[link]] do texto. Com null, o link fica como está, byte a byte. */
export function mapWikiLinks(text: string, change: (target: string) => string | null): string {
  const front = frontLength(text)
  return text.replace(TOKEN, (all: string, _fence, target: string | undefined, rest: string | undefined, offset: number) => {
    if (target === undefined) return all
    // Numa propriedade entre aspas simples, o YAML escreve ' como ''.
    const before = offset < front ? text.slice(text.lastIndexOf('\n', offset) + 1, offset) : ''
    const quoted = /^[^"']*'/.test(before)
    const next = change((quoted ? target.replaceAll("''", "'") : target).trim())
    return next === null ? all : `[[${quoted ? next.replaceAll("'", "''") : next}${rest ?? ''}]]`
  })
}

export function wikiLinks(text: string): Set<string> {
  const links = new Set<string>()
  mapWikiLinks(text, (target) => (links.add(target), null))
  return links
}

/** Atualiza os links de um arquivo depois que algo foi renomeado ou movido. */
export class LinkUpdater {
  private readonly before: LinkResolver
  private readonly after: LinkResolver

  constructor(
    paths: string[],
    private readonly from: string,
    private readonly to: string
  ) {
    this.before = new LinkResolver(paths)
    this.after = new LinkResolver(paths.map((path) => movedPath(path, from, to)))
  }

  /** O novo destino, ou null se o link continua levando ao mesmo arquivo. */
  private target = (target: string): string | null => {
    const old = this.before.resolve(target)
    if (!old) return null
    const now = movedPath(old, this.from, this.to)
    if (this.after.resolve(target) === now) return null
    const full = /\.md$/i.test(target) ? now : now.replace(/\.md$/i, '')
    // Só o nome, quando ele basta. Quem usava o caminho completo continua com ele.
    const name = baseOf(full)
    return !target.includes('/') && this.after.resolve(name) === now ? name : full
  }

  /** O novo endereço de um link Markdown, ou null se ele continua certo. */
  private address(url: string, angle: boolean, source: string): string | null {
    const link = readAddress(url)
    if (!link) return null
    const { path } = link
    // Um link relativo precisa continuar certo por ele mesmo, sem depender da busca pelo nome.
    const relative = this.before.near(path, source) !== null
    const find = (links: LinkResolver, path: string, source: string) => (relative ? links.near(path, source) : links.markdown(path, source))
    const old = find(this.before, path, source)
    if (!old) return null
    const now = movedPath(old, this.from, this.to)
    const home = movedPath(source, this.from, this.to)
    if (find(this.after, path, home) === now) return null
    const near = relativeTo(folderOf(home), now)
    const options = [
      // Se só o nome mudou, a pasta continua escrita do mesmo jeito.
      path.slice(0, path.lastIndexOf('/') + 1) + baseOf(now),
      ...(relative ? [] : [now]),
      path.startsWith('./') && !near.startsWith('../') ? `./${near}` : near
    ]
    // Quem não escrevia o .md continua sem ele.
    const next = (/\.md$/i.test(path) ? options : options.flatMap((option) => [option.replace(/\.md$/i, ''), option])).find(
      (option) => find(this.after, option, home) === now
    )
    return next === undefined ? null : writeAddress(next, link, angle)
  }

  /** source é o caminho do arquivo antes da mudança. */
  note(text: string, source: string) {
    return mapMarkdownLinks(mapWikiLinks(text, this.target), (url, angle) => this.address(url, angle, source))
  }

  /** As pastas e as páginas citadas nos filtros de uma base, e os links. */
  base(text: string) {
    const moved = text.replace(/(inFolder\(\s*)(\\?["'])(.*?)(\2\s*\))/g, (all: string, start: string, quote: string, folder: string, end: string) => {
      const next = movedPath(folder, this.from, this.to)
      // Uma aspa no nome novo poderia fechar o texto antes da hora.
      return next === folder || /["']/.test(next) ? all : start + quote + next + end
    })
    const both = moved.replace(/(file\.path\s*==\s*)(\\?["'])(.*?)(\2)/g, (all: string, start: string, quote: string, path: string, end: string, offset: number) => {
      // Numa condição entre aspas simples, o YAML escreve ' como ''.
      const quoted = moved[offset - 1] === "'"
      const old = quoted ? path.replaceAll("''", "'") : path
      const next = movedPath(old, this.from, this.to)
      return next === old || (quote === "'" && next.includes("'")) ? all : start + quote + (quoted ? next.replaceAll("'", "''") : next) + end
    })
    return mapWikiLinks(both, this.target)
  }

  /** Muda só os trechos necessários, para manter a formatação do arquivo. */
  canvas(text: string, source: string) {
    return text.replace(/("(file|text)"\s*:\s*)("(?:[^"\\]|\\.)*")/g, (all: string, key: string, kind: string, json: string) => {
      const value: string = JSON.parse(json)
      let next = value
      if (kind === 'text') next = this.note(value, source)
      else {
        const old = this.before.file(value)
        if (old) next = movedPath(old, this.from, this.to)
        if (next === old) next = value
      }
      return next === value ? all : key + JSON.stringify(next)
    })
  }
}
