/** Todas as paletas do app ficam neste arquivo. As cores da interface ficam em src/theme.css. */

/**
 * As cores das capas e dos cofres: a do tema claro e a do escuro, mais apagada.
 * O valor é o que um canvas guarda: o número, nas que existem no formato dele, ou a cor clara.
 */
const paper = (value: string, label: string, light: string, dark: string) => ({ value, label, css: `light-dark(${light}, ${dark})` })
export const PAPERS = [
  paper('3', 'Amarelo', '#ffe08a', '#d6c07e'),
  paper('2', 'Laranja', '#ffc68f', '#d3a985'),
  paper('1', 'Coral', '#ffb3a6', '#cb978d'),
  paper('#ffbad9', 'Rosa', '#ffbad9', '#caa0b3'),
  paper('6', 'Lilás', '#dcc6ff', '#b1a4c9'),
  paper('#b9d4ff', 'Azul', '#b9d4ff', '#9aaec9'),
  paper('5', 'Ciano', '#b0e6ee', '#95b9bf'),
  paper('4', 'Verde', '#b5e6b8', '#9aba9c'),
  paper('#dbeca2', 'Lima', '#dbeca2', '#b7c191'),
  paper('#ebdfca', 'Areia', '#ebdfca', '#beb5a4'),
  paper('#dcdcdc', 'Cinza', '#dcdcdc', '#a6a6a6'),
  paper('#ffffff', 'Branco', '#ffffff', '#d9d9d9')
]

/**
 * As cores dos post-its e dos grupos, iguais às do FigJam e nos dois temas.
 * Quem já existia guarda o valor de antes e aparece com a cor nova.
 */
const sticky = (value: string, label: string, css = value) => ({ value, label, css })
export const STICKIES = [
  sticky('1', 'Coral', '#ffafa3'),
  sticky('2', 'Laranja', '#ffc470'),
  sticky('3', 'Amarelo', '#fbd767'),
  sticky('#fdf5a3', 'Amarelo claro'),
  sticky('4', 'Verde', '#85e0a3'),
  sticky('#dcdcdc', 'Cinza', '#e6e6e6'),
  sticky('#ffbad9', 'Rosa', '#ffbdf2'),
  sticky('6', 'Lilás', '#d9b8ff'),
  sticky('#b9d4ff', 'Azul', '#80caff'),
  sticky('5', 'Ciano', '#75d7f0')
]

/** A cor de um cartão sem cor, e o desenho dos comentários de um PDF que não trazem um. */
export const BLANK = '#ffffff'
export const PDF_NOTE = { fill: '#ffe27a', line: '#6b5a00' }

/** As cores dos grifos são cinco das cores dos post-its. O texto guarda o nome. */
const stickyCss = (value: string) => STICKIES.find((color) => color.value === value)!.css
export const MARKS = [
  { value: 'amarelo', label: 'Amarelo', css: stickyCss('3') },
  { value: 'verde', label: 'Verde', css: stickyCss('4') },
  { value: 'azul', label: 'Azul', css: stickyCss('#b9d4ff') },
  { value: 'rosa', label: 'Rosa', css: stickyCss('#ffbad9') },
  { value: 'roxo', label: 'Roxo', css: stickyCss('6') }
]

/** As seis cores do formato JSON Canvas, nas setas e nas bordas. O arquivo guarda só o número. */
export const CANVAS_COLORS = [
  { value: '1', label: 'Vermelho', css: '#e5484d' },
  { value: '2', label: 'Laranja', css: '#f0883e' },
  { value: '3', label: 'Amarelo', css: '#e2b714' },
  { value: '4', label: 'Verde', css: '#46a758' },
  { value: '5', label: 'Ciano', css: '#3aa6b9' },
  { value: '6', label: 'Roxo', css: '#8e6cd9' }
]

/** As cores das etiquetas: fundos claros no tema claro e apagados no escuro, para o texto ficar sempre legível. */
export const TAGS = [
  ['#e3e2e0', '#4a4a4a'],
  ['#eee0da', '#5a4034'],
  ['#fadec9', '#6b4526'],
  ['#fdecc8', '#665029'],
  ['#dbeddb', '#355343'],
  ['#d3e5ef', '#2f4c68'],
  ['#e8deee', '#513c66'],
  ['#f5e0e9', '#633a4e'],
  ['#ffe2dd', '#693c37']
]
/** Os nomes delas, na mesma ordem: é o que fica guardado na cor de uma opção. */
export const TAG_COLORS = ['Cinza', 'Marrom', 'Laranja', 'Amarelo', 'Verde', 'Azul', 'Roxo', 'Rosa', 'Vermelho'].map((label, i) => ({
  value: label.toLowerCase(),
  label,
  css: `light-dark(${TAGS[i][0]}, ${TAGS[i][1]})`
}))

/** Os degradês dos cofres: cores que ficam bem juntas. A ordem e o lugar delas são sorteados. */
export const GRADIENTS = [
  ['#1fb6ff', '#7a5cff', '#ffffff', '#ff5fa2'],
  ['#ffb3f4', '#f7a8ff', '#3a2be0', '#ffd6f8'],
  ['#ff2d2d', '#ff7a00', '#ffc7b8', '#ff4f9a'],
  ['#8b5cf6', '#d8c4ff', '#4c6fff', '#f4ecff'],
  ['#0f1f1d', '#7f9a93', '#e8efec', '#2f4a45'],
  ['#0077b6', '#ff7a1a', '#ffd23f', '#ff8fb1'],
  ['#ff1e1e', '#c026ff', '#ff9ecf', '#ff5a36'],
  ['#00c2a8', '#0b4f8a', '#b8fff0', '#5ee0ff'],
  ['#12b76a', '#d4ff5c', '#05603a', '#a6f4c5'],
  ['#111111', '#6b6b6b', '#f2f2f2', '#2b2b2b'],
  ['#ffd84d', '#ff9a3d', '#fff3c4', '#ff6f61'],
  ['#1b1464', '#5b3df5', '#ff6ec7', '#12c2e9']
]
