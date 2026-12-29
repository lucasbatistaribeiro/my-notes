import { useEffect, useState } from 'react'
import { type OrganizeResult, platform } from '../platform'
import { Problem } from '../ui/messages'
import { ProgressBar } from '../ui/ProgressBar'
import { baseOf, plural, titleOf } from '../vault/names'
import { messageOf } from './use-workspace'

function summary({ moved }: OrganizeResult) {
  if (!moved) return 'Nenhum anexo foi movido.'
  return moved === 1 ? '1 anexo foi para a subpasta dele.' : `${moved} anexos foram para as subpastas.`
}

/** Leva para as subpastas os anexos que já existiam. Só acontece quando a pessoa pede. */
export function OrganizeAttachments({ folder, onSave }: { folder: string; onSave(): Promise<void> }) {
  /** null: ainda contando. */
  const [loose, setLoose] = useState<number | null>(null)
  const [progress, setProgress] = useState<number | null>(null)
  const [result, setResult] = useState<OrganizeResult | null>(null)
  const [error, setError] = useState('')
  const count = () => platform.looseAttachments().then(setLoose, () => setLoose(0))
  useEffect(() => {
    void count()
    return platform.onVaultEvent((event) => event.type === 'organizing' && setProgress((100 * event.done) / event.total))
  }, [])

  const organize = async () => {
    setError('')
    setResult(null)
    setProgress(0)
    try {
      await onSave()
      setResult(await platform.organizeAttachments())
    } catch (e) {
      setError(messageOf(e))
    }
    await count()
    setProgress(null)
  }
  const place = folder ? `em ${folder}` : 'na raiz do cofre'
  const text = loose
    ? `${plural(loose, 'anexo está solto', 'anexos estão soltos')} ${place}. O app os leva para as subpastas e corrige os links nas páginas.`
    : loose === null
      ? 'Procurando…'
      : `Nenhum anexo solto ${place}.`
  return (
    <div className="setting">
      <div>
        Organizar os anexos que já existem
        <small role="status">
          {result && `${summary(result)} `}
          {progress === null ? text : 'Organizando…'}
        </small>
        {progress !== null && <ProgressBar label="Organizando os anexos" percent={progress} />}
        {!!result?.stayed.length && <Problem>Ficaram onde estavam: {result.stayed.map(baseOf).join(', ')}. Feche os programas que usam esses arquivos e tente de novo.</Problem>}
        {!!result?.failed.length && <Problem>Os links não puderam ser corrigidos em: {result.failed.map(titleOf).join(', ')}.</Problem>}
        {error && <Problem>{error}</Problem>}
      </div>
      <button disabled={!loose || progress !== null} onClick={() => void organize()}>
        Organizar
      </button>
    </div>
  )
}
