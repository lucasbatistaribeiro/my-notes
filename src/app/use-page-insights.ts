/** O que os painéis contam da página aberta: links inversos, sumário, anotações e tamanho. */
import { type RefObject, useCallback, useEffect, useRef, useState } from 'react'
import type { EditorHandle } from '../editor/Editor'
import { platform } from '../platform'
import type { OpenFile } from '../ui/open-file'
import { type Note, notesOf } from '../vault/annotations'
import { countWords, type Heading, outline } from '../vault/outline'

const TEXT_DELAY = 300

interface Options {
  path: string | null
  file: OpenFile | null
  editor: RefObject<EditorHandle | null>
  /** O índice ainda está sendo feito. */
  busy: boolean
  /** Muda quando o índice lê algo de novo. */
  indexed: number
  /** O que está à vista no painel. O resto não é calculado. */
  wantsOutline: boolean
  wantsNotes: boolean
}

export function usePageInsights({ path, file, editor, busy, indexed, wantsOutline, wantsNotes }: Options) {
  const [headings, setHeadings] = useState<Heading[]>([])
  const [marked, setMarked] = useState<Note[]>([])
  const [size, setSize] = useState<{ words: number; characters: number } | null>(null)
  const [backlinks, setBacklinks] = useState<string[]>([])

  // Só ao trocar de página: a cada edição a lista é lida de novo, e não pode piscar.
  useEffect(() => setBacklinks([]), [path])
  useEffect(() => {
    if (!path || busy) return
    let active = true
    platform.backlinks(path).then((paths) => active && setBacklinks(paths), () => {})
    return () => {
      active = false
    }
  }, [path, busy, indexed])

  const readText = useCallback(() => {
    const text = editor.current?.text()
    setSize(text === undefined ? null : countWords(text))
    setHeadings(text !== undefined && wantsOutline ? outline(text) : [])
    setMarked(text !== undefined && wantsNotes ? notesOf(text) : [])
  }, [editor, wantsOutline, wantsNotes])
  useEffect(readText, [file, readText])
  const textTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const onEdit = useCallback(() => {
    clearTimeout(textTimer.current)
    textTimer.current = setTimeout(readText, TEXT_DELAY)
  }, [readText])

  return { headings, marked, size, backlinks, onEdit, readText }
}
