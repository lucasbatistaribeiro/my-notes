/**
 * O texto das páginas de uma timeline, lido aos poucos: só o dos cartões perto da frente.
 * As datas vêm do índice, então não é preciso ler o texto de todas as páginas para pôr a timeline em ordem.
 */

/** Quantos textos são lidos ao mesmo tempo. */
const AT_ONCE = 8
/** Quantos textos ficam guardados. Passando disso, saem os lidos há mais tempo que não estão em uso. */
const KEEP = 300

export interface Wanted {
  path: string
  /** Muda quando o arquivo muda: é o sinal para ler o texto de novo. */
  stamp: string
}
export interface LazyTexts {
  /** Como ler um texto. Pode ser trocada: vale a de agora. */
  read: (path: string) => Promise<string>
  /** Chamada a cada texto que chega. */
  onChange: () => void
  /** O último texto lido. undefined: ainda não foi lido. null: o arquivo não pôde ser lido. */
  get(path: string): string | null | undefined
  /** As páginas cujo texto interessa agora, da mais importante para a menos. */
  want(pages: Wanted[]): void
}

export function lazyTexts(read: LazyTexts['read'], atOnce = AT_ONCE, keep = KEEP): LazyTexts {
  /** stamp null: é para ler de novo. Enquanto isso, continua valendo o que se tem. */
  const texts = new Map<string, { text: string | null; stamp: string | null }>()
  const reading = new Set<string>()
  let wanted: Wanted[] = []

  /** Os que sobram saem, a começar pelos lidos há mais tempo. Os que estão em uso ficam. */
  const trim = () => {
    if (texts.size <= keep) return
    const inUse = new Set(wanted.map(({ path }) => path))
    for (const path of texts.keys()) {
      if (texts.size <= keep) return
      if (!inUse.has(path)) texts.delete(path)
    }
  }
  const pump = () => {
    for (const { path, stamp } of wanted) {
      if (reading.size >= atOnce) return
      // Uma que mudou durante a leitura é lida de novo quando a leitura acabar.
      if (reading.has(path) || texts.get(path)?.stamp === stamp) continue
      reading.add(path)
      void self
        .read(path)
        .catch(() => null)
        .then((text) => {
          reading.delete(path)
          // Vai para o fim da fila: é o lido mais recente.
          texts.delete(path)
          texts.set(path, { text, stamp })
          trim()
          self.onChange()
          pump()
        })
    }
  }
  const self: LazyTexts = {
    read,
    onChange: () => {},
    get: (path) => texts.get(path)?.text,
    want(pages) {
      wanted = pages
      // Um arquivo que não pôde ser lido ganha outra chance quando o cartão volta a interessar.
      for (const { path } of pages) {
        const known = texts.get(path)
        if (known?.text === null && !reading.has(path)) known.stamp = null
      }
      pump()
    }
  }
  return self
}
