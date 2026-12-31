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

/** Um tamanho do tema, em pixels: size(28) lê --size-28. */
export const size = (pixels: number) => parseFloat(read(`--size-${pixels}`))

/** Um espaço do tema, em pixels: space(8) lê --space-8. */
export const space = (pixels: number) => parseFloat(read(`--space-${pixels}`))

/** A altura de uma linha de lista e a de um campo, pelos papéis do tema. */
export const rowHeight = () => parseFloat(read('--row-height'))
export const controlHeight = () => parseFloat(read('--control-height'))

/** A espessura de uma borda, e a de uma borda forte. */
export const border = (kind: 'thin' | 'thick' = 'thin') => parseFloat(read(kind === 'thin' ? '--border' : '--border-thick'))

/** Um tempo do tema, em milissegundos: time('move') lê --time-move. */
export const time = (name: 'press' | 'pop' | 'move' | 'fade' | 'slow' | 'loop') => parseFloat(read(`--time-${name}`)) * 1000

/** A curva das animações. */
export const ease = () => read('--ease')

/** Uma camada do tema: layer('top') lê --layer-top. */
export const layer = (name: 'top') => Number(read(`--layer-${name}`))
