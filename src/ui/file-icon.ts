import { isImage, isNote, kindOf } from '../vault/names'
import { FileIcon, ImageIcon, NewBaseIcon, NewCanvasIcon, NewTimelineIcon, NoteIcon } from './icons'

const KINDS: Record<string, typeof NoteIcon> = { CANVAS: NewCanvasIcon, TIMELINE: NewTimelineIcon, BASE: NewBaseIcon }

/** O ícone de um arquivo, igual na árvore e nas listas de escolha. */
export const iconOf = (path: string) => KINDS[kindOf(path) ?? ''] ?? (isNote(path) ? NoteIcon : isImage(path) ? ImageIcon : FileIcon)
