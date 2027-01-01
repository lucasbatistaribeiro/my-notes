/** A tela do arquivo aberto, uma para cada tipo. */
import { lazy, type RefObject, Suspense } from 'react'
import { BaseOrError } from '../base/Base'
import { EmbeddedBase } from '../base/EmbeddedBase'
import { CanvasOrError, type CanvasProps } from '../canvas/Canvas'
import { Editor, type EditorHandle } from '../editor/Editor'
import type { PageMode } from '../editor/lock'
import { ImageView } from '../image/ImageView'
import { platform } from '../platform'
import { TimelineOrError } from '../timeline/Timeline'
import type { OpenFile } from '../ui/open-file'
import { isBase, isImage, isPdf, titleOf } from '../vault/names'
import type { useEditorTools } from './use-editor-tools'

/** O leitor de PDF é grande, então só é carregado quando um PDF é aberto. */
const PdfView = lazy(() => import('../pdf/PdfView').then(({ PdfView }) => ({ default: PdfView })))

const keys = new WeakMap<OpenFile, number>()
let nextKey = 0
/** Muda a cada arquivo aberto ou lido de novo do disco. */
export function fileKey(file: OpenFile) {
  if (!keys.has(file)) keys.set(file, nextKey++)
  return keys.get(file)
}

interface Props extends Pick<CanvasProps, 'files' | 'recent' | 'giveBack' | 'readNote' | 'openFile' | 'showMenu' | 'onError'> {
  file: OpenFile
  /** Abre um arquivo que aparece dentro deste: uma nota num cartão ou uma base numa página. */
  borrow(path: string): Promise<OpenFile>
  tools: ReturnType<typeof useEditorTools>
  editor: RefObject<EditorHandle | null>
  mode: PageMode
  zoom: number
  onZoom(direction: 1 | -1): void
  /** O nome no topo da página está sendo escrito. */
  editingTitle: boolean
  onTitle(name: string): Promise<string | null>
  onTitleDone(): void
  coversHidden: boolean
  hideCovers(hide: boolean, onError?: (error: unknown) => void): void
  onEdit(): void
}

export function Screen({ file, files, recent, tools, editor, borrow, giveBack, readNote, openFile, showMenu, onError, mode, zoom, onZoom, editingTitle, onTitle, onTitleDone, coversHidden, hideCovers, onEdit }: Props) {
  const { preview, suggest, attach, store, resolveLink, baseTools } = tools
  const key = fileKey(file)
  if (/\.canvas$/i.test(file.path))
    return (
      <CanvasOrError
        key={key}
        file={file}
        files={files}
        recent={recent}
        preview={preview}
        suggest={suggest}
        attach={attach}
        store={store}
        borrow={borrow}
        giveBack={giveBack}
        readNote={readNote}
        openFile={openFile}
        showMenu={showMenu}
        onError={onError}
      />
    )
  if (/\.timeline$/i.test(file.path))
    return (
      <TimelineOrError
        key={key}
        file={file}
        files={files}
        recent={recent}
        preview={preview}
        suggest={suggest}
        attach={attach}
        readNote={readNote}
        resolve={resolveLink}
        openFile={openFile}
        showMenu={showMenu}
        onError={onError}
      />
    )
  if (isBase(file.path)) return <BaseOrError key={key} file={file} {...baseTools} />
  if (isImage(file.path)) return <ImageView key={key} src={platform.assetUrl(file.path, file.version)} name={titleOf(file.path)} />
  if (isPdf(file.path))
    return (
      <Suspense>
        <PdfView key={key} file={file} name={titleOf(file.path)} />
      </Suspense>
    )
  return (
    <Editor
      file={file}
      page={{
        name: titleOf(file.path),
        editing: editingTitle,
        onSubmit: onTitle,
        onDone: onTitleDone,
        coversHidden,
        hideCovers,
        locked: mode !== 'edit'
      }}
      mode={mode}
      zoom={zoom}
      onZoom={onZoom}
      preview={preview}
      suggest={suggest}
      attach={attach}
      embed={(target, onReady) => <EmbeddedBase target={target} page={file.path} borrow={borrow} giveBack={giveBack} onReady={onReady} {...baseTools} />}
      onReady={(handle) => (editor.current = handle)}
      onEdit={onEdit}
    />
  )
}
