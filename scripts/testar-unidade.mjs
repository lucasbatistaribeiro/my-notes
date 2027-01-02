// O que é puro e antes só era conferido pela janela: nomes, ordem da árvore, abas, operações do canvas, marcações, junção da sincronização, gravação de arquivos, observação da pasta, o arquivo aberto, as páginas do cofre, a procura de cartões do canvas e o texto dos cartões da timeline.
import { EventEmitter } from 'node:events'
import { mock } from 'node:test'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { load } from './carregar.mjs'

const { names, order, tabs, canvas, marks, merge, files, vaultOrder, observe, fileList, lists, panelFit, texts, links, notes, cover, annotations, table } = await load(
  {
    names: 'src/vault/names.ts',
    order: 'src/vault/order.ts',
    tabs: 'src/app/tabs.ts',
    canvas: 'src/canvas/operations.ts',
    marks: 'src/timeline/marks.ts',
    merge: 'src/sync/merge.ts',
    files: 'electron/files.ts',
    vaultOrder: 'electron/vault-order.ts',
    observe: 'electron/observe.ts',
    fileList: 'src/vault/file-list.ts',
    lists: 'src/vault/property-lists.ts',
    panelFit: 'src/app/panel-fit.ts',
    texts: 'src/vault/text.ts',
    links: 'src/vault/links.ts',
    notes: 'electron/parse-note.ts',
    cover: 'src/vault/cover.ts',
    annotations: 'src/vault/annotations.ts',
    table: 'src/editor/table-text.ts'
  },
  'node'
)

let failed = 0
const check = (name, ok, detail = '') => {
  if (!ok) failed++
  console.log(`${ok ? 'ok   ' : 'FALHA'} ${name}${ok ? '' : ` ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`)
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
/** O erro de uma promessa, ou '' se ela deu certo. */
const failure = (promise) => promise.then(() => '', (error) => String(error?.message ?? error))

// Nomes
{
  const { fileNameProblem, nameProblem, invalidPath, plain, folderOf, baseOf, joinPath, titleOf, kindOf, movedPath, conflictOf, attachmentFolder, vaultIn, cloudFolder, vaultName, plural, canOpen } = names
  const refused = ['', '   ', '.oculto', 'a/b', 'a\\b', 'a:b', 'a*b', 'a?b', 'a"b', 'a<b', 'a|b', 'fim.', 'fim ', 'CON', 'con.txt', 'COM1', 'lpt9.md', 'x'.repeat(201)]
  check('um nome que o Windows não aceita é recusado', refused.every((name) => fileNameProblem(name) !== null), refused.filter((name) => fileNameProblem(name) === null))
  const accepted = ['Nota', 'Nota 1.md', 'Ação & reação', 'console', 'com10', 'a.b.c', 'x'.repeat(200)]
  check('um nome comum é aceito', accepted.every((name) => fileNameProblem(name) === null), accepted.filter((name) => fileNameProblem(name) !== null))
  check('o que quebraria um link só é recusado nos nomes escolhidos no app', ['a#b', 'a^b', 'a[b', 'a]b'].every((name) => fileNameProblem(name) === null && nameProblem(name) !== null))
  check('um caminho é inválido se uma das partes for', invalidPath('Pasta/.git/config') && invalidPath('Pasta//Nota.md') && invalidPath(12) && !invalidPath('Pasta/Sub/Nota.md'))
  check('comparar ignora acentos e maiúsculas', plain('Ação ÉPICA') === 'acao epica')
  check('pasta, nome e junção de um caminho', folderOf('a/b/c.md') === 'a/b' && folderOf('c.md') === '' && baseOf('a/b/c.md') === 'c.md' && joinPath('', 'c.md') === 'c.md' && joinPath('a', 'c.md') === 'a/c.md')
  check('só o que o app edita esconde a extensão', titleOf('a/Nota.md') === 'Nota' && titleOf('a/Quadro.CANVAS') === 'Quadro' && titleOf('a/foto.png') === 'foto.png' && titleOf('a/v1.2.md') === 'v1.2')
  check('o tipo aparece em canvas, timeline e base, e não numa página', same(['Nota.md', 'Q.canvas', 'T.timeline', 'B.base', 'f.png'].map(kindOf), [null, 'CANVAS', 'TIMELINE', 'BASE', null]))
  check('o que tem aba: o que o app edita e o que ele só mostra', canOpen('a.md') && canOpen('a.pdf') && canOpen('a.PNG') && !canOpen('a.docx'))
  check('mover uma pasta leva o que está dentro dela', movedPath('Livros/Duna.md', 'Livros', 'Lidos') === 'Lidos/Duna.md' && movedPath('Livros', 'Livros', 'Lidos') === 'Lidos')
  check('mover uma pasta não mexe na vizinha de nome parecido', movedPath('Livros 2/Duna.md', 'Livros', 'Lidos') === 'Livros 2/Duna.md')
  const copy = conflictOf('Pasta/Nota (conflito 2026-03-04 1530).md')
  check('uma cópia de conflito diz o arquivo e a hora', copy?.original === 'Pasta/Nota.md' && copy.date.getFullYear() === 2026 && copy.date.getMonth() === 2 && copy.date.getDate() === 4 && copy.date.getHours() === 15 && copy.date.getMinutes() === 30, copy)
  check('a segunda cópia do mesmo minuto também é reconhecida', conflictOf('Nota (conflito 2026-03-04 1530 2).md')?.original === 'Nota.md')
  check('um arquivo comum não é cópia de conflito', conflictOf('Nota (conflito).md') === null && conflictOf('Nota.md') === null)
  check('cada tipo de anexo tem a sua subpasta', same(['a.PNG', 'a.pdf', 'a.epub', 'a.docx', 'a.mp4', 'a.pptx', 'a.mp3', 'a.zip'].map(attachmentFolder), ['imgs', 'PDF', 'EPUB', 'word', 'videos', 'powerpoint', 'audio', '']))
  check('um cofre está direto numa pasta, sem contar maiúsculas nem a barra do fim', vaultIn('C:\\Cofres\\', 'c:\\cofres\\Pessoal') && vaultIn('C:/Cofres', 'C:/Cofres/Pessoal/') && !vaultIn('C:\\Cofres', 'C:\\Cofres\\Sub\\Pessoal'))
  check('a pasta de nuvem de um caminho', cloudFolder('C:\\Users\\Ana\\OneDrive - Empresa\\Notas') === 'c:\\users\\ana\\onedrive - empresa' && cloudFolder('C:\\Notas') === '')
  check('o nome de um cofre é a última pasta', vaultName('C:\\Cofres\\Pessoal\\') === 'Pessoal' && vaultName('/home/ana/notas') === 'notas')
  check('singular e plural', plural(1, 'arquivo', 'arquivos') === '1 arquivo' && plural(0, 'arquivo', 'arquivos') === '0 arquivos')
}

// Ordem da árvore
{
  const { byName, inOrder, placeName, readOrder } = order
  const child = (name, folder = false) => ({ name, folder })
  const sorted = (list) => [...list].sort(byName).map(({ name }) => name)
  check('as pastas vêm antes, e os números contam como números', same(sorted([child('Nota 10.md'), child('Nota 2.md'), child('Zebra', true), child('ação.md'), child('Abelha.md')]), ['Zebra', 'Abelha.md', 'ação.md', 'Nota 2.md', 'Nota 10.md']))
  const list = [child('a.md'), child('b.md'), child('c.md'), child('P', true)]
  check('sem ordem guardada, vale o nome', same(inOrder(list, undefined).map(({ name }) => name), ['P', 'a.md', 'b.md', 'c.md']))
  check('a ordem guardada vale, e o que é novo fica em cima', same(inOrder(list, ['c.md', 'sumiu.md', 'a.md']).map(({ name }) => name), ['P', 'b.md', 'c.md', 'a.md']))
  check('um nome vai para antes de outro', same(placeName(['a', 'b', 'c'], 'c', 'a'), ['c', 'a', 'b']) && same(placeName(['a', 'b', 'c'], 'a', 'c'), ['b', 'a', 'c']))
  check('sem outro, o nome vai para cima; com null, para o fim', same(placeName(['a', 'b'], 'x', undefined), ['x', 'a', 'b']) && same(placeName(['a', 'b'], 'a', null), ['b', 'a']))
  check('antes de um nome que não existe é em cima', same(placeName(['a', 'b'], 'x', 'sumiu'), ['x', 'a', 'b']))
  check('uma ordem com formato errado é ignorada', readOrder(null).size === 0 && readOrder([['a']]).size === 0 && readOrder('texto').size === 0)
  check('de uma ordem, só as listas de nomes são lidas', same([...readOrder({ '': ['a', 'b'], Pasta: ['c'], ruim: [1, 2], outra: 'x' })], [['', ['a', 'b']], ['Pasta', ['c']]]))
}

// Abas
{
  const { emptyWorkspace, activeTab, openTab, openPath, goBack, goForward, selectTab, stepTab, closeTabs, reopenTab, moveTab, pathMoved, pathRemoved, forgetPath, saveWorkspace, readWorkspace } = tabs
  const paths = (ws) => ws.tabs.map((tab) => tab.path)
  let ws = emptyWorkspace()
  check('um cofre novo tem uma aba vazia', same(paths(ws), [null]) && activeTab(ws).path === null)
  ws = openPath(ws, 'a.md')
  check('abrir numa aba vazia não guarda histórico', same(paths(ws), ['a.md']) && !activeTab(ws).back.length)
  ws = openPath(ws, 'b.md')
  check('abrir na mesma aba guarda de onde veio', same(paths(ws), ['b.md']) && same(activeTab(ws).back, ['a.md']))
  check('abrir o que já está na aba não muda nada', openPath(ws, 'b.md') === ws)
  ws = goBack(ws)
  check('voltar leva ao anterior e guarda o caminho de ida', activeTab(ws).path === 'a.md' && same(activeTab(ws).forward, ['b.md']))
  ws = goForward(ws)
  check('avançar desfaz o voltar', activeTab(ws).path === 'b.md' && same(activeTab(ws).back, ['a.md']) && !activeTab(ws).forward.length)
  check('sem histórico, voltar e avançar não mudam nada', goBack(emptyWorkspace()).tabs.length === 1 && goForward(ws) === ws)
  ws = openPath(ws, 'c.md', true)
  check('abrir em outra aba cria uma ao lado e vai para ela', same(paths(ws), ['b.md', 'c.md']) && activeTab(ws).path === 'c.md')
  const again = openPath(ws, 'b.md')
  check('um arquivo tem no máximo uma aba: abrir de novo leva a ela', same(paths(again), ['b.md', 'c.md']) && activeTab(again).path === 'b.md')
  const fromNew = openPath(openTab(ws), 'b.md')
  check('uma aba nova e vazia não fica para trás', same(paths(fromNew), ['b.md', 'c.md']) && activeTab(fromNew).path === 'b.md')
  check('passar de aba dá a volta', activeTab(stepTab(ws, 1)).path === 'b.md' && activeTab(stepTab(stepTab(ws, -1), -1)).path === 'c.md')
  check('escolher uma aba que não existe não muda nada', selectTab(ws, 999) === ws)

  let many = ['1.md', '2.md', '3.md'].reduce((now, path, i) => openPath(now, path, i > 0), emptyWorkspace())
  const [first, second, third] = many.tabs
  check('fechar a aba do meio deixa a da direita', activeTab(closeTabs(selectTab(many, second.id), (tab) => tab === second)).path === '3.md')
  check('fechar a última deixa a da esquerda', activeTab(closeTabs(many, (tab) => tab === third)).path === '2.md')
  check('fechar uma aba que não é a da frente mantém a da frente', activeTab(closeTabs(many, (tab) => tab === first)).path === '3.md')
  const none = closeTabs(many, () => true)
  check('fechar todas deixa uma aba vazia', same(paths(none), [null]) && none.closed.length === 3)
  const back = reopenTab(closeTabs(many, (tab) => tab === first))
  check('reabrir devolve a aba ao mesmo lugar', same(paths(back), ['1.md', '2.md', '3.md']) && activeTab(back).path === '1.md')
  check('reabrir numa aba vazia troca essa aba', same(paths(reopenTab(none)), ['3.md']))
  check('reabrir um arquivo que já está aberto só leva a ele', (() => {
    const closed = closeTabs(many, (tab) => tab === first)
    const reopened = reopenTab(openPath(closed, '1.md', true))
    return paths(reopened).filter((path) => path === '1.md').length === 1 && activeTab(reopened).path === '1.md'
  })())
  check('sem aba fechada, reabrir não muda nada', reopenTab(many) === many)
  check('uma aba vai para antes de outra, ou para o fim', same(paths(moveTab(many, third.id, first.id)), ['3.md', '1.md', '2.md']) && same(paths(moveTab(many, first.id, null)), ['2.md', '3.md', '1.md']) && moveTab(many, first.id, first.id) === many)

  let long = emptyWorkspace()
  for (let i = 0; i < 60; i++) long = openPath(long, `n${i}.md`)
  check('o histórico de uma aba guarda os últimos 50', activeTab(long).back.length === 50 && activeTab(long).back[0] === 'n9.md')

  const moved = pathMoved(closeTabs(openPath(openPath(emptyWorkspace(), 'Pasta/a.md'), 'Pasta/b.md', true), (tab) => tab.path === 'Pasta/b.md'), 'Pasta', 'Outra')
  check('mover uma pasta acompanha as abas, o histórico e as fechadas', same(paths(moved), ['Outra/a.md']) && moved.closed[0].tab.path === 'Outra/b.md')
  const removed = pathRemoved(openPath(openPath(openPath(emptyWorkspace(), 'Pasta/a.md'), 'fora.md'), 'Pasta/b.md', true), 'Pasta')
  check('apagar uma pasta fecha as abas dela e limpa o histórico', same(paths(removed), ['fora.md']) && !activeTab(removed).back.length, removed)
  check('esquecer um caminho mantém as abas', same(paths(forgetPath(many, '1.md')), ['1.md', '2.md', '3.md']))

  const saved = JSON.parse(JSON.stringify(saveWorkspace(selectTab(many, second.id))))
  const read = readWorkspace(saved)
  check('as abas gravadas voltam, com a mesma na frente', same(paths(read), ['1.md', '2.md', '3.md']) && activeTab(read).path === '2.md' && !read.closed.length)
  check('abas gravadas com formato errado viram um cofre novo', [null, {}, { tabs: [] }, { tabs: 'x' }, 7].every((bad) => same(paths(readWorkspace(bad)), [null])))
  const twice = readWorkspace({ tabs: [{ id: 1, path: 'a.md' }, { id: 2, path: 'b.md' }, { id: 3, path: 'a.md', back: ['x.md', 5] }], active: 3 })
  check('o mesmo arquivo em duas abas antigas fica só na escolhida', same(paths(twice), ['b.md', 'a.md']) && activeTab(twice).path === 'a.md' && same(activeTab(twice).back, ['x.md']), twice)
}

// Operações do canvas
{
  const { addItems, patchNodes, patchEdges, removeItems, boundsOf, withContents, contentsOf, moveBy, groupItems, outermost, align, arrange, growAround, pick, cloneItems, nearestSide, facingSide, placeBySide, OPPOSITE } = canvas
  const card = (id, x, y, width = 100, height = 50, more = {}) => ({ id, type: 'text', text: id, x, y, width, height, ...more })
  const data = {
    nodes: [card('g', 0, 0, 400, 300, { type: 'group' }), card('a', 20, 20), card('b', 200, 100), card('fora', 600, 0)],
    edges: [
      { id: 'ab', fromNode: 'a', toNode: 'b' },
      { id: 'bf', fromNode: 'b', toNode: 'fora' }
    ],
    extra: { mantido: true }
  }
  const at = (next, id) => next.nodes.find((node) => node.id === id)
  check('acrescentar nada devolve o mesmo quadro', addItems(data, {}) === data && addItems(data, { nodes: [card('n', 0, 0)] }).nodes.length === 5)
  check('mudar para o mesmo valor devolve o mesmo quadro', patchNodes(data, (node) => (node.id === 'a' ? { x: 20 } : undefined)) === data && patchEdges(data, () => undefined) === data)
  const patched = patchNodes(data, (node) => (node.id === 'a' ? { text: undefined, color: '1' } : undefined))
  check('um campo com undefined sai do arquivo, e os outros cartões continuam os mesmos', !('text' in at(patched, 'a')) && at(patched, 'a').color === '1' && at(patched, 'b') === at(data, 'b') && patched.extra === data.extra)
  const removed = removeItems(data, new Set(['b']))
  check('apagar um cartão leva as setas que ficariam soltas', same(removed.nodes.map((node) => node.id), ['g', 'a', 'fora']) && !removed.edges.length && removeItems(data, new Set(['nada'])) === data)
  check('o contorno de vários cartões', same(boundsOf([card('x', 10, 20, 30, 40), card('y', -5, 50, 10, 10)]), { x: -5, y: 20, width: 45, height: 40 }))
  check('um grupo leva o que está dentro dele, pela posição', same([...withContents(data, new Set(['g']))].sort(), ['a', 'b', 'g']) && same([...contentsOf(data, 'g')].sort(), ['a', 'b']) && same([...withContents(data, new Set(['a']))], ['a']))
  const shifted = moveBy(data, new Set(['a']), { x: 10.4, y: -0.6 })
  check('mover arredonda para pontos inteiros', at(shifted, 'a').x === 30 && at(shifted, 'a').y === 19 && at(shifted, 'b') === at(data, 'b'))
  const grouped = groupItems(data, new Set(['b', 'fora']), 'novo')
  check('um grupo novo envolve os itens com margem e vem antes deles no arquivo', grouped.nodes[0].id === 'novo' && same(boundsOf([grouped.nodes[0]]), { x: 180, y: -20, width: 540, height: 190 }) && groupItems(data, new Set(), 'x') === data)
  check('dos escolhidos, só se movem os que não estão dentro de um grupo escolhido', same(outermost(data, new Set(['g', 'a', 'fora'])).map((node) => node.id), ['g', 'fora']))
  const left = align(data, new Set(['a', 'b', 'fora']), 'left')
  check('alinhar à esquerda leva todos ao da esquerda', ['a', 'b', 'fora'].every((id) => at(left, id).x === 20) && at(left, 'b').y === 100)
  const bottom = align(data, new Set(['a', 'b']), 'bottom')
  check('alinhar embaixo conta a altura de cada um', at(bottom, 'a').y === 100 && at(bottom, 'b').y === 100 && align(data, new Set(['a']), 'left') === data)
  const withGroup = align(data, new Set(['g', 'fora']), 'top')
  check('alinhar um grupo leva o conteúdo junto', at(withGroup, 'g').y === 0 && at(align({ ...data, nodes: data.nodes.map((node) => (node.id === 'fora' ? { ...node, y: -100 } : node)) }, new Set(['g', 'fora']), 'top'), 'a').y === -80)
  const row = arrange(data, new Set(['a', 'b', 'fora']), 'row')
  check('em linha, ficam lado a lado com espaço entre eles', same(['a', 'b', 'fora'].map((id) => [at(row, id).x, at(row, id).y]), [[20, 0], [160, 0], [300, 0]]), row.nodes)
  const grid = arrange({ nodes: [card('1', 0, 0), card('2', 300, 0), card('3', 0, 200), card('4', 300, 200), card('5', 0, 400)], edges: [] }, new Set(['1', '2', '3', '4', '5']), 'grid')
  check('em grade, cinco cartões ficam em três colunas', same(grid.nodes.map(({ x, y }) => [x, y]), [[0, 0], [140, 0], [280, 0], [0, 90], [140, 90]]), grid.nodes)
  const grown = growAround(data, 'g', new Set(['fora']))
  check('um grupo cresce para caber o que entrou, e nunca encolhe', at(grown, 'g').width === 720 && at(grown, 'g').height === 300 && growAround(data, 'g', new Set(['a'])) === data)
  const picked = pick(data, new Set(['g']))
  check('copiar um grupo leva o conteúdo e só as setas entre eles', same(picked.nodes.map((node) => node.id), ['g', 'a', 'b']) && same(picked.edges.map((edge) => edge.id), ['ab']))
  const cloned = cloneItems(picked, { x: 30, y: 30 })
  const ids = new Set(cloned.nodes.map((node) => node.id))
  check('uma cópia tem identificadores novos e as setas apontam para ela', cloned.nodes.every((node) => !data.nodes.some((old) => old.id === node.id)) && ids.size === 3 && ids.has(cloned.edges[0].fromNode) && ids.has(cloned.edges[0].toNode) && cloned.edges[0].id !== 'ab' && cloned.nodes[1].x === 50)
  const box = { x: 0, y: 0, width: 100, height: 50 }
  check('o lado mais perto de um ponto', nearestSide(box, { x: 50, y: 2 }) === 'top' && nearestSide(box, { x: 98, y: 25 }) === 'right' && nearestSide(box, { x: 50, y: 49 }) === 'bottom' && nearestSide(box, { x: 1, y: 25 }) === 'left')
  check('o lado virado para outro cartão', facingSide(box, { ...box, x: 300 }) === 'right' && facingSide(box, { ...box, x: -300 }) === 'left' && facingSide(box, { ...box, y: 300 }) === 'bottom' && facingSide(box, { ...box, y: -300 }) === 'top')
  check('um cartão novo encosta o meio do lado no ponto', same(placeBySide('left', { x: 10, y: 100 }, 200, 60), { x: 10, y: 70 }) && same(placeBySide('right', { x: 10, y: 100 }, 200, 60), { x: -190, y: 70 }) && same(placeBySide('top', { x: 100, y: 10 }, 200, 60), { x: 0, y: 10 }) && same(placeBySide('bottom', { x: 100, y: 10 }, 200, 60), { x: 0, y: -50 }))
  check('cada lado tem o seu oposto', Object.entries(OPPOSITE).every(([side, other]) => OPPOSITE[other] === side && side !== other))
}

// Marcações da timeline
{
  const { inOrder, marksOf, placeMarks, marksOnRoad } = marks
  const year = (value, more = {}) => ({ year: value, ...more })
  check('o fim de um ano é o começo do seguinte', inOrder(year(1500), year(1500)) && !inOrder(year(1500), year(1499)) && inOrder(year(1500, { month: 6 }), year(1500)))
  check('um arquivo sem marcações, ou com o campo errado, não tem nenhuma', !marksOf({ nodes: [], edges: [] }).length && !marksOf({ nodes: [], edges: [], marks: 'x' }).length)
  const pages = [1400, 1500, 1600, 1700].map((value) => year(value))
  const mark = (start, end, more = {}) => ({ id: `${start}-${end}`, name: 'Período', color: '1', start, end, ...more })
  check('sem páginas, as marcações não têm onde ficar', !placeMarks([mark('1500', '1600')], []).length)
  const [period] = placeMarks([mark('1500', '1600')], pages)
  check('um período vai da página do início à do fim', period.start === 1 && period.end === 2 && !period.point, period)
  const [point] = placeMarks([mark('1650')], pages)
  check('uma marcação sem fim é um ponto entre duas páginas', point.point && point.start === point.end && point.start === 2.5, point)
  const [early] = placeMarks([mark('1000', '1450')], pages)
  check('antes da primeira página, passa dela no máximo meia página', early.start < 0 && early.start > -0.5 && early.end === 0.5, early)
  const [late] = placeMarks([mark('1650', '9000')], pages)
  check('depois da última página, também', late.end > 3 && late.end < 3.5, late)
  const [small] = placeMarks([mark('1510', '1511')], pages)
  check('um período curto demais ganha um tamanho mínimo', Math.abs(small.end - small.start - 0.24) < 1e-9, small)
  check('uma data que não dá para ler, ou um fim antes do início, tira a marcação', !placeMarks([mark('ontem', '1600'), mark('1600', '1500'), mark('1500', 'depois')], pages).length)
  const placed = placeMarks([mark('1400', '1700'), mark('1500', '1600', { id: 'curta' })], pages)
  const road = marksOnRoad(placed, 1, 1000, 600, 24, 4)
  check('na pista, a marcação mais curta é desenhada por cima', road.areas.at(-1).mark.id === 'curta' && road.areas.length === 2, road.areas.map(({ mark }) => mark.id))
  const tops = road.flags.map((flag) => flag.y)
  check('duas bandeiras no mesmo lugar ficam uma em cima da outra', road.flags.length >= 2 && tops.every((y, i) => i === 0 || tops[i - 1] - y >= 24 + 4 - 1e-9), tops)
  check('longe da página da frente, a marcação não é desenhada', !marksOnRoad(placeMarks([mark('1400', '1410')], pages), 3, 1000, 600, 24, 4).areas.length)
}

// Junção de duas versões, na sincronização
{
  const { mergeText, mergeCanvas } = merge
  const base = 'um\ndois\ntrês\nquatro\n'
  check('mudanças em linhas diferentes se juntam', mergeText('UM\ndois\ntrês\nquatro\n', base, 'um\ndois\ntrês\nQUATRO\n') === 'UM\ndois\ntrês\nQUATRO\n')
  check('a mesma linha mudada dos dois lados não se junta', mergeText('um\nDOIS\ntrês\nquatro\n', base, 'um\ndois!\ntrês\nquatro\n') === null)
  check('a mesma mudança dos dois lados não é conflito', mergeText('um\nDOIS\ntrês\nquatro\n', base, 'um\nDOIS\ntrês\nquatro\n') === 'um\nDOIS\ntrês\nquatro\n')
  check('se só um lado mudou, vale o dele', mergeText(base, base, 'zero\n' + base) === 'zero\n' + base && mergeText(base + 'cinco\n', base, base) === base + 'cinco\n')
  check('linhas novas no começo e no fim se juntam', mergeText('zero\n' + base, base, base + 'cinco\n') === 'zero\n' + base + 'cinco\n')
  check('as quebras de linha do Windows são mantidas', mergeText('A\r\nb\r\nc\r\n', 'a\r\nb\r\nc\r\n', 'a\r\nb\r\nC\r\n') === 'A\r\nb\r\nC\r\n')
  check('um texto sem quebra no fim continua sem', mergeText('A\nb\nc', 'a\nb\nc', 'a\nb\nc') === 'A\nb\nc')

  const canvasOf = (nodes, edges = [], more = {}) => JSON.stringify({ nodes, edges, ...more })
  const card = (id, more = {}) => ({ id, type: 'text', text: id, x: 0, y: 0, width: 100, height: 50, ...more })
  const start = canvasOf([card('a'), card('b')], [{ id: 'ab', fromNode: 'a', toNode: 'b' }], { desconhecido: 1 })
  const read = (merged) => JSON.parse(merged.text)
  const apart = mergeCanvas(canvasOf([card('a', { text: 'meu' }), card('b')], [{ id: 'ab', fromNode: 'a', toNode: 'b' }], { desconhecido: 1 }), start, canvasOf([card('a'), card('b', { color: '2' })], [{ id: 'ab', fromNode: 'a', toNode: 'b' }], { desconhecido: 1 }))
  check('cartões diferentes mudados em cada lado se juntam sem cópia', !apart.clash && read(apart).nodes[0].text === 'meu' && read(apart).nodes[1].color === '2' && read(apart).desconhecido === 1, apart)
  const fields = mergeCanvas(canvasOf([card('a', { text: 'meu' }), card('b')]), canvasOf([card('a'), card('b')]), canvasOf([card('a', { color: '3' }), card('b')]))
  check('campos diferentes do mesmo cartão também se juntam', !fields.clash && read(fields).nodes[0].text === 'meu' && read(fields).nodes[0].color === '3')
  const clash = mergeCanvas(canvasOf([card('a', { text: 'meu' })]), canvasOf([card('a')]), canvasOf([card('a', { text: 'dele' })]))
  check('o mesmo campo mudado dos dois lados fica com o primeiro e pede uma cópia', clash.clash && read(clash).nodes[0].text === 'meu')
  const place = mergeCanvas(canvasOf([card('a', { x: 10 })]), canvasOf([card('a')]), canvasOf([card('a', { x: 99 })]))
  check('posição mudada dos dois lados não pede cópia', !place.clash && read(place).nodes[0].x === 10)
  const gone = mergeCanvas(canvasOf([card('a')]), start, start)
  check('um cartão apagado de um lado some, com a seta dele', same(read(gone).nodes.map((node) => node.id), ['a']) && !read(gone).edges.length)
  const kept = mergeCanvas(canvasOf([card('a')]), start, canvasOf([card('a'), card('b', { text: 'mudou' })], [{ id: 'ab', fromNode: 'a', toNode: 'b' }]))
  check('apagado de um lado e mudado do outro, o cartão fica', same(read(kept).nodes.map((node) => node.id), ['a', 'b']) && read(kept).nodes[1].text === 'mudou')
  const added = mergeCanvas(canvasOf([card('a'), card('b'), card('c')]), canvasOf([card('a'), card('b')]), canvasOf([card('a'), card('b'), card('d')]))
  check('cartões novos dos dois lados entram', same(read(added).nodes.map((node) => node.id), ['a', 'b', 'c', 'd']))
  check('um canvas vazio vale como sem cartões', same(read(mergeCanvas('', '', canvasOf([card('a')]))).nodes.map((node) => node.id), ['a']))
  check('um canvas que não dá para ler não é juntado', mergeCanvas('{', start, start) === null && mergeCanvas('[]', start, start) === null && mergeCanvas(canvasOf([card('a'), card('a')]), start, start) === null)
}

// Gravação de arquivos e caminhos do cofre
const temp = mkdtempSync(join(tmpdir(), 'my-notes-unidade-'))
try {
  const { resolveInVault, replaceFile, writeText, readText, readIfExists, renameWithRetry, isTemp, sha } = files
  const root = join(temp, 'cofre')
  mkdirSync(join(root, 'Pasta', 'Sub'), { recursive: true })
  mkdirSync(join(root, '.mynotes'), { recursive: true })
  writeFileSync(join(root, 'Pasta', 'Nota.md'), 'texto')
  check('um caminho do cofre vira um caminho do disco', (await resolveInVault(root, 'Pasta/Sub/Nova.md')) === join(root, 'Pasta', 'Sub', 'Nova.md'))
  const outside = ['', '.', '..', '../fora.md', 'Pasta/../../fora.md', '.mynotes/settings.json', 'Pasta/.oculta/x.md', 'a\0b', 12, null, join(temp, 'fora.md')]
  const passed = []
  for (const path of outside) if (!(await failure(resolveInVault(root, path)))) passed.push(path)
  check('o que sai do cofre ou entra numa pasta com ponto é recusado', !passed.length, passed)

  const file = join(root, 'Pasta', 'Nota.md')
  const hashOf = (text) => sha(Buffer.from(text))
  check('gravar com o hash certo troca o arquivo', (await replaceFile(file, Buffer.from('novo'), hashOf('texto'))) && readFileSync(file, 'utf8') === 'novo')
  check('gravar com o hash de antes não troca nada', !(await replaceFile(file, Buffer.from('outro'), hashOf('texto'))) && readFileSync(file, 'utf8') === 'novo')
  check('sem hash, o arquivo não pode existir', !(await replaceFile(file, Buffer.from('outro'), null)) && readFileSync(file, 'utf8') === 'novo')
  check('sem hash, um arquivo que não existe é criado, com as pastas', (await replaceFile(join(root, 'Nova', 'a.md'), Buffer.from('a'), null)) && readFileSync(join(root, 'Nova', 'a.md'), 'utf8') === 'a')
  check('nenhum arquivo temporário sobra', !readdirSync(join(root, 'Pasta')).some(isTemp) && !readdirSync(join(root, 'Nova')).some(isTemp), readdirSync(join(root, 'Pasta')))
  const wrote = await writeText(file, 'ação', hashOf('novo'))
  check('gravar um texto devolve o hash novo', wrote.ok && wrote.hash === hashOf('ação') && (await readText(file)).hash === wrote.hash)
  const refused = await writeText(file, 'x', '')
  check('recriar um arquivo que voltou a existir é recusado', !refused.ok && refused.reason === 'changed' && readFileSync(file, 'utf8') === 'ação')
  const recreated = await writeText(join(root, 'Pasta', 'Apagada.md'), 'de volta', '')
  check('recriar um arquivo apagado por fora funciona', recreated.ok && readFileSync(join(root, 'Pasta', 'Apagada.md'), 'utf8') === 'de volta')
  // Só o Windows deixa manter a data de criação de um arquivo trocado por outro.
  if (process.platform === 'win32') {
    const { birthtimeMs } = statSync(file)
    await new Promise((done) => setTimeout(done, 50))
    for (const text of ['um', 'dois', 'ação']) await writeText(file, text, hashOf(readFileSync(file, 'utf8')))
    check('salvar não muda a data de criação', readFileSync(file, 'utf8') === 'ação' && statSync(file).birthtimeMs === birthtimeMs, [statSync(file).birthtimeMs, birthtimeMs])
  }
  writeFileSync(join(root, 'bom.md'), Buffer.from([0xef, 0xbb, 0xbf, 0x6f, 0x69]))
  check('o BOM continua no texto, para voltar ao arquivo', (await readText(join(root, 'bom.md'))).text === '\uFEFFoi')
  writeFileSync(join(root, 'latin1.md'), Buffer.from([0x61, 0xe7, 0xe3, 0x6f]))
  check('um arquivo que não está em UTF-8 não é aberto', (await failure(readText(join(root, 'latin1.md')))).includes('UTF-8'))
  check('um arquivo que não existe é diferente de um que não pôde ser lido', (await readIfExists(join(root, 'nada.md'))) === null && (await readIfExists(join(root, 'nada', 'nada.md'))) === null && !!(await failure(readIfExists(root))))
  writeFileSync(join(root, 'de.md'), 'de')
  check('a troca não acontece se o arquivo deixou de valer', !(await renameWithRetry(join(root, 'de.md'), join(root, 'para.md'), async () => false)) && existsSync(join(root, 'de.md')) && !existsSync(join(root, 'para.md')))
  check('os temporários do app, com o nome novo e o antigo, são reconhecidos', isTemp('.mynotes-123e4567-e89b-12d3-a456-426614174000.tmp') && isTemp('.mynotion-123e4567-e89b-12d3-a456-426614174000.tmp') && !isTemp('nota.tmp') && !isTemp('.mynotes-x.tmp'))

  // A ordem da árvore, em .mynotes/ordem.json
  const { VaultOrder, ORDER } = vaultOrder
  const orderFile = join(root, ORDER)
  const entry = (path) => ({ path, size: 1, mtime: 1 })
  const errors = []
  const pending = new Set()
  const open = async () => {
    const order = new VaultOrder(root, (saving) => pending.add(saving), (error) => errors.push(String(error?.message ?? error)))
    await order.load()
    return order
  }
  const settle = async () => {
    while (pending.size) {
      const all = [...pending]
      pending.clear()
      await Promise.all(all)
    }
  }
  const onDisk = () => JSON.parse(readFileSync(orderFile, 'utf8'))
  const listed = (order, folder) => new Map(order.entries()).get(folder)

  writeFileSync(orderFile, JSON.stringify({ '': ['b.md', 'a.md'], Antiga: ['x.md'] }))
  let tree = await open()
  check('a ordem gravada é lida ao abrir', same(listed(tree, ''), ['b.md', 'a.md']) && same(listed(tree, 'Antiga'), ['x.md']))
  tree.listing([entry('a.md'), entry('b.md')], [])
  tree.ready = true
  tree.listing([entry('a.md'), entry('b.md'), entry('nova.md'), entry('Pasta/1.md')], ['Pasta'])
  check('o que é novo numa pasta fica em cima', same(listed(tree, ''), ['Pasta', 'nova.md', 'b.md', 'a.md']), listed(tree, ''))
  check('uma pasta que acabou de chegar fica em ordem de nome, sem nada gravado', listed(tree, 'Pasta') === undefined)
  await settle()
  check('gravar a ordem mantém a das pastas que não mudaram', same(onDisk()[''], ['Pasta', 'nova.md', 'b.md', 'a.md']) && same(onDisk().Antiga, ['x.md']) && !errors.length, [onDisk(), errors])

  tree.moved('b.md', 'renomeada.md')
  check('renomear mantém o lugar', same(listed(tree, ''), ['Pasta', 'nova.md', 'renomeada.md', 'a.md']))
  // No app, a lista de arquivos chega do índice depois de cada mudança.
  tree.listing([entry('a.md'), entry('renomeada.md'), entry('nova.md'), entry('Pasta/1.md')], ['Pasta'])
  tree.moved('a.md', 'Pasta/a.md')
  check('mudar de pasta tira de uma e põe em cima na outra', same(listed(tree, ''), ['Pasta', 'nova.md', 'renomeada.md']) && same(listed(tree, 'Pasta'), ['a.md', '1.md']), [listed(tree, ''), listed(tree, 'Pasta')])
  tree.listing([entry('renomeada.md'), entry('nova.md'), entry('Pasta/a.md'), entry('Pasta/1.md')], ['Pasta'])
  tree.moved('Pasta', 'Outra')
  check('renomear uma pasta leva a ordem de dentro dela', same(listed(tree, 'Outra'), ['a.md', '1.md']) && listed(tree, 'Pasta') === undefined && same(listed(tree, ''), ['Outra', 'nova.md', 'renomeada.md']))
  tree.listing([entry('nova.md'), entry('renomeada.md'), entry('Outra/a.md'), entry('Outra/1.md')], ['Outra'])
  tree.moved('renomeada.md', 'renomeada.md', null)
  check('arrastar para o fim da mesma pasta', same(listed(tree, ''), ['Outra', 'nova.md', 'renomeada.md']))
  tree.moved('renomeada.md', 'renomeada.md', 'Outra')
  check('arrastar para antes de outro item', same(listed(tree, ''), ['renomeada.md', 'Outra', 'nova.md']))

  tree.trash('t1', 'nova.md')
  tree.listing([entry('renomeada.md'), entry('Outra/a.md'), entry('Outra/1.md')], ['Outra'])
  check('o que vai para a lixeira sai da ordem quando sai da lista', same(listed(tree, ''), ['renomeada.md', 'Outra']), listed(tree, ''))
  tree.restored('t1', 'nova.md')
  check('desfazer devolve ao mesmo lugar', same(listed(tree, ''), ['renomeada.md', 'Outra', 'nova.md']), listed(tree, ''))

  tree.listing([entry('renomeada.md'), entry('nova.md'), entry('Outra/a.md'), entry('Outra/1.md'), entry('Outra/10.md'), entry('Outra/2.md')], ['Outra'])
  await tree.organize('Outra', 'name')
  check('organizar por nome conta os números', same(listed(tree, 'Outra'), ['1.md', '2.md', '10.md', 'a.md']), listed(tree, 'Outra'))
  await tree.organize('Outra', 'nameDown')
  check('organizar de Z a A', same(listed(tree, 'Outra'), ['a.md', '10.md', '2.md', '1.md']), listed(tree, 'Outra'))
  await tree.organize('Outra', ['2.md', 'sumiu.md', 7, 'a.md'])
  check('voltar a uma ordem anterior ignora o que não existe mais', same(listed(tree, 'Outra'), ['2.md', 'a.md']), listed(tree, 'Outra'))
  check('uma ordem desconhecida, ou de uma pasta que saiu, é recusada', !!(await failure(tree.organize('Outra', 'tamanho'))) && !!(await failure(tree.organize('Sumiu', 'name'))))
  await settle()
  check('tudo o que mudou chega ao arquivo', same(onDisk()[''], ['renomeada.md', 'Outra', 'nova.md']) && same(onDisk().Outra, ['2.md', 'a.md']) && !('Pasta' in onDisk()) && !errors.length, [onDisk(), errors])

  writeFileSync(orderFile, '{ "": ["a.md"')
  await tree.load()
  check('um arquivo de ordem pela metade não muda a ordem em uso', same(listed(tree, ''), ['renomeada.md', 'Outra', 'nova.md']))
  tree.moved('nova.md', 'nova.md', 'renomeada.md')
  await settle()
  check('e a próxima gravação o conserta com a ordem em uso', same(onDisk()[''], ['nova.md', 'renomeada.md', 'Outra']) && same(onDisk().Outra, ['2.md', 'a.md']) && !errors.length, [onDisk(), errors])
  writeFileSync(orderFile, JSON.stringify({ '': ['Outra', 'nova.md', 'renomeada.md'], Outra: ['a.md', '2.md'] }))
  await tree.load()
  check('uma ordem gravada por outro computador passa a valer', same(listed(tree, ''), ['Outra', 'nova.md', 'renomeada.md']) && same(listed(tree, 'Outra'), ['a.md', '2.md']))
  rmSync(orderFile)
  tree = await open()
  check('sem o arquivo, o cofre abre sem ordem guardada', !tree.entries().length)
} finally {
  rmSync(temp, { recursive: true, force: true })
}

// A lista de arquivos e as diferenças dela
{
  const { applyChange, changedFiles, changedFolders, listChange } = fileList
  const entry = (path, size = 1, mtime = 1) => ({ path, size, mtime })
  const old = fileList.fileList([entry('a.md'), entry('b.md'), entry('Pasta/c.md')], ['Pasta', 'Vazia'])
  const next = fileList.fileList([entry('a.md'), entry('b.md', 2), entry('Pasta/d.md'), entry('Nova/e.md', 1, 5)], ['Pasta', 'Nova'])
  const change = listChange(old, next)
  check('a mudança traz só o que é novo, o que mudou e o que saiu', same(change, { files: [entry('b.md', 2), entry('Pasta/d.md'), entry('Nova/e.md', 1, 5)], gone: ['Pasta/c.md'], folders: ['Nova'], goneFolders: ['Vazia'] }), change)
  check('listas iguais não têm mudança', listChange(old, fileList.fileList([entry('Pasta/c.md'), entry('b.md'), entry('a.md')], ['Vazia', 'Pasta'])) === null)
  check('uma data diferente conta como mudança', same(listChange(old, fileList.fileList([entry('a.md', 1, 9), entry('b.md'), entry('Pasta/c.md')], ['Pasta', 'Vazia'])), { files: [entry('a.md', 1, 9)], gone: [], folders: [], goneFolders: [] }))
  const listed = fileList.fileList([...old.files.values()], [...old.folders])
  applyChange(listed, change)
  check('aplicar a mudança leva à lista nova', listChange(listed, next) === null && listChange(next, listed) === null)
  const shown = changedFiles([...old.files.values()], change)
  check('na lista da tela, o que fica não sai do lugar e o novo vai para o fim', same(shown.map(({ path, size }) => `${path}:${size}`), ['a.md:1', 'b.md:2', 'Pasta/d.md:1', 'Nova/e.md:1']), shown)
  check('e as pastas também', same(changedFolders(['Pasta', 'Vazia'], change), ['Pasta', 'Nova']))
  check('aplicar duas vezes não duplica', same(changedFiles(shown, change), shown) && same(changedFolders(changedFolders(['Pasta', 'Vazia'], change), change), ['Pasta', 'Nova']))
  // Muitas listas ao acaso: a mudança sempre leva de uma à outra.
  let seed = 7
  const random = (n) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n
  const randomList = () => fileList.fileList(Array.from({ length: random(30) }, () => entry(`n${random(40)}.md`, random(3), random(3))), Array.from({ length: random(8) }, () => `P${random(10)}`))
  const sorted = (list) => [[...list.files.values()].map(({ path, size, mtime }) => `${path} ${size} ${mtime}`).sort(), [...list.folders].sort()]
  let wrong = 0
  for (let i = 0; i < 300; i++) {
    const [from, to] = [randomList(), randomList()]
    const step = listChange(from, to)
    const files = step ? changedFiles([...from.files.values()], step) : [...from.files.values()]
    const folders = step ? changedFolders([...from.folders], step) : [...from.folders]
    if (step) applyChange(from, step)
    if (!same(sorted(from), sorted(to)) || !same(sorted(fileList.fileList(files, folders)), sorted(to)) || files.length !== to.files.size) wrong++
  }
  check('com 300 pares de listas ao acaso, a mudança sempre leva de uma à outra', wrong === 0, wrong)
}

// Links e código
{
  const { LinkResolver, LinkUpdater, wikiLinks } = links
  const rename = (text, from = 'Alvo.md', to = 'Novo.md', paths = ['Alvo.md', 'Outra.md']) => new LinkUpdater(paths, from, to).note(text, 'Nota.md')
  const found = (text) => [...wikiLinks(text)].join()
  const mixed = '```um``` no meio [[Alvo]]\n\nusa ``` solto [[Alvo]]\n\n```js\n[[Alvo]]\n```\n\n~~~\n[[Alvo]]\n```\n[[Alvo]]\n~~~\n\n``a ` [[Alvo]]`` e [[Alvo]]\n\n- item\n\n  ```\n  [[Alvo]]\n  ```\n\n[[Alvo]]\n'
  const wanted = mixed.replace('meio [[Alvo]]', 'meio [[Novo]]').replace('solto [[Alvo]]', 'solto [[Novo]]').replace('e [[Alvo]]', 'e [[Novo]]').replace(/\[\[Alvo\]\]\n$/, '[[Novo]]\n')
  check('crases no meio de uma linha não trocam o que é código e o que é link', rename(mixed) === wanted, rename(mixed))
  check('nem com as quebras de linha do Windows', rename(mixed.replaceAll('\n', '\r\n')) === wanted.replaceAll('\n', '\r\n'))
  check('um bloco de código que não fecha vai até o fim', found('[[A]]\n```\n[[B]]\n') === 'A')
  check('as tags seguem a mesma regra', same([...notes.parseNote('```x``` #uma\n\n```\n#duas\n```\n\n#três `#quatro`\n').tags], ['uma', 'três']), [...notes.parseNote('```x``` #uma\n\n```\n#duas\n```\n\n#três `#quatro`\n').tags])

  const board = '{"nodes":[{"id":"g","type":"group","background":"Fotos/Mar.png","backgroundStyle":"cover","label":"Fotos/Mar.png"}]}'
  check('renomear a imagem de fundo de um grupo muda o canvas', new LinkUpdater(['Fotos/Mar.png'], 'Fotos', 'Imagens').canvas(board, 'Q.canvas') === board.replace('"background":"Fotos', '"background":"Imagens'))
  check('e o índice sabe que o canvas usa a imagem', notes.parseCanvasFile(board).links.has('Fotos/Mar.png'))

  const mac = 'Cafe\u0301.md'
  const resolver = new LinkResolver([mac, 'Pasta/Nota.md'])
  check('um nome escrito no Mac é achado pelo link', 'Café'.length === 4 && resolver.resolve('Café') === mac && resolver.file('Café.md') === mac && resolver.markdown('Café.md', 'x.md') === mac)
  const twins = new LinkResolver(['Café.md', mac])
  check('com os dois jeitos no cofre, cada caminho leva ao seu', twins.file('Café.md') === 'Café.md' && twins.file(mac) === mac)
  check('renomear a nota do Mac muda o link', rename('[[Café]]', mac, 'Chá.md', [mac]) === '[[Chá]]')

  const sharp = (text, paths) => {
    const updater = new LinkUpdater(paths, 'Pasta', 'C#')
    return [updater.note(text, 'Outra.md'), updater.lost]
  }
  check('numa pasta com # no nome, o link fica só com o nome da nota', same(sharp('[[Pasta/Nota|x]] [[Pasta/Nota#Parte]] [a](Pasta/Nota.md)', ['Pasta/Nota.md']), ['[[Nota|x]] [[Nota#Parte]] [a](C%23/Nota.md)', false]), sharp('[[Pasta/Nota|x]] [[Pasta/Nota#Parte]] [a](Pasta/Nota.md)', ['Pasta/Nota.md']))
  check('com outra nota de mesmo nome, ele não é estragado e o app avisa', same(sharp('[[Pasta/Nota]] [[Pasta/Só uma]]', ['Pasta/Nota.md', 'Nota.md', 'Pasta/Só uma.md']), ['[[Pasta/Nota]] [[Só uma]]', true]), sharp('[[Pasta/Nota]] [[Pasta/Só uma]]', ['Pasta/Nota.md', 'Nota.md', 'Pasta/Só uma.md']))
}

// O topo da nota: propriedades ou um título entre duas linhas divisórias
{
  const { frontOf, frontLength } = texts
  const title = '---\n# Capítulo um: o começo\n---\ntexto\n'
  check('um título entre duas linhas divisórias não é de propriedades', frontOf(title) === null && frontOf('---\nSó um texto\n---\n') === null && frontOf('---\n- a: b\n---\n') === null)
  check('as propriedades continuam sendo', frontOf('---\na: 1\n---\nx')?.yaml === 'a: 1\n' && frontOf('\uFEFF---\r\n# nota\r\ntags:\r\n- x\r\n---\r\nx')?.length === 31 && frontOf('---\na: [1\n---')?.yaml === 'a: [1\n' && frontOf('---\n"a b": 1\n---\n') !== null, [frontOf('\uFEFF---\r\n# nota\r\ntags:\r\n- x\r\n---\r\nx')])
  check('um bloco vazio também, sem ir até a próxima linha divisória', frontLength('---\n---\ntexto\n---\n') === 8 && frontLength('---\nsem fim') === 0)
  const { items, body } = cover.splitNote(title)
  check('nos cartões e na busca, o título aparece', same(items, []) && body === title && notes.parseNote(title).body === title)
  const added = cover.changeNote(title, () => 'nota: 1\n')
  check('e ganhar uma propriedade não o apaga', added === `---\nnota: 1\n---\n${title}`, added)
}

// Grifos e comentários com código
{
  const { notesOf, highlightIn, closing } = annotations
  const comment = 'use `a == b`, não `a = b`'
  const text = `antes \`x==y==z\` ==trecho \`i = 1\`==${closing('azul', comment, '2026-12-29 14:30').slice(2)} fim\n\n\`\`\`\n==não==\n\`\`\`\n`
  const [note, ...rest] = notesOf(text)
  check('um comentário com código mantém os sinais de =', !rest.length && note.comment === comment && note.text === 'trecho `i = 1`' && note.color === 'azul' && note.pos === text.indexOf('==trecho'), note)
  check('e é o mesmo que a página lê', same({ ...highlightIn(text.slice(note.pos)), pos: note.pos }, note))
  const second = '---\na: 1\n---\n---\nb: `c=d`\n---\n==um==\n'
  check('um segundo bloco entre linhas divisórias não confunde as posições', same(notesOf(second).map(({ pos }) => pos), [second.indexOf('==um')]), notesOf(second))
  check('três crases na linha não escondem os grifos seguintes', notesOf('```x``` e ==um==\n\n==dois==\n').length === 2, notesOf('```x``` e ==um==\n\n==dois==\n'))

  const { toCell, fromCell } = table
  const cell = '==a==<!--azul 2026-12-29 14:30: um<br>dois \\| três--><br>fim'
  check('numa tabela, um comentário de duas linhas continua sendo um', toCell(cell) === '==a==<!--azul 2026-12-29 14:30: um<br>dois | três-->\nfim' && highlightIn(toCell(cell)).comment === 'um\ndois | três', toCell(cell))
  check('e volta igual para o arquivo', fromCell(toCell(cell)) === cell, fromCell(toCell(cell)))
}

// Observar a pasta do cofre
{
  /** Um watch de mentira: os testes dizem quando ele falha ao abrir e quando dá erro depois de aberto. */
  const opened = []
  let refusals = 0
  const fakeWatch = (root, options, listener) => {
    if (refusals) {
      refusals--
      throw new Error('ENOENT')
    }
    const watcher = Object.assign(new EventEmitter(), { root, options, listener, closed: false, close: () => (watcher.closed = true) })
    opened.push(watcher)
    return watcher
  }
  const seen = []
  const events = { change: (name) => seen.push(`mudou ${name}`), lost: () => seen.push('perdeu'), back: () => seen.push('voltou') }
  const wait = (ms) => new Promise((done) => setTimeout(done, ms))
  const until = async (test) => {
    for (let i = 0; i < 200 && !test(); i++) await wait(5)
    return test()
  }
  const observer = observe.observeFolder('cofre', events, fakeWatch, 5)
  check('a pasta é observada com as subpastas', opened.length === 1 && opened[0].root === 'cofre' && opened[0].options.recursive === true)
  opened[0].listener('change', 'Pasta\\nota.md')
  opened[0].listener('rename', null)
  check('as mudanças chegam com o nome, ou sem ele', same(seen, ['mudou Pasta\\nota.md', 'mudou null']), seen)
  seen.length = 0
  opened[0].emit('error', new Error('EPERM'))
  check('depois de um erro, a pasta é solta', opened[0].closed)
  check('e volta a ser observada sozinha, sem aviso de perda', (await until(() => opened.length === 2)) && same(seen, ['voltou']), seen)
  opened[1].listener('change', 'depois.md')
  check('as mudanças seguintes chegam', seen.at(-1) === 'mudou depois.md', seen)
  seen.length = 0
  refusals = 3
  opened[1].emit('error', new Error('EPERM'))
  check('com a pasta fora do ar, avisa uma vez só e continua tentando', (await until(() => opened.length === 3)) && same(seen, ['perdeu', 'voltou']), seen)
  opened[0].emit('error', new Error('atrasado'))
  await wait(30)
  check('um erro atrasado de quem já foi solto não muda nada', opened.length === 3 && !opened[2].closed)
  refusals = 1000
  opened[2].emit('error', new Error('EPERM'))
  await until(() => seen.includes('perdeu') && refusals < 998)
  observer.close()
  const left = refusals
  await wait(60)
  check('fechar o cofre para as tentativas', refusals === left && opened.length === 3, [refusals, left])
  refusals = 0
  const second = observe.observeFolder('outro', events, fakeWatch, 5)
  second.close()
  check('fechar solta a pasta', opened.at(-1).root === 'outro' && opened.at(-1).closed)
  seen.length = 0
  refusals = 3
  const never = []
  const silent = observe.observeFolder('mudo', { ...events, lost: (first) => never.push(first) }, fakeWatch, 5)
  check('uma pasta que não pode ser observada não impede de abrir o cofre', (await until(() => never.length === 1)) && never[0] === true, never)
  check('e continua sendo tentada', (await until(() => seen.includes('voltou'))) && opened.at(-1).root === 'mudo', seen)
  silent.close()
}

// Uma mudança dentro das linhas que acompanha o texto em edição
{
  const { followChanges } = texts
  const apply = (text, changes) => changes && [...changes].reverse().reduce((out, { from, to, insert }) => out.slice(0, from) + insert + out.slice(to), text)
  const follow = (before, edited, after) => apply(edited, followChanges(before, edited, after))
  const [before, after] = ['um [[A]]\nmeio\nfim [[A]] e [[A]]\n', 'um [[Nova]]\nmeio\nfim [[Nova]] e [[Nova]]\n']
  check('sem edição, o texto vira o novo', follow(before, before, after) === after)
  check('escrever entre os links mantém as duas mudanças', follow(before, before.replace('meio', 'meio\nmais'), after) === after.replace('meio', 'meio\nmais'))
  check('no começo, no fim e logo depois de um link também', follow(before, `x${before}`, after) === `x${after}` && follow(before, `${before}x`, after) === `${after}x` && follow(before, before.replace('[[A]]\n', '[[A]]!\n'), after) === after.replace('[[Nova]]\n', '[[Nova]]!\n'))
  check('mexer no próprio link não junta', followChanges(before, before.replace('[[A]]', '[[Ab]]'), after) === null)
  check('nem uma mudança que põe ou tira linhas', followChanges('a\nb', 'a\nbc', 'a\n\nb') === null)
}

// O arquivo aberto: gravação que falha
{
  /** Um cofre de mentira, com um arquivo só. */
  const disk = { text: 'início\n', hash: 'h0' }
  const written = []
  let failing = 0
  let [texts, hashes] = [0, 0]
  globalThis.window = {
    mynotes: {
      readFile: async () => (texts++, { text: disk.text, hash: disk.hash }),
      fileHash: async () => (hashes++, disk.hash),
      writeFile: async (_, text, expected) => {
        written.push(text)
        if (failing) {
          failing--
          throw new Error('EBUSY: arquivo em uso')
        }
        if (expected !== disk.hash) return { ok: false }
        Object.assign(disk, { text, hash: `h${written.length}` })
        return { ok: true, hash: disk.hash }
      }
    }
  }
  const { OpenFile } = await load(['src/ui/open-file.ts'], 'browser')
  mock.timers.enable({ apis: ['setTimeout'] })
  /** Deixa as promessas andarem. O relógio só anda com pass. */
  const drain = async () => {
    for (let i = 0; i < 5; i++) await new Promise((done) => setImmediate(done))
  }
  const pass = async (ms) => {
    mock.timers.tick(ms)
    await drain()
  }
  try {
    const file = await OpenFile.open('Nota.md')
    const unchanged = await file.changedOutside()
    Object.assign(disk, { text: 'outro\n', hash: 'h-fora' })
    const changed = await file.changedOutside()
    Object.assign(disk, { text: 'início\n', hash: 'h0' })
    check('saber se o arquivo mudou por fora não traz o texto de novo', !unchanged && changed && texts === 1 && hashes === 2, [unchanged, changed, texts, hashes])
    const states = []
    file.onStatus = (status) => states.push(typeof status === 'string' ? status : 'erro')
    failing = 2
    file.edit(() => 'primeira\n')
    await pass(800)
    check('uma gravação que falha mostra o erro e fica pendente', same(states, ['pending', 'erro']) && file.dirty && written.length === 1 && disk.text === 'início\n', [states, written])
    await pass(999)
    check('ela não é repetida antes da hora', written.length === 1, written)
    await pass(1)
    check('é tentada de novo sozinha, um segundo depois', written.length === 2 && file.dirty, written)
    await pass(2_999)
    check('se falha de novo, espera mais', written.length === 2, written)
    await pass(1)
    check('e grava quando dá, sem ninguém escrever mais nada', written.length === 3 && disk.text === 'primeira\n' && !file.dirty && states.at(-1) === 'saved', [states, written, disk])
    await pass(120_000)
    check('depois de gravar, para de tentar', written.length === 3, written)

    failing = 1
    file.edit(() => 'segunda\n')
    await pass(800)
    await pass(1_000)
    check('a falha seguinte volta a esperar só um segundo', written.length === 5 && disk.text === 'segunda\n', [written, disk])

    failing = 1
    file.edit(() => 'terceira\n')
    await pass(800)
    file.edit(() => 'quarta\n')
    await pass(800)
    check('escrever durante a espera grava o texto novo, sem esperar a nova tentativa', written.at(-1) === 'quarta\n' && disk.text === 'quarta\n' && !file.dirty, [written, disk])
    const before = written.length
    await pass(120_000)
    check('e a tentativa marcada antes não grava de novo', written.length === before, written)

    Object.assign(disk, { text: 'de fora\n', hash: 'fora' })
    file.edit(() => 'quinta\n')
    await pass(800)
    const refused = written.length
    await pass(120_000)
    check('uma mudança de fora não é tentada de novo nem coberta', states.at(-1) === 'conflict' && written.length === refused && disk.text === 'de fora\n' && file.dirty, [states, written, disk])
    await file.keepMine()
    await drain()
    check('até a pessoa escolher a versão dela', disk.text === 'quinta\n' && !file.dirty && texts === 1, [disk, texts])


    // O app atualizou um link da nota enquanto alguém escrevia nela
    let shown = 'quinta\nver [[A]]\n'
    file.edit(() => shown)
    await pass(800)
    file.onFollow = (find) => {
      const changes = find(shown)
      for (const { from, to, insert } of [...(changes ?? [])].reverse()) shown = shown.slice(0, from) + insert + shown.slice(to)
      return changes !== null
    }
    const relink = (hash, name) => {
      const from = disk.hash
      Object.assign(disk, { text: disk.text.replace(/\[\[.*\]\]/, `[[${name}]]`), hash })
      return [from, hash]
    }
    shown = `mais ${shown}`
    file.edit(() => shown)
    const first = relink('link-1', 'B')
    const second = relink('link-2', 'C')
    file.relinked(...first)
    file.relinked(...second)
    await pass(800)
    check('um link atualizado pelo próprio app se junta ao que está sendo escrito', states.at(-1) === 'saved' && shown === 'mais quinta\nver [[C]]\n' && disk.text === shown, [states.at(-1), shown, disk])
    shown = `e ${shown}`
    file.edit(() => shown)
    file.relinked(...relink('link-3', 'D'))
    Object.assign(disk, { text: 'de fora [[D]]\n', hash: 'fora-2' })
    await pass(800)
    check('uma mudança de fora depois dela continua perguntando', states.at(-1) === 'conflict' && disk.text === 'de fora [[D]]\n', [states.at(-1), disk])
    await file.keepMine()
    await drain()
    const [here] = relink('volta-1', 'E')
    file.relinked(here, 'volta-1')
    file.relinked('volta-1', here)
    Object.assign(disk, { text: 'de fora outra vez\n', hash: 'volta-1' })
    await drain()
    file.relinked('volta-2', 'volta-3')
    file.relinked('volta-3', 'volta-2')
    Object.assign(disk, { hash: 'volta-2' })
    shown = `z${shown}`
    file.edit(() => shown)
    await pass(800)
    check('renomear e voltar ao nome antigo não prende o app', states.at(-1) === 'conflict', states.at(-1))
    await file.keepMine()
    shown = 'quinta\n'
    file.edit(() => shown)
    await pass(800)

    failing = 5
    file.edit(() => 'sexta\n')
    await pass(800)
    const tried = written.length
    file.discard()
    await pass(120_000)
    check('largar o texto para as tentativas', written.length === tried && !file.dirty && disk.text === 'quinta\n', [written, disk])
  } finally {
    mock.timers.reset()
    delete globalThis.window
  }
}

// As páginas do cofre, uma cópia só para todas as telas
{
  /** Um índice de mentira: o teste diz o que há no cofre e manda os avisos. */
  const index = new Map()
  const put = (path, mtime = 1, props = []) => index.set(path, { path, size: 1, mtime, ctime: 1, tags: [], links: [], props })
  const asked = []
  let listener = null
  let listeners = 0
  let broken = false
  globalThis.window = {
    mynotes: {
      pages: async (paths) => {
        asked.push(paths ? paths.join() : 'todas')
        if (broken) throw new Error('O indexador parou')
        return (paths ?? [...index.keys()]).flatMap((path) => (index.has(path) ? [{ ...index.get(path) }] : []))
      },
      onVaultEvent: (next) => {
        listener = next
        listeners++
        return () => {}
      }
    }
  }
  const store = await load(['src/ui/pages-store.ts'], 'browser')
  const settle = async () => {
    for (let i = 0; i < 5; i++) await new Promise((done) => setImmediate(done))
  }
  const tell = async (event) => {
    listener(event)
    await settle()
  }
  const paths = () => [...(store.currentPages()?.keys() ?? [])].sort().join()
  try {
    for (const path of ['a.md', 'b.md', 'Pasta/c.md']) put(path)
    const seen = [0, 0, 0]
    const errors = []
    const stops = seen.map((_, i) => store.watchPages(() => seen[i]++, (error) => errors.push(error.message)))
    check('antes da primeira leitura não há páginas', store.currentPages() === null)
    await settle()
    check('três telas juntas fazem uma leitura só do cofre, e uma assinatura só dos avisos', same(asked, ['todas']) && listeners === 1 && paths() === 'Pasta/c.md,a.md,b.md' && same(seen, [1, 1, 1]), [asked, listeners, seen])
    const [a, b] = [store.currentPages().get('a.md'), store.currentPages().get('b.md')]
    put('b.md', 2, [{ key: 'nota', type: 'number', value: 7 }])
    await tell({ type: 'changed', paths: ['b.md', 'Foto.png'] })
    check('uma página que muda é a única lida de novo', same(asked, ['todas', 'b.md,Foto.png']) && store.currentPages().get('b.md').props[0].value === 7 && store.currentPages().get('b.md') !== b, asked)
    check('e as outras continuam as mesmas', store.currentPages().get('a.md') === a)
    put('nova.md', 3)
    index.delete('Pasta/c.md')
    await tell({ type: 'files-changed', files: [{ path: 'nova.md', size: 1, mtime: 3 }, { path: 'a.md', size: 1, mtime: 1 }], gone: ['Pasta/c.md'], folders: [], goneFolders: ['Pasta'] })
    check('da lista de arquivos, só o que é novo é lido, e o que saiu some', asked.at(-1) === 'nova.md' && paths() === 'a.md,b.md,nova.md', [asked, paths()])
    const moves = []
    const stopMoves = store.watchMoves((from, to) => moves.push(`${from} > ${to} com ${paths()}`))
    index.set('z.md', { ...index.get('nova.md'), path: 'z.md' })
    index.delete('nova.md')
    const requests = asked.length
    await tell({ type: 'moved', from: 'nova.md', to: 'z.md' })
    check('renomear muda o caminho sem ler nada, e avisa já com o caminho novo', asked.length === requests && same(moves, ['nova.md > z.md com a.md,b.md,z.md']) && store.currentPages().get('z.md').path === 'z.md' && store.currentPages().get('a.md') === a, [moves, asked])
    stopMoves()

    store.pageWritten('a.md', '---\nnota: 5\n---\ntexto')
    check('o que o app acabou de gravar aparece antes de o índice responder', store.currentPages().get('a.md').props?.[0]?.key === 'nota', store.currentPages().get('a.md').props)
    await settle()
    check('e depois vale o que o índice diz', asked.at(-1) === 'a.md' && same(store.currentPages().get('a.md').props, []), asked)

    stops.forEach((stop) => stop())
    const before = asked.length
    put('a.md', 9)
    put('d.md', 9)
    await tell({ type: 'changed', paths: ['a.md'] })
    await tell({ type: 'files-changed', files: [{ path: 'd.md', size: 1, mtime: 9 }], gone: ['b.md'], folders: [], goneFolders: [] })
    index.delete('b.md')
    check('sem nenhuma tela usando, as mudanças só ficam anotadas', asked.length === before, asked.slice(before))
    const stop = store.watchPages(() => {})
    await settle()
    check('quem volta lê só o que mudou enquanto esteve fora', same(asked.slice(before), ['a.md,d.md']) && paths() === 'a.md,d.md,z.md' && store.currentPages().get('a.md').mtime === 9, [asked.slice(before), paths()])
    await tell({ type: 'ready', indexed: 0, removed: 0, total: 3, ms: 1 })
    check('o cofre lido de novo por inteiro pede todas', asked.at(-1) === 'todas', asked)

    // Outro cofre
    index.clear()
    put('outro.md')
    listener({ type: 'changed', paths: ['a.md'] })
    listener({ type: 'files', files: [{ path: 'outro.md', size: 1, mtime: 1 }], folders: [] })
    check('ao abrir outro cofre, as páginas do anterior somem na hora', store.currentPages() === null)
    await settle()
    check('e as do cofre novo chegam, sem as respostas atrasadas do anterior', paths() === 'outro.md', paths())
    check('as do cofre novo são pedidas uma vez', asked.at(-1) === 'todas' && asked.at(-2) === 'a.md', asked.slice(-3))

    const fresh = await store.freshPages()
    check('quem não está na tela recebe as páginas em dia, sem ler de novo o que já está', fresh === store.currentPages() && asked.at(-1) === 'todas' && asked.at(-2) === 'a.md', asked.slice(-3))
    broken = true
    await tell({ type: 'changed', paths: ['outro.md'] })
    check('uma leitura que falha não apaga o que havia', paths() === 'outro.md' && errors.length === 0, [paths(), errors])
    const reported = []
    const stopBroken = store.watchPages(() => {}, (error) => reported.push(error.message))
    await tell({ type: 'changed', paths: ['outro.md'] })
    check('e o erro vai para quem está usando as páginas', reported.length > 0 && reported.every((message) => message === 'O indexador parou'), reported)
    stopBroken()
    stop()

    // Quem usa só algumas páginas, como a timeline: o cofre inteiro não é lido por causa delas.
    await (async () => {
      broken = false
      index.clear()
      for (const path of ['a.md', 'b.md', 'c.md', 'd.md']) put(path)
      const some = await load(['src/ui/pages-store.ts'], 'browser')
      const at = (path) => some.currentKnown().at(path)
      const state = (...list) => list.map((path) => (at(path) === undefined ? '?' : at(path) === null ? 'sem' : `${at(path).path}@${at(path).mtime}`)).join(' ')
      asked.length = 0
      let told = 0
      const stopFirst = some.watchSome(['a.md', 'x.md'], () => told++)
      check('antes de o índice responder, não se sabe nada das páginas pedidas', state('a.md', 'x.md') === '? ?')
      await settle()
      check('só as páginas pedidas vão ao índice, e não o cofre inteiro', same(asked, ['a.md,x.md']) && state('a.md', 'x.md', 'b.md') === 'a.md@1 sem ?' && some.currentPages() === null && told === 1, [asked, state('a.md', 'x.md', 'b.md'), told])
      const stopSecond = some.watchSome(['a.md', 'b.md'], () => {})
      await settle()
      check('outra tela pede só o que falta', same(asked, ['a.md,x.md', 'b.md']) && state('a.md', 'b.md') === 'a.md@1 b.md@1', asked)
      put('a.md', 2)
      put('c.md', 2)
      await tell({ type: 'changed', paths: ['a.md', 'c.md'] })
      check('das páginas que mudam, só as que alguém usa são lidas de novo', asked.at(-1) === 'a.md' && asked.length === 3 && state('a.md') === 'a.md@2', asked)
      put('x.md', 3)
      await tell({ type: 'files-changed', files: [{ path: 'x.md', size: 1, mtime: 3 }, { path: 'e.md', size: 1, mtime: 3 }], gone: ['b.md'], folders: [], goneFolders: [] })
      index.delete('b.md')
      check('uma página esperada que passa a existir aparece, e a apagada some', asked.at(-1) === 'x.md' && asked.length === 4 && state('x.md', 'b.md') === 'x.md@3 sem', [asked, state('x.md', 'b.md')])
      index.set('y.md', { ...index.get('x.md'), path: 'y.md' })
      index.delete('x.md')
      await tell({ type: 'moved', from: 'x.md', to: 'y.md' })
      check('renomear muda o caminho do que já se sabia, sem ler nada', asked.length === 4 && state('y.md') === 'y.md@3', [asked, state('y.md')])
      const now = await some.pagesNow(['c.md', 'z.md'])
      check('quem vai passar a usar uma página a recebe como está no índice', asked.at(-1) === 'c.md,z.md' && now.get('c.md').mtime === 2 && now.get('z.md') === null, asked)
      stopFirst()
      stopSecond()
      put('a.md', 5)
      const quiet = asked.length
      await tell({ type: 'changed', paths: ['a.md'] })
      check('sem nenhuma tela usando, nada é lido', asked.length === quiet, asked.slice(quiet))
      const stopThird = some.watchSome(['a.md', 'y.md'], () => {})
      await settle()
      check('quem volta lê de novo só o que mudou enquanto esteve fora', same(asked.slice(quiet), ['a.md']) && state('a.md', 'y.md') === 'a.md@5 y.md@3', [asked.slice(quiet), state('a.md', 'y.md')])
      put('c.md', 9)
      const unused = asked.length
      await tell({ type: 'changed', paths: ['c.md'] })
      const stopLate = some.watchSome(['c.md'], () => {})
      await settle()
      check('uma página que mudou sem ninguém usando é lida de novo quando alguém precisa dela', same(asked.slice(unused), ['c.md']) && state('c.md') === 'c.md@9', [asked.slice(unused), state('c.md')])
      stopLate()
      await tell({ type: 'ready', indexed: 0, removed: 0, total: 5, ms: 1 })
      check('com o cofre conferido de novo, só as páginas em uso são pedidas', same(asked.at(-1).split(',').sort(), ['a.md', 'y.md']), asked.at(-1))

      const stopWhole = some.watchPages(() => {})
      await settle()
      check('quando uma base abre, o cofre inteiro é lido uma vez', asked.at(-1) === 'todas' && some.currentPages().size === index.size && state('d.md') === 'd.md@1', asked.slice(-2))
      const before = asked.length
      const stopFourth = some.watchSome(['d.md', 'nada.md'], () => {})
      await settle()
      check('e daí em diante as páginas pedidas saem dele, sem novo pedido', asked.length === before && state('d.md', 'nada.md') === 'd.md@1 sem', asked.slice(before))
      stopWhole()
      put('d.md', 7)
      await tell({ type: 'changed', paths: ['d.md'] })
      check('e continuam em dia mesmo sem nenhuma base aberta', asked.at(-1) === 'd.md' && state('d.md') === 'd.md@7', asked.slice(before))
      listener({ type: 'files', files: [], folders: [] })
      check('ao abrir outro cofre, nada do anterior vale', state('d.md', 'a.md') === '? ?')
      await settle()
      check('e as páginas em uso são pedidas ao cofre novo', same(asked.at(-1).split(',').sort(), ['a.md', 'd.md', 'nada.md', 'y.md']) && some.currentPages() === null, asked.at(-1))
      stopThird()
      stopFourth()

      const third = await load(['src/ui/pages-store.ts'], 'browser')
      const from = asked.length
      const stops = [third.watchSome(['a.md', 'd.md'], () => {}), third.watchSome(['d.md'], () => {})]
      await settle()
      check('duas telas que pedem a mesma página ao mesmo tempo fazem um pedido só', same(asked.slice(from), ['a.md,d.md']), asked.slice(from))
      listener({ type: 'files', files: [], folders: [] })
      check('e outro cofre também apaga o que foi pedido página a página', third.currentKnown().at('a.md') === undefined && third.currentKnown().at('d.md') === undefined)
      await settle()
      for (const stop of stops) stop()
    })()

    // O que muda entre o pedido e a resposta, e arquivos que o índice só consegue ler depois
    await (async () => {
      const late = await load(['src/ui/pages-store.ts'], 'browser')
      const at = (path) => late.currentKnown().at(path)
      const stop = late.watchSome(['a.md'], () => {})
      await settle()
      await tell({ type: 'changed', paths: ['a.md'] })
      put('a.md', 20)
      await tell({ type: 'indexed', paths: ['a.md', 'ninguem.md'] })
      check('um arquivo que o índice só conseguiu ler depois aparece como ficou', at('a.md').mtime === 20, at('a.md'))
      put('a.md', 21)
      const from = asked.length
      listener({ type: 'changed', paths: ['a.md'] })
      listener({ type: 'indexed', paths: ['a.md'] })
      await settle()
      check('uma gravação comum continua com uma leitura só', same(asked.slice(from), ['a.md']) && at('a.md').mtime === 21, asked.slice(from))

      put('m.md', 1)
      const now = late.pagesNow(['m.md'])
      put('m.md', 2)
      listener({ type: 'changed', paths: ['m.md'] })
      check('quem pediu uma página recebe a resposta, mesmo que ela mude no caminho', (await now).get('m.md')?.path === 'm.md')
      const stopLate = late.watchSome(['m.md'], () => {})
      await settle()
      check('e ela é lida de novo quando alguém a usa', at('m.md').mtime === 2, at('m.md'))
      stopLate()

      const stopWhole = late.watchPages(() => {})
      await settle()
      stopWhole()
      stop()
      index.clear()
      put('n.md', 1)
      late.forgetPages()
      check('ao trocar de cofre, nada do anterior vale, antes mesmo de o índice novo avisar', at('n.md') === undefined && at('a.md') === undefined && late.currentPages() === null)
      const stopNew = late.watchSome(['n.md'], () => {})
      await settle()
      check('e as páginas do cofre novo são achadas', at('n.md')?.path === 'n.md', at('n.md'))
      stopNew()
    })().catch((error) => check('as páginas atrasadas', false, error.message))
  } finally {
    delete globalThis.window
  }
}

// Procurar um cartão do canvas pelo id
{
  const { CanvasDoc } = await load(['src/canvas/canvas-doc.ts'])
  const card = (id, text) => ({ id, type: 'text', text, x: 0, y: 0, width: 100, height: 50 })
  const MANY = 300
  const file = { text: JSON.stringify({ nodes: Array.from({ length: MANY }, (_, i) => card(`c${i}`, `texto ${i}`)), edges: [] }), edit() {} }
  const doc = new CanvasDoc(file)
  const byHand = (id) => doc.data.nodes.find((node) => node.id === id)
  const ids = Array.from({ length: MANY }, (_, i) => `c${i}`)
  const agrees = () => [...ids, 'nenhum'].every((id) => doc.nodeOf(id) === byHand(id))
  check('procurar um cartão pelo id dá o mesmo que percorrer a lista', agrees() && doc.nodeOf('c7').text === 'texto 7' && doc.nodeOf('nenhum') === undefined)
  /** Quantas vezes a lista de cartões começou a ser percorrida: toda passada lê o primeiro. */
  let passes = 0
  const watched = (nodes) => new Proxy(nodes, { get: (target, key, receiver) => (key === '0' && passes++, Reflect.get(target, key, receiver)) })
  doc.data = { ...doc.data, nodes: watched(doc.data.nodes) }
  for (const id of ids) doc.nodeOf(id)
  for (const id of ids) doc.nodeOf(id)
  check('com muitos cartões escolhidos, a lista é percorrida uma vez só, e não uma vez por cartão', passes === 1, passes)
  doc.apply((data) => ({ ...data, nodes: data.nodes.map((node) => (node.id === 'c7' ? { ...node, text: 'mudou' } : node)).filter((node) => node.id !== 'c9') }))
  check('depois de uma mudança, vale o cartão novo', doc.nodeOf('c7').text === 'mudou' && doc.nodeOf('c9') === undefined && agrees())
  doc.undo()
  check('desfazer traz o de antes', doc.nodeOf('c7').text === 'texto 7' && doc.nodeOf('c9')?.text === 'texto 9' && agrees())
  doc.redo()
  check('e refazer, o de depois', doc.nodeOf('c7').text === 'mudou' && doc.nodeOf('c9') === undefined && agrees())
  doc.setSettings({ ...doc.settings })
  check('mudar as configurações não perde os cartões', doc.nodeOf('c7').text === 'mudou' && agrees())
  const twice = new CanvasDoc({ text: JSON.stringify({ nodes: [card('igual', 'primeiro'), card('igual', 'segundo')], edges: [] }), edit() {} })
  check('com dois cartões de mesmo id, vale o primeiro, como antes', twice.nodeOf('igual').text === 'primeiro')
}

// O que canvas, timeline e base têm em comum: desfazer, e continuar na memória ao trocar de aba
{
  const { CanvasDoc, TimelineDoc, BaseDoc } = await load(['src/canvas/canvas-doc.ts', 'src/timeline/timeline-doc.ts', 'src/base/base-doc.ts'])
  const item = (id) => ({ id, type: 'file', file: `${id}.md` })
  const box = (id) => ({ id, type: 'text', text: id, x: 0, y: 0, width: 100, height: 50 })
  const canvas = { text: '', edit: (read) => (canvas.saved = read()) }
  const timeline = { text: '', edit: (read) => (timeline.saved = read()) }
  const base = { text: '', edit: (read) => (base.saved = read()) }
  const screens = [
    { name: 'canvas', Doc: CanvasDoc, file: canvas, change: (doc, i) => doc.apply((data) => ({ ...data, nodes: [...data.nodes, box(`c${i}`)] })) },
    { name: 'timeline', Doc: TimelineDoc, file: timeline, change: (doc, i) => doc.apply({ ...doc.data, nodes: [...doc.data.nodes, item(`p${i}`)] }) },
    { name: 'base', Doc: BaseDoc, file: base, change: (doc, i) => doc.renameView(0, `Nome ${i}`) }
  ]
  for (const { name, Doc, file, change } of screens) {
    const doc = Doc.of(file)
    change(doc, 1)
    const one = file.saved
    change(doc, 2)
    const two = file.saved
    await doc.undo()
    check(`${name}: desfazer grava o passo anterior e deixa refazer`, file.saved === one && one !== two && doc.canUndo && doc.canRedo)
    await doc.redo()
    check(`${name}: refazer grava de novo o que foi desfeito`, file.saved === two && !doc.canRedo)
    await doc.undo()
    change(doc, 3)
    check(`${name}: uma mudança nova descarta o que dava para refazer`, !doc.canRedo && file.saved !== two)
    const last = file.saved
    check(`${name}: voltar para a aba mantém o histórico se o arquivo está igual`, Doc.of({ text: last, edit: file.edit }, doc) === doc && doc.canUndo)
    const outside = Doc.of({ text: one, edit: file.edit }, doc)
    check(`${name}: com o arquivo mudado por fora, o histórico antigo não vale mais`, outside !== doc && !outside.canUndo)
    for (let i = 0; i < 250; i++) change(doc, i + 10)
    let steps = 0
    for (; doc.canUndo; steps++) await doc.undo()
    check(`${name}: o histórico guarda os últimos 200 passos`, steps === 200, steps)
  }
}

// O texto dos cartões da timeline, lido aos poucos
{
  const { lazyTexts } = await load(['src/timeline/lazy-texts.ts'])
  const settle = async () => {
    for (let i = 0; i < 5; i++) await new Promise((done) => setImmediate(done))
  }
  /** Um leitor de mentira: cada leitura fica parada até o teste soltar. */
  const disk = new Map()
  const asked = []
  const open = new Map()
  let most = 0
  const reader = (path) =>
    new Promise((done, fail) => {
      asked.push(path)
      open.set(path, () => (disk.has(path) ? done(disk.get(path)) : fail(new Error('sem arquivo'))))
      most = Math.max(most, open.size)
    })
  /** Solta as leituras paradas. Sem caminhos, todas. */
  const release = async (...paths) => {
    for (const path of paths.length ? paths : [...open.keys()]) {
      open.get(path)()
      open.delete(path)
    }
    await settle()
  }
  const page = (name, stamp = '1') => ({ path: name, stamp })
  for (const name of 'abcdefgh') disk.set(name, `texto de ${name}`)

  const texts = lazyTexts(reader, 2, 4)
  let arrived = 0
  texts.onChange = () => arrived++
  check('antes de pedir, nenhum texto é lido', asked.length === 0 && texts.get('a') === undefined)
  texts.want([page('c'), page('a'), page('b')])
  check('os textos pedidos são lidos na ordem de importância, poucos de cada vez', same(asked, ['c', 'a']) && texts.get('c') === undefined, asked)
  await release('c')
  check('cada texto aparece quando chega, e avisa', texts.get('c') === 'texto de c' && arrived === 1 && same(asked, ['c', 'a', 'b']), [asked, arrived])
  await release()
  check('até todos chegarem', texts.get('a') === 'texto de a' && texts.get('b') === 'texto de b' && arrived === 3 && most === 2, [arrived, most])
  texts.want([page('a'), page('b'), page('c')])
  await settle()
  check('pedir de novo o que não mudou não lê nada', asked.length === 3, asked)

  disk.set('a', 'outro texto')
  texts.want([page('a', '2'), page('b')])
  check('um arquivo que mudou é lido de novo, e até lá vale o texto antigo', same(asked.slice(3), ['a']) && texts.get('a') === 'texto de a', asked)
  // Mudou de novo antes de a leitura acabar.
  disk.set('a', 'terceiro texto')
  texts.want([page('a', '3'), page('b')])
  check('enquanto um texto é lido, ele não é pedido outra vez', asked.length === 4, asked)
  await release('a')
  check('uma mudança durante a leitura faz ler de novo no fim dela', asked.length === 5 && asked[4] === 'a', asked)
  await release()
  check('e fica o texto mais novo', texts.get('a') === 'terceiro texto', texts.get('a'))

  texts.want([page('z')])
  await release()
  check('um arquivo que não pôde ser lido fica marcado', texts.get('z') === null && asked.at(-1) === 'z', texts.get('z'))
  const before = asked.length
  texts.want([page('z'), page('a', '3')])
  check('e ganha outra chance quando volta a interessar, sem sumir até lá', asked.length === before + 1 && asked.at(-1) === 'z' && texts.get('z') === null, asked.slice(before))
  disk.set('z', 'agora sim')
  await release()
  check('e aparece se a leitura der certo', texts.get('z') === 'agora sim', texts.get('z'))

  // A leitura pode ser trocada, e o que foi pedido antes continua a chegar.
  texts.want([page('d'), page('e'), page('f')])
  const old = texts.read
  let other = 0
  texts.read = (path) => {
    other++
    return old(path)
  }
  texts.want([page('f'), page('g')])
  await release()
  await release()
  check('trocar o que interessa não perde as leituras já começadas, e o resto segue a nova ordem', texts.get('d') === 'texto de d' && texts.get('e') === 'texto de e' && same(asked.slice(-4), ['d', 'e', 'f', 'g']) && other === 2, [asked.slice(-4), other])
  check('só ficam guardados os últimos, e os que estão em uso', texts.get('f') === 'texto de f' && texts.get('g') === 'texto de g' && ['a', 'b', 'c', 'z', 'd', 'e', 'f', 'g'].filter((name) => texts.get(name) !== undefined).length === 4, ['a', 'b', 'c', 'z', 'd', 'e', 'f', 'g'].filter((name) => texts.get(name) !== undefined))
  texts.want([page('a', '3'), page('b'), page('c'), page('h'), page('f'), page('g')])
  await release()
  await release()
  await release()
  check('os que estão em uso nunca saem, mesmo passando do limite', ['a', 'b', 'c', 'h', 'f', 'g'].every((name) => texts.get(name) === disk.get(name)), ['a', 'b', 'c', 'h', 'f', 'g'].map((name) => texts.get(name)))
  const few = lazyTexts(reader, 4, 3)
  few.want([page('a'), page('b'), page('c')])
  await release()
  few.want([page('a', '2')])
  await release()
  few.want([page('d')])
  await release()
  check('sai primeiro o que foi lido há mais tempo', same(['a', 'b', 'c', 'd'].filter((name) => few.get(name) !== undefined), ['a', 'c', 'd']), ['a', 'b', 'c', 'd'].filter((name) => few.get(name) !== undefined))
}

// As opções das propriedades do tipo lista
{
  const { listOf, withList, addOption, changeOption, moveOption, pickOption, renameValue, usedOptions } = lists
  check('uma lista que não existe, ou com outro formato, é null', [{}, { a: 1 }, { a: { options: 'x' } }, { a: [] }].every((saved) => listOf(saved, 'a') === null) && listOf({}, 'constructor') === null)
  check('uma opção sem nome é ignorada', same(listOf({ a: { options: [{ name: 'x', color: 'azul' }, { name: '' }, 3, null] } }, 'a'), { options: [{ name: 'x', color: 'azul' }], single: false }))
  check('gravar uma lista mantém as outras e os campos desconhecidos', same(withList({ a: { options: [], extra: 1 }, b: 2 }, 'a', { options: [{ name: 'x' }], single: true }), { a: { options: [{ name: 'x' }], extra: 1, single: true }, b: 2 }))
  const three = ['a', 'b', 'c'].map((name) => ({ name }))
  const order = (options) => options.map(({ name }) => name).join('')
  check('uma opção não se repete por causa das maiúsculas', addOption(three, 'B') === three && order(addOption(three, 'd')) === 'abcd')
  check('mover uma opção não passa das pontas', order(moveOption(three, 'a', 1)) === 'bac' && order(moveOption(three, 'a', -1)) === 'abc' && order(moveOption(three, 'c', 1)) === 'abc')
  check('mudar uma opção não mexe nas outras', same(changeOption(three, 'b', { color: 'rosa' }), [{ name: 'a' }, { name: 'b', color: 'rosa' }, { name: 'c' }]))
  check('escolher soma, tira ou troca', same([pickOption(['a'], 'b', false), pickOption(['a', 'b'], 'a', false), pickOption(['a', 'x'], 'b', true), pickOption(['a'], 'a', true)], [['a', 'b'], ['b'], ['b'], []]))
  check('trocar um nome não repete o que a página já tinha', same(renameValue(['a', 'b', 'c'], 'a', 'c'), ['c', 'b']))
  const page = (key, type, value) => ({ props: [{ key, type, value }] })
  check('as opções usadas vêm só das listas com esse nome', same(usedOptions([page('n', 'list', ['10', '9', 'b']), page('n', 'text', 'fora'), page('m', 'list', ['fora']), { props: null }, page('n', 'list', ['b', ''])], 'n').map(({ name }) => name), ['9', '10', 'b']))
}

// Painéis numa janela estreita
{
  const fit = (room, left, right, asked = null) => {
    const shown = panelFit.panelsThatFit({ room, least: 400, left, right, asked })
    return `${shown.left ? 'E' : ''}${shown.right ? 'D' : ''}`
  }
  check('com espaço, os painéis ficam como a pessoa deixou', same([fit(1000, 288, 296), fit(1000, 288, null), fit(1000, null, 296), fit(1000, null, null)], ['ED', 'E', 'D', '']))
  check('sem lugar para os dois, fica o pedido por último', same([fit(900, 288, 296), fit(900, 288, 296, 'right'), fit(900, 288, 296, 'left')], ['D', 'D', 'E']))
  check('sem lugar para nenhum, só aparece o que foi pedido', same([fit(600, 288, 296), fit(600, 288, 296, 'left'), fit(600, 288, null, 'left'), fit(600, null, 296, 'right'), fit(600, null, 296, 'left')], ['', 'E', 'E', 'D', '']))
}

console.log(failed ? `${failed} falha(s)` : 'Tudo certo')
process.exit(failed ? 1 : 0)
