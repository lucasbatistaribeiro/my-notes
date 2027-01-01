/**
 * O arquivo .timeline: a lista de páginas, no formato dos cartões de um canvas. Campos desconhecidos são mantidos.
 * A posição de cada uma vem da data, então não há x nem y.
 */
import { OpenDoc, SnapshotDoc } from '../ui/open-doc'
import type { OpenFile } from '../ui/open-file'

export interface TimelineItem {
  id: string
  type: string
  file?: string
  /** Escritas à mão nesta timeline. Valem mais que as propriedades da página. */
  date?: string
  end?: string
  /** As propriedades com a data desta página, quando ela veio de uma base. Sem elas, valem as da timeline. */
  startKey?: string
  /** null: sem fim. */
  endKey?: string | null
  /** O id da base que trouxe a página. Sem ele, ela foi adicionada sozinha ou por uma pasta. */
  base?: string
  [extra: string]: unknown
}
/** Um período marcado na pista, como "Era espacial, de 1957 a 1975". */
export interface TimelineMark {
  id: string
  name: string
  /** O mesmo valor da cor de um post-it. */
  color: string
  start: string
  /** Sem fim, é um ponto: só a linha e a bandeira. */
  end?: string
  /** false: só as linhas e as bandeiras, sem a área colorida. */
  background?: boolean
  [extra: string]: unknown
}
/** Uma base que já trouxe páginas para cá. */
export interface TimelineBase {
  id: string
  file: string
  /** As propriedades que os cartões das páginas dela não mostram. Uma propriedade nova aparece. */
  hiddenProps?: string[]
  [extra: string]: unknown
}
export interface TimelineData {
  nodes: TimelineItem[]
  bases?: TimelineBase[]
  marks?: TimelineMark[]
  /** As propriedades que têm a data. Sem elas, o app procura pelos nomes mais comuns. */
  startKey?: string
  endKey?: string
  /** O mesmo que o de uma base, para as páginas que não vieram de nenhuma. */
  hiddenProps?: string[]
  [extra: string]: unknown
}

export function parseTimeline(text: string): TimelineData {
  const data = text.trim() ? JSON.parse(text) : {}
  const nodes = data?.nodes ?? []
  if (typeof data !== 'object' || data === null || Array.isArray(data) || !Array.isArray(nodes) || nodes.some((node) => typeof node?.id !== 'string'))
    throw new Error('O arquivo não é uma timeline')
  return { ...data, nodes }
}

/** A timeline aberta. */
export class TimelineDoc extends SnapshotDoc<TimelineData> {
  constructor(file: OpenFile) {
    super(file, parseTimeline(file.text))
  }

  static of(file: OpenFile, known?: TimelineDoc): TimelineDoc {
    return OpenDoc.reuse(file, known, () => new TimelineDoc(file))
  }

  protected serialize(data: TimelineData) {
    return JSON.stringify(data, null, '\t')
  }

  /** same: continua o passo anterior, e desfazer volta os dois juntos. */
  apply(data: TimelineData, same = false) {
    this.commit(data, same)
  }

  /** Um campo vazio sai do arquivo. */
  change(id: string, fields: Partial<TimelineItem>) {
    this.apply({ ...this.data, nodes: this.data.nodes.map((node) => (node.id === id ? { ...node, ...fields } : node)) })
  }
}
