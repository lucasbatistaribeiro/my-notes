import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Bar } from '../ui/Bar'
import { IconButton } from '../ui/IconButton'
import { ChevronIcon, ChevronUpIcon, CloseIcon, QuickIcon } from '../ui/icons'
import { Empty } from '../ui/messages'
import { ZoomButtons } from '../ui/ZoomButtons'
import type { OpenFile } from '../vault/open-file'
import { type Found, openPdf, type Pdf, type PdfProblem } from './viewer'

const STEP = 1.25

/** Um PDF do cofre numa aba, só para ler. */
export function PdfView({ file, name }: { file: OpenFile; name: string }) {
  const box = useRef<HTMLDivElement>(null)
  const pdf = useRef<Pdf | null>(null)
  const [pages, setPages] = useState(0)
  const [page, setPage] = useState(1)
  const [zoom, setZoom] = useState(1)
  const [problem, setProblem] = useState<PdfProblem | null>(null)
  const [finding, setFinding] = useState(false)
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<Found | null>(null)
  const search = useRef<HTMLInputElement>(null)

  // Ao sair, fecha antes de a área sumir da tela. Depois, o tamanho dela seria zero, e o lugar da leitura se perderia.
  useLayoutEffect(() => {
    pdf.current = openPdf(box.current!, file, { onOpen: setPages, onPage: setPage, onZoom: setZoom, onFound: setFound, onProblem: setProblem })
    return () => pdf.current?.close()
  }, [file])

  const openFind = () => {
    setFinding(true)
    search.current?.select()
    if (!finding && query) pdf.current?.find(query)
  }
  const closeFind = () => {
    setFinding(false)
    pdf.current?.endFind()
    box.current?.focus()
  }
  const live = useRef(openFind)
  live.current = openFind
  useEffect(() => {
    if (!pages || problem) return
    const key = (event: KeyboardEvent) => {
      if (!event.ctrlKey || event.shiftKey || event.altKey || event.key.toLowerCase() !== 'f') return
      if ((event.target as HTMLElement).closest('dialog, .menu')) return
      event.preventDefault()
      live.current()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [pages, problem])

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.ctrlKey || event.altKey || event.metaKey) return
    if (event.key === '+' || event.key === '=') pdf.current?.zoomBy(STEP)
    else if (event.key === '-') pdf.current?.zoomBy(1 / STEP)
    else if (event.key === '1') pdf.current?.zoomTo(1)
    else if (event.key === '0') pdf.current?.fit()
    else return
    event.preventDefault()
  }

  if (problem === 'password') return <Empty>{name} tem senha. O app ainda não abre PDFs protegidos.</Empty>
  if (problem) return <Empty>Não deu para mostrar {name}. O arquivo pode estar com defeito.</Empty>
  return (
    <div className="pdf-view">
      <div ref={box} className="pdf-box" tabIndex={0} role="group" aria-label={name} onKeyDown={onKeyDown}>
        <div className="pdfViewer" />
      </div>
      {!pages && <p className="pdf-wait">Abrindo…</p>}
      {pages > 0 && (
        <>
          <Bar label="Zoom" vertical className="pdf-zoom">
            <ZoomButtons
              onIn={() => pdf.current?.zoomBy(STEP)}
              onOut={() => pdf.current?.zoomBy(1 / STEP)}
              onReset={() => pdf.current?.zoomTo(1)}
              onFit={() => pdf.current?.fit()}
              fitLabel="Ajustar à janela"
              fitShortcut="0"
            >
              {Math.round(zoom * 100)}%
            </ZoomButtons>
          </Bar>
          <Bar label="Páginas" className="pdf-pages">
            <IconButton label="Página anterior" disabled={page <= 1} onClick={() => pdf.current?.goTo(page - 1)}>
              <ChevronUpIcon />
            </IconButton>
            <PageField
              page={page}
              pages={pages}
              onGo={(page) => {
                pdf.current?.goTo(page)
                // As teclas de rolar valem para o PDF, e não mais para o campo.
                box.current?.focus()
              }}
            />
            <IconButton label="Próxima página" disabled={page >= pages} onClick={() => pdf.current?.goTo(page + 1)}>
              <ChevronIcon />
            </IconButton>
            <IconButton label="Buscar no PDF" shortcut="Ctrl+F" aria-pressed={finding} onClick={() => (finding ? closeFind() : openFind())}>
              <QuickIcon />
            </IconButton>
          </Bar>
        </>
      )}
      {finding && (
        <Bar label="Buscar no PDF" className="pdf-find">
          <input
            ref={search}
            autoFocus
            aria-label="Buscar no PDF"
            placeholder="Buscar no PDF"
            spellCheck={false}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              pdf.current?.find(event.target.value)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) pdf.current?.findNext(query, event.shiftKey)
              else if (event.key === 'Escape') closeFind()
              else return
              event.preventDefault()
            }}
          />
          <span className="pdf-count" role="status">
            {query && found && (found.total ? `${found.current} de ${found.total}` : found.searching ? 'Procurando…' : 'Nada encontrado')}
          </span>
          <IconButton label="Resultado anterior" shortcut="Shift+Enter" disabled={!found?.total} onClick={() => pdf.current?.findNext(query, true)}>
            <ChevronUpIcon />
          </IconButton>
          <IconButton label="Próximo resultado" shortcut="Enter" disabled={!found?.total} onClick={() => pdf.current?.findNext(query, false)}>
            <ChevronIcon />
          </IconButton>
          <IconButton label="Fechar a busca" shortcut="Esc" onClick={closeFind}>
            <CloseIcon />
          </IconButton>
        </Bar>
      )}
    </div>
  )
}

/** A página atual, que também é um campo: Enter vai para a página escrita, e sair ou Esc desiste. */
function PageField({ page, pages, onGo }: { page: number; pages: number; onGo(page: number): void }) {
  const [text, setText] = useState<string | null>(null)
  return (
    <label className="pdf-page">
      <input
        aria-label={`Página, de 1 a ${pages}`}
        inputMode="numeric"
        style={{ width: `${String(pages).length + 2}ch` }}
        value={text ?? page}
        onFocus={(event) => event.target.select()}
        onChange={(event) => setText(event.target.value.replace(/\D/g, ''))}
        onBlur={() => setText(null)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            // Sem mudar o número, volta ao começo da página.
            if (text !== '') onGo(Number(text ?? page))
            setText(null)
          } else if (event.key === 'Escape') setText(null)
          else return
          event.preventDefault()
        }}
      />
      de {pages}
    </label>
  )
}
