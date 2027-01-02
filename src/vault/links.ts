import { isScalar, parse, parseDocument, type Scalar, visit } from 'yaml'
import { codesIn } from './code'
import { joinRelative, mapMarkdownLinks, readAddress, readRest, relativeTo, writeAddress } from './markdown-links'
import { baseOf, folderOf, movedPath } from './names'
import { frontLength } from './text'

const depth = (path: string) => path.split('/').length
/** Com nomes repetidos, vale o mais perto da raiz e depois a ordem alfabética, para o resultado ser sempre o mesmo. */
const isBetter = (path: string, other: string) => depth(path) - depth(other) || (path < other ? -1 : 1)

/** Como um caminho é comparado. O Mac separa o acento da letra nos nomes dos arquivos, e quem escreve um link não. */
export const linkKey = (path: string) => path.normalize('NFC').toLowerCase()

/** Encontra o arquivo de um link pelo caminho completo ou pelo nome. */
export class LinkResolver {
  /** Dois arquivos podem ter o mesmo nome com o acento escrito de dois jeitos. */
  private exact: Set<string>
  private byPath = new Map<string, string>()
  private byName = new Map<string, string>()

  constructor(paths: Iterable<string>) {
    this.exact = new Set(paths)
    for (const path of this.exact) {
      const key = linkKey(path)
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
    if (this.exact.has(path)) return path
    const key = linkKey(path)
    return this.byPath.get(key) ?? this.byName.get(key) ?? null
  }

  file(path: string) {
    return this.exact.has(path) ? path : (this.byPath.get(linkKey(path)) ?? null)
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

// Em tabelas, a barra do apelido vem escapada: [[Nota\|apelido]].
const TOKEN = /\[\[([^\]|#\n]+?)(\\?[|#][^\]\n]*)?\]\]/g

/** Troca o destino de cada [[link]] do texto, fora dos códigos. Com null, o link fica como está, byte a byte. */
export function mapWikiLinks(text: string, change: (target: string) => string | null): string {
  if (!text.includes('[[')) return text
  const front = frontLength(text)
  const codes = codesIn(text)
  let next = 0
  return text.replace(TOKEN, (all: string, target: string, rest: string | undefined, offset: number) => {
    while (next < codes.length && codes[next].to <= offset) next++
    if (next < codes.length && codes[next].from <= offset) return all
    // Numa propriedade entre aspas simples, o YAML escreve ' como ''.
    const before = offset < front ? text.slice(text.lastIndexOf('\n', offset) + 1, offset) : ''
    const quoted = /^[^"']*'/.test(before)
    const changed = change((quoted ? target.replaceAll("''", "'") : target).trim())
    return changed === null ? all : `[[${quoted ? changed.replaceAll("'", "''") : changed}${rest ?? ''}]]`
  })
}

export function wikiLinks(text: string): Set<string> {
  const links = new Set<string>()
  mapWikiLinks(text, (target) => (links.add(target), null))
  return links
}

/** O texto escrito de novo no lugar de outro, com as mesmas aspas quando elas bastam. */
function writeScalar(value: string, { type }: Scalar) {
  const single = `'${value.replaceAll("'", "''")}'`
  if (type === 'QUOTE_DOUBLE') return JSON.stringify(value)
  if (type === 'QUOTE_SINGLE') return single
  try {
    return parse(value) === value && parse(`[${value}]`)[0] === value ? value : single
  } catch {
    return single
  }
}

/** Atualiza os links de um arquivo depois que algo foi renomeado ou movido. */
export class LinkUpdater {
  private readonly before: LinkResolver
  private readonly after: LinkResolver
  /** Um link do último arquivo não tem como ser escrito no lugar novo. */
  lost = false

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
    if (this.after.resolve(name) === now && (!target.includes('/') || full.includes('#'))) return name
    // Num [[link]], o que vem depois de # é um título.
    if (!full.includes('#')) return full
    this.lost = true
    return null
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

  /** As pastas e as páginas citadas nos filtros de uma base, e os links. Só os textos que mudam são escritos de novo. */
  base(text: string) {
    const doc = parseDocument(text, { uniqueKeys: false })
    if (doc.errors.length) return text
    const moved = (value: string) =>
      mapWikiLinks(
        value.replace(/(inFolder\(\s*|file\.path\s*==\s*)(["'])(.*?)\2/g, (all: string, start: string, quote: string, path: string) => {
          const next = movedPath(path, this.from, this.to)
          // Uma aspa no nome novo poderia fechar o texto antes da hora.
          return next === path ? all : start + (next.includes(quote) ? JSON.stringify(next) : quote + next + quote)
        }),
        this.target
      )
    const edits: { from: number; to: number; next: string }[] = []
    visit(doc, {
      Scalar(_, node) {
        if (!isScalar(node) || typeof node.value !== 'string' || !node.range) return
        const [from, to] = node.range
        // Um texto de várias linhas não tem aspas em volta.
        const block = node.type?.startsWith('BLOCK')
        const old = block ? text.slice(from, to) : node.value
        const next = moved(old)
        if (next !== old) edits.push({ from, to, next: block ? next : writeScalar(next, node) })
      }
    })
    return edits.sort((a, b) => b.from - a.from).reduce((out, { from, to, next }) => out.slice(0, from) + next + out.slice(to), text)
  }

  /** Muda só os trechos necessários, para manter a formatação do arquivo. */
  canvas(text: string, source: string) {
    return text.replace(/("(file|text|background)"\s*:\s*)("(?:[^"\\]|\\.)*")/g, (all: string, key: string, kind: string, json: string) => {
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
