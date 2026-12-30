import { yearOf } from '../timeline/dates'

/** Como um número aparece numa base. No arquivo da página, ele continua sendo só o número. */
export const NUMBER_STYLES = {
  plain: 'Número',
  grouped: 'Com separador de milhar',
  percent: 'Porcentagem (%)',
  year: 'Ano (a.C. / d.C.)',
  BRL: 'Real (R$)',
  USD: 'Dólar (US$)',
  EUR: 'Euro (€)',
  GBP: 'Libra (£)'
}
export type NumberStyle = keyof typeof NUMBER_STYLES
export interface NumberFormat {
  style: NumberStyle
  /** null: as que o número tem. Em dinheiro, duas. */
  decimals: number | null
}
export const PLAIN: NumberFormat = { style: 'plain', decimals: null }
export const MAX_DECIMALS = 4

/** O formato gravado numa base, ou null se não há um. */
export function readFormat(style: unknown, decimals: unknown): NumberFormat | null {
  const known = typeof style === 'string' && Object.hasOwn(NUMBER_STYLES, style) ? (style as NumberStyle) : 'plain'
  const places = typeof decimals === 'number' && Number.isInteger(decimals) && decimals >= 0 && decimals <= MAX_DECIMALS ? decimals : null
  return known === 'plain' && places === null ? null : { style: known, decimals: places }
}

const formatters = new Map<string, Intl.NumberFormat>()
export function formatNumber(value: number, { style, decimals }: NumberFormat): string {
  if (style === 'plain' && decimals === null) return String(value)
  if (style === 'year') return yearOf({ year: value })
  const key = `${style} ${decimals}`
  let formatter = formatters.get(key)
  if (!formatter) {
    const money = style !== 'plain' && style !== 'grouped' && style !== 'percent'
    const places = decimals ?? (money ? 2 : null)
    formatter = new Intl.NumberFormat('pt-BR', {
      ...(money ? { style: 'currency', currency: style } : style === 'percent' ? { style: 'percent' } : {}),
      // Sem isto, 1500 ficaria sem o ponto em algumas regiões.
      useGrouping: style === 'plain' ? false : 'always',
      ...(places === null ? { maximumFractionDigits: 10 } : { minimumFractionDigits: places, maximumFractionDigits: places })
    })
    formatters.set(key, formatter)
  }
  return formatter.format(value)
}

/** Tira o resto das contas com vírgula, como em 0.07 * 100. */
const clean = (value: number) => Number(value.toPrecision(15))
/** 0.25 na página é 25 para quem digita. */
export const toPercent = (value: number) => clean(value * 100)
export const fromPercent = (value: number) => clean(value / 100)
