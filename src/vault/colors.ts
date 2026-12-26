/**
 * As cores dos post-its, dos grupos e das capas: a do tema claro e a do escuro, mais apagada.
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
