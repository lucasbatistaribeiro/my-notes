/** Quais painéis cabem na janela sem espremer o que está aberto. */

export type Side = 'left' | 'right'
export interface PanelRoom {
  /** O que sobra da janela para os painéis e o conteúdo, sem a barra dos cofres e os espaços fixos. */
  room: number
  /** O menor espaço do conteúdo. */
  least: number
  /** A largura de cada painel, com o espaço ao lado. null: a pessoa o fechou. */
  left: number | null
  right: number | null
  /** O último que a pessoa abriu, que aparece mesmo apertado. */
  asked: Side | null
}

/** Numa janela estreita, um painel dá lugar ao outro, e volta quando há espaço. */
export function panelsThatFit({ room, least, left, right, asked }: PanelRoom): Record<Side, boolean> {
  const fits = (width: number) => room - width >= least
  if (left !== null && right !== null && fits(left + right)) return { left: true, right: true }
  const keeps = { left: left !== null && (asked === 'left' || fits(left)), right: right !== null && (asked === 'right' || fits(right)) }
  // Entre os dois, fica o pedido por último. Sem pedido, o da direita, que só abre quando alguém quer.
  if (keeps.left && keeps.right) return asked === 'left' ? { left: true, right: false } : { left: false, right: true }
  return keeps
}
