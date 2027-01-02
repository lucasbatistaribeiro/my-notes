// Testes do app inteiro, num cofre temporário. Uso: npm test. Para rodar só um: node scripts/testar.mjs interface
import { spawn } from 'node:child_process'
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import electron from 'electron'
import { pdfFiles } from './pdf-de-teste.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const base = resolve(here, '../.tmp', `teste-${process.pid}-${Date.now()}`)
const vault = join(base, 'cofre')
mkdirSync(join(vault, 'Pasta'), { recursive: true })
mkdirSync(join(vault, '.obsidian'))
const files = {
  'CRLF.md': '\uFEFF# Título\r\n\r\nlinha  com espaços  \r\nsó LF\nfim\r\n',
  'LF.md': '* item\n+ outro\n\n\n| a|b |\n|--|:-:|\n|1|  2|\n',
  'Conflito.md': 'original\n',
  'Fechar.md': 'antes\n',
  'Organização.md': '---\ntags: [Teste]\n---\nA memória da organização liga a [[CRLF]].\n',
  'Pasta/Perigo.md': '<img src=x onerror="window.invadido=1"><script>window.invadido=2</script> texto',
  '.obsidian/app.json': '{}',
  'Quadro.canvas': JSON.stringify({
    versaoFutura: 7,
    nodes: [
      { id: 'a', type: 'text', text: 'Olá', x: 0, y: 0, width: 300, height: 200, campoNovo: { x: 1 } },
      { id: 'b', type: 'file', file: 'Pasta/Perigo.md', x: 400, y: 0, width: 300, height: 200 }
    ],
    edges: [{ id: 'e', fromNode: 'a', toNode: 'b', outroCampo: true }]
  })
}
for (const [name, text] of Object.entries(files)) writeFileSync(join(vault, name), text)
writeFileSync(join(vault, 'Latin1.md'), Buffer.from([0x6e, 0xe3, 0x6f]))
writeFileSync(join(base, 'segredo.md'), 'fora do cofre')


// Cofre dos testes de arquivos: links de vários jeitos para as mesmas notas.
const organize = join(base, 'cofre-arquivos')
for (const folder of ['Pasta/Sub', 'Vazia', '.obsidian']) mkdirSync(join(organize, folder), { recursive: true })
const linked = {
  'Alvo.md': 'alvo, cita a si mesma: [[Alvo]]\n',
  'Pasta/Gêmea.md': 'a de dentro\n',
  'Gêmea.md': 'a da raiz\n',
  'Pasta/Sub/Funda.md': 'funda\n',
  'Links.md':
    "\uFEFF---\r\nvê: '[[Alvo]]'\r\n---\r\n[[Alvo]] [[alvo#Parte|apelido]] ![[Alvo.md]] [[Outra que não existe]]\r\n`[[Alvo]]`\n\n```\n[[Alvo]]\n```\n\n| a |\n|---|\n| [[Alvo\\|x]] |\n[[Pasta/Sub/Funda]] [[Funda]] [[Gêmea]] [[Pasta/Gêmea]]\n",
  'Quadro.canvas':
    '{"nodes":[{"id":"1","type":"file","file":"Alvo.md","x":0,"y":0,"width":10,"height":10},\n  {"id":"2","type":"text","text":"diz \\"file\\": \\"Alvo.md\\" e [[Alvo]]","x":50,"y":0,"width":10,"height":10},{"id":"3","type":"file","file":"Pasta/Sub/Funda.md","x":0,"y":0,"width":10,"height":10}],"edges":[]}',
  'Foto.png': 'imagem'
}
for (const [name, text] of Object.entries(linked)) writeFileSync(join(organize, name), text)

// Cofres dos testes de interface.
const tabsVault = join(base, 'interface', 'Principal')
const otherVault = join(base, 'interface', 'Segundo')
mkdirSync(join(tabsVault, 'Pasta'), { recursive: true })
mkdirSync(otherVault)
const interfaceFiles = {
  'A.md': 'nota a',
  'B.md': 'nota b',
  'C.md': 'nota c',
  'Longa.md': Array.from({ length: 400 }, (_, i) => `linha ${i}\n`).join(''),
  'Alvo.md': '---\ntags: [projeto]\n---\n[[Pasta/Igual]]\n',
  'Origem.md': '---\n# comentário\ntipo: nota\n---\n# Um\n[[Alvo]] [[Igual]] #projeto/casa\n\n```\n# código\n```\n\n## Dois **forte**\n### Três [[Alvo|link]] ##\n',
  'Igual.md': 'raiz',
  'Pasta/Igual.md': 'dentro',
  'Pasta/Memória da água.md': 'rio #projeto',
  'Quadro.canvas': '{"nodes":[{"id":"a","type":"text","text":"oi","x":0,"y":0,"width":300,"height":200}],"edges":[]}'
}
for (const [name, text] of Object.entries(interfaceFiles)) writeFileSync(join(tabsVault, name), text)
writeFileSync(join(otherVault, 'Do outro.md'), 'outro cofre')

// Cofre dos testes do editor.
const editorVault = join(base, 'cofre-editor')
mkdirSync(join(editorVault, 'Pasta'), { recursive: true })
const editorFiles = {
  'Props.md':
    "---\n# topo\ntítulo:   'Uma nota'  # comentário\nnota: 7\nlida: false\nquando: 2026-01-31\ntags:\n- um\n- dois # segundo\n\n# do objeto\nobjeto:\n  a: 1\nlink: \"[[Outra]]\"\n---\n# Corpo\n",
  'Quebrada.md': '---\na: [1\nb: 2\n---\ntexto\n',
  'Grudada.md': '---\na: b\n---',
  'Vazia.md': '',
  'Escrita.md': '',
  'Forma.md': '',
  'Anexo.md': '',
  'Capa.md': 'texto\n',
  'Capa antiga.md': '---\nBanner: [[x.png]]\nano: 2020 # nota\n---\ntexto\n',
  'Linhas.md': '---\n# Entre linhas\n---\n\n[carta](mailto:ana@exemplo.com) [fone](tel:+5511999990000)\n',
  'Blocos.md': 'primeira\nsegunda\n\n- item um\n  - filho\n- item dois\n\n```\nconst x = 1\ny = 2\n```\nfim\n',
  'Arrastar.md': 'primeira\nsegunda\n\n- um\n  - filho\n- dois\n\n```\nconst x = 1\n\ny = 2\n```\n\nfim\n\n1. primeiro\n2. segundo\n3. terceiro\n',
  'Água.md': '# Rio\n\n## Mar aberto\n#natureza\n',
  'Água parada.md': '',
  'Igual.md': '',
  'Pasta/Igual.md': ''
}
for (const [name, text] of Object.entries(editorFiles)) writeFileSync(join(editorVault, name), text)

// Cofre dos testes de uma base dentro de uma página.
const embedVault = join(base, 'cofre-pagina')
mkdirSync(join(embedVault, 'Itens'), { recursive: true })
const embedFiles = {
  'Lista.base':
    'filters:\n  and:\n    - file.inFolder("Itens")\nviews:\n  - type: table\n    name: Todos\n    order:\n      - file.name\n      - nota\n  - type: cards\n    name: Fichas\n  - type: table\n    name: Daqui\n    filters: file.name == this.file.name\n    order:\n      - file.name\n',
  'Itens/Um.md': '---\nnota: 1\n---\n',
  'Itens/Dois.md': '---\nnota: 2\n---\n',
  'Itens/Com base.md': '---\nnota: 3\n---\nantes\n\n![[Lista.base]]\n\nmeio\n\n![[Lista.base#daqui]]\n\nfim\n',
  'Itens/Sem destino.md': '![[Sumida.base]]\n\n![[Lista.base#Nada]]\n\n'
}
for (const [name, text] of Object.entries(embedFiles)) writeFileSync(join(embedVault, name), text)

// Cofre dos testes de escrita.
const writeVault = join(base, 'cofre-escrita')
mkdirSync(writeVault)
writeFileSync(
  join(writeVault, 'Texto.md'),
  '# Título\nO **Charles Eames** foi *um* designer. Veja [o site dele](https://exemplo.com/um/endereco/bem/longo?a=1) e [[Texto|a memória]].\n- item\n- [ ] tarefa\n> citação\n'
)

// Cofre dos testes de visualização e anotações.
const notesVault = join(base, 'cofre-anotacoes')
mkdirSync(notesVault)
writeFileSync(join(notesVault, 'Lida.md'), '---\ntipo: teste\n---\n# Um título\nUma frase com **negrito no meio** e [um link](https://exemplo.com) aqui.\n- [ ] tarefa\n- item dois\n\n| A | B |\n| --- | --- |\n| célula um | dois |\n\nif a==b e c ==d\nveja [[Outra]]\n')
writeFileSync(join(notesVault, 'Outra.md'), 'outra\n')
writeFileSync(join(notesVault, 'Quadro.canvas'), JSON.stringify({ nodes: [{ id: 'a', type: 'text', text: 'um ==grifo **forte**==<!--azul: segredo--> e a==b', x: 0, y: 0, width: 300, height: 120 }], edges: [] }))

// Cofre dos testes de tabela.
const tableVault = join(base, 'cofre-tabela')
mkdirSync(tableVault)
writeFileSync(join(tableVault, 'Tabela.md'), 'antes\n\n| Nome | Ano | Nota |\n| :-- | --: | --- |\n| Ana | 1990 | **forte** e x\\|y |\n|Rui|1985| [site](https://exemplo.com) |\n\ndepois\n')
writeFileSync(join(tableVault, 'Manual.md'), '')

// Cofre dos testes de canvas.
const canvasVault = join(base, 'cofre-canvas')
mkdirSync(join(canvasVault, 'Pasta'), { recursive: true })
const text = (id, x, y, more = {}) => ({ id, type: 'text', text: `texto ${id}`, x, y, width: 200, height: 100, ...more })
const canvasFiles = {
  'Novo.canvas': '{\n\t"nodes": [],\n\t"edges": []\n}',
  'Mapa.canvas': JSON.stringify({
    nodes: [
      { id: 'g', type: 'group', label: 'Casa', x: 0, y: 0, width: 300, height: 300, extra: 1 },
      text('dentro', 40, 40),
      text('fora', 400, 40, { novo: true }),
      text('baixo', 400, 220)
    ],
    edges: [{ id: 's', fromNode: 'fora', fromSide: 'bottom', toNode: 'baixo', toSide: 'top', guardado: 1 }]
  }),
  'Notas.canvas': JSON.stringify({
    nodes: [
      { id: 'n', type: 'file', file: 'Pasta/Nota.md', x: 0, y: 0, width: 300, height: 200 },
      { id: 'n2', type: 'file', file: 'Pasta/Nota.md', x: 340, y: 0, width: 300, height: 200 },
      { id: 'sumiu', type: 'file', file: 'Não existe.md', x: 0, y: 240, width: 300, height: 200 }
    ],
    edges: []
  }),
  'Errado.canvas': '{"nodes":[{"id":"a"}]}',
  'Html.canvas': JSON.stringify({ nodes: [{ id: 'h', type: 'text', text: '<dialog open>janela</dialog><input value="campo"><b class="menu" style="color:red">forte</b>\n\n- [x] feita', x: 0, y: 0, width: 300, height: 200 }], edges: [] }),
  'Ficha.canvas': JSON.stringify({ nodes: [{ id: 'f', type: 'file', file: 'Ficha.md', x: 0, y: 0, width: 400, height: 500 }], edges: [] }),
  'Ficha.md': '\uFEFF---\r\nnascimento: 1907-06-17\r\nviva: true\r\nlivro: "[[Outra nota|Livro]]"\r\nvazia:\r\nestilos:\r\n  - Um\r\n  - Dois\r\ntags: [design]\r\ncover: "[[Ponto.png]]"\r\n---\r\n# ficha\r\ncorpo\r\n',
  'Pasta/Nota.md': 'conteúdo da nota\n',
  'Outra nota.md': 'outra\n'
}
for (const [name, content] of Object.entries(canvasFiles)) writeFileSync(join(canvasVault, name), content)
writeFileSync(
  join(canvasVault, 'Ponto.png'),
  Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
)

// Cofre dos testes de grupos.
const groupVault = join(base, 'cofre-grupo')
mkdirSync(groupVault)
const small = (id, x, y) => ({ id, type: 'text', text: id, x, y, width: 100, height: 60 })
writeFileSync(
  join(groupVault, 'Quadro.canvas'),
  JSON.stringify({
    nodes: [{ id: 'g', type: 'group', label: 'Quadro', x: 0, y: 0, width: 400, height: 300 }, small('a', 40, 60), small('b', 200, 100), small('c', 60, 200), small('solto', 500, 40)],
    edges: []
  })
)
copyFileSync(join(canvasVault, 'Ponto.png'), join(groupVault, 'Ponto.png'))

// Cofre dos testes de timeline.
const timeVault = join(base, 'cofre-timeline')
mkdirSync(join(timeVault, 'Pasta'), { recursive: true })
const timeFiles = {
  'Linha.timeline': JSON.stringify({
    nodes: [
      { id: '1', type: 'file', file: 'Barra.md', guardado: 1 },
      { id: '2', type: 'file', file: 'Dia.md' },
      { id: '3', type: 'file', file: 'Ano.md' },
      { id: '4', type: 'file', file: 'Romano.md' },
      { id: '5', type: 'file', file: 'Inválida.md' }
    ],
    outro: 'x'
  }),
  'Errada.timeline': '{"nodes":[{"file":1}]}',
  'Quadro.canvas': '{"nodes":[],"edges":[]}',
  'Barra.md': '---\ndata: 07/1901\n---\n',
  'Dia.md': '---\nnascimento: 1902-05-21\nmorte: 1981-07-01\n---\n',
  'Ano.md': '---\nano: 1900\ncapa da página: azul\n---\ntexto\n',
  'Romano.md': '---\ndata: 44 a.C.\ncapa: "[[Ponto.png]]"\n---\n',
  'Inválida.md': '---\ndata: 1999-02-31\n---\n',
  'Solta.md': 'sem propriedades\n',
  'Pasta/P1.md': '---\ninicio: 1950\n---\n',
  'Pasta/P2.md': 'nada\n',
  'Pasta/P3.md': '---\ndate: 1960\n---\n'
}
for (const [name, content] of Object.entries(timeFiles)) writeFileSync(join(timeVault, name), content)
copyFileSync(join(canvasVault, 'Ponto.png'), join(timeVault, 'Ponto.png'))

// Cofre dos testes de bases.
const baseVault = join(base, 'cofre-base')
for (const folder of ['Livros/Lidos', 'Outros']) mkdirSync(join(baseVault, folder), { recursive: true })
const baseFiles = {
  'Livros.base': `# feita no Obsidian
filters:
  and:
    - file.ext == "md"
    - file.inFolder("Livros")
formulas:
  dobro: nota * 2
  ruim: nota.nada()
views:
  - type: table
    name: Todos
    order:
      - file.name
      - nota
      - lido
      - gêneros
      - quando
      - autor
      - formula.dobro
      - formula.ruim
    sort:
      - property: nota
        direction: DESC
  - type: cards
    name: Bons
    filters:
      and:
        - nota > 7
        - html("x")
    order:
      - file.name
    groupBy:
      property: autor
      direction: ASC
`,
  'Errada.base': 'views: 3\n',
  'Livros/Duna.md': '---\nnota: 9\nlido: true\ngêneros: [ficção, épico] # dois\nquando: 2026-01-31\nautor: "[[Frank Herbert]]"\ntags: [livro/ficção]\n---\ntexto de Duna\n',
  'Livros/Lidos/Emma.md': '---\nnota: 7\nautor: Jane Austen\n---\n',
  'Livros/Lidos/Sem nada.md': 'só texto\n',
  'Livros/Quebrada.md': '---\nnota: [1\n---\n',
  'Livros/Capa.txt': 'não é página',
  'Outros/Frank Herbert.md': '---\npaís: EUA\n---\n',
  'Outros/Fora.md': '---\nnota: 10\ntags: [livro]\n---\n'
}
for (const [name, content] of Object.entries(baseFiles)) writeFileSync(join(baseVault, name), content)
copyFileSync(join(canvasVault, 'Ponto.png'), join(baseVault, 'Ponto.png'))

// Cofre das opções das propriedades do tipo lista.
const optionVault = join(base, 'cofre-opcoes')
mkdirSync(join(optionVault, 'Livros'), { recursive: true })
const optionFiles = {
  'Livros.base': 'filters:\n  and:\n    - file.inFolder("Livros")\nproperties:\n  note.Nota:\n    displayName: Nota\nviews:\n  - type: table\n    name: Tabela\n    order:\n      - file.name\n      - Nota\n      - autor\n',
  'Livros/Duna.md': '---\nNota:\n  - ★★★\n---\ntexto\n',
  'Livros/Emma.md': '---\nNota: []\nautor: Jane Austen\n---\ntexto\n',
  'Livros/Solaris.md': '---\nNota: [★★] # minha\nautor: Lem\n---\ntexto\n',
  'Livros/Vazia.md': '---\nNota:\n---\ntexto\n'
}
for (const [name, text] of Object.entries(optionFiles)) writeFileSync(join(optionVault, name), text)

// Cofre dos testes de imagens.
const imageVault = join(base, 'cofre-imagem')
mkdirSync(imageVault)
const imageBoard = JSON.stringify({ nodes: [{ id: 'i', type: 'file', file: 'Ponto.png', x: 0, y: 0, width: 300, height: 200 }], edges: [] })
const imageFiles = {
  'Larga.svg': '<svg xmlns="http://www.w3.org/2000/svg" width="2400" height="1200"><rect width="100%" height="100%" fill="#888"/><circle cx="600" cy="300" r="80" fill="#fff"/></svg>',
  'Estragada.png': 'não é imagem',
  'Nota.md': 'primeira linha\n\nveja [[Ponto.png]]\n',
  'Quadro.canvas': imageBoard,
  'Quadro copia.txt': imageBoard
}
for (const [name, content] of Object.entries(imageFiles)) writeFileSync(join(imageVault, name), content)
copyFileSync(join(canvasVault, 'Ponto.png'), join(imageVault, 'Ponto.png'))

// Cofre dos testes de PDF.
const pdfVault = join(base, 'cofre-pdf')
mkdirSync(pdfVault)
for (const [name, content] of Object.entries(pdfFiles())) writeFileSync(join(pdfVault, name), content)
writeFileSync(join(pdfVault, 'Nota.md'), 'primeira linha\n\nveja [[Livro.pdf]]\n')

// Cofre dos testes de configurações.
const configVault = join(base, 'cofre-config')
// A pasta tem o nome antigo do app, como nos cofres de quem já usava.
for (const folder of ['Pasta/Entrada', 'Vazia', '.mynotion/trash']) mkdirSync(join(configVault, folder), { recursive: true })
const configFiles = {
  'Nota.md': '# Título\n[[Pasta/Alvo]] e `código`\n',
  'Pasta/Alvo.md': 'alvo\n',
  'Alvo.md': 'outro com o mesmo nome\n',
  'Quadro.canvas': interfaceFiles['Quadro.canvas'],
  'Capa.md': '---\ncapa da página: "[[Ponto.png]]"\n---\ntexto\n',
  '.mynotion/trash/antigo.json': '{}',
  '.mynotion/settings.json': '{"doFuturo": {"x": 1}, "font": "não existe"}'
}
for (const [name, content] of Object.entries(configFiles)) writeFileSync(join(configVault, name), content)
copyFileSync(join(canvasVault, 'Ponto.png'), join(configVault, 'Ponto.png'))

// Cofre dos testes do zoom das páginas.
const zoomVault = join(base, 'cofre-zoom')
mkdirSync(zoomVault)
const zoomFiles = {
  'Texto.md': 'primeira\nsegunda\nterceira\n\n![[Larga.svg|300]]\n\nfim\n',
  'Longa.md': Array.from({ length: 400 }, (_, i) => `linha ${i + 1}\n`).join(''),
  'Com base.md': '![[Lista.base]]\n\nfim\n',
  'Lista.base': 'views:\n  - type: table\n    name: Todos\n    order:\n      - file.name\n      - nota\n',
  'Larga.svg': imageFiles['Larga.svg'],
  'Quadro.canvas': interfaceFiles['Quadro.canvas']
}
for (const [name, content] of Object.entries(zoomFiles)) writeFileSync(join(zoomVault, name), content)

// Cofres de tudo o que já fez alguém perder texto. Cada etapa estraga o seu, então cada uma tem um.
const lossVaults = ['1', '2', '3'].map((step) => join(base, 'perdas', step))
const lossFiles = {
  'Aberta.md': '---\nautor: Lem\n---\noriginal\n',
  'Cita.md': '---\nsobre: "[[Citada]]"\n---\nliga [[Citada]] aqui\n\n',
  'Citada.md': 'citada\n',
  'Fechada/Dentro.md': 'dentro\n'
}
for (const root of lossVaults) {
  mkdirSync(join(root, 'Fechada'), { recursive: true })
  for (const [name, text] of Object.entries(lossFiles)) writeFileSync(join(root, name), text)
}
// Muitas notas citam a mesma: atualizar os links delas demora o bastante para alguém escrever enquanto isso.
for (let i = 0; i < 150; i++) writeFileSync(join(lossVaults[0], 'Fechada', `n${i}.md`), 'liga [[Citada]]\n')

/** Quanto uma bateria pode demorar. Num computador ocupado, MYNOTES_LIMITE dá mais tempo, em segundos. */
const LIMIT = (Number(process.env.MYNOTES_LIMITE) || 90) * 1000
/** Quantas baterias rodam ao mesmo tempo. Todas juntas disputam a máquina e falham por tempo. */
const TOGETHER = Number(process.env.MYNOTES_JUNTAS) || 3
const ERRORS_KEPT = 2000

/** Roda um teste no app e devolve o que ele escreveu. */
const play = (script, env, program = electron) =>
  new Promise((done) => {
    const child = spawn(program, [join(here, script)], { stdio: ['ignore', 'pipe', 'pipe'], timeout: LIMIT, env: { ...process.env, ...env } })
    let text = ''
    let problems = ''
    child.stdout.setEncoding('utf8').on('data', (part) => (text += part))
    // O que o app escreve de erro só aparece se a bateria falhar, e só o fim, onde costuma estar a causa.
    child.stderr.setEncoding('utf8').on('data', (part) => (problems = (problems + part).slice(-ERRORS_KEPT)))
    child.on('close', (code) => {
      // Sem código de saída, a bateria foi encerrada pelo limite de tempo.
      const ending = code === null ? `\nFALHA a bateria passou de ${LIMIT / 1000} s e foi encerrada` : ''
      const errors = code !== 0 && problems.trim() ? `\nErros do app:\n${problems.trim()}` : ''
      done({ text: text + ending + errors, ok: code === 0 })
    })
  })
const data = (name) => join(base, `dados-${name}`)

// Vários cofres, para a barra da esquerda.
const manyVaults = [...['Casa', 'Estudos', 'Trabalho'].map((name) => join(base, 'varios', name)), join(base, 'outro-lugar', 'sumiu')]
for (const [i, note] of ['Mercado.md', 'Aula.md', 'Pauta.md'].entries()) {
  mkdirSync(manyVaults[i], { recursive: true })
  writeFileSync(join(manyVaults[i], note), 'texto\n')
}
const manyData = join(base, 'dados-cofres')
mkdirSync(manyData)
writeFileSync(join(manyData, 'cofres.json'), JSON.stringify(manyVaults))
writeFileSync(join(manyData, 'pasta-dos-cofres.json'), JSON.stringify(join(base, 'varios')))

// Cofre das listas de escolha: um lugar de cada tipo.
const listVault = join(base, 'cofre-listas')
mkdirSync(listVault)
const listFiles = {
  'Mesa.md': '---\npreço: 1500\n---\nMesa\n',
  'Compras.base': 'filters:\n  and:\n    - file.ext == "md"\nviews:\n  - type: table\n    name: Tabela\n    order:\n      - file.name\n      - preço\n',
  'Quadro.canvas': JSON.stringify({ nodes: [{ id: 'livre', type: 'text', text: 'Texto livre', x: 0, y: 0, width: 200, height: 60, mynotion: { look: 'free' } }], edges: [] })
}
for (const [name, text] of Object.entries(listFiles)) writeFileSync(join(listVault, name), text)

// Cofre das animações: um arquivo de cada tipo.
const moveVault = join(base, 'cofre-animacoes')
mkdirSync(moveVault)
const moveFiles = {
  'Uma.md': '# Uma\n\ntexto\n',
  'Outra.md': '# Outra\n\ntexto\n',
  'Quadro.canvas': listFiles['Quadro.canvas'],
  'Linha.timeline': JSON.stringify({ nodes: [], edges: [] }),
  'Lista.base': listFiles['Compras.base']
}
for (const [name, text] of Object.entries(moveFiles)) writeFileSync(join(moveVault, name), text)

const suites = {
  animacoes: () => play('testar-animacoes.cjs', { MYNOTES_COFRE: moveVault, MYNOTES_DADOS: data('animacoes') }),
  primeiro: () => play('testar-primeiro.cjs', { MYNOTES_COFRE: '', MYNOTES_DADOS: data('primeiro') }),
  cofres: () => play('testar-cofres.cjs', { MYNOTES_COFRE: manyVaults[0], MYNOTES_COFRES: JSON.stringify(manyVaults), MYNOTES_DADOS: manyData, MYNOTES_IMAGEM: resolve(here, '../build/icon.png') }),
  async perdas() {
    const parts = await Promise.all(lossVaults.map((root, i) => play('testar-perdas.cjs', { MYNOTES_COFRE: root, MYNOTES_DADOS: data(`perdas-${i + 1}`), MYNOTES_ETAPA: String(i + 1) })))
    return { text: parts.map(({ text }) => text.trim()).join('\n'), ok: parts.every(({ ok }) => ok) }
  },
  listas: () => play('testar-listas.cjs', { MYNOTES_COFRE: listVault, MYNOTES_DADOS: data('listas') }),
  app: () => play('testar-app.cjs', { MYNOTES_COFRE: vault, MYNOTES_DADOS: data('app') }),
  arquivos: () => play('testar-arquivos.cjs', { MYNOTES_COFRE: organize, MYNOTES_DADOS: data('arquivos') }),
  async editor() {
    const parts = await Promise.all([
      play('testar-editor.cjs', { MYNOTES_COFRE: editorVault, MYNOTES_DADOS: data('editor') }),
      play('testar-base-pagina.cjs', { MYNOTES_COFRE: embedVault, MYNOTES_DADOS: data('pagina') })
    ])
    return { text: parts.map(({ text }) => text).join('\n'), ok: parts.every(({ ok }) => ok) }
  },
  escrita: () => play('testar-escrita.cjs', { MYNOTES_COFRE: writeVault, MYNOTES_DADOS: data('escrita') }),
  anotacoes: () => play('testar-anotacoes.cjs', { MYNOTES_COFRE: notesVault, MYNOTES_DADOS: data('anotacoes') }),
  zoom: () => play('testar-zoom.cjs', { MYNOTES_COFRE: zoomVault, MYNOTES_DADOS: data('zoom') }),
  tabela: () => play('testar-tabela.cjs', { MYNOTES_COFRE: tableVault, MYNOTES_DADOS: data('tabela') }),
  canvas: () => play('testar-canvas.cjs', { MYNOTES_COFRE: canvasVault, MYNOTES_DADOS: data('canvas') }),
  grupo: () => play('testar-grupo.cjs', { MYNOTES_COFRE: groupVault, MYNOTES_DADOS: data('grupo') }),
  regras: () => play('testar-base-regras.mjs', {}, process.execPath),
  unidade: () => play('testar-unidade.mjs', {}, process.execPath),
  base: () => play('testar-base.cjs', { MYNOTES_COFRE: baseVault, MYNOTES_DADOS: data('base') }),
  opcoes: () => play('testar-opcoes.cjs', { MYNOTES_COFRE: optionVault, MYNOTES_DADOS: data('opcoes') }),
  imagem: () => play('testar-imagem.cjs', { MYNOTES_COFRE: imageVault, MYNOTES_DADOS: data('imagem') }),
  pdf: () => play('testar-pdf.cjs', { MYNOTES_COFRE: pdfVault, MYNOTES_DADOS: data('pdf') }),
  timeline: () => play('testar-timeline.cjs', { MYNOTES_COFRE: timeVault, MYNOTES_DADOS: data('timeline') }),
  async config() {
    const env = { MYNOTES_COFRE: configVault, MYNOTES_DADOS: data('config') }
    const first = await play('testar-config.cjs', env)
    if (!first.ok) return first
    const second = await play('testar-config.cjs', { ...env, MYNOTES_ETAPA: '2' })
    if (!second.ok) return { text: first.text + second.text, ok: false }
    // O mesmo cofre em outro computador, que nunca abriu o app.
    const third = await play('testar-config.cjs', { MYNOTES_COFRE: configVault, MYNOTES_DADOS: data('config-outro'), MYNOTES_ETAPA: '3' })
    return { text: first.text + second.text + third.text, ok: third.ok }
  },
  async interface() {
    const env = { MYNOTES_OUTRO: otherVault, MYNOTES_DADOS: data('interface') }
    mkdirSync(env.MYNOTES_DADOS)
    writeFileSync(join(env.MYNOTES_DADOS, 'pasta-dos-cofres.json'), JSON.stringify(join(base, 'interface')))
    const first = await play('testar-interface.cjs', { ...env, MYNOTES_COFRE: tabsVault })
    if (!first.ok) return first
    // De novo, sem dizer qual é o cofre: o app precisa lembrar.
    const second = await play('testar-interface.cjs', { ...env, MYNOTES_COFRE: '', MYNOTES_ETAPA: '2' })
    return { text: first.text + second.text, ok: second.ok }
  }
}
// Cada bateria tem cofre e dados próprios, então podem rodar ao mesmo tempo, poucas por vez.
const chosen = Object.entries(suites).filter(([name]) => !process.argv[2] || name === process.argv[2])
const results = []
const waiting = [...chosen]
await Promise.all(
  Array.from({ length: Math.min(TOGETHER, waiting.length) }, async () => {
    for (let next = waiting.shift(); next; next = waiting.shift()) {
      const [name, suite] = next
      const result = await suite()
      console.log(`\n${name}\n${result.text.trim()}`)
      results.push(result.ok)
    }
  })
)
const failed = results.includes(false)
// A pasta foi criada por este script. Se algo falhou, ela fica para investigar.
if (!failed) rmSync(base, { recursive: true, force: true, maxRetries: 5 })
else console.log(`Arquivos do teste em ${base}`)
process.exit(failed ? 1 : 0)
