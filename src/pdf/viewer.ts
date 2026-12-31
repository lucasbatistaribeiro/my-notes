/** Liga o pdf.js ao app: lê o arquivo por partes, desenha as páginas próximas da tela e procura no texto. */
import { PDF_NOTE } from '../vault/colors'
import { AnnotationEditorType, AnnotationMode, getDocument, PasswordException, PDFDataRangeTransport, PDFWorker } from 'pdfjs-dist'
import { EventBus, LinkTarget, PDFFindController, PDFLinkService, PDFViewer } from 'pdfjs-dist/web/pdf_viewer.mjs'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { platform } from '../platform'
import type { OpenFile } from '../vault/open-file'

/** Fontes e tabelas de letras para PDFs que não trazem as deles, e os leitores de alguns formatos de imagem. */
const urls = import.meta.glob<string>(
  [
    '../../node_modules/pdfjs-dist/cmaps/*.bcmap',
    '../../node_modules/pdfjs-dist/standard_fonts/*.{pfb,ttf}',
    '../../node_modules/pdfjs-dist/wasm/{jbig2,openjpeg}.wasm'
  ],
  { query: '?url&no-inline', import: 'default', eager: true }
)
const extras = new Map(Object.entries(urls).map(([path, url]) => [path.slice(path.lastIndexOf('/') + 1), url]))

class Extras {
  async fetch({ filename }: { filename: string }) {
    const url = extras.get(filename)
    if (!url) throw new Error(`Falta o arquivo ${filename}`)
    return new Uint8Array(await (await fetch(url)).arrayBuffer())
  }
}

/** Um arquivo até este tamanho é lido de uma vez. */
const WHOLE = 2 ** 20
const PART = 2 ** 18
export const MIN_ZOOM = 0.1
export const MAX_ZOOM = 10
/** Uma página em pé ocupa a largura da tela, até 125%. */
const FIT = 'auto'
/** O desenho dos comentários que não trazem um. O pdf.js põe o nome dele no fim do endereço. */
const NOTE_ICON = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><path d="M2 2h12v9l-3 3H2z" fill="${PDF_NOTE.fill}" stroke="${PDF_NOTE.line}"/></svg>`)}#`

/** Onde a leitura parou. Fica guardado enquanto a aba existir. */
interface Place {
  page: number
  left: number
  top: number
  zoom: number | typeof FIT
}

/** O que o visualizador usa para traduzir os textos dele. */
const noTexts = { getLanguage: () => 'pt-br', getDirection: () => 'ltr', get: async () => '', translate: async () => {}, translateOnce: async () => {}, destroy: async () => {}, pause() {}, resume() {} } as unknown as NonNullable<ConstructorParameters<typeof PDFViewer>[0]['l10n']>

export type PdfProblem = 'password' | 'broken'

export interface Found {
  current: number
  total: number
  searching: boolean
}

export interface PdfEvents {
  onOpen(pages: number): void
  onPage(page: number): void
  onZoom(zoom: number): void
  onFound(found: Found): void
  onProblem(problem: PdfProblem): void
}

export type Pdf = ReturnType<typeof openPdf>

/** O arquivo pode estar em uso ou ter acabado de mudar de nome, então tenta de novo. */
async function readPart(file: OpenFile, begin: number, end: number, size?: number) {
  for (let attempt = 0; ; attempt++) {
    try {
      const part = await platform.readPart(file.path, begin, end)
      if (size !== undefined && part.size !== size) throw new Error('O arquivo mudou durante a leitura')
      return part
    } catch (error) {
      if (attempt === 3) throw error
      await new Promise((done) => setTimeout(done, 250))
    }
  }
}

/** Mostra um PDF dentro de box, que precisa ter uma div para as páginas. */
export function openPdf(box: HTMLDivElement, file: OpenFile, events: PdfEvents) {
  const stop = new AbortController()
  const { signal } = stop
  const bus = new EventBus()
  // Links para fora passam pela janela nova, que o app só abre no navegador se for um site.
  const links = new PDFLinkService({ eventBus: bus, externalLinkTarget: LinkTarget.BLANK, ignoreDestinationZoom: true })
  const viewer = new PDFViewer({
    container: box,
    eventBus: bus,
    linkService: links,
    findController: new PDFFindController({ eventBus: bus, linkService: links }),
    // Só para ver: formulários e anotações são desenhados, sem campos para mudar.
    annotationMode: AnnotationMode.ENABLE,
    annotationEditorMode: AnnotationEditorType.DISABLE,
    enableSelectionRendering: false,
    imageResourcesPath: NOTE_ICON,
    // O pdf.js traria os próprios textos, em inglês.
    l10n: noTexts,
  })
  links.setViewer(viewer)

  // Um leitor por PDF, fora da tela. Fechar a aba encerra até um arquivo que o prendeu.
  const thread = new Worker(workerUrl, { type: 'module' })
  const worker = PDFWorker.create({ port: thread, verbosity: 0 })
  let task: ReturnType<typeof getDocument> | null = null

  const close = () => {
    if (signal.aborted) return
    viewer.setDocument(null as never)
    links.setDocument(null)
    stop.abort()
    void task?.destroy().catch(() => {})
    worker.destroy()
    thread.terminate()
  }
  const fail = (error: unknown) => {
    if (signal.aborted) return
    close()
    events.onProblem(error instanceof PasswordException ? 'password' : 'broken')
  }
  thread.addEventListener('error', fail, { signal })

  class Parts extends PDFDataRangeTransport {
    override requestDataRange(begin: number, end: number) {
      readPart(file, begin, end, this.length).then(({ data }) => signal.aborted || this.onDataRange(begin, data), fail)
    }
  }

  const load = async () => {
    const { data, size } = await readPart(file, 0, WHOLE)
    if (signal.aborted) return
    if (!size) throw new Error('O arquivo está vazio')
    task = getDocument({
      ...(data.length === size ? { data } : { range: new Parts(size, data), rangeChunkSize: PART, disableStream: true, disableAutoFetch: true }),
      worker,
      verbosity: 0,
      BinaryDataFactory: Extras,
      useWorkerFetch: false,
      enableXfa: false
    })
    const document = await task.promise
    if (signal.aborted) return
    links.setDocument(document)
    viewer.setDocument(document)
    await viewer.pagesPromise
  }

  bus.on('pagesinit', () => {
    const place = file.memory.view as Place | undefined
    if (place) {
      viewer.currentScaleValue = String(place.zoom)
      const page = Math.min(place.page, viewer.pagesCount)
      viewer.scrollPageIntoView({ pageNumber: page, destArray: [null, { name: 'XYZ' }, place.left, place.top, null], allowNegativeOffset: true })
    } else viewer.currentScaleValue = FIT
    events.onOpen(viewer.pagesCount)
    events.onPage(viewer.currentPageNumber)
  })
  bus.on('pagechanging', ({ pageNumber }: { pageNumber: number }) => events.onPage(pageNumber))
  bus.on('scalechanging', ({ scale }: { scale: number }) => events.onZoom(scale))
  bus.on('updateviewarea', ({ location }: { location: { pageNumber: number; left: number; top: number } }) => {
    const zoom = viewer.currentScaleValue === FIT ? FIT : viewer.currentScale
    file.memory.view = { page: location.pageNumber, left: location.left, top: location.top, zoom } satisfies Place
  })
  const found = ({ matchesCount: { current, total }, state }: { matchesCount: { current: number; total: number }; state?: number }) =>
    // 3: ainda procurando.
    events.onFound({ current, total, searching: state === 3 })
  bus.on('updatefindcontrolstate', found)
  bus.on('updatefindmatchescount', found)

  const fit = () => {
    viewer.currentScaleValue = FIT
    // Uma página mais larga do que as outras deixa rolar para o lado, e a atual poderia ficar cortada.
    const { div } = viewer.getPageView(viewer.currentPageNumber - 1) as { div: HTMLElement }
    box.scrollLeft = div.offsetLeft - (box.clientWidth - div.offsetWidth) / 2
  }
  const observer = new ResizeObserver(() => {
    if (!viewer.pagesCount) return
    if (viewer.currentScaleValue === FIT) fit()
    else viewer.update()
  })
  observer.observe(box)
  signal.addEventListener('abort', () => observer.disconnect())

  const find = (query: string, more: { type?: 'again'; findPrevious?: boolean } = {}) =>
    bus.dispatch('find', { source: viewer, type: '', query, caseSensitive: false, entireWord: false, matchDiacritics: false, highlightAll: true, findPrevious: false, ...more })

  /** Sem um ponto, vale o meio da tela. */
  const zoomTo = (zoom: number, point?: { clientX: number; clientY: number }, drawingDelay?: number) => {
    const { left, top, width, height } = box.getBoundingClientRect()
    const origin = point ? [point.clientX - left, point.clientY - top] : [width / 2, height / 2]
    const wanted = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom))
    viewer.updateScale({ scaleFactor: wanted / viewer.currentScale, origin, drawingDelay } as Parameters<PDFViewer['updateScale']>[0])
  }
  let turned = 1
  box.addEventListener(
    'wheel',
    (event) => {
      if (!event.ctrlKey) return
      event.preventDefault()
      // O zoom anda de 1 em 1%, e um movimento pequeno se soma ao próximo.
      turned *= Math.exp(-event.deltaY * 0.002)
      const next = viewer.currentScale * turned
      if (Math.abs(next - viewer.currentScale) < 0.01) return
      turned = 1
      // As páginas esticam na hora e são desenhadas de novo quando a roda para.
      zoomTo(next, event, 300)
    },
    { passive: false, signal }
  )

  load().catch(fail)

  return {
    close,
    /** Aceita qualquer número e vai para a página mais próxima dele. */
    goTo(page: number) {
      if (!viewer.pagesCount) return
      viewer.currentPageNumber = Math.min(viewer.pagesCount, Math.max(1, Math.round(page)))
      // O lugar da leitura só mudaria no próximo quadro, e um zoom antes disso voltaria para o anterior.
      viewer.update()
    },
    zoomBy: (factor: number) => zoomTo(viewer.currentScale * factor),
    zoomTo: (zoom: number) => zoomTo(zoom),
    fit: () => void (viewer.pagesCount && fit()),
    /** Procura enquanto se digita. */
    find: (query: string) => find(query),
    findNext: (query: string, previous: boolean) => find(query, { type: 'again', findPrevious: previous }),
    endFind: () => bus.dispatch('findbarclose', { source: viewer })
  }
}
