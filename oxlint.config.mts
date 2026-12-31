/**
 * Três conferências, e só elas: promessas soltas, dependências de hooks e quem pode importar de quem.
 * É o oxlint e não o ESLint porque o ESLint ainda não lê o TypeScript 7 do projeto.
 */
import { defineConfig, type OxlintConfig } from 'oxlint'

/** De onde cada pasta de src pode importar. É a tabela do AGENTS.md. */
const ALLOWED: Record<string, string[]> = {
  vault: [],
  sync: [],
  platform: ['vault'],
  ui: ['vault', 'platform'],
  editor: ['ui', 'vault'],
  canvas: ['ui', 'vault', 'platform', 'editor'],
  timeline: ['ui', 'vault', 'platform', 'editor'],
  base: ['ui', 'vault', 'platform', 'editor'],
  pdf: ['ui', 'vault', 'platform', 'editor'],
  image: ['ui', 'vault', 'platform', 'editor'],
  app: ['vault', 'sync', 'platform', 'ui', 'editor', 'canvas', 'timeline', 'base', 'pdf', 'image']
}

/** Desvios conhecidos, que não devem ser copiados. Cada arquivo libera só a pasta que ele já usa. */
const KNOWN: { files: string[]; area: string; also: string[] }[] = [
  { files: ['src/vault/markdown-links.ts'], area: 'vault', also: ['editor'] },
  { files: ['src/vault/open-file.ts'], area: 'vault', also: ['platform'] },
  { files: ['src/ui/NoteCard.tsx'], area: 'ui', also: ['editor'] },
  { files: ['src/timeline/Timeline.tsx'], area: 'timeline', also: ['canvas', 'base'] },
  { files: ['Base.tsx', 'base-pages.ts', 'columns.ts', 'dialogs.tsx', 'expression.ts', 'number-format.ts'].map((name) => `src/base/${name}`), area: 'base', also: ['timeline'] }
]

const SANDBOX = { regex: '^(electron|node:.*)$', message: 'A tela roda em sandbox: não importa electron nem módulos node:. Peça ao Electron por platform.' }

/** A regra de uma pasta: tudo o que não está na lista dela fica de fora. Uma regra mais abaixo troca a de cima por inteiro. */
function imports(area: string, also: string[] = []): NonNullable<OxlintConfig['rules']> {
  const allowed = [...ALLOWED[area], ...also]
  const banned = Object.keys(ALLOWED).filter((other) => other !== area && !allowed.includes(other))
  const patterns = banned.length ? [SANDBOX, { regex: `^\\.\\./(${banned.join('|')})(/|$)`, message: `src/${area} só importa de: ${allowed.join(', ') || 'nenhuma outra pasta de src'}.` }] : [SANDBOX]
  return { 'no-restricted-imports': ['error', { patterns }] }
}

export default defineConfig({
  plugins: ['typescript', 'react'],
  categories: { correctness: 'off' },
  options: { typeAware: true },
  rules: {
    'typescript/no-floating-promises': 'error',
    'react/exhaustive-deps': 'error',
    'react/rules-of-hooks': 'error'
  },
  overrides: [
    {
      files: ['src/**'],
      rules: {
        'no-restricted-imports': ['error', { patterns: [SANDBOX] }],
        'no-restricted-properties': ['error', { object: 'window', property: 'mynotes', message: 'A tela fala com o Electron só por platform.' }]
      }
    },
    ...Object.keys(ALLOWED).map((area) => ({ files: [`src/${area}/**`], rules: imports(area) })),
    ...KNOWN.map(({ files, area, also }) => ({ files, rules: imports(area, also) })),
    // É aqui que a ponte do preload vira platform.
    { files: ['src/platform/**'], rules: { 'no-restricted-properties': 'off' } },
    {
      files: ['electron/**'],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            patterns: [
              { regex: '^(\\.\\./)+src/(app|base|canvas|editor|image|pdf|timeline|ui)(/|$)', message: 'O processo principal só importa de src/vault, src/sync e src/platform/types.' },
              { regex: '^(\\.\\./)+src/platform(/index)?$', message: 'Do contrato com a tela, o processo principal só importa os tipos: src/platform/types.' }
            ]
          }
        ]
      }
    }
  ]
})
