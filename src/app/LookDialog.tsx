import { useState } from 'react'
import { pickFiles } from '../editor/attachments'
import type { RecentVault } from '../platform'
import { Dialog } from '../ui/Dialog'
import { EditIcon } from '../ui/icons'
import { Problem } from '../ui/messages'
import { NameInput } from '../ui/NameInput'
import { squareOf } from '../ui/square-image'
import { PAPERS } from '../vault/colors'
import { fileNameProblem, vaultName } from '../vault/names'
import { LOOK_SIZE, lookCss, lookOf, makeGradient, type VaultLook } from '../vault/vault-look'
import { VaultSquare } from './VaultSquare'

const some = () => Array.from({ length: 12 }, () => makeGradient())

interface Props {
  vault: RecentVault
  onChange(look: VaultLook): void
  /** Muda o nome da pasta do cofre. Devolve o motivo se não deu certo. */
  onRename(name: string): Promise<string | null>
  onClose(): void
}

/** O nome de um cofre e o degradê, a cor ou a imagem dele. Cada escolha vale na hora. */
export function LookDialog({ vault, onChange, onRename, onClose }: Props) {
  const [gradients, setGradients] = useState(some)
  const [error, setError] = useState('')
  const [naming, setNaming] = useState(false)
  const look = lookOf(vault)
  const name = vaultName(vault.path)
  const choose = (look: VaultLook) => {
    setError('')
    onChange(look)
  }
  const chooseImage = () =>
    pickFiles(([file]) => {
      if (file) squareOf(file, LOOK_SIZE).then((data) => choose({ type: 'image', data }), () => setError('Não deu para ler essa imagem.'))
    }, true)
  return (
    <Dialog title="Aparência do cofre" onClose={onClose}>
      <div className="look">
        <div className="look-now">
          <VaultSquare vault={vault} />
          {naming ? (
            <NameInput name={name} label="Nome do cofre" check={fileNameProblem} onSubmit={onRename} onClose={() => setNaming(false)} />
          ) : (
            <button className="look-name" title="Renomear o cofre e a pasta dele" onClick={() => setNaming(true)}>
              <strong className="ellipsis">{name}</strong>
              <EditIcon />
            </button>
          )}
          <button className="look-action" onClick={chooseImage}>
            Escolher imagem…
          </button>
        </div>
        {error && <Problem>{error}</Problem>}
        <div className="look-title">
          <h3>Degradê</h3>
          <button className="look-action" onClick={() => setGradients(some())}>
            Gerar outros
          </button>
        </div>
        <div className="look-grid" role="group" aria-label="Degradê">
          {gradients.map((gradient, i) => (
            <button key={i} className="vault-square" aria-label={`Degradê ${i + 1}`} aria-pressed={lookCss(gradient) === lookCss(look)} style={{ background: lookCss(gradient) }} onClick={() => choose(gradient)} />
          ))}
        </div>
        <h3>Cor</h3>
        <div className="look-grid" role="group" aria-label="Cor">
          {PAPERS.map(({ value, label, css }) => (
            <button
              key={value}
              className="vault-square"
              aria-label={label}
              title={label}
              aria-pressed={look.type === 'color' && look.color === value}
              style={{ background: css }}
              onClick={() => choose({ type: 'color', color: value })}
            />
          ))}
        </div>
      </div>
    </Dialog>
  )
}
