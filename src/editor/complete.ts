/** Sugestões ao digitar: / para inserir, [[ para links e # para tags. */
import { acceptCompletion, autocompletion, type Completion, type CompletionContext, type CompletionResult, startCompletion } from '@codemirror/autocomplete'
import { syntaxTree } from '@codemirror/language'
import type { EditorState, Extension } from '@codemirror/state'
import { type EditorView, keymap } from '@codemirror/view'
import { folderOf, kindOf, plain, titleOf } from '../vault/names'
import { svg } from '../ui/dom'
import { iconOf } from '../ui/file-icon'
import { TagIcon } from '../ui/icons'
import { addMenu, addMenuExtras, type Block } from './add-menu'

export interface Suggestions {
  /** Caminhos do cofre que combinam com o texto. Com embed, também imagens. */
  paths(text: string, embed: boolean): string[]
  /** O menor texto que leva a este arquivo. */
  linkTo(path: string): string
  /** Títulos da nota de destino. Sem nome, os da nota aberta. */
  headings(target: string): Promise<string[]>
  tags(): Promise<string[]>
}
export interface SlashActions {
  attach(view: EditorView): void
  addProperty(view: EditorView): void
  /** Num cartão, não há capa. */
  addCover?(view: EditorView): void
  addCardImage(view: EditorView): void
}

/** Uma tag ou um arquivo na lista, com o mesmo ícone e o mesmo tipo da árvore. */
interface Found extends Completion {
  icon16: string
  kind?: string | null
}
const fileItem = (path: string): Found => ({ label: titleOf(path), detail: folderOf(path), icon16: iconOf(path).paths, kind: kindOf(path) })
const tagItem = (tag: string): Found => ({ label: tag, icon16: TagIcon.paths })
const look = {
  ...addMenu,
  addToOptions: [
    ...addMenu.addToOptions,
    {
      position: 21,
      render(option: Completion) {
        if (!('icon16' in option)) return null
        const dom = document.createElement('span')
        dom.className = 'found-icon'
        dom.innerHTML = svg(16, `<path d="${(option as Found).icon16}"/>`)
        return dom
      }
    },
    {
      position: 60,
      render(option: Completion) {
        const { kind } = option as Found
        if (!kind) return null
        const dom = document.createElement('span')
        dom.className = 'file-kind'
        dom.dataset.kind = kind
        return dom
      }
    }
  ]
}

const inCode = (state: EditorState, pos: number) => {
  for (let node = syntaxTree(state).resolveInner(pos, -1); node.parent; node = node.parent) {
    if (/Code/.test(node.name)) return true
  }
  return false
}

/** Troca o que foi digitado pelo link e fecha os colchetes, sem repetir os que já estão lá. */
const insertLink = (text: string, close: boolean) => (view: EditorView, _: Completion, from: number, to: number) => {
  const closed = view.state.sliceDoc(to, to + 2) === ']]'
  const insert = close && !closed ? `${text}]]` : text
  view.dispatch({
    changes: { from, to, insert },
    selection: { anchor: from + text.length + (close ? 2 : 0) },
    userEvent: 'input.complete'
  })
}

const linkSource =
  (options: Suggestions) =>
  async (context: CompletionContext): Promise<CompletionResult | null> => {
    const match = context.matchBefore(/!?\[\[[^[\]\n|]*/)
    if (!match || inCode(context.state, context.pos)) return null
    const embed = match.text.startsWith('!')
    const typed = match.text.slice(embed ? 3 : 2)
    const hash = typed.indexOf('#')
    if (hash >= 0) {
      const wanted = plain(typed.slice(hash + 1).trim())
      const found = (await options.headings(typed.slice(0, hash))).filter((text) => plain(text).includes(wanted))
      return {
        from: context.pos - (typed.length - hash - 1),
        filter: false,
        options: found.slice(0, 50).map((label) => ({ label, apply: insertLink(label.replace(/[[\]|#^]/g, ' ').trim(), true) }))
      }
    }
    return {
      from: context.pos - typed.length,
      filter: false,
      options: options.paths(typed, embed).map((path) => ({
        ...fileItem(path),
        apply: insertLink(options.linkTo(path), true)
      }))
    }
  }

const TAGS = { name: 'Tags', rank: 0 }
const PAGES = { name: 'Páginas', rank: 1 }
/** Com pages, o # também leva a páginas. */
const tagSource =
  (options: Suggestions, pages = false) =>
  async (context: CompletionContext): Promise<CompletionResult | null> => {
    const match = context.matchBefore(pages ? /(?:^|\s)#[\p{L}\p{N}_/-]*/u : /(?:^|\s)#[\p{L}\p{N}_/-]+/u)
    if (!match || inCode(context.state, context.pos)) return null
    const typed = match.text.slice(match.text.indexOf('#') + 1)
    const wanted = plain(typed)
    const found = (await options.tags()).filter((tag) => plain(tag).includes(wanted) && tag !== typed.toLowerCase())
    found.sort((a, b) => Number(plain(b).startsWith(wanted)) - Number(plain(a).startsWith(wanted)))
    const from = context.pos - typed.length
    const tags: Completion[] = found.slice(0, pages ? 6 : 50).map((tag) => ({ ...tagItem(tag), section: pages ? TAGS : undefined }))
    if (!pages) return { from, filter: false, options: tags }
    const links = options.paths(typed, false).slice(0, 20).map((path) => ({
      ...fileItem(path),
      section: PAGES,
      apply: (view: EditorView, _: Completion, at: number, to: number) => {
        const insert = `[[${options.linkTo(path)}]]`
        // O # que abriu a lista também sai.
        view.dispatch({ changes: { from: at - 1, to, insert }, selection: { anchor: at - 1 + insert.length }, userEvent: 'input.complete' })
      }
    }))
    return { from, filter: false, options: [...tags, ...links] }
  }

const PREFIX = /^(\s*)(?:#{1,6} |[-*+] (?:\[[ xX]\] )?|\d+[.)] |> )?/

/** Troca o começo da linha: vira título, lista ou citação. */
function setPrefix(view: EditorView, from: number, to: number, prefix: string) {
  const line = view.state.doc.lineAt(from)
  const [all, indent] = PREFIX.exec(line.text)!
  const end = Math.min(line.from + all.length, from)
  view.dispatch({
    changes: [
      { from: line.from + indent.length, to: Math.max(end, line.from + indent.length), insert: prefix },
      { from, to }
    ],
    userEvent: 'input.complete'
  })
}

/** Insere um bloco numa linha só dele. | marca onde fica o cursor. */
function insertBlock(view: EditorView, from: number, to: number, block: string) {
  const { doc } = view.state
  const line = doc.lineAt(from)
  const inline = line.text.slice(0, from - line.from).trim() !== ''
  // Encostados num parágrafo, os traços virariam título, e a tabela, texto.
  const beside = line.number > 1 && !/^(---)?\s*$/.test(doc.line(line.number - 1).text)
  const before = inline ? '\n\n' : beside ? '\n' : ''
  const start = inline ? from : line.from
  const after = doc.sliceString(to, line.to).trim() ? '\n\n' : ''
  const cursor = block.indexOf('¦')
  view.dispatch({
    changes: { from: start, to, insert: before + block.replace('¦', '') + after },
    selection: { anchor: start + before.length + (cursor < 0 ? block.length : cursor) },
    scrollIntoView: true,
    userEvent: 'input.complete'
  })
}

const today = () => new Intl.DateTimeFormat('sv-SE').format(new Date())

type Run = (view: EditorView, from: number, to: number) => void
const prefix = (text: string): Run => (view, from, to) => setPrefix(view, from, to, text)
const block = (text: string): Run => (view, from, to) => insertBlock(view, from, to, text)
const text = (insert: string | (() => string)): Run => (view, from, to) => {
  const value = typeof insert === 'string' ? insert : insert()
  view.dispatch({ changes: { from, to, insert: value }, selection: { anchor: from + value.length }, userEvent: 'input.complete' })
}

const BASIC = { name: 'Blocos básicos', rank: 0 }
const INSERT = { name: 'Inserir', rank: 1 }
const PAGE = { name: 'Página', rank: 2 }
type Item = Omit<Block, 'apply'> & { words?: string; run: Run }

const heading = (level: number): Item => ({
  label: `Título ${level}`,
  detail: '#'.repeat(level),
  words: `h${level} cabeçalho`,
  section: BASIC,
  icon: 'heading',
  level,
  run: prefix(`${'#'.repeat(level)} `)
})

const slashItems = (actions: SlashActions): Item[] => [
  { label: 'Texto', words: 'paragrafo normal', section: BASIC, icon: 'text', run: prefix('') },
  heading(1),
  heading(2),
  heading(3),
  heading(4),
  { label: 'Lista com marcadores', detail: '-', words: 'pontos', section: BASIC, icon: 'bullets', run: prefix('- ') },
  { label: 'Lista numerada', detail: '1.', section: BASIC, icon: 'numbers', run: prefix('1. ') },
  { label: 'Lista de tarefas', detail: '[]', words: 'afazeres todo', section: BASIC, icon: 'tasks', run: prefix('- [ ] ') },
  { label: 'Citação', detail: '>', section: BASIC, icon: 'quote', run: prefix('> ') },
  {
    label: 'Tabela',
    section: BASIC,
    icon: 'table',
    run: block('| Coluna 1 | Coluna 2 |\n| --- | --- |\n| ¦ |  |\n')
  },
  { label: 'Código', detail: '```', words: 'bloco', section: BASIC, icon: 'code', run: block('```\n¦\n```') },
  { label: 'Linha divisória', detail: '---', words: 'separador', section: BASIC, icon: 'divider', run: block('---\n\n¦') },
  {
    label: 'Link para uma página',
    detail: '[[',
    words: 'nota',
    section: INSERT,
    icon: 'page',
    run: (view, from, to) => {
      text('[[')(view, from, to)
      startCompletion(view)
    }
  },
  {
    label: 'Imagem ou arquivo',
    words: 'anexo foto pdf',
    section: INSERT,
    icon: 'image',
    run: (view, from, to) => {
      text('')(view, from, to)
      actions.attach(view)
    }
  },
  { label: 'Data de hoje', section: INSERT, icon: 'date', run: text(today) },
  {
    label: 'Propriedade',
    words: 'metadados tags',
    section: PAGE,
    icon: 'property',
    run: (view, from, to) => {
      text('')(view, from, to)
      actions.addProperty(view)
    }
  },
  ...(actions.addCover
    ? [
        {
          label: 'Capa da página',
          words: 'cor banner',
          section: PAGE,
          icon: 'cover' as const,
          run: (view: EditorView, from: number, to: number) => {
            text('')(view, from, to)
            actions.addCover!(view)
          }
        }
      ]
    : []),
  {
    label: 'Imagem do Card',
    words: 'cartao miniatura capa',
    section: PAGE,
    icon: 'image',
    run: (view, from, to) => {
      text('')(view, from, to)
      actions.addCardImage(view)
    }
  }
]

const slashSource = (actions: SlashActions) => {
  const items = slashItems(actions).map((item) => ({ ...item, search: plain(`${item.label} ${item.words ?? ''}`) }))
  return (context: CompletionContext): CompletionResult | null => {
    const match = context.matchBefore(/(?:^|\s)\/[\p{L}\p{N}]*/u)
    if (!match || inCode(context.state, context.pos)) return null
    const typed = match.text.slice(match.text.indexOf('/') + 1)
    const found = items.filter((item) => item.search.split(' ').some((word) => word.startsWith(plain(typed))) || item.search.startsWith(plain(typed)))
    return {
      from: context.pos - typed.length - 1,
      filter: false,
      options: found.map(({ run, search, words, ...item }): Block => ({ ...item, apply: (view, _, from, to) => run(view, from, to) }))
    }
  }
}

/** Num comentário: [[ para páginas e # para tags e páginas. */
export const commentSuggestions = (options: Suggestions): Extension => [
  autocompletion({ override: [linkSource(options), tagSource(options, true)], icons: false, maxRenderedOptions: 50, ...look }),
  addMenuExtras,
  keymap.of([{ key: 'Tab', run: acceptCompletion }])
]

export const suggestions = (options: Suggestions, actions?: SlashActions): Extension => [
  autocompletion({ override: [...(actions ? [slashSource(actions)] : []), linkSource(options), tagSource(options)], icons: false, maxRenderedOptions: 50, ...look }),
  addMenuExtras,
  keymap.of([{ key: 'Tab', run: acceptCompletion }])
]
