interface Props {
  label: string
  /** De 0 a 100. No 0, a barra só mostra que algo começou. */
  percent: number
}

/** Uma barra que enche aos poucos, com um brilho que passa enquanto não acaba. */
export const ProgressBar = ({ label, percent }: Props) => (
  <div
    className="progress"
    role="progressbar"
    aria-label={label}
    aria-valuemin={0}
    aria-valuemax={100}
    aria-valuenow={percent || undefined}
    data-state={percent <= 0 ? 'starting' : percent >= 100 ? 'done' : 'moving'}
  >
    <span style={{ transform: `scaleX(${Math.min(100, percent) / 100})` }} />
  </div>
)
