import { useEffect, useRef, useState } from 'react'
import type { UpdateState } from '../platform'
import { IconButton } from '../ui/IconButton'
import { CloseIcon } from '../ui/icons'
import { Presence, useLeaving } from '../ui/Presence'
import { ProgressBar } from '../ui/ProgressBar'

/** Quanto tempo o aviso de versão pronta fica. Depois, ela continua no rodapé e nas configurações. */
const READY_TIME = 12_000

type Shown = Extract<UpdateState, { step: 'downloading' | 'ready' }>

function Card({ update, onInstall, onClose }: { update: Shown; onInstall(): void; onClose(): void }) {
  const box = useRef<HTMLDivElement>(null)
  const ready = update.step === 'ready'
  const percent = ready ? 100 : update.percent
  return (
    <div ref={box} className="update-card surface" data-ready={ready || undefined} data-leaving={useLeaving(box) || undefined}>
      <span className="update-mark" aria-hidden="true">
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          {ready ? <path className="update-check" pathLength="1" d="M4.5 10.5l3.5 3.5 7.5-8" /> : <path className="update-arrow" d="M10 3.5v9M6.3 9l3.7 3.7L13.7 9" />}
          {!ready && <path d="M4 16.5h12" />}
        </svg>
      </span>
      <div className="update-text">
        {/* O leitor de tela lê só a troca de etapa, e não cada número. */}
        <strong role="status">{ready ? `Versão ${update.version} pronta` : `Baixando a versão ${update.version}`}</strong>
        <small>{ready ? 'Ela entra quando o app fechar.' : percent >= 100 ? 'Conferindo o arquivo…' : 'Pode continuar usando o app.'}</small>
      </div>
      {!ready && <span className="update-percent">{percent}%</span>}
      <IconButton label="Fechar o aviso" onClick={onClose}>
        <CloseIcon />
      </IconButton>
      <ProgressBar label={`Baixando a versão ${update.version}`} percent={percent} />
      {ready && (
        <button className="primary" onClick={onInstall}>
          Reiniciar e atualizar
        </button>
      )}
    </div>
  )
}

/** O download de uma versão nova, no canto da janela. Some sozinho depois de pronto ou se for fechado. */
export function UpdateCard({ update, onInstall }: { update: UpdateState; onInstall(): void }) {
  // Uma versão que já estava baixada quando a tela abriu não aparece de novo aqui.
  const [seen, setSeen] = useState<string | null>(null)
  const [closed, setClosed] = useState<string | null>(null)
  const downloading = update.step === 'downloading' ? update.version : null
  if (downloading && seen !== downloading) {
    setSeen(downloading)
    setClosed(null)
  }
  const readyVersion = update.step === 'ready' ? update.version : null
  useEffect(() => {
    if (!readyVersion) return
    const timer = setTimeout(() => setClosed(readyVersion), READY_TIME)
    return () => clearTimeout(timer)
  }, [readyVersion])
  const shown = (update.step === 'downloading' || update.step === 'ready') && seen === update.version && closed !== update.version ? update : null
  return (
    <Presence>
      {shown && (
        <Card
          update={shown}
          onInstall={() => {
            setClosed(shown.version)
            onInstall()
          }}
          onClose={() => setClosed(shown.version)}
        />
      )}
    </Presence>
  )
}
