/**
 * Os valores de design ficam em src/theme.css. Aqui o código lê os mesmos valores,
 * para uma medida, um tempo ou uma curva não existirem em dois lugares.
 */
const seen = new Map<string, string>()

function read(name: string) {
  let value = seen.get(name)
  if (value === undefined) {
    value = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
    if (value) seen.set(name, value)
  }
  return value
}

/** Os papéis de tamanho do tema. */
export type SizeRole =
  | 'mark-thick'
  | 'grip'
  | 'knob'
  | 'icon'
  | 'icon-large'
  | 'indent'
  | 'control-tiny'
  | 'row-height'
  | 'control-small'
  | 'control-height'
  | 'bar-height'
  | 'control-large'
  | 'control-xlarge'
  | 'square-small'
  | 'square'
  | 'square-large'
  | 'rail-width'
  | 'switch-width'
  | 'field-small'
  | 'label-width'
  | 'name-width'
  | 'field-medium'
  | 'field-wide'
  | 'field-large'
  | 'column-min'
  | 'column'
  | 'column-wide'
  | 'side-width'
  | 'panel-min'
  | 'main-min'
  | 'panel-max'
  | 'popup-narrow'
  | 'popup-width'
  | 'popup-height'
  | 'popup-height-tall'
  | 'dialog-narrow'
  | 'dialog'
  | 'dialog-wide'
  | 'dialog-page'
  | 'cover-height'
  | 'media-height'
  | 'card-height'
  | 'card-height-tall'
  | 'face-width'
  | 'pointer-width'
  | 'pointer-height'

/** Um tamanho do tema, em pixels, pelo papel: size('row-height') lê --row-height. */
export const size = (role: SizeRole) => parseFloat(read(`--${role}`))

type Step = 'xxs' | 'xs' | 's' | 'm' | 'l' | 'xl' | '2xl' | '3xl' | '4xl'

/** Um espaço do tema, em pixels, pelo papel: space('gap-s') lê --gap-s. */
export const space = (role: `${'inset' | 'gap' | 'offset'}-${Step}`) => parseFloat(read(`--${role}`))

/** A espessura de uma borda, e a de uma borda forte. */
export const border = (kind: 'thin' | 'thick' = 'thin') => parseFloat(read(kind === 'thin' ? '--border' : '--border-thick'))

/** Um tempo do tema, em milissegundos: time('move') lê --time-move. */
export const time = (name: 'press' | 'pop' | 'move' | 'fade' | 'slow' | 'loop') => parseFloat(read(`--time-${name}`)) * 1000

/** A curva das animações. */
export const ease = () => read('--ease')

/** Uma camada do tema: layer('top') lê --layer-top. */
export const layer = (name: 'top') => Number(read(`--layer-${name}`))
