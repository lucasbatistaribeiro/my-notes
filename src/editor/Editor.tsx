import { size } from '../ui/tokens'
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { currentCompletions } from '@codemirror/autocomplete'
import { defaultKeymap, history, historyField, historyKeymap, indentWithTab } from '@codemirror/commands'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { Compartment, EditorState, type Extension, Prec, type StateEffect, Transaction } from '@codemirror/state'
import { drawSelection, EditorView, keymap, tooltips } from '@codemirror/view'
import { tags } from '@lezer/highlight'
import { splitNote } from '../vault/cover'
import type { Editable } from '../ui/open-file'
import { addBlock } from './add-block'
import { annotating, editNote, showComments } from './annotate'
import { type Attach, attachments, chooseFiles } from './attachments'
import { commentSuggestions, type Suggestions, suggestions } from './complete'
import { formatBar } from './format-bar'
import { highlight } from './highlight'
import { links } from './links'
import { type Embeds, livePreview, type PreviewOptions, refresh } from './live-preview'
import { locked, type PageMode } from './lock'
import { marks } from './marks'
import type { PageHead } from './PageTitle'
import { chooseCardImage, chooseCover, editText, propertiesPanel, refreshPage, startAdding, withBody } from './properties-panel'
import { inline, tables } from './table'
import type { Note } from '../vault/annotations'
import { wikiLink } from '../vault/wiki-link'

const style = HighlightStyle.define([
  { tag: tags.strong, fontWeight: '700' },
  { tag: tags.emphasis, fontStyle: 'italic' },
  { tag: tags.strikethrough, textDecoration: 'line-through' },
  { tag: tags.monospace, fontFamily: 'var(--mono)' },
  { tag: tags.processingInstruction, color: 'var(--muted)' }
])

export interface EditorHandle {
  file: Editable
  text(): string
  /** Muda o texto que está na tela e grava. Devolve o texto novo, ou null se a mudança não é possível. */
  edit(change: (text: string) => string | null): Promise<string | null>
  /** Leva o cursor para uma posição e a põe no alto da tela. */
  goTo(pos: number): void
  /** Abre o campo do comentário de um grifo num lugar fora da página. Devolve como desmontar. */
  editNote(parent: HTMLElement, note: Note, done: (byKey: boolean) => void): () => void
  addProperty(): void
  /** Escolhe a cor ou a imagem da capa. */
  addCover(): void
  /** Escolhe a imagem que aparece nos cards. */
  addCardImage(): void
}

interface Memory {
  state: { doc: string; selection: { main: number; ranges: { anchor: number; head: number }[] } }
  scroll: StateEffect<unknown>
}

/** Volta com cursor e desfazer. Se o arquivo mudou no disco, só com o cursor. */
function restoreState(file: Editable, extensions: Extension): EditorState {
  const memory = file.memory.view as Memory | undefined
  const text = withBody(file.text)
  if (!memory) return EditorState.create({ doc: text, extensions })
  if (file.dirty || memory.state.doc === text) return EditorState.fromJSON(memory.state, { extensions }, { history: historyField })
  const { main, ranges } = memory.state.selection
  // Fora das propriedades, que podem ter crescido e apareceriam como texto.
  const body = text.length - splitNote(text).body.length
  return EditorState.create({ doc: text, extensions, selection: { anchor: Math.min(Math.max(ranges[main].head, body), text.length) } })
}

/** Um giro da roda do mouse passa disto. Os movimentos menores do touchpad se somam. */
const WHEEL = 40

/** Muda o zoom sem tirar do lugar o texto que está na altura y da tela. */
function zoomAt(view: EditorView, box: HTMLElement, zoom: number, y: number | null) {
  const scroller = view.scrollDOM
  const { top } = scroller.getBoundingClientRect()
  const { left, right } = view.contentDOM.getBoundingClientRect()
  const pos = scroller.scrollTop ? view.posAtCoords({ x: (left + right) / 2, y: y ?? top }, false) : null
  const line = pos === null ? null : view.coordsAtPos(pos)
  box.style.zoom = `${zoom}%`
  if (pos !== null && line) view.dispatch({ effects: EditorView.scrollIntoView(pos, { y: 'start', yMargin: line.top - top }) })
  else view.requestMeasure()
}

/** Uma base dentro da nota. */
interface Embed {
  key: number
  box: HTMLElement
  target: string
  onReady(): void
}
let embedKeys = 0
/** A última altura de cada uma. Ela guarda o lugar enquanto a base carrega, para o texto não pular. */
const embedHeights = new Map<string, number>()

interface Props {
  file: Editable
  /** O nome no topo da página. */
  page?: PageHead
  mode?: PageMode
  /** Em porcentagem. O texto, o topo e as imagens mudam juntos; os menus, não. */
  zoom?: number
  /** Ctrl e rolar: 1 aumenta, -1 diminui. */
  onZoom?(direction: 1 | -1): void
  preview: PreviewOptions
  suggest: Suggestions
  attach: Attach
  /** Desenha uma base dentro da nota. onReady: ela já tem o tamanho certo. */
  embed?(target: string, onReady: () => void): ReactNode
  onReady?(handle: EditorHandle | null): void
  onEdit?(): void
  /** Dentro de um cartão: Esc sai. */
  onLeave?(): void
}

export function Editor({ file, page, mode = 'edit', zoom = 100, onZoom, preview, suggest, attach, embed, onReady, onEdit, onLeave }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const current = useRef<EditorView | null>(null)
  const [embedded, setEmbedded] = useState<Embed[]>([])
  const modes = useRef({ box: new Compartment(), extensions: (_: PageMode): Extension => [] })
  const latest = useRef({ ...preview, mode, page, onZoom, suggest, attach, onReady, onEdit, onLeave })
  latest.current = { ...preview, mode, page, onZoom, suggest, attach, onReady, onEdit, onLeave }
  /** O caminho do arquivo que estava aqui antes. */
  const last = useRef<string | null>(null)
  /** A altura do mouse, quando é a roda que muda o zoom. */
  const wheelAt = useRef<number | null>(null)

  // Antes de o editor existir, para ele já medir a tela no tamanho certo.
  useLayoutEffect(() => {
    if (current.current) zoomAt(current.current, host.current!, zoom, wheelAt.current)
    else host.current!.style.zoom = `${zoom}%`
    wheelAt.current = null
  }, [zoom])
  useEffect(() => {
    const box = host.current!
    let sum = 0
    const wheel = (event: WheelEvent) => {
      if (!event.ctrlKey || !latest.current.onZoom) return
      event.preventDefault()
      sum += event.deltaY
      if (Math.abs(sum) < WHEEL) return
      wheelAt.current = event.clientY
      latest.current.onZoom(sum < 0 ? 1 : -1)
      sum = 0
    }
    // O React não deixa impedir a rolagem neste evento.
    box.addEventListener('wheel', wheel, { passive: false })
    return () => box.removeEventListener('wheel', wheel)
  }, [])

  // Antes de a tela mudar, enquanto a rolagem ainda pode ser lida.
  useLayoutEffect(() => {
    const attachFile: Attach = (item) => latest.current.attach(item)
    const suggest: Suggestions = {
      paths: (text, embed) => latest.current.suggest.paths(text, embed),
      linkTo: (path) => latest.current.suggest.linkTo(path),
      headings: (target) => latest.current.suggest.headings(target),
      tags: () => latest.current.suggest.tags()
    }
    const preview: PreviewOptions = {
      imageUrl: (target) => latest.current.imageUrl(target),
      linkExists: (target) => latest.current.linkExists(target),
      openLink: (target, newTab) => latest.current.openLink(target, newTab),
      openTag: (tag) => latest.current.openTag(tag),
      fromMarkdown: (url) => latest.current.fromMarkdown(url, file.path)
    }
    const watchers = new Map<HTMLElement, ResizeObserver>()
    const embeds: Embeds = {
      add(box, target, view) {
        let ready = false
        box.style.minHeight = `${embedHeights.get(target) ?? size('field-wide')}px`
        const watcher = new ResizeObserver(() => {
          if (ready && box.offsetHeight) embedHeights.set(target, box.offsetHeight)
          view.requestMeasure()
        })
        watcher.observe(box)
        watchers.set(box, watcher)
        const onReady = () => {
          ready = true
          box.style.minHeight = ''
        }
        setEmbedded((list) => [...list, { key: embedKeys++, box, target, onReady }])
      },
      remove(box) {
        watchers.get(box)?.disconnect()
        watchers.delete(box)
        setEmbedded((list) => list.filter((item) => item.box !== box))
      }
    }
    /** O que vale para a nota e para cada célula de tabela. */
    const writing: Extension = [marks, formatBar, links(preview), attachments(attachFile), showComments(preview)]
    const comment: Extension = [commentSuggestions(suggest), inline, syntaxHighlighting(style), livePreview({ ...preview, cell: [] })]
    const reading = (mode: 'view' | 'annotate'): Extension => [locked(mode), mode === 'annotate' ? annotating(comment) : showComments(preview)]
    const mode = () => latest.current.mode
    const options = {
      ...preview,
      embeds: embed && embeds,
      mode,
      get cell(): Extension {
        const now = mode()
        // Numa célula não há outros blocos, então não há menu /.
        return [now === 'edit' ? [suggestions(suggest), writing] : reading(now), syntaxHighlighting(style), livePreview({ ...preview, mode, cell: [] })]
      }
    }
    modes.current.extensions = (mode) =>
      mode !== 'edit'
        ? reading(mode)
        : [
            onLeave ? [] : addBlock,
            // Antes dos atalhos padrão, que usam Tab e Ctrl+I para outras coisas.
            suggestions(
              suggest,
              { attach: (view) => chooseFiles(view, attachFile), addProperty: startAdding, addCover: onLeave ? undefined : chooseCover, addCardImage: chooseCardImage }
            ),
            tables,
            writing
          ]
    const state = restoreState(file, [
      history(),
      drawSelection(),
      EditorView.lineWrapping,
      // Só vale se a verificação estiver ligada nas configurações.
      EditorView.contentAttributes.of({ spellcheck: 'true', 'aria-label': 'Texto da nota' }),
      // Fora do editor, os menus não são cortados pela borda de um cartão nem mudam com o zoom.
      tooltips({ parent: document.body }),
      onLeave
        ? [
            // Vem antes das sugestões, que também usam Esc, mas deixa para elas quando estão na tela.
            Prec.highest(
              keymap.of([
                {
                  key: 'Escape',
                  run(view) {
                    if (currentCompletions(view.state).length) return false
                    latest.current.onLeave?.()
                    return true
                  }
                }
              ])
            )
          ]
        : [],
      modes.current.box.of(modes.current.extensions(mode())),
      syntaxHighlighting(style),
      keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
      markdown({ base: markdownLanguage, extensions: [wikiLink, highlight] }),
      propertiesPanel({
        page: page && (() => latest.current.page!),
        tags: () => latest.current.suggest.tags(), imageUrl: (target) => latest.current.imageUrl(target), attach: attachFile
      }),
      livePreview(options),
      EditorView.updateListener.of((update) => {
        if (!update.docChanged) return
        file.edit(() => update.view.state.doc.toString())
        latest.current.onEdit?.()
      })
    ])
    const view = new EditorView({
      parent: host.current!,
      scrollTo: (file.memory.view as Memory | undefined)?.scroll,
      // Tira o cursor de dentro das propriedades, que o painel esconde.
      state: state.update({ selection: state.selection }).state
    })
    current.current = view
    file.onFollow = (find) => {
      const changes = find(view.state.doc.toString())
      // Fora do histórico: desfazer o que se escreveu não traz o nome antigo de volta.
      // Sem os filtros: eles desviariam para o corpo um link das propriedades, e recusariam tudo numa página só para ler.
      if (changes?.length) view.dispatch({ changes, filter: false, annotations: Transaction.addToHistory.of(false) })
      return changes !== null
    }
    latest.current.onReady?.({
      file,
      text: () => view.state.doc.toString(),
      async edit(change) {
        const text = editText(view, change)
        await file.flush()
        return text
      },
      goTo(pos) {
        const anchor = Math.min(pos, view.state.doc.length)
        view.dispatch({ selection: { anchor }, effects: EditorView.scrollIntoView(anchor, { y: 'start' }), userEvent: 'select' })
        view.focus()
      },
      editNote: (parent, note, done) => editNote(view, parent, note, comment, done),
      addProperty: () => startAdding(view),
      addCover: () => chooseCover(view),
      addCardImage: () => chooseCardImage(view)
    })
    // Numa nota nova, o título é escrito primeiro. Quem anda pelas abas com as setas continua nelas.
    // Lida de novo do disco, a página só recebe o foco se ele era dela: senão, o que se escreve na busca iria parar na nota.
    if (last.current === file.path && document.activeElement !== document.body) return leave
    if (!latest.current.page?.editing && !document.activeElement?.closest('.name-input, [role=tab]:focus-visible')) view.focus()
    return leave
    function leave() {
      latest.current.onReady?.(null)
      last.current = file.path
      file.onFollow = null
      file.memory.view = { state: view.state.toJSON({ history: historyField }), scroll: view.scrollSnapshot() } satisfies Memory
      void file.flush()
      view.destroy()
      for (const box of [...watchers.keys()]) embeds.remove(box)
      current.current = null
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- o editor é montado uma vez por arquivo: aqui só conta se cada um existe, e o valor de agora vem de latest
  }, [file])
  useEffect(() => current.current?.dispatch({ effects: refresh.of(null) }), [preview])
  useEffect(() => current.current?.dispatch({ effects: refreshPage.of(null) }), [page?.name, page?.editing, page?.coversHidden, page?.locked])
  const lastMode = useRef(mode)
  useEffect(() => {
    if (lastMode.current === mode) return
    lastMode.current = mode
    const { box, extensions } = modes.current
    current.current?.dispatch({ effects: [box.reconfigure(extensions(mode)), refresh.of(null)] })
  }, [mode])

  return (
    <>
      <div className={page ? 'editor page' : 'editor'} data-mode={mode} ref={host} />
      {embed && embedded.map(({ key, box, target, onReady }) => createPortal(embed(target, onReady), box, key))}
    </>
  )
}
