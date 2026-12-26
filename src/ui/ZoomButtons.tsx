import type { ReactNode } from 'react'
import { IconButton } from './IconButton'
import { FitIcon, MinusIcon, PlusIcon } from './icons'

interface Props {
  /** O zoom de agora, como 80%. */
  children: ReactNode
  onIn(): void
  onOut(): void
  /** Volta a 100%. */
  onReset(): void
  /** Sem isto, não há o botão de ajustar. */
  onFit?(): void
  fitLabel?: string
  fitShortcut?: string
}

/** Os botões de zoom, iguais no canvas, nas imagens, nos PDFs e nas páginas. */
export const ZoomButtons = ({ children, onIn, onOut, onReset, onFit, fitLabel = 'Ajustar', fitShortcut }: Props) => (
  <>
    <IconButton label="Aproximar" onClick={onIn}>
      <PlusIcon />
    </IconButton>
    <button className="zoom" title="Voltar a 100%" aria-label="Voltar a 100%" onClick={onReset}>
      {children}
    </button>
    <IconButton label="Afastar" onClick={onOut}>
      <MinusIcon />
    </IconButton>
    {onFit && (
      <IconButton label={fitLabel} shortcut={fitShortcut} onClick={onFit}>
        <FitIcon />
      </IconButton>
    )}
  </>
)
