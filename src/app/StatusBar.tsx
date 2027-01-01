import type { UpdateState } from '../platform'
import { ProgressBar } from '../ui/ProgressBar'
import { ZoomButtons } from '../ui/ZoomButtons'
import { plural } from '../vault/names'
import type { SyncInfo } from './CloudSettings'

interface Props {
  index: string
  /** O que o índice leu, para quem passar o mouse. */
  detail?: string
  sync: SyncInfo | null
  onSync(): void
  update: UpdateState
  onInstall(): void
  /** null: não há um texto aberto. */
  size: { words: number; characters: number } | null
  /** Quantas notas têm link para o arquivo aberto. null: a aba está vazia. */
  links: number | null
  onLinks(): void
  /** Em porcentagem. null: não há uma página aberta. */
  zoom: number | null
  onZoom(direction: 1 | -1 | 0): void
}

/** A barra de baixo, igual em todo tipo de arquivo. */
export const StatusBar = ({ index, detail, sync, onSync, update, onInstall, size, links, onLinks, zoom, onZoom }: Props) => (
  <footer>
    <span className="index-status" title={detail}>{index}</span>
    {sync && (
      <button className="sync-status" title={sync.detail ?? 'Ver a sincronização'} onClick={onSync}>
        {sync.text}
        {sync.percent !== undefined && <ProgressBar label={sync.text} percent={sync.percent} />}
      </button>
    )}
    {update.step === 'ready' && (
      <button className="update" title="Grava tudo, fecha, instala e abre de novo" onClick={onInstall}>
        Versão {update.version} pronta: reiniciar
      </button>
    )}
    {size && (
      <span className="size">
        {plural(size.words, 'palavra', 'palavras')}, {plural(size.characters, 'caractere', 'caracteres')}
      </span>
    )}
    {links !== null && <button onClick={onLinks}>{plural(links, 'link inverso', 'links inversos')}</button>}
    {zoom !== null && (
      <span className="page-zoom" role="group" aria-label="Zoom da página">
        <ZoomButtons onIn={() => onZoom(1)} onOut={() => onZoom(-1)} onReset={() => onZoom(0)}>
          {zoom}%
        </ZoomButtons>
      </span>
    )}
  </footer>
)
