/** O texto da busca: palavras, #tag e path:. O controle de pasta lê e escreve neste mesmo texto. */
export interface SearchQuery {
  words: string[]
  tags: string[]
  /** O que veio depois de cada path:. Com "/" no começo, conta a partir da raiz do cofre. */
  paths: string[]
}

/** path:Projetos ou path:"Pasta com espaço". As aspas ainda abertas valem até o fim. */
const PATH = /(^|\s)path:(?:"((?:\\"|[^"])*)"?|(\S*))/giu
const TAG = /(^|\s)#([\p{L}\p{N}_/-]+)/gu

export function readSearch(text: string): SearchQuery {
  const paths: string[] = []
  const tags: string[] = []
  // O path: sai antes, porque o nome de uma pasta pode ter " #".
  const words = text
    .replace(PATH, (_, space: string, quoted?: string, bare?: string) => {
      const path = (quoted?.replaceAll('\\"', '"') ?? bare ?? '').replaceAll('\\', '/')
      if (path) paths.push(path)
      return space
    })
    .replace(TAG, (_, space: string, tag: string) => {
      tags.push(tag.toLowerCase())
      return space
    })
  return { words: words.match(/[\p{L}\p{N}]+/gu) ?? [], tags, paths }
}

/** A pasta inteira que o path: escolhe, ou null se ele é só um pedaço do caminho. */
export const folderIn = (path: string) => (/^\/.+\/$/.test(path) ? path.slice(1, -1) : null)

/** Troca o filtro de pasta e mantém o resto do texto. Sem pasta, busca no cofre todo. */
export function withFolder(text: string, folder: string | null) {
  const rest = text.replace(PATH, '$1').replace(/\s+/g, ' ').trim()
  return folder === null ? rest : `path:"/${folder.replaceAll('"', '\\"')}/" ${rest}`
}
