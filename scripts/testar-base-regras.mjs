// As regras das bases, dos links e da interface, sem abrir o app: expressões, filtros, o que é gravado no arquivo e os valores de design.
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { rolldown } from 'rolldown'
import { parse } from 'yaml'

const here = dirname(fileURLToPath(import.meta.url))
const out = mkdtempSync(join(tmpdir(), 'my-notes-regras-'))
const entry = 'regras'
const src = (name) => JSON.stringify(join(here, '../src', name).replaceAll('\\', '/'))
const bundle = await rolldown({
  input: entry,
  plugins: [
    {
      name: 'entrada',
      resolveId: (id) => (id === entry ? id : null),
      load: (id) =>
        id === entry
          ? `export * from ${src('base/expression.ts')}; export * from ${src('base/filters.ts')}; export * from ${src('base/base-doc.ts')}; export * from ${src('base/columns.ts')}; export * from ${src('base/rows.ts')}; export * from ${src('timeline/dates.ts')}; export * from ${src('base/differences.ts')}; export * from ${src('base/number-format.ts')}; export * from ${src('vault/vault-look.ts')}; export * from ${src('vault/links.ts')}; export * from ${src('vault/cover.ts')}; export * from ${src('vault/properties.ts')}; export * from ${src('vault/search.ts')}; export * as palettes from ${src('vault/colors.ts')}`
          : null
    }
  ]
})
await bundle.write({ file: join(out, 'regras.mjs'), format: 'esm' })
const { palettes, parseExpression, evaluate, toText, passes, readFilter, readCondition, writeCondition, sourceOf, withShared, withSource, demands, BaseDoc, parseBase, LinkResolver, LinkUpdater, changeNote, putProperty, readSearch, folderIn, withFolder, tryColumn, imageIn, compare, applyChanges, revertChanges, formatNumber, toPercent, fromPercent, sorted, rowKeeper, shownAt, typesOf, yearsOf, storedYear, parseMoment, textOf, validLook, makeGradient, lookOf, lookCss } = await import(
  pathToFileURL(join(out, 'regras.mjs')).href
)
rmSync(out, { recursive: true, force: true })

let failed = 0
const check = (name, ok, detail = '') => {
  if (!ok) failed++
  console.log(`${ok ? 'ok   ' : 'FALHA'} ${name}${ok ? '' : ` ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`)
}

// Uma página de exemplo
const prop = (key, type, value) => ({ key, type, value })
const page = (path, props, more = {}) => ({ path, size: 2048, mtime: new Date(2026, 5, 10, 15, 30).getTime(), ctime: new Date(2026, 0, 2).getTime(), tags: [], links: [], props, ...more })
const duna = page(
  'Livros/Ficção/Duna.md',
  [prop('nota', 'number', 9), prop('status', 'text', 'lido'), prop('título longo', 'text', 'Duna'), prop('lido', 'check', true), prop('quando', 'date', '2026-01-31'), prop('gêneros', 'list', ['ficção', 'épico']), prop('autor', 'text', '[[Frank Herbert|Frank]]'), prop('vazio', 'text', null), prop('preço', 'number', 40), prop('file', 'text', 'x')],
  { tags: ['livro/ficção', 'bom'], links: ['Frank Herbert'] }
)
const frank = page('Pessoas/Frank Herbert.md', [prop('país', 'text', 'EUA')])
const pages = new Map([duna, frank].map((item) => [item.path, item]))
const formulas = new Map(Object.entries({ dobro: 'nota * 2', quatro: 'formula.dobro * 2', laço: 'formula.laço + 1', errada: 'nota +' }).map(([name, text]) => {
  try {
    return [name, parseExpression(text)]
  } catch (error) {
    return [name, error]
  }
}))
const scope = {
  page: duna,
  self: page('Bases/Livros.base', []),
  formulas,
  resolve: (target) => [...pages.keys()].find((path) => path.toLowerCase().endsWith(`${target.toLowerCase().replace(/\.md$/, '')}.md`)) ?? null,
  pageAt: (path) => pages.get(path)
}
const value = (text) => {
  try {
    const result = evaluate(parseExpression(text), scope)
    return typeof result === 'object' && result !== null ? toText(result) : result
  } catch (error) {
    return `erro: ${error.message}`
  }
}
const all = (name, cases) => {
  const wrong = Object.entries(cases).filter(([text, wanted]) => value(text) !== wanted)
  check(name, !wrong.length, wrong.map(([text, wanted]) => `${text} deu ${JSON.stringify(value(text))} e não ${JSON.stringify(wanted)}`).join('; '))
}

all('contas e prioridade', { '1 + 2 * 3': 7, '(1 + 2) * 3': 9, '-2 + 5': 3, '7 % 4': 3, '10 / 4 / 5': 0.5, 'nota * 2 + 1': 19, 'vazio + 1': null, '"a" + 1': 'a1' })
all('comparações', { 'nota > 8': true, 'nota >= 9 && nota < 10': true, 'nota == "9"': true, 'status != "lido"': false, 'sumiu == null': true, 'sumiu > 1': false, 'sumiu < 1': false, 'sumiu != "x"': true, '!sumiu': true, 'false || nota == 9': true })
all('nomes de propriedades', { 'note.nota': 9, 'note["título longo"]': 'Duna', 'note["file"]': 'x', 'preço': 40, 'file.properties.nota': 9 })
all('arquivo', {
  'file.name': 'Duna.md', 'file.basename': 'Duna', 'file.ext': 'md', 'file.folder': 'Livros/Ficção', 'file.size': 2048, 'this.file.folder': 'Bases',
  'file.inFolder("Livros")': true, 'file.inFolder("Livro")': false, 'file.inFolder("livros/ficção/")': true, 'file.hasTag("livro")': true, 'file.hasTag("#bom")': true, 'file.hasTag("liv")': false, 'file.hasTag("x", "bom")': true,
  'file.hasLink("Frank Herbert")': true, 'file.hasLink("Duna")': false, 'file.hasProperty("nota")': true, 'file.tags.contains("#bom")': true
})
all('textos', { 'status.contains("li")': true, 'sumiu.contains("a")': false, 'sumiu.isEmpty()': true, 'vazio.isEmpty()': true, 'status.isEmpty()': false, 'status.startsWith("l")': true, '"a:b:c".replace(/:/, "-")': 'a-b:c', '"a:b:c".replace(":", "-")': 'a-b-c', '"hello world".title()': 'Hello World', '"a,b,c".split(",", 2)': 'a, b', '/^li/.matches(status)': true, 'status.length': 4 })
all('listas', { 'note["gêneros"].contains("épico")': true, '[1,2,3,4].filter(value > 2)': '3, 4', '[1,2].map(value + index)': '1, 3', '[1,2,3].reduce(acc + value, 0)': 6, '[3,1,2].sort()[0]': 1, '[1,[2,[3]]].flat().length': 3, '[1,1,2].unique().length': 2, 'list("a").length': 1, '[1,2,3].slice(1).join("-")': '2-3' })
all('números', { '(2.5).round()': 3, '(2.3333).round(2)': 2.33, '(1.005).round(2)': 1.01, '(3.14159).toFixed(2)': '3.14', 'max(1, nota, 3)': 9, 'number("3.4")': 3.4, 'number(true)': 1 })
all('datas', {
  'quando + "1M"': '2026-02-28', 'quando + "1d"': '2026-02-01', 'date("2024-12-01") + "1M" + "4h" + "3m"': '2025-01-01 04:03:00', 'quando > "2026-01-01"': true, 'quando == date("2026-01-31")': true, 'quando.year': 2026, 'quando.format("DD/MM/YYYY")': '31/01/2026',
  '(date("2026-02-01") - quando).days': 1, 'file.mtime > date("2026-06-10")': true, 'file.mtime.date() == date("2026-06-10")': true, 'now() - "1d" < now()': true, 'quando.format("[dia] D")': 'dia 31', 'date("2026-02-31")': 'erro: "2026-02-31" não é uma data', "duration('5h') * 2 > '9h'": true
})
all('links', { 'autor == link("Frank Herbert")': true, 'autor.asFile().país': 'EUA', 'autor.contains("Frank")': true, 'link("x", "y")': 'y', 'autor == file("Pessoas/Frank Herbert.md")': true })
all('if e fórmulas', { 'if(nota > 5, "bom", "ruim")': 'bom', 'if(sumiu, 1)': null, 'formula.quatro': 36, 'formula.laço': 'erro: A fórmula "laço" depende dela mesma', 'formula.errada': 'erro: A expressão está incompleta', 'formula.outra': 'erro: A fórmula "outra" não existe' })
all('o que não existe avisa', { 'html("a")': 'erro: html() ainda não funciona no My Notes', 'file.backlinks': 'erro: file.backlinks ainda não funciona no My Notes', 'nota +': 'erro: A expressão está incompleta', 'nota ==== 1': 'erro: Não esperava "=="', 'constructor.constructor("return 1")()': 'erro: Isso não é uma função', '"a".constructor': null, 'file.__proto__': null })
check('uma expressão funda demais avisa', value(`${'('.repeat(5000)}1${')'.repeat(5000)}`) === 'erro: A expressão é longa demais', value(`${'('.repeat(5000)}1${')'.repeat(5000)}`))

// Filtros
const problems = new Map()
const pass = (data) => passes(readFilter(data), scope, problems)
check('sem filtro, tudo passa', pass(undefined) && pass({ and: [] }))
check('todas, qualquer uma e nenhuma', pass({ and: ['nota > 1', 'lido == true'] }) && !pass({ and: ['nota > 1', 'nota > 100'] }) && pass({ or: ['nota > 100', 'nota > 1'] }) && !pass({ not: ['nota > 100', 'nota > 1'] }) && pass({ not: ['nota > 100'] }))
check('o exemplo do Obsidian', pass({ or: ['file.hasTag("tag")', { and: ['file.hasTag("livro")', 'file.hasLink("Frank Herbert")'] }, { not: ['file.hasTag("livro")', 'file.inFolder("Leitura")'] }] }))
check('nenhum problema até aqui', !problems.size, [...problems])
check('uma condição com erro avisa e não esconde nada', pass({ and: ['html("x")', 'nota > 1'] }) && !pass({ and: ['html("x")', 'nota > 100'] }) && pass({ not: ['nota +'] }) && problems.size === 2, [...problems])
let wrong = ''
try {
  readFilter({ xor: ['a'] })
} catch (error) {
  wrong = error.message
}
check('um grupo desconhecido dá erro', wrong.includes('xor'))

const conditions = [
  [{ id: 'note.status', op: 'is', value: 'lido' }, 'text', 'status == "lido"'],
  [{ id: 'note.status', op: 'hasNot', value: 'a "b"' }, 'text', '!status.contains("a \\"b\\"")'],
  [{ id: 'note.título longo', op: 'starts', value: 'D' }, 'text', 'note["título longo"].startsWith("D")'],
  [{ id: 'note.file', op: 'filled', value: '' }, 'text', '!note["file"].isEmpty()'],
  [{ id: 'note.nota', op: 'gte', value: '-3' }, 'number', 'nota >= -3'],
  [{ id: 'note.quando', op: 'lt', value: '2026-01-01' }, 'date', 'quando < date("2026-01-01")'],
  [{ id: 'note.lido', op: 'off', value: '' }, 'check', 'lido != true'],
  [{ id: 'file.mtime', op: 'is', value: '2026-06-10' }, 'date', 'file.mtime.date() == date("2026-06-10")'],
  [{ id: 'file.name', op: 'has', value: 'x' }, 'text', 'file.basename.contains("x")'],
  [{ id: 'file.folder', op: 'out', value: 'A/B' }, 'folder', '!file.inFolder("A/B")'],
  [{ id: 'file.tags', op: 'has', value: 'livro' }, 'tags', 'file.hasTag("livro")'],
  [{ id: 'formula.dobro', op: 'gt', value: '3' }, 'number', 'formula.dobro > 3']
]
for (const [condition, kind, text] of conditions)
  if (writeCondition(condition, kind) !== text || JSON.stringify(readCondition(text)) !== JSON.stringify(condition)) check(`ida e volta de ${text}`, false, [writeCondition(condition, kind), readCondition(text)])
check('as condições vão e voltam do texto', true)
check('o resto fica como foi escrito', ['nota > 1 && lido', 'file.hasTag("a", "b")', 'nota + 1 > 2', '!nota', 'file.name == "a"', '-nota'].every((text) => readCondition(text) === null))

const mixed = readFilter({ and: ['file.ext == "md"', 'file.inFolder("Livros")', 'nota > 1'] })
check('acha de onde vêm as páginas', JSON.stringify(sourceOf(mixed)) === '{"folders":["Livros"],"tags":[],"onlyPages":true,"rest":["nota > 1"]}', sourceOf(mixed))
check('e troca sem perder os outros filtros', JSON.stringify(withSource(mixed, { tag: 'bom' }).items) === '["file.ext == \\"md\\"","file.hasTag(\\"bom\\")","nota > 1"]')
check('com "qualquer uma", o filtro antigo vira um grupo', JSON.stringify(withSource(readFilter({ or: ['a', 'b'] }), { folder: 'X' }).items.at(-1)) === '{"join":"or","items":["a","b"]}')
check('uma página nova já cumpre os filtros simples', JSON.stringify(demands(mixed, readFilter({ and: ['status == "ler"', 'lido != true'] })).map(({ id, value }) => [id, value])) === '[["file.folder","Livros"],["note.status","ler"]]')

// O arquivo
const original = `# minha base
filters:
  and:
    - file.hasTag("livro") # só livros
formulas:
  dobro: nota * 2
properties:
  note.nota:
    displayName: Nota
views:
  - type: table
    name: Lidos
    groupBy:
      property: status
      direction: ASC
    order:
      - file.name
      - note.nota
      - formula.dobro
    sort:
      - property: nota
        direction: DESC
    columnSize:
      note.nota: 90
    novidade: 1
  - type: cards
    name: Capas
`
let written = original
const doc = new BaseDoc({ text: original, edit: (get) => (written = get()) })
const view = () => doc.data.views[0]
check('lê a base do Obsidian', view().columns.join() === 'file.name,note.nota,formula.dobro' && view().sort[0].down && view().widths.get('note.nota') === 90 && doc.data.labels.get('note.nota') === 'Nota' && doc.data.views.length === 2 && view().missing.length === 1 && !doc.data.views[1].missing.length, doc.data)
doc.setSort(0, [{ id: 'note.nota', down: false }])
check('uma mudança mexe só no trecho dela', written === original.replace('direction: DESC', 'direction: ASC'), written)
await doc.undo()
check('desfazer devolve o texto original', written === original, written)
await doc.redo()
await doc.undo()
doc.setWidth(0, 'note.nota', 120.4)
doc.setWidth(0, 'file.name', 300)
check('as larguras usam a chave que já existe', written.includes('note.nota: 120\n      file.name: 300'), written)
doc.addColumn(0, 'note.páginas', 'number')
check('uma coluna nova guarda o tipo', written.includes('      - páginas\n') && doc.data.types.get('note.páginas') === 'number', written)
doc.setFilter(0, { join: 'and', items: ['a'] }, 'filtro')
doc.setFilter(0, { join: 'and', items: ['ab'] }, 'filtro')
await doc.undo()
check('letras seguidas são um passo só', view().filter.items.length === 0, view().filter)
check('comentários e opções desconhecidas ficam', written.includes('# minha base') && written.includes('# só livros') && written.includes('novidade: 1') && written.includes('groupBy:'))

// Uma página que muda de nome entre a mudança e o desfazer
{
  const memory = {}
  const moved = new BaseDoc({ text: original, edit() {}, memory })
  const [first, other] = [moved.follow('P/A.md'), moved.follow('Q/A.md')]
  memory.moves = [['P/A.md', 'P/B.md'], ['P', 'R']]
  const late = moved.follow('P/A.md')
  check('o caminho de uma página acompanha as mudanças de nome e de pasta', first() === 'R/B.md' && first() === 'R/B.md' && other() === 'Q/A.md', [first(), other()])
  memory.moves.push(['R/B.md', 'C.md'])
  check('só as que vieram depois dela', first() === 'C.md' && late() === 'P/A.md', [first(), late()])
}

// Visualizações
let many = original
const book = new BaseDoc({ text: original, edit: (get) => (many = get()) })
const viewNames = () => book.data.views.map(({ name }) => name).join()
check('duplicar leva tudo o que a visualização tem', book.duplicateView(0) === 1 && viewNames() === 'Lidos,Lidos 2,Capas' && many.split('novidade: 1').length === 3 && many.split('groupBy:').length === 3, many)
book.setFilter(1, { join: 'and', items: ['nota > 1'] })
book.setSort(1, [])
book.setColumns(1, ['file.name'])
check('cada uma tem os seus filtros, a sua ordem e as suas colunas', !book.data.views[0].filter.items.length && book.data.views[0].sort.length === 1 && book.data.views[0].columns.length === 3 && book.data.views[1].filter.items.length === 1 && !book.data.views[1].sort.length && book.data.views[1].columns.length === 1, many)
check('duplicar de novo não repete o nome', book.duplicateView(1) === 2 && viewNames() === 'Lidos,Lidos 2,Lidos 3,Capas', viewNames())
book.removeView(2)
book.removeView(1)
check('excluir as cópias devolve o texto original', many === original, many)
book.renameView(1, 'Capas: todas')
check('renomear mexe só no nome', many === original.replace('name: Capas', 'name: "Capas: todas"'), many)
check('uma nova fica no fim, com as colunas pedidas', book.addView('table', ['file.name', 'note.nota']) === 2 && many.endsWith('  - type: table\n    name: Tabela\n    order:\n      - file.name\n      - nota\n'), many)
for (let i = 0; i < 3; i++) book.removeView(0)
check('a última não pode ser excluída', book.data.views.length === 1 && viewNames() === 'Tabela', many)
while (book.canUndo) await book.undo()
check('e tudo pode ser desfeito', many === original, many)
new BaseDoc({ text: '', edit: (get) => (many = get()) }).addView('table', ['file.name'])
check('num arquivo vazio, a visualização que aparece também é gravada', parseBase(many).views.map(({ name }) => name).join() === 'Tabela,Tabela 2', many)

// Fórmulas
const withFormulas = original.replace('dobro: nota * 2', 'dobro: nota * 2 # vezes\n  "a: b": |-\n    if(nota > 5,\n      1)').replace('    novidade: 1', '      formula.dobro: 70\n    novidade: 1').replace('        direction: DESC\n', '        direction: DESC\n      - property: formula.dobro\n        direction: ASC\n').replace('properties:', 'properties:\n  formula.dobro:\n    displayName: Vezes')
let math = withFormulas
const mathDoc = new BaseDoc({ text: withFormulas, edit: (get) => (math = get()) })
check('o texto das fórmulas é o do arquivo', mathDoc.data.formulaTexts.get('dobro') === 'nota * 2' && mathDoc.data.formulaTexts.get('a: b') === 'if(nota > 5,\n  1)', [...mathDoc.data.formulaTexts])
mathDoc.setFormula(0, 'dobro', 'nota * 3')
check('mudar uma fórmula não mexe no resto', math === withFormulas.replace('nota * 2', 'nota * 3'), math)
mathDoc.setFormula(1, 'a: b', 'if(x, "é: #1",\n  2)')
check('uma fórmula com sinais e linhas volta igual', parseBase(math).formulaTexts.get('a: b') === 'if(x, "é: #1",\n  2)' && !(parseBase(math).formulas.get('a: b') instanceof Error), math)
mathDoc.setFormula(1, 'nova conta', 'nota + 1')
check('uma nova vira coluna só na visualização aberta', math.includes('  nova conta: nota + 1\n') && mathDoc.data.views[1].columns.join() === 'file.name,formula.nova conta' && mathDoc.data.views[0].columns.length === 3, math)
mathDoc.removeFormula('nova conta')
mathDoc.removeFormula('a: b')
mathDoc.removeFormula('dobro')
check('excluir tira a fórmula e tudo o que era dela', !/formula|dobro|Vezes|nova conta/.test(math) && ['# minha base', 'novidade: 1', 'groupBy:', 'note.nota: 90', 'property: nota', 'displayName: Nota'].every((text) => math.includes(text)), math)
while (mathDoc.canUndo) await mathDoc.undo()
check('e tudo pode ser desfeito', math === withFormulas, math)
new BaseDoc({ text: '', edit: (get) => (math = get()) }).setFormula(0, 'x', '1 + 1')
check('num arquivo vazio, a fórmula e a visualização são gravadas', parseBase(math).formulaTexts.get('x') === '1 + 1' && parseBase(math).views[0].columns.join() === 'file.name,formula.x', math)
const tried = (id) => tryColumn(id, [{ ...scope, page: frank }, scope])
check('testar uma fórmula acha o primeiro resultado', tried('formula.dobro').result?.path === duna.path && tried('formula.dobro').result.value === 18, tried('formula.dobro'))
check('e o erro, quando ela não dá certo', tried('formula.laço').error?.message.includes('depende dela mesma') && !tried('formula.laço').result && !!tried('formula.errada').error, tried('formula.laço'))

// Cards
const gallery = 'views:\n  - type: cards\n    name: Filmes\n    image: note.cartaz\n    imageFit: contain\n    imageAspectRatio: 1.5\n    cardSize: 180\n    order: [file.name]\n  - type: cards\n    name: Simples\n  - type: map\n    name: Mapa\n    coordinates: note.local\n'
const [films, simple, map] = parseBase(gallery).views
check('lê as opções dos cards do Obsidian', JSON.stringify(films.cards) === '{"image":"note.cartaz","contain":true,"ratio":1.5,"size":180}' && !films.missing.length && simple.cards.image === null, films)
check('um formato desconhecido avisa', map.missing.join() === 'o formato "map"', map.missing)
let galleryText = gallery
const galleryDoc = new BaseDoc({ text: gallery, edit: (get) => (galleryText = get()) })
galleryDoc.setLayout(2, 'cards')
galleryDoc.setLayout(0, 'table')
check('trocar o formato não tira as outras opções', galleryText === gallery.replace('type: map', 'type: X').replace('type: cards', 'type: table').replace('type: X', 'type: cards').replace('[file.name]', '[ file.name ]'), galleryText)
check('a imagem de um valor, só se for do cofre', imageIn('![[A/x.png|100]]') === 'A/x.png' && imageIn(' x.JPG ') === 'x.JPG' && imageIn('https://a.b/x.png') === null && imageIn('[[Nota]]') === null)

const empty = new BaseDoc({ text: '', edit: (get) => (written = get()) })
check('um arquivo vazio é uma base com o nome das páginas', empty.data.views[0].columns.join() === 'file.name')
empty.setColumns(0, ['file.name', 'note.file.x', 'note.a'])
check('e ganha uma tabela na primeira mudança', written === 'views:\n  - type: table\n    name: Tabela\n    order:\n      - file.name\n      - note.file.x\n      - a\n' && parseBase(written).views[0].columns.join() === 'file.name,note.file.x,note.a', written)
const errors = ['- a\n', 'views: 3\n', 'a: [1\n', 'filters:\n  xor: []\n', 'views:\n  - 1\n'].map((text) => {
  try {
    parseBase(text)
    return false
  } catch {
    return true
  }
})
check('um arquivo errado dá erro', errors.every(Boolean), errors)

// Textos procurados em outros tipos, e contas sem resultado
const mixedProblems = new Map()
const numbered = { ...scope, page: page('n.md', [prop('preço', 'number', 42), prop('feito', 'check', true), prop('quando', 'date', '2026-01-31'), prop('itens', 'list', ['abc', 'def'])]) }
const passing = (text) => passes({ join: 'and', items: [text] }, numbered, mixedProblems)
check('"contém" vale também quando a página tem um número ou uma data', !passing('note["preço"].contains("x")') && passing('note["preço"].contains("4")') && passing('!note["preço"].contains("x")') && !passing('quando.contains("2025")') && passing('quando.startsWith("2026")') && !passing('feito.contains("x")') && !passing('itens.startsWith("x")') && !passing('itens.contains("ab")') && !mixedProblems.size, [...mixedProblems])
check('dividir por zero fica vazio', ['0 / 0', '5 / 0', '-5 / 0', '5 % 0'].every((text) => evaluate(parseExpression(text), scope) === null))
const ratio = { ...scope, formulas: new Map([['r', parseExpression('a / b')]]) }
const ratios = [[0, 0], [6, 2], [0, 0], [2, 2], [1, 0], [4, 2]].map(([a, b], i) => ({ ...ratio, page: page(`${i}.md`, [prop('a', 'number', a), prop('b', 'number', b)]) }))
check('e não mistura a ordem', sorted(ratios, [{ id: 'formula.r', down: false }]).map(({ page }) => page.path[0]).join('') === '351024', sorted(ratios, [{ id: 'formula.r', down: false }]).map(({ page }) => page.path[0]).join(''))
check('um número que não é número, escrito na página, conta como vazio', evaluate(parseExpression('a.isEmpty()'), { ...scope, page: page('x.md', [prop('a', 'number', NaN)]) }) === true)

// Renomear uma pasta
const updater = new LinkUpdater(['Livros/A.md', 'Outra/B.md'], 'Livros', 'Estante')
check('renomear a pasta corrige o filtro', updater.base('- file.inFolder("Livros")\n- file.inFolder(\'Livros/Bons\')\n- "file.inFolder(\\"Livros\\")"\n- file.inFolder("Livrosx")\n') ===  '- file.inFolder("Estante")\n- file.inFolder(\'Estante/Bons\')\n- "file.inFolder(\\"Estante\\")"\n- file.inFolder("Livrosx")\n')

// Páginas escolhidas uma a uma
const picks = { folders: ['Pessoas'], pages: ['Livros/Ficção/Duna.md'] }
const byPick = withSource(readFilter({ and: ['nota > 1'] }), { chosen: picks })
check('as páginas escolhidas ficam num grupo', JSON.stringify(byPick.items[1]) === '{"join":"or","items":["file.inFolder(\\"Pessoas\\")","file.path == \\"Livros/Ficção/Duna.md\\""]}', byPick)
check('que é lido de volta, sem perder os outros filtros', JSON.stringify(sourceOf(byPick).chosen) === JSON.stringify(picks) && sourceOf(byPick).rest.join() === 'nota > 1', sourceOf(byPick))
check('trocar a origem tira o grupo', JSON.stringify(withSource(byPick, { folder: 'X' }).items) === '["file.ext == \\"md\\"","file.inFolder(\\"X\\")","nota > 1"]')
check('uma pasta só é o filtro simples', withSource(readFilter(null), { chosen: { folders: ['A'], pages: [] } }).items[1] === 'file.inFolder("A")')
const nobody = withSource(readFilter(null), { chosen: { folders: [], pages: [] } })
check('uma base do zero não tem páginas', JSON.stringify(sourceOf(nobody).chosen) === '{"folders":[],"pages":[]}' && !sourceOf(nobody).rest.length && !passes(nobody, scope, new Map()), nobody)
check('e a primeira entra no lugar', JSON.stringify(withSource(nobody, { chosen: { folders: [], pages: ['A.md'] } }).items.slice(1)) === '[{"join":"or","items":["file.path == \\"A.md\\""]}]')
const onlyPicks = (chosen) => ({ join: 'and', items: [withSource(readFilter(null), { chosen }).items[1]] })
const lets = (chosen, item) => passes(onlyPicks(chosen), { ...scope, page: item }, new Map())
check('passam as escolhidas e as das pastas', lets(picks, duna) && lets(picks, frank) && !lets({ folders: [], pages: ['Outra.md', 'E.md'] }, duna) && !lets({ folders: ['Livro', 'Outros'], pages: [] }, duna))
const paged = new LinkUpdater(['Livros/A.md'], 'Livros/A.md', "Livros/D'Arc.md")
check('renomear uma página corrige a escolha', paged.base(`- file.path == "Livros/A.md"\n- 'file.path == "Livros/A.md"'\n- file.path == "Livros/AB.md"\n`) === `- file.path == "Livros/D'Arc.md"\n- 'file.path == "Livros/D''Arc.md"'\n- file.path == "Livros/AB.md"\n`, paged.base(`- file.path == "Livros/A.md"\n- 'file.path == "Livros/A.md"'\n`))
const water = new LinkUpdater(['Copa/A.md'], 'Copa', "Copa d'água")
const cup = water.base(`- file.inFolder("Copa")\n- 'file.inFolder("Copa")' # um\n- "file.inFolder(\\"Copa\\")"\n- file.inFolder('Copa/Sub')\n- >-\n  file.inFolder("Copa")\n- file.hasLink("x")\n`)
check('um apóstrofo no nome novo não esvazia a base', cup === `- file.inFolder("Copa d'água")\n- 'file.inFolder("Copa d''água")' # um\n- "file.inFolder(\\"Copa d'água\\")"\n- file.inFolder("Copa d'água/Sub")\n- >-\n  file.inFolder("Copa d'água")\n- file.hasLink("x")\n`, cup)
const hashed = new LinkUpdater(['Copa/A.md'], 'Copa', 'Copa #1: nova').base('- file.inFolder("Copa")\n')
check('nem um sinal que o YAML leria de outro jeito', parse(hashed)[0] === 'file.inFolder("Copa #1: nova")', hashed)
check('uma base com erro fica como está', water.base('a: [1\nb: file.inFolder("Copa")\n') === 'a: [1\nb: file.inFolder("Copa")\n')

// Filtros da base toda, com a origem à parte
const origin = readFilter({ and: ['file.ext == "md"', 'file.inFolder("Livros")'] })
const tag = (text) => ({ join: 'and', items: text ? [`file.hasTag("${text}")`] : [] })
let typed = origin
let last = { join: 'and', items: [] }
for (const text of ['b', 'bo', 'bom', 'bo']) [typed, last] = [withShared(typed, last, tag(text)), tag(text)]
check('escrever uma tag no filtro da base guarda só a última', JSON.stringify(typed.items) === '["file.ext == \\"md\\"","file.inFolder(\\"Livros\\")","file.hasTag(\\"bo\\")"]', typed)
const twice = withShared(withShared(origin, tag(''), { join: 'and', items: ['file.inFolder("Livros")'] }), { join: 'and', items: ['file.inFolder("Livros")'] }, tag(''))
check('repetir a pasta da origem e tirar não muda a origem', JSON.stringify(twice) === JSON.stringify(origin), twice)
const either = { join: 'or', items: ['nota > 1', 'nota < 0'] }
const joined = withShared(origin, tag(''), either)
check('trocar o jeito de juntar mantém a origem', JSON.stringify(joined.items.at(-1)) === JSON.stringify(either) && JSON.stringify(withShared(joined, either, tag('x')).items) === JSON.stringify([...origin.items, 'file.hasTag("x")']), joined)

check('renomear a pasta também', updater.base('- file.path == "Livros/A.md"\n') === '- file.path == "Estante/A.md"\n')

// Propriedades diferentes
const compared = compare([page('a.md', [prop('nome', 'text', 'x'), prop('data', 'date', '2020-01-01'), prop('capa', 'text', 'x.png')]), page('b.md', [prop('data', 'text', 'ontem'), prop('nome', 'text', null)]), page('c.md', [prop('nome', 'text', 'z')]), page('d.md', null)])
check('acha o que só algumas páginas têm', JSON.stringify(compared) === '{"keys":["nome","data"],"differences":[{"key":"data","type":"date","types":["date","text"],"having":["a.md","b.md"],"missing":["c.md"]}],"broken":["d.md"]}', compared)
check('páginas iguais não têm diferenças', !compare([duna, { ...duna, path: 'x.md' }]).differences.length && !compare([]).differences.length)
const changes = [{ key: 'data', type: 'date', decision: 'drop' }, { key: 'nota', type: 'number', decision: 'add' }, { key: 'b', type: 'text', decision: 'keep' }]
const yamlBefore = 'a: 1 # um\ndata: {x: [1, 2]} # objeto\nb: "2"\n'
const yamlAfter = applyChanges(yamlBefore, changes)
check('apaga e cria, sem mexer no resto', yamlAfter === 'a: 1 # um\nb: "2"\nnota:\n', yamlAfter)
check('quem já tem não muda', applyChanges('nota: 5\n', changes) === 'nota: 5\n' && applyChanges('', changes) === 'nota:\n')
check('um YAML com erro não é mudado', applyChanges('a: [1\n', changes) === null)
check('desfazer volta ao que era', revertChanges(yamlAfter, yamlBefore, yamlAfter, changes) === yamlBefore)
check('e guarda o que mudou depois', revertChanges('a: 2\nnota: 7\n', yamlBefore, yamlAfter, changes) === 'a: 2\nnota: 7\ndata: {x: [1, 2]} # objeto\n' && revertChanges('a: 2\nnota:\n', yamlBefore, yamlAfter, changes) === 'a: 2\ndata: {x: [1, 2]} # objeto\n')

// Formato dos números
const shown = (value, style, decimals = null) => formatNumber(value, { style, decimals }).replaceAll('\u00a0', ' ')
const looks = [shown(1500, 'plain'), shown(1500, 'plain', 2), shown(1500, 'grouped'), shown(1234567.5, 'grouped'), shown(0.25, 'percent'), shown(0.07, 'percent'), shown(0.1234, 'percent', 1), shown(1500, 'BRL'), shown(-1500.5, 'BRL'), shown(1500, 'USD'), shown(1500, 'EUR', 0), shown(1500, 'GBP')]
check('cada formato aparece do jeito dele', looks.join(' | ') === '1500 | 1500,00 | 1.500 | 1.234.567,5 | 25% | 7% | 12,3% | R$ 1.500,00 | -R$ 1.500,50 | US$ 1.500,00 | € 1.500 | £ 1.500,00', looks)
check('a porcentagem vai e volta sem sobras', [0, 7, 14, 25, 28, 33.3, 55, 110, 0.1, -5].every((n) => toPercent(fromPercent(n)) === n) && toPercent(0.07) === 7 && fromPercent(33.3) === 0.333)
let moneyText = 'views:\n  - type: table\n    name: T\n    order:\n      - file.name\n'
const money = new BaseDoc({ text: moneyText, edit: (get) => (moneyText = get()) })
money.addColumn(0, 'note.preço', 'number', { style: 'BRL', decimals: null })
money.setFormat('formula.total', { style: 'USD', decimals: 0 })
check('o formato fica na base', moneyText.endsWith('properties:\n  preço:\n    type: number\n    format: BRL\n  formula.total:\n    format: USD\n    decimals: 0\n') && money.data.formats.get('note.preço').style === 'BRL', moneyText)
money.setFormat('formula.total', { style: 'plain', decimals: null })
check('voltar ao comum limpa o arquivo', moneyText.endsWith('preço:\n    type: number\n    format: BRL\n') && !money.data.formats.has('formula.total'), moneyText)
money.dropColumn('note.preço')
check('tirar da base tira o formato', !moneyText.includes('BRL'), moneyText)
check('um formato desconhecido não quebra', !parseBase('properties:\n  a:\n    format: XYZ\n    decimals: 99\n').formats.size)

// A aparência dos cofres
const made = Array.from({ length: 300 }, () => makeGradient())
check('todo degradê gerado pode ser guardado', made.every((look) => JSON.stringify(validLook(JSON.parse(JSON.stringify(look)))) === JSON.stringify(look)))
check('e eles são diferentes', new Set(made.map(lookCss)).size > 290)
const bornAt = (path) => lookCss(lookOf({ path, look: null }))
check('o degradê do nome é o mesmo em qualquer pasta', bornAt('C:\\a\\Notas') === bornAt('D:\\Notas\\') && bornAt('C:\\Notas') !== bornAt('C:\\Livros'))
const strange = [null, 1, [], {}, { type: 'color', color: 'red' }, { type: 'image', data: 'https://a.com/a.png' }, { type: 'image', data: 'data:image/svg+xml;base64,AAAA' }, { type: 'image', data: 'data:image/png;base64,AA"),url("http://a' }, { type: 'gradient', base: '#ffffff', spots: [] }, { type: 'gradient', base: '#ffffff', spots: [null] }, { type: 'gradient', base: 'url(x)', spots: [{ color: '#ffffff', x: 1, y: 1, size: 1 }] }]
check('uma aparência estranha é recusada', strange.every((look) => validLook(look) === null), strange.map(validLook))

// Links [texto](nota.md) ao renomear e mover
const vaultFiles = ['Alvo.md', 'A.md', 'Foto.png', 'Pasta/A.md', 'Pasta/Nota.md', 'Pasta/Minha nota.md', 'Pasta/Água.md', 'Pasta/Sub/Funda.md', 'Outra/B.md', 'Outra/Só aqui.md', 'Rep/x.md', 'Outra/x.md']
/** Move from para to e confere o texto de source, com o caminho de antes. */
const moves = (name, from, to, source, text, wanted) => {
  const result = new LinkUpdater(vaultFiles, from, to).note(text, source)
  check(`link Markdown: ${name}`, result === wanted, `\n${JSON.stringify(result)}\n${JSON.stringify(wanted)}`)
}
const stays = (name, from, to, source, text) => moves(name, from, to, source, text, text)
moves('renomear troca só o endereço', 'Pasta/Nota.md', 'Pasta/Novo.md', 'Pasta/A.md', '[Nota.md](Nota.md) [b](./Nota.md) [c](../Pasta/Nota.md) [d](Pasta/Nota.md) [e](Nota) ![f](Nota.md)', '[Nota.md](Novo.md) [b](./Novo.md) [c](../Pasta/Novo.md) [d](Pasta/Novo.md) [e](Novo) ![f](Novo.md)')
moves('# e título continuam', 'Pasta/Nota.md', 'Pasta/Novo.md', 'Pasta/A.md', `[a](Nota.md#Parte%20um "Nota.md") [b]( Nota.md 'x (y)' ) [c](<Nota.md#x y> (z))`, `[a](Novo.md#Parte%20um "Nota.md") [b]( Novo.md 'x (y)' ) [c](<Novo.md#x y> (z))`)
moves('espaço vira código, menos entre < >', 'Pasta/Nota.md', 'Pasta/É a (1) 50%.md', 'Pasta/A.md', '[a](Nota.md) [b](<Nota.md>)', '[a](É%20a%20%281%29%2050%25.md) [b](<É a (1) 50%25.md>)')
moves('o jeito de codificar continua', 'Pasta/Água.md', 'Pasta/Água é.md', 'A.md', '[a](Pasta/%C3%81gua.md) [b](Pasta/Água.md) [c](<Pasta/Água.md>)', '[a](Pasta/%C3%81gua%20%C3%A9.md) [b](Pasta/Água%20é.md) [c](<Pasta/Água é.md>)')
moves('nome com espaço', 'Pasta/Minha nota.md', 'Pasta/Sua nota.md', 'Pasta/A.md', '[a](Minha%20nota.md) [b](<Minha nota.md>) [c](Minha nota.md)', '[a](Sua%20nota.md) [b](<Sua nota.md>) [c](Minha nota.md)')
moves('mover a nota corrige os links dela', 'Pasta/A.md', 'Outra/Nova/A.md', 'Pasta/A.md', '[a](Nota.md) [b](../Alvo.md) [c](Sub/Funda.md) ![d](../Foto.png) [e](Pasta/Nota.md) [f](A.md) [g](#x) [h](Minha%20nota.md)', '[a](../../Pasta/Nota.md) [b](../../Alvo.md) [c](../../Pasta/Sub/Funda.md) ![d](../../Foto.png) [e](Pasta/Nota.md) [f](A.md) [g](#x) [h](../../Pasta/Minha%20nota.md)')
moves('da raiz para uma pasta', 'A.md', 'Outra/A2.md', 'A.md', '[a](Alvo.md) [b](Pasta/Nota.md) [c](Outra/B.md) [d](./A.md)', '[a](../Alvo.md) [b](../Pasta/Nota.md) [c](B.md) [d](./A2.md)')
moves('mover uma pasta corrige os de dentro para fora', 'Pasta', 'Outra/Pasta', 'Pasta/A.md', '[a](Nota.md) [b](../Alvo.md) [c](Sub/Funda.md) [d](Pasta/Nota.md)', '[a](Nota.md) [b](../../Alvo.md) [c](Sub/Funda.md) [d](Outra/Pasta/Nota.md)')
moves('e os de fora para dentro', 'Pasta', 'Pasta nova', 'Outra/B.md', '[a](../Pasta/Nota.md) [b](Pasta/Minha%20nota.md) [c](<../Pasta/Sub/Funda.md>) [d](../Alvo.md)', '[a](../Pasta%20nova/Nota.md) [b](Pasta%20nova/Minha%20nota.md) [c](<../Pasta nova/Sub/Funda.md>) [d](../Alvo.md)')
stays('renomear a pasta não mexe nos links entre irmãos', 'Pasta', 'Pasta nova', 'Pasta/A.md', '[a](Nota.md) [b](./Sub/Funda.md) [c](../Alvo.md)')
moves('só pelo nome', 'Outra/Só aqui.md', 'Outra/Mudou.md', 'Pasta/A.md', '[a](Só%20aqui.md)', '[a](Mudou.md)')
stays('só pelo nome, ao mudar de pasta', 'Outra/Só aqui.md', 'Rep/Só aqui.md', 'Pasta/A.md', '[a](Só%20aqui.md)')
moves('só pelo nome, que passa a se repetir', 'Outra/Só aqui.md', 'Outra/Alvo.md', 'Pasta/A.md', '[a](Só%20aqui.md)', '[a](Outra/Alvo.md)')
moves('uma nota nova na frente não rouba o link', 'Outra/B.md', 'Pasta/Alvo.md', 'Pasta/A.md', '[a](Alvo.md) [b](../Alvo.md)', '[a](../Alvo.md) [b](../Alvo.md)')
moves('entre os de mesmo nome, vale o da pasta da nota', 'Outra/x.md', 'Outra/y.md', 'Outra/B.md', '[a](x.md) [b](../Rep/x.md)', '[a](y.md) [b](../Rep/x.md)')
stays('endereços de fora, links sem arquivo e nomes parecidos', 'Pasta/Nota.md', 'Pasta/Novo.md', 'Pasta/A.md', '[a](https://x.com/Nota.md) [b](mailto:Nota.md) [c](Outra.md) [d](../../Nota.md) [e](../Nota.md) [f](/Nota.md) [g]() [h](#Nota.md) <Nota.md> [i](Nota.md.md) [j](%zzNota.md)')
stays('código, HTML e propriedades', 'Pasta/Nota.md', 'Pasta/Novo.md', 'Pasta/A.md', '---\na: "[x](Nota.md)"\n---\n`[a](Nota.md)` ``[b](Nota.md) ` ``\n\n```md\n[c](Nota.md)\n```\n\n~~~~\n[d](Nota.md)\n~~~\n[e](Nota.md)\n~~~~\n\n    [f](Nota.md)\n\n- x\n\n  ```\n  [g](Nota.md)\n  ```\n\n<!-- [h](Nota.md) -->\n\n\\[i](Nota.md)\n\n```\n[j](Nota.md)\n')
moves('imagem dentro de link, tabela, citação e lista', 'Pasta/Nota.md', 'Pasta/Novo.md', 'Pasta/A.md', '[![x](../Foto.png)](Nota.md) [![y](Nota.md)](Nota.md)\n\n| a | b |\n|---|---|\n| [a](Nota.md) | `[a](Nota.md)` |\n\n> - [a](Nota.md) [[Nota]] [[x]](Nota.md)\n', '[![x](../Foto.png)](Novo.md) [![y](Novo.md)](Novo.md)\n\n| a | b |\n|---|---|\n| [a](Novo.md) | `[a](Nota.md)` |\n\n> - [a](Novo.md) [[Novo]] [[x]](Nota.md)\n')
moves('BOM e quebras de linha misturadas', 'Pasta/Nota.md', 'Pasta/Novo.md', 'Pasta/A.md', '\uFEFF---\r\na: 1\r\n---\r\n[a](Nota.md)  \r\n```\r\n[b](Nota.md)\r\n```\r\n[c](Nota.md)\n[d](Nota.md\r\n"t")\rfim [e](Nota.md)\r\n\r\n', '\uFEFF---\r\na: 1\r\n---\r\n[a](Novo.md)  \r\n```\r\n[b](Nota.md)\r\n```\r\n[c](Novo.md)\n[d](Novo.md\r\n"t")\rfim [e](Novo.md)\r\n\r\n')
moves('BOM sem propriedades', 'Pasta/Nota.md', 'Pasta/Novo.md', 'Pasta/A.md', '\uFEFF[a](Nota.md)', '\uFEFF[a](Novo.md)')
const board = (link) => `{"nodes":[\n {"id":"1","type":"text","text":"${link}\\n\\"x\\""}], "file" : "A.md"}`
check('link Markdown: cartão de texto, a partir da pasta do canvas', new LinkUpdater([...vaultFiles, 'Pasta/Q.canvas'], 'Pasta/Q.canvas', 'Q.canvas').canvas(board('[a](Nota.md)'), 'Pasta/Q.canvas') === board('[a](Pasta/Nota.md)'))
const resolver = new LinkResolver(vaultFiles)
check('link Markdown: abrir usa a mesma regra', ['../Pasta/Minha%20nota.md#Parte%20um', 'Nota', 'Pasta/Nota.md', 'https://x.com/a%20b', 'Falta%20uma.md', '#x'].map((url) => resolver.target(url, 'Pasta/A.md')).join('|') === 'Pasta/Minha nota.md#Parte um|Pasta/Nota.md|Pasta/Nota.md|https://x.com/a%20b|Falta uma.md|#x')

// A página
const put = (text, ...change) => changeNote(text, (yaml) => putProperty(yaml, ...change))
check('a primeira propriedade cria o topo', put('texto\n', 'nota', 3, 'number') === '---\nnota: 3\n---\ntexto\n', put('texto\n', 'nota', 3, 'number'))
check('mudar uma não mexe nas outras', put('---\na:   1 # x\nb: 2\n---\nt', 'b', 5, 'number') === '---\na:   1 # x\nb: 5\n---\nt')
check('uma página com erro no topo não é mudada', put('---\na: [1\n---\nt', 'b', 5, 'number') === null)
check('sem propriedades, o topo sai', changeNote('---\na: 1\n---\nt', () => '') === 't')

// O texto da busca
const reads = (text, words, tags, paths) => {
  const got = readSearch(text)
  return check(`busca: ${text}`, JSON.stringify([got.words, got.tags, got.paths]) === JSON.stringify([words, tags, paths]), got)
}
reads('casa #Projeto/Um path:Projetos azul', ['casa', 'azul'], ['projeto/um'], ['Projetos'])
reads('path:"Pasta com espaço" casa', ['casa'], [], ['Pasta com espaço'])
reads('path:"Lista #1 100%_D\'Ávila"', [], [], ["Lista #1 100%_D'Ávila"])
reads('PATH:a path:"b c"', [], [], ['a', 'b c'])
reads('path:"ainda sem fechar', [], [], ['ainda sem fechar'])
reads('path:"com \\"aspas\\" dentro" x', ['x'], [], ['com "aspas" dentro'])
reads('path:Projetos\\Casa', [], [], ['Projetos/Casa'])
reads('casa path:', ['casa'], [], [])
reads('path:""', [], [], [])
reads('xpath:casa', ['xpath', 'casa'], [], [])
check('o controle escreve a pasta e mantém as palavras', withFolder('casa path:Outra #tag path:"mais uma"', 'Pasta com espaço') === 'path:"/Pasta com espaço/" casa #tag')
check('e a limpa', withFolder('path:"/Pasta com espaço/" casa #tag', null) === 'casa #tag' && withFolder('path:"/A/" ', null) === '')
const odd = ['Projeto', "100%_D'Ávila/Sub #2", 'com "aspas"']
check('a pasta escrita é a pasta lida', odd.every((folder) => folderIn(readSearch(withFolder('casa', folder)).paths[0]) === folder), odd.map((folder) => withFolder('casa', folder)))
check('um pedaço do caminho não é uma pasta escolhida', ['Projeto', 'Projeto/', '/Projeto', '/'].every((path) => folderIn(path) === null))

// Anos antes de Cristo e datas aproximadas
const momentIs = (text, wanted) => JSON.stringify(parseMoment(text)) === JSON.stringify(wanted)
check('lê anos aproximados', momentIs('c. 4000 a.C.', { year: -4000, about: true }) && momentIs('c.1300', { year: 1300, about: true }) && momentIs('C. 476 d.C.', { year: 476, about: true }) && momentIs('cerca de 30 a.C.', { year: -30, about: true }) && momentIs('c. 07/1796', { year: 1796, month: 7, about: true }))
check('e os muito antigos', momentIs('c. 2500000 a.C.', { year: -2500000, about: true }) && momentIs(-4000, { year: -4000 }))
check('o sinal de menos e o a.C. não se anulam', momentIs('-44 a.C.', { year: -44 }) && momentIs('44 a.C.', { year: -44 }) && momentIs('-44', { year: -44 }))
check('antes de Cristo, os bissextos são 1, 5 e 9 a.C.', !!parseMoment('29/02/1 a.C.') && !!parseMoment('29/02/5 a.C.') && !parseMoment('29/02/4 a.C.') && !parseMoment('29/02/2 a.C.') && !!parseMoment('29/02/2024') && !parseMoment('29/02/1900') && !parseMoment('0'))
check('uma palavra com c não é uma data', [parseMoment('casa'), parseMoment('c.'), parseMoment('c. casa'), parseMoment('capítulo 3'), parseMoment(20240101)].every((at) => at === null))
check('o que é escrito é lido igual', ['c. 4000 a.C.', '4000 a.C.', 'c. 1300', '476', 'c. 07/1796', '02/07/1796'].every((text) => textOf(parseMoment(text)) === text))
check('só um ano exato depois de Cristo é gravado como número', storedYear(parseMoment('476')) === 476 && storedYear(parseMoment('476 d.C.')) === 476 && storedYear(parseMoment('-4000')) === '4000 a.C.' && storedYear(parseMoment('c.1300')) === 'c. 1300')
const YEAR = { style: 'year', decimals: null }
check('o formato de ano', formatNumber(-4000, YEAR) === '4000 a.C.' && formatNumber(1500, YEAR) === '1500')
const chain = new Map([['f0', parseExpression('1')], ...Array.from({ length: 40 }, (_, i) => [`f${i + 1}`, parseExpression(`formula.f${i} + formula.f${i}`)])])
const chainBegan = Date.now()
const dayOf = (text) => toText(evaluate(parseExpression(text), scope))
check('os anos de antes do ano 100 não viram 19xx', evaluate(parseExpression('date("0079-08-24").year'), scope) === 79 && evaluate(parseExpression('(date("0079-08-31") + "6M").year'), scope) === 80 && evaluate(parseExpression('(date("0004-01-31") + "1M").day'), scope) === 29, [dayOf('date("0079-08-24")'), dayOf('date("0079-08-31") + "6M"'), dayOf('date("0004-01-31") + "1M"')])
check('fórmulas encadeadas são calculadas uma vez cada', evaluate(parseExpression('formula.f40'), { ...scope, formulas: chain }) === 2 ** 40 && Date.now() - chainBegan < 500, Date.now() - chainBegan)
const heavy = (() => {
  try {
    evaluate(parseExpression('[1,2,3,4,5,6,7,8,9,10].map([1,2,3,4,5,6,7,8,9,10].map([1,2,3,4,5,6,7,8,9,10].map([1,2,3,4,5,6,7,8,9,10].map([1,2,3,4,5,6,7,8,9,10].map([1,2,3,4,5,6,7,8,9,10].map(value))))))'), scope)
    return 'sem erro'
  } catch (error) {
    return error.message
  }
})()
check('uma fórmula pesada demais para com um erro', heavy === 'A fórmula é pesada demais para calcular', heavy)
const eras = parseBase('properties:\n  início:\n    type: number\n    format: year\nformulas:\n  duração: fim - note["início"]\n')
const era = (name, type, start, end) => ({ ...scope, formulas: eras.formulas, years: yearsOf(eras), page: page(`${name}.md`, [prop('início', type, start), prop('fim', 'number', end)]) })
const eraPages = [era('Barroco', 'text', 'c. 1600', 1750), era('Egito', 'text', 'c. 3100 a.C.', -30), era('Média', 'number', 476, 1453), era('Roma', 'number', -509, 476), era('Vazia', 'text', null, null)]
check('anos aproximados e exatos ficam em ordem', sorted(eraPages, [{ id: 'note.início', down: false }]).map((item) => item.page.path).join() === 'Egito.md,Roma.md,Média.md,Barroco.md,Vazia.md')
check('e aparecem com o c.', eraPages.map((item) => toText(shownAt('note.início', item, YEAR))).join() === 'c. 1600,c. 3100 a.C.,476,509 a.C.,', eraPages.map((item) => toText(shownAt('note.início', item, YEAR))))

// O que uma conta usou fora da página dela
const usedBy = (text) => {
  const used = {}
  try {
    evaluate(parseExpression(text), { ...scope, used })
  } catch {
    // Uma conta que dá erro também anota o que usou até ali.
  }
  return Object.keys(used).filter((key) => used[key]).join()
}
const usedAre = (name, wanted, texts) => {
  const wrong = texts.filter((text) => usedBy(text) !== wanted)
  check(name, !wrong.length, wrong.map((text) => `${text} anotou "${usedBy(text)}"`).join('; '))
}
usedAre('uma conta só com a própria página não anota nada', '', ['nota * 2', 'file.name', 'formula.quatro', 'file.hasTag("bom")', 'gêneros.contains("épico")', 'file.inFolder("Livros")', 'quando.format("YYYY")', 'date("2026-01-01") > quando', 'note["título longo"].lower()', 'file.properties.nota', 'autor.contains("Frank")', 'link("x", "y")'])
usedAre('a que olha a base, outra página ou o destino de um link anota isso', 'others', ['this.file.name', 'autor.asFile().país', 'autor.país', 'file("Pessoas/Frank Herbert.md")', 'file.hasLink("Frank Herbert")', 'autor == link("Frank Herbert")', 'autor.linksTo("Duna")', 'if(nota > 100, 1, this)'])
usedAre('e a que usa a hora ou um sorteio também', 'volatile', ['now()', 'today() > quando', 'quando.relative()', 'random() > 2', 'nota + (now() - today()).days'])

// As linhas de uma base, com o que já foi calculado guardado por página
{
  /** Os caminhos das páginas em que alguma conta foi feita. */
  const read = new Set()
  const watched = (path, props, more) => {
    const item = page(path, props, more)
    return Object.defineProperty(item, 'props', { enumerable: true, get: () => (read.add(path), props) })
  }
  let looked = 0
  const worldOf = (all, self = null) => ({
    self,
    resolve: (target) => {
      looked++
      return [...all.keys()].find((path) => path.toLowerCase().endsWith(`${target.toLowerCase().replace(/\.md$/, '')}.md`)) ?? null
    },
    pageAt: (path) => all.get(path)
  })
  const baseText = ({ formulas = 'dobro: nota * 2', base = 'file.inFolder("Livros")', filter = 'nota > 2', sort = [['nota', 'DESC']], limit = 0 } = {}) =>
    `filters:\n  and:\n    - ${base}\nformulas:\n  ${formulas}\n  país: autor.asFile().país\nviews:\n  - type: table\n    name: Tabela\n${limit ? `    limit: ${limit}\n` : ''}    filters:\n      and:\n        - ${filter}\n${sort.length ? `    sort:\n${sort.map(([id, way]) => `      - property: ${id}\n        direction: ${way}\n`).join('')}` : ''}`
  const ask = (keeper, all, data, world, more = {}) => {
    const years = yearsOf(data)
    return keeper({ pages: all.values(), scopeOf: (page) => ({ page, years, self: world.self, formulas: data.formulas, resolve: world.resolve, pageAt: world.pageAt }), world, data, view: data.views[0], ...more })
  }
  const brief = ({ rows, inBase, problems }) => ({ rows: rows.map((item) => item.page.path), inBase: inBase.map((item) => item.page.path), problems: [...problems] })
  const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b)
  const book = (i, nota = i % 7, more = {}) => watched(`${i % 4 ? 'Livros' : 'Filmes'}/Página ${String(i).padStart(3, '0')}.md`, [prop('nota', 'number', nota), prop('status', 'text', ['lido', 'lendo', null][i % 3]), prop('autor', 'text', `[[Autor ${i % 3}]]`), prop('quando', 'date', `20${10 + (i % 80)}-01-01`)], { links: [`Autor ${i % 3}`], ...more })
  const author = (i, country) => watched(`Pessoas/Autor ${i}.md`, [prop('país', 'text', country)])
  const shelf = () => new Map([...Array.from({ length: 40 }, (_, i) => book(i)), author(0, 'Brasil'), author(1, 'Chile'), author(2, 'Angola')].map((item) => [item.path, item]))

  let all = shelf()
  let world = worldOf(all)
  const data = parseBase(baseText())
  const rowsOf = rowKeeper()
  const first = brief(ask(rowsOf, all, data, world))
  const byHand = sorted(
    [...all.values()].map((page) => ({ page, years: yearsOf(data), self: null, formulas: data.formulas, resolve: world.resolve, pageAt: world.pageAt })).filter((item) => passes(data.filter, item, new Map()) && passes(data.views[0].filter, item, new Map())),
    data.views[0].sort
  ).map((item) => item.page.path)
  check('as linhas são as páginas que passam nos dois filtros, na ordem pedida', equal(first.rows, byHand) && first.rows.length === 17 && first.inBase.length === 30 && first.rows[0] === 'Livros/Página 006.md', first)
  read.clear()
  check('pedir de novo sem nada mudar não calcula nada', equal(brief(ask(rowsOf, all, data, world)), first) && read.size === 0, [...read])

  const changed = book(5, 99)
  all = new Map(all).set(changed.path, changed)
  world = worldOf(all)
  read.clear()
  const after = brief(ask(rowsOf, all, data, world))
  check('gravar uma página calcula só ela', equal([...read], [changed.path]), [...read])
  check('e ela vai para o lugar certo, como se tudo fosse ordenado de novo', after.rows[0] === changed.path && equal(after, brief(ask(rowKeeper(), all, data, world))), after.rows.slice(0, 3))
  const out = book(5, 0)
  all = new Map(all).set(out.path, out)
  world = worldOf(all)
  check('a que deixa de passar no filtro sai das linhas', !brief(ask(rowsOf, all, data, world)).rows.includes(out.path))
  check('a não ser que tenha sido criada agora pela base', brief(ask(rowsOf, all, data, world, { kept: [out.path, 'Filmes/Página 000.md'] })).rows.slice(-2).join() === 'Filmes/Página 000.md,Livros/Página 005.md', brief(ask(rowsOf, all, data, world, { kept: [out.path, 'Filmes/Página 000.md'] })).rows.slice(-3))
  check('uma base ainda sem nada não tem páginas', equal(brief(ask(rowsOf, all, data, world, { blank: true })), { rows: [], inBase: [], problems: [] }))

  // O que depende de outras páginas
  const fromLinks = 'file.hasLink("Autor 1") || file.hasLink("Autor 2") || file.inFolder("Pessoas")'
  const linked = parseBase(baseText({ base: fromLinks, filter: 'nota > 2 || file.inFolder("Pessoas")', sort: [['formula.país', 'ASC'], ['nota', 'ASC']] }))
  const linkedRows = rowKeeper()
  const before = brief(ask(linkedRows, all, linked, world))
  check('um filtro pode seguir os links, e a ordem também', before.inBase.length === 29 && before.rows.length === 16 && before.rows[0] === 'Livros/Página 017.md' && before.rows.at(-1) === 'Pessoas/Autor 2.md', before)
  looked = 0
  read.clear()
  const narrower = parseBase(baseText({ base: fromLinks, filter: 'nota > 4 || file.inFolder("Pessoas")', sort: [['formula.país', 'ASC'], ['nota', 'ASC']] }))
  const narrowed = brief(ask(linkedRows, all, narrower, world))
  check('trocar o filtro da visualização não calcula de novo o filtro da base nem a ordem', looked === 0 && narrowed.rows.length === 8 && narrowed.rows[0] === 'Livros/Página 026.md' && equal(narrowed, brief(ask(rowKeeper(), all, narrower, world))), [looked, narrowed.rows])
  const moved = author(2, 'Zâmbia')
  all = new Map(all).set(moved.path, moved)
  world = worldOf(all)
  looked = 0
  const followed = brief(ask(linkedRows, all, narrower, world))
  check('quando outra página muda, o que dependia dela é calculado de novo', looked > 0 && followed.rows[0] === 'Livros/Página 019.md' && followed.rows[3] === 'Livros/Página 026.md' && equal(followed, brief(ask(rowKeeper(), all, narrower, world))), [looked, followed.rows])

  // Erros, hora e limite
  const broken = parseBase(baseText({ filter: 'nota +' }))
  const brokenRows = rowKeeper()
  const withError = brief(ask(brokenRows, all, broken, world))
  check('uma condição com erro não esconde nada, e o motivo é avisado', withError.rows.length === withError.inBase.length && withError.problems.length === 1 && withError.problems[0][0] === 'nota +', withError.problems)
  check('e continua avisado quando o resultado já estava guardado', equal(brief(ask(brokenRows, all, broken, world)), withError))
  const timed = parseBase(baseText({ filter: 'quando < now()' }))
  const timedRows = rowKeeper()
  const old = brief(ask(timedRows, all, timed, world))
  read.clear()
  check('o que depende da hora é calculado a cada vez', equal(brief(ask(timedRows, all, timed, world)), old) && read.size === old.inBase.length && old.rows.length > 0 && old.rows.length < old.inBase.length, [read.size, old.rows.length, old.inBase.length])
  const few = brief(ask(rowKeeper(), all, parseBase(baseText({ limit: 3 })), world))
  check('o limite corta depois de ordenar', few.rows.length === 3 && equal(few.rows, brief(ask(rowsOf, all, data, world)).rows.slice(0, 3)), few.rows)

  // Muitas mudanças seguidas: guardar nunca pode dar um resultado diferente de calcular tudo.
  let seed = 7
  const random = (below) => {
    seed = (seed * 1103515245 + 12345) % 2147483648
    return Math.floor((seed / 2147483648) * below)
  }
  const choices = {
    formulas: ['dobro: nota * 2', 'dobro: 10 - nota', 'dobro: nota * 2\n  ruim: nota.nada()'],
    base: ['file.inFolder("Livros")', 'file.ext == "md"', 'file.hasLink("Autor 1") || nota > 5', 'file.hasLink(this) || nota < 4', 'formula.dobro > 4'],
    filter: ['nota > 2', 'nota +', 'status != "lido"', 'formula.dobro > 6', 'formula.país != "Chile"', 'quando < now()', 'formula.ruim > 1 || nota > 1'],
    sort: [[], [['nota', 'DESC']], [['nota', 'ASC']], [['status', 'ASC'], ['nota', 'DESC']], [['formula.dobro', 'DESC']], [['formula.país', 'ASC'], ['file.name', 'DESC']], [['quando', 'DESC']]],
    limit: [0, 0, 5]
  }
  const state = { formulas: 0, base: 0, filter: 0, sort: 1, limit: 0 }
  let kept = []
  let next = 100
  const wrong = []
  const steady = rowKeeper()
  for (let step = 0; step < 400 && wrong.length < 3; step++) {
    const what = random(12)
    const paths = [...all.keys()]
    const path = paths[random(paths.length)]
    let did = ''
    if (what < 4) {
      // Uma página gravada.
      const at = Number(/\d+/.exec(path)[0])
      const item = path.startsWith('Pessoas/') ? author(at, ['Brasil', 'Chile', 'Angola', 'Zâmbia'][random(4)]) : book(at, random(9), random(3) ? {} : { links: ['Autor 1'] })
      all = new Map(all).set(item.path, item)
      did = `gravar ${path}`
    } else if (what === 4) {
      const item = book(next++, random(9))
      all = new Map(all).set(item.path, item)
      did = `criar ${item.path}`
    } else if (what === 5 && paths.length > 10) {
      all = new Map(all)
      all.delete(path)
      did = `apagar ${path}`
    } else if (what === 6) {
      kept = random(2) ? [] : [path, paths[random(paths.length)]]
      did = `manter ${kept.join()}`
    } else if (what === 7) did = 'nada'
    else {
      const key = ['filter', 'filter', 'sort', 'base', 'formulas', 'limit'][random(6)]
      state[key] = random(choices[key].length)
      did = `${key} ${state[key]}`
    }
    // Só troca de mundo quando as páginas mudam, como na tela.
    if (world.pageAt('') !== undefined || all !== world.all) world = Object.assign(worldOf(all, all.get('Pessoas/Autor 2.md') ?? null), { all })
    const now = parseBase(baseText({ formulas: choices.formulas[state.formulas], base: choices.base[state.base], filter: choices.filter[state.filter], sort: choices.sort[state.sort], limit: choices.limit[state.limit] }))
    const [got, wanted] = [brief(ask(steady, all, now, world, { kept })), brief(ask(rowKeeper(), all, now, world, { kept }))]
    if (!equal(got, wanted)) wrong.push({ step, did, state: { ...state }, got: got.rows.slice(0, 6), wanted: wanted.rows.slice(0, 6), problems: [got.problems, wanted.problems] })
  }
  check('depois de centenas de mudanças seguidas, as linhas são sempre as de calcular tudo de novo', !wrong.length, wrong)
}
check('dá para fazer contas com eles', evaluate(eras.formulas.get('duração'), eraPages[0]) === 150 && evaluate(eras.formulas.get('duração'), eraPages[1]) === 3070)
check('e filtrar', eraPages.filter((item) => passes(readFilter('note["início"] < -500'), item, new Map())).map((item) => item.page.path).join() === 'Egito.md,Roma.md')
check('a coluna de anos é de números, mesmo com mais textos', typesOf(eraPages.map((item) => item.page), eras).get('início') === 'number')

// A interface: os valores de design vêm das variáveis de src/theme.css. Veja docs/interface.md.
const styles = readdirSync(join(here, '../src'), { recursive: true })
  .filter((name) => name.endsWith('.css'))
  .map((name) => ({ name: name.replaceAll('\\', '/'), text: readFileSync(join(here, '../src', name), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '') }))
/** As declarações que casam com o padrão, fora das variáveis do tema. */
const loose = (pattern) =>
  styles.flatMap(({ name, text }) =>
    text
      .split(/[;{}]/)
      .map((part) => part.trim())
      .filter((part) => !part.startsWith('--') && pattern.test(part))
      .map((part) => `${name}: ${part}`)
  )
/** O valor de uma declaração sem as variáveis, para sobrar só o que foi escrito à mão. */
const bare = (part) => part.replace(/^[\w-]+\s*:/, '').replace(/var\(--[\w-]+/g, 'var(').replace(/\s*!important/, '').trim()
const handWritten = (test) => loose({ test: (part) => test(part.split(':')[0].trim(), bare(part)) })
const lengths = handWritten((prop, value) => /\d(px|pt|rem)\b/.test(value.replaceAll('0px', '')))
check('nenhuma medida escrita à mão', !lengths.length, lengths)
const times = handWritten((prop, value) => /\d(s|ms)\b/.test(value))
check('nenhum tempo escrito à mão', !times.length, times)
const NUMBERS = ['opacity', 'font-weight', 'z-index', 'line-height', 'font-size', 'stroke-width', 'border-radius']
/** Dentro de um componente, a ordem das camadas vai de -1 a 5 e fica escrita no lugar. */
const numbers = handWritten((prop, value) => NUMBERS.includes(prop) && (prop === 'z-index' ? !/^(-1|[0-5]|var\(-layer-[a-z]+\)|var\(\))$/.test(value) && !/^var\(/.test(value) : /\d/.test(value.replace(/(?<![\w.-])[01](?![\w.%])/g, ''))))
check('nenhuma opacidade, peso, camada, altura de linha ou canto escrito à mão', !numbers.length, numbers)
const mixes = handWritten((prop, value) => /color-mix\([^;]*\d|scale[XY]?\(\s*[\d.]|cubic-bezier/.test(value))
check('nenhuma mistura de cor, escala ou curva escrita à mão', !mixes.length, mixes)
const curves = loose(/(?<![\w-])(ease|ease-in|ease-out|ease-in-out|linear)(?![\w-])/).filter((part) => /transition|animation/.test(part))
check('nenhuma curva de animação pelo nome', !curves.length, curves)
const roles = loose(/var\(--radius-\d+\)|box-shadow:[^;]*var\(--shadow\)/)
check('cantos e sombras das telas usam os papéis do tema', !roles.length, roles)
const colors = handWritten((prop, value) => /#[0-9a-f]{3,8}\b|\b(rgba?|hsla?|oklch|oklab)\((?!from var\()/i.test(value))
check('nenhuma cor escrita nas telas', !colors.length, colors)
check('os grifos têm as cores dos post-its, as de sempre', palettes.MARKS.map(({ value, css }) => `${value} ${css}`).join() === 'amarelo #fbd767,verde #85e0a3,azul #80caff,rosa #ffbdf2,roxo #d9b8ff', palettes.MARKS)
check('as paletas não perderam cores', [palettes.PAPERS, palettes.STICKIES, palettes.CANVAS_COLORS, palettes.TAGS, palettes.GRADIENTS].map((list) => list.length).join() === '12,10,6,9,12')
const theme = styles.find(({ name }) => name === 'theme.css').text
const measures = [...theme.matchAll(/--(size|space|radius)-(\d+):\s*([^;]+)/g)]
const offGrid = measures.filter(([, kind, name, value]) => value.trim() !== `${name}px` || (Number(name) % 4 && name !== '2')).map(([text]) => text)
check('os espaços, os tamanhos e os cantos seguem a tabuada do 4, e o nome é a medida', measures.length > 40 && !offGrid.length, offGrid)
const used = new Set(styles.flatMap(({ text }) => [...text.matchAll(/var\((--[a-z][\w-]*)/g)].map((found) => found[1])))
/** As variáveis que cada tela cria para si, ou que o código preenche. */
const local = new Set(styles.flatMap(({ text }) => [...text.matchAll(/(--[a-z][\w-]*)\s*:/g)].map((found) => found[1])))
const code = readdirSync(join(here, '../src'), { recursive: true })
  .filter((name) => /\.tsx?$/.test(name))
  .map((name) => readFileSync(join(here, '../src', name), 'utf8'))
  .join('\n')
const missing = [...used].filter((name) => !local.has(name) && !code.includes(name))
const plain = code.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '')
const asked = [...plain.matchAll(/\b(?:size|sizeOf)\('([a-z-]+)'\)/g)].map(([, name]) => `--${name}`).concat([...plain.matchAll(/\bspace\('([a-z0-9-]+)'\)/g)].map(([, name]) => `--${name}`), [...plain.matchAll(/\btime\('(\w+)'\)/g)].map(([, name]) => `--time-${name}`))
check('toda medida lida pelo código existe no tema', asked.length > 20 && asked.every((name) => theme.includes(`${name}:`)), asked.filter((name) => !theme.includes(`${name}:`)))
const byNumber = [...plain.matchAll(/\b(?:size|sizeOf|space)\(\d+\)/g)].map(([text]) => text)
check('o código pede os tamanhos e os espaços pelo papel, não pelo número', !byNumber.length, byNumber)
const primitives = loose(/var\(--(size|space|font|line|duration|elevation|weight|gray|black|white|red|blue|yellow|orange)-\d+\)/)
check('as telas usam os papéis, nunca um primitivo', !primitives.length, primitives)
const colorLines = theme.split('\n').filter((line) => /#[0-9a-f]{3,8}\b|\brgb\(/i.test(line) && !/^\s*--(gray|black|white|red|blue|yellow|orange)-\d+:/.test(line)).map((line) => line.trim().slice(0, 80))
check('no tema, só a paleta primitiva tem cor escrita', !colorLines.length, colorLines)
const roleLines = theme.split('\n').flatMap((line) => line.match(/--(?:type|time|weight|inset|gap|offset|shadow)-[a-z0-9-]+:\s*[^;]+/g) ?? []).filter((text) => !/^--weight-\d/.test(text))
const direct = roleLines.filter((text) => !/:\s*var\(--[a-z]+-\d+\)$/.test(text) && !/^--type-(h\d|code|bullet|tag)/.test(text))
check('os papéis de espaço, letra, tempo, peso e sombra apontam para um primitivo', roleLines.length > 60 && !direct.length, direct)
const sources = readdirSync(join(here, '../src'), { recursive: true }).filter((name) => /\.tsx?$/.test(name) && !/vault[\\/]colors\.ts$/.test(name))
const inCode = sources.flatMap((name) =>
  readFileSync(join(here, '../src', name), 'utf8')
    .replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '')
    .split('\n')
    .filter((line) => /['"`(]#[0-9a-f]{3,8}\b|\d(px|ms)\b|cubic-bezier|duration:\s*\d|strokeWidth="?\d/i.test(line))
    .map((line) => `${name}: ${line.trim().slice(0, 90)}`)
)
check('nenhuma cor, medida ou tempo escrito no código das telas', !inCode.length, inCode)
check('toda variável usada existe no tema ou na tela', !missing.length, missing)

console.log(failed ? `${failed} falha(s)` : 'Tudo certo')
process.exit(failed ? 1 : 0)
