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
