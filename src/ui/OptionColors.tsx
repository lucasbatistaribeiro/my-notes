import { TAG_COLORS } from '../vault/colors'

/** As cores que uma opção de lista pode ter. */
export const OptionColors = ({ color, onPick }: { color?: string; onPick(color: string): void }) => (
  <div className="option-colors" role="radiogroup" aria-label="Cor da opção">
    {TAG_COLORS.map(({ value, label, css }) => (
      <button key={value} role="radio" aria-checked={color === value} aria-label={label} title={label} style={{ background: css }} onClick={() => onPick(value)} />
    ))}
  </div>
)
