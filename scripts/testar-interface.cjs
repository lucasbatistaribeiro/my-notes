// Abas, painéis, busca rápida, paleta e cofres recentes. Iniciado por testar.mjs.
const { existsSync, readFileSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { start, sleep, until } = require('./driver.cjs')

const vault = process.env.MYNOTES_COFRE
const other = process.env.MYNOTES_OUTRO
const at = (name) => join(vault, name)
const read = (name) => (existsSync(at(name)) ? readFileSync(at(name), 'utf8') : null)
let failed = 0
let shownErrors = []
const check = (name, ok, detail = '') => {
  if (!ok) failed++
  console.log(`${ok ? 'ok   ' : 'FALHA'} ${name}${ok ? '' : `\n      ${detail}`}`)
}

async function main() {
  const t = await start()
  shownErrors = t.errors
  const { run, open, key, waitFor, click, fill, menuOf, press } = t
  const soon = (test) => until(async () => test(), '').then(() => true, () => false)
  const q = JSON.stringify
  const list = (selector) => run(`[...document.querySelectorAll(${q(selector)})].map((e) => e.textContent).join()`)
  const tabs = () => run(`[...document.querySelectorAll('.tab')].map((e) => (e.ariaSelected === 'true' ? '*' : '') + e.textContent).join()`)
  const tabsAre = async (name, wanted) => check(name, await soon(async () => (await tabs()) === wanted), `${await tabs()} em vez de ${wanted}`)
  const title = () => run(`document.querySelector('header .title')?.textContent ?? ''`)
  const body = () => run(`document.querySelector('.cm-content')?.textContent ?? ''`)
  const titleIs = (name) => soon(async () => (await title()) === name)
  const ctrlClick = (selector, name, button = 0) =>
    waitFor(
      `(() => { const e = [...document.querySelectorAll(${q(selector)})].find((e) => e.textContent === ${q(name)}); if (!e) return false
        for (const type of ['mousedown', 'mouseup', ${button} ? 'auxclick' : 'click']) e.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, ctrlKey: !${button}, button: ${button} })); return true })()`,
      `clicar em ${name}`
    )
  const focused = () => waitFor(`document.activeElement?.classList.contains('cm-content')`, 'foco no texto')
  const noDialog = () => waitFor(`!document.querySelector('dialog')`, 'janela fechada')

  if (process.env.MYNOTES_ETAPA === '2') return second()
  await t.ready()

  // Abas e histórico
  await tabsAre('começa com uma aba nova', '*Nova aba')
  await open('A')
  await open('B')
  await tabsAre('abrir usa a aba atual', '*B')
  key('Left', ['alt'])
  check('Alt+← volta', await titleIs('A'), await title())
  key('Right', ['alt'])
  check('Alt+→ avança', await titleIs('B'), await title())
  await ctrlClick('.row', 'C')
  await tabsAre('Ctrl+clique abre em outra aba', 'B,*C')
  await ctrlClick('.row', 'A', 1)
  await tabsAre('o botão do meio também', 'B,C,*A')
  await focused()
  key('Tab', ['control'])
  await tabsAre('Ctrl+Tab passa para a próxima', '*B,C,A')
  key('Tab', ['control', 'shift'])
  await tabsAre('Ctrl+Shift+Tab volta', 'B,C,*A')
  key('w', ['control'])
  await tabsAre('Ctrl+W fecha a aba, não a janela', 'B,*C')
  key('t', ['control', 'shift'])
  await tabsAre('Ctrl+Shift+T reabre no lugar', 'B,C,*A')
  await run(`(() => {
    const [first, , last] = document.querySelectorAll('.tab'); const data = new DataTransfer(); const r = first.getBoundingClientRect()
    const fire = (e, type, x) => e.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data, clientX: x, clientY: r.y + 5 }))
    fire(last, 'dragstart', 0); fire(first, 'dragover', r.x + 5); fire(first, 'drop', r.x + 5) })()`)
  await tabsAre('arrastar muda a ordem', '*A,B,C')

  // Um arquivo por aba
  await open('B')
  await tabsAre('abrir o que já está em uma aba vai para ela', 'A,*B,C')
  await ctrlClick('.row', 'C')
  await tabsAre('com Ctrl+clique também, sem repetir', 'A,B,*C')
  key('t', ['control'])
  await tabsAre('uma aba nova', 'A,B,C,*Nova aba')
  await open('A')
  await tabsAre('não fica para trás ao abrir o que já está aberto', '*A,B,C')

  // Texto ao trocar de aba
  await focused()
  key('End', ['control'])
  await t.page.insertText(' rascunho')
  key('Tab', ['control'])
  await titleIs('B')
  check('trocar de aba grava na hora', read('A.md').includes(' rascunho'), read('A.md'))
  key('Tab', ['control', 'shift'])
  await titleIs('A')
  await focused()
  key('z', ['control'])
  check('ao voltar, dá para desfazer', await soon(async () => !(await body()).includes('rascunho')), await body())
  await soon(() => !read('A.md').includes('rascunho'))
  await open('Longa')
  await run(`document.querySelector('.cm-scroller').scrollTop = 3000`)
  await sleep(150)
  // A altura do que ainda não foi desenhado é estimada, então vale a linha no alto, não os pixels.
  const topLine = () => run(`(() => { const box = document.querySelector('.cm-scroller').getBoundingClientRect(); return [...document.querySelectorAll('.cm-line')].find((l) => l.getBoundingClientRect().bottom > box.top + 2)?.textContent })()`)
  const line = await topLine()
  key('Tab', ['control'])
  await titleIs('B')
  writeFileSync(at('Longa.md'), readFileSync(at('Longa.md'), 'utf8') + 'mudou fora')
  key('Tab', ['control', 'shift'])
  await titleIs('Longa')
  check('a rolagem é mantida, mesmo com mudança de fora', await soon(async () => (await topLine()) === line) && /linha 1\d\d/.test(line), `${await topLine()} em vez de ${line}`)
  key('End', ['control'])
  check('e o texto de fora aparece', await soon(async () => (await body()).includes('mudou fora')))

  // Renomear e excluir com abas
  await menuOf('C')
  await click('Renomear')
  await fill('Cê')
  await tabsAre('renomear muda o nome na aba', '*Longa,B,Cê')
  await menuOf('B')
  await click('Excluir')
  await tabsAre('excluir fecha a aba da nota', '*Longa,Cê')
  key('Left', ['alt'])
  check('voltar pula o que saiu', await titleIs('A'), await title())

  // Conflito não some ao fechar a aba
  await focused()
  await t.page.insertText('meu ')
  writeFileSync(at('A.md'), 'de fora')
  await waitFor(`document.body.textContent.includes('mudou fora do app')`, 'conflito')
  key('w', ['control'])
  await sleep(400)
  check('não fecha uma aba com texto não salvo', (await tabs()) === '*A,Cê' && (await body()).includes('meu '), await tabs())
  await click('Usar a versão de fora')
  await soon(async () => (await body()) === 'de fora')

  // Busca rápida
  key('o', ['control'])
  await fill('memoria', false)
  check('busca rápida ignora acentos', await soon(async () => (await list('[role=option]')) === 'Memória da águaPasta,Criar a nota "memoria"'), await list('[role=option]'))
  key('Return')
  await noDialog()
  check('Enter abre a primeira', await titleIs('Memória da água'), await title())
  key('o', ['control'])
  await waitFor(`document.querySelector('[role=option]')`, 'lista')
  check('sem texto, mostra as últimas abertas', (await list('[role=option]')).startsWith('Memória da águaPasta,A,'), await list('[role=option]'))
  await fill('Nota inventada')
  check('sem resultado, cria a nota', (await titleIs('Nota inventada')) && read('Pasta/Nota inventada.md') === '', await title())

  // Paleta
  await noDialog()
  await focused()
  key('p', ['control'])
  await fill('painel dir', false)
  check('a paleta filtra os comandos', await soon(async () => (await list('[role=option]')) === 'Mostrar ou esconder o painel direito'), await list('[role=option]'))
  key('Return')
  check('e executa', await waitFor(`document.querySelector('aside.right')`, 'painel').catch(() => false))
  await noDialog()
  key('p', ['control'])
  await fill('abrir nota')
  check('um comando pode abrir outra janela', await waitFor(`document.querySelector('dialog[open][aria-label="Abrir ou criar uma nota"]')`, 'busca').catch(() => false))
  key('Escape')
  await noDialog()

  // Painel direito
  await open('Alvo')
  const items = () => list('.right .item')
  check('links inversos', await soon(async () => (await items()) === 'OrigemRaiz do cofre'), await items())
  // Uma nota ganha um link sem a lista de arquivos mudar.
  writeFileSync(at('Cê.md'), 'nota c [[Alvo]]')
  check('os links inversos acompanham as edições', await soon(async () => (await items()) === 'CêRaiz do cofre,OrigemRaiz do cofre'), await items())
  await ctrlClick('.right .item', 'OrigemRaiz do cofre')
  check('Ctrl+clique abre o link inverso em outra aba', await titleIs('Origem'))
  await press('Painel esquerdo')
  const slot = `document.querySelector('.reveal.left')?.getBoundingClientRect().width`
  /** Quadros em que o painel fechado apareceria inteiro, por cima da barra. */
  let flashes = 0
  const widths = async () => {
    const list = []
    for (let i = 0; i < 40; i++) {
      const [width, bare] = await run(`new Promise((done) => requestAnimationFrame(() => done([${slot} ?? 0, !!document.querySelector('.reveal.left[inert]:not([data-moving])')])))`)
      if (bare) flashes++
      list.push(width)
      if (i > 4 && list.at(-1) === list.at(-4)) break
    }
    return list
  }
  const closing = await widths()
  check('o painel desliza ao fechar', closing.filter((width) => width > 1 && width < 287).length >= 3 && closing.every((width, i) => !i || width <= closing[i - 1]), closing.join(' '))
  check('dá para esconder o painel esquerdo', await soon(() => run(`!document.querySelector('aside:not(.right)')`)))
  await press('Painel esquerdo')
  const opening = await widths()
  check('sem piscar no fim, em pixels inteiros', !flashes && [...closing, ...opening].every(Number.isInteger), `${flashes} | ${closing} | ${opening}`)
  check('e ao abrir', opening.filter((width) => width > 1 && width < 287).length >= 3 && opening.every((width, i) => !i || width >= opening[i - 1]), opening.join(' '))
  // Dois cliques seguidos: fica como estava.
  await press('Painel esquerdo')
  await sleep(80)
  await press('Painel esquerdo')
  check('um clique no meio do caminho volta', await soon(() => run(`${slot} === 288 && !document.querySelector('.reveal.left[data-moving]')`)), await run(slot))
  await click('Sumário')
  check('sumário sem código nem marcação', await soon(async () => (await items()) === 'Um,Dois forte,Três link'), await items())
  await focused()
  key('End', ['control'])
  // Teclas e texto chegam por caminhos diferentes.
  await sleep(150)
  await t.page.insertText('\n\n## Quatro')
  check('o sumário acompanha a digitação', await soon(async () => (await items()).endsWith('Quatro')), await items())
  await run(`[...document.querySelectorAll('.right .item')][1].click()`)
  await focused()
  await t.page.insertText('>')
  check('clicar num título leva a ele', await soon(() => read('Origem.md').includes('\n## >Dois')), read('Origem.md'))
  await click('Tags')
  check('tags com a contagem', await soon(async () => (await items()) === '#projeto2,#projeto/casa1'), await items())
  key('End', ['control'])
  await sleep(150)
  await t.page.insertText('\n\n#nova')
  check('as tags acompanham o que é escrito', await soon(async () => (await items()) === '#nova1,#projeto2,#projeto/casa1'), await items())
  await ctrlClick('.right .item', '#projeto2')
  check('clicar numa tag busca as notas dela', await soon(async () => (await run(`[...document.querySelectorAll('.result strong')].map((e) => e.textContent).sort().join()`)) === 'Alvo,Memória da água,Origem'), await list('.result strong'))
  const search = (text) => run(`window.mynotes.search(${q(text)}).then((r) => r.hits.map((h) => h.path).join())`)
  check('tag e palavra juntas', (await search('#projeto rio')) === 'Pasta/Memória da água.md', await search('#projeto rio'))
  check('links inversos com nomes repetidos', (await run(`Promise.all([window.mynotes.backlinks('Igual.md'), window.mynotes.backlinks('Pasta/Igual.md')]).then((r) => r.join('|'))`)) === 'Origem.md|Alvo.md')
  key('f', ['control', 'shift'])
  check('Ctrl+Shift+F vai para a busca', await waitFor(`document.activeElement?.type === 'search'`, 'foco').catch(() => false))

  // Filtro por pasta
  const typed = () => run(`document.querySelector('.search-top input').value`)
  const filter = () => run(`document.querySelector('.search-folder .labeled').textContent`)
  const results = () => run(`[...document.querySelectorAll('.result strong')].map((e) => e.textContent).sort().join()`)
  const resultsAre = async (name, wanted) => check(name, await soon(async () => (await results()) === wanted), await results())
  check('sem filtro, o controle mostra todas as pastas', (await filter()) === 'Todas as pastas', await filter())
  await click('Todas as pastas')
  await fill('pas')
  check('escolher a pasta escreve o filtro e mantém o texto', await soon(async () => (await typed()) === 'path:"/Pasta/" #projeto'), await typed())
  check('e o controle mostra a pasta', (await filter()) === 'Pasta', await filter())
  await resultsAre('os resultados são só da pasta', 'Memória da água')
  check('o foco volta para o texto', await waitFor(`document.activeElement?.matches('.search-top input')`, 'foco').catch(() => false))
  await press('Buscar em todas as pastas')
  check('um clique limpa só a pasta', await soon(async () => (await typed()) === '#projeto' && (await filter()) === 'Todas as pastas'), await typed())
  await fill('path:past igual', false)
  check('o controle acompanha o path: escrito', await soon(async () => (await filter()) === 'Caminho com "past"'), await filter())
  await resultsAre('e a busca também', 'Igual')
  await fill('path:"/Sumiu/"', false)
  check('avisa se a pasta não existe', await soon(() => run(`document.querySelector('.search').textContent.includes('A pasta Sumiu não está no cofre.')`)))
  check('a busca toma o lugar dos arquivos', await run(`!document.querySelector('.tree, .toolbar')`))
  key('f', ['control', 'shift'])
  check('o atalho seleciona o que já estava escrito', await soon(() => run(`(() => { const i = document.activeElement; return i?.type === 'search' && i.value === 'path:"/Sumiu/"' && i.selectionStart === 0 && i.selectionEnd === i.value.length })()`)))
  check('sem nenhum resultado, diz isso e oferece procurar em tudo', await soon(() => run(`document.querySelector('.search').textContent.includes('Nada encontrado nesta pasta.') && !!document.querySelector('.search-again')`)), await t.text('.search'))
  await fill('path:past igual', false)
  check('um resultado só fica no singular, sem o tempo', await soon(async () => (await t.text('.search [role=status]')) === '1 resultado'), await t.text('.search [role=status]'))
  key('Down')
  check('a seta desce para os resultados', await soon(() => run(`document.activeElement?.matches('.result')`)))
  key('Up')
  check('e volta para o campo', await soon(() => run(`document.activeElement?.type === 'search'`)))
  const wasOpen = await title()
  await fill('path:past igual', true)
  check('Enter abre o primeiro', await titleIs('Igual'), await title())
  await open(wasOpen).catch(() => {})
  await fill('path:"/Sumiu/"', false).catch(async () => {
    key('f', ['control', 'shift'])
    await fill('path:"/Sumiu/"', false)
  })
  const bar = () => run(`document.querySelector('.search-box').getBoundingClientRect().top`)
  const barAt = await bar()
  await press('Limpar busca')
  check('o X volta para os arquivos, com o foco na busca', await soon(() => run(`!!document.querySelector('.tree') && !document.querySelector('.search') && document.activeElement?.type === 'search'`)))
  check('a barra de busca não sai do lugar', (await bar()) === barAt, `${barAt} ${await bar()}`)
  await t.type('rio')
  await waitFor(`document.querySelector('.search')`, 'resultados')
  key('Escape')
  check('e o Esc volta', await soon(() => run(`!!document.querySelector('.tree') && document.activeElement === document.body`)))
  key('/')
  check('a barra / leva à busca, sem escrever', await soon(() => run(`document.activeElement?.type === 'search' && document.activeElement.value === ''`)))
  await t.type('a/b')
  check('escrevendo, ela é só um caractere', await soon(async () => (await typed()) === 'a/b'), await typed())
  key('Escape')
  await waitFor(`document.querySelector('.tree')`, 'arquivos')
  await press('Painel esquerdo')
  await soon(() => run(`!document.querySelector('.reveal.left')`))
  key('f', ['control', 'shift'])
  check('com o painel fechado, o atalho abre a busca', await soon(() => run(`document.activeElement?.matches('.search-top input') && !document.querySelector('.reveal.left[data-moving]')`)))
  key('Escape')
  await waitFor(`document.querySelector('.tree')`, 'arquivos')

  // Janela estreita
  const sides = () => run(`['.reveal.left', '.reveal.right'].filter((s) => document.querySelector(s + ':not([inert])')).join(' ')`)
  const sidesAre = (wanted) => soon(async () => (await sides()) === wanted)
  const mainWidth = () => run(`document.querySelector('.shell > main').offsetWidth`)
  const calm = () => t.still(`document.querySelector('.shell > main').offsetWidth`)
  const size = t.win.getBounds()
  const both = '.reveal.left .reveal.right'
  const wasRight = (await sides()).includes('right')
  // Ele é o último aberto, então é o que fica.
  if (wasRight) {
    await press('Painel direito')
    await sidesAre('.reveal.left')
  }
  await press('Painel direito')
  check('numa janela larga, os dois painéis cabem', await sidesAre(both), await sides())
  t.win.setBounds({ width: 900, height: 600 })
  check('numa janela estreita, um painel dá lugar ao outro', await sidesAre('.reveal.right'), await sides())
  await calm()
  check('e a aba aberta continua à vista', await soon(() => run(`(() => { const bar = document.querySelector('.tabs').getBoundingClientRect(); const tab = document.querySelector('.tab[aria-selected=true]').getBoundingClientRect(); return tab.left >= bar.left - 1 && tab.right <= bar.right + 1 })()`)))
  check('e a página continua com um bom espaço', (await mainWidth()) >= 400, await mainWidth())
  check('a barra de baixo fica numa linha só', await run(`document.querySelector('footer').offsetHeight <= 40`))
  t.win.setBounds({ width: size.width, height: size.height })
  check('com espaço, o painel volta', await sidesAre(both), await sides())
  t.win.setBounds({ width: 900, height: 600 })
  await sidesAre('.reveal.right')
  await press('Painel esquerdo')
  check('abrir o da esquerda fecha o da direita', await sidesAre('.reveal.left'), await sides())
  t.win.setBounds({ width: 560, height: 600 })
  check('se nem um cabe, só a página aparece', (await soon(async () => /^(|\.reveal\.left)$/.test(await sides()))), await sides())
  t.win.setBounds({ width: size.width, height: size.height })
  await sidesAre('.reveal.left')
  if (wasRight) await press('Painel direito')
  await calm()
  check('o texto de exemplo de um campo usa a cor de texto secundário', await run(`(() => { const s = getComputedStyle(document.querySelector('.search-top input'), '::placeholder'); const p = document.body.appendChild(document.createElement('p')); p.className = 'muted'; const same = s.color === getComputedStyle(p).color && s.opacity === '1'; p.remove(); return same })()`))
  check('o rodapé conta os arquivos, sem o tempo do índice', /^\d+ arquivos?$/.test(await t.text('.index-status')), await t.text('.index-status'))
  await menuOf('Pasta')
  check('o menu mostra os atalhos', await run(`(() => { const of = (name) => [...document.querySelectorAll('.menu button')].find((b) => b.textContent === name)?.querySelector('kbd')?.dataset.keys; return of('Renomear') === 'F2' && of('Excluir') === 'Delete' })()`))
  check('com o menu aberto, a linha dele fica marcada', await run(`document.querySelectorAll('.row.selected').length === 1`))
  key('Escape')
  check('e depois, não', await soon(() => run(`!document.querySelector('.menu') && ![...document.querySelectorAll('.row.selected')].some((r) => r.textContent === 'Pasta')`)))
  // O foco volta para quem abriu o menu, e nas abas ele anda junto com a escolha
  const modeButton = `document.querySelector('.page-mode')`
  if (await run(`!!${modeButton}`)) {
    await run(`${modeButton}.focus(), ${modeButton}.click()`)
    await waitFor(`document.activeElement?.closest('.menu')`, 'foco no menu')
    key('Escape')
    check('Esc fecha o menu e o foco volta para o botão', await soon(() => run(`!document.querySelector('.menu') && document.activeElement === ${modeButton}`)))
  }
  key('t', ['control'])
  await waitFor(`document.querySelectorAll('.tab').length > 1`, 'outra aba')
  key('Escape')
  const tabNow = `document.querySelector('.tab[aria-selected=true]')`
  await run(`${tabNow}.focus()`)
  const tabWas = await run(`${tabNow}.textContent`)
  key('Left')
  check('a seta troca a aba e leva o foco junto', await soon(() => run(`${tabNow}.textContent !== ${q(tabWas)} && document.activeElement === ${tabNow}`)), await run(`document.activeElement.outerHTML.slice(0, 200)`))
  key('Right')
  await soon(() => run(`${tabNow}.textContent === ${q(tabWas)}`))
  key('w', ['control'])
  // A nota que volta pede o foco quando termina de abrir.
  await waitFor(`document.activeElement?.matches('.cm-content')`, 'nota aberta de novo')
  const tools = await run(`[...document.querySelectorAll('.toolbar button')].map((b) => b.ariaLabel).join()`)
  check('o painel tem todas as ações', tools === 'Nova nota,Novo canvas,Nova timeline,Nova base,Nova pasta,Recolher tudo', tools)
  check('numa linha só', await run(`new Set([...document.querySelectorAll('.toolbar button')].map((b) => b.getBoundingClientRect().top)).size === 1`))
  if (process.env.MYNOTES_FOTOS) writeFileSync(join(process.env.MYNOTES_FOTOS, 'arquivos.png'), (await t.page.capturePage()).toPNG())
  await menuOf('Pasta')
  await click('Buscar nesta pasta')
  check('"Buscar nesta pasta" abre a busca filtrada', await soon(async () => (await typed()) === 'path:"/Pasta/" ' && (await filter()) === 'Pasta'))
  await resultsAre('só com a pasta, lista as notas dela', 'Igual,Memória da água,Nota inventada')
  await waitFor(`document.activeElement?.matches('.search-top input')`, 'foco na busca')
  await t.type('rio')
  check('e já dá para escrever as palavras', await soon(async () => (await typed()) === 'path:"/Pasta/" rio'), await typed())
  await resultsAre('que se somam à pasta', 'Memória da água')
  const width = () => run(`document.querySelector('aside.right').offsetWidth`)
  const wide = await width()
  await run(`document.querySelector('.splitter.right').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))`)
  check('a largura do painel muda', await soon(async () => (await width()) === wide + 16), await width())
  if (process.env.MYNOTES_FOTOS) writeFileSync(join(process.env.MYNOTES_FOTOS, 'busca.png'), (await t.page.capturePage()).toPNG())
  await press('Limpar busca')

  // Canvas volta onde estava
  await ctrlClick('.row', 'QuadroCANVAS').catch(() => ctrlClick('.row', 'Quadro'))
  const view = () => run(`document.querySelector('.react-flow__viewport')?.style.transform ?? ''`)
  await waitFor(`document.querySelector('.react-flow__viewport') && !document.querySelector('.react-flow__viewport').style.transform.startsWith('translate(0px, 0px)')`, 'canvas')
  await run(`document.querySelector('.react-flow__pane').dispatchEvent(new WheelEvent('wheel', { deltaY: 120, bubbles: true, cancelable: true }))`)
  await sleep(500)
  const place = await view()
  key('Tab', ['control'])
  await waitFor(`!document.querySelector('.react-flow')`, 'outra aba')
  key('Tab', ['control', 'shift'])
  await waitFor(`document.querySelector('.react-flow__viewport')`, 'canvas de novo')
  await sleep(300)
  check('o canvas volta na mesma posição', (await view()) === place, `${await view()} em vez de ${place}`)

  // Cofres
  check('só abre cofres da lista', (await run(`window.mynotes.openVault(${q(join(vault, 'Pasta'))}).then(() => 'abriu', () => 'recusou')`)) === 'recusou')
  const before = await tabs()
  writeFileSync(join(process.env.MYNOTES_DADOS, 'cofres.json'), JSON.stringify([vault, other, join(vault, 'sumiu')]))
  await vaultList()
  await waitFor(`document.querySelectorAll('.vault-item').length === 3`, 'lista de cofres')
  check('pasta que sumiu aparece como não encontrada', (await list('.vault-open:disabled small')).startsWith('Pasta não encontrada'))
  await run(`document.querySelectorAll('.vault-open')[1].click()`)
  check('troca de cofre', await soon(async () => (await list('.row')) === 'Do outro'), await list('.row'))
  await tabsAre('cada cofre tem as suas abas', '*Nova aba')
  await open('Do outro')
  await vaultList()
  await waitFor(`document.querySelectorAll('.vault-item').length === 3`, 'lista de cofres')
  await run(`document.querySelectorAll('.vault-open')[0].click()`)
  await tabsAre('as abas voltam com o cofre', before)
  writeFileSync(join(process.env.MYNOTES_DADOS, 'abas-esperadas.txt'), before)

  check('sem erros no console', t.errors.length === 0, t.errors.join(' | '))
  finish()

  /** O app aberto de novo, sem dizer qual é o cofre. */
  async function second() {
    await t.ready()
    await tabsAre('ao abrir o app, voltam o último cofre e as abas', readFileSync(join(process.env.MYNOTES_DADOS, 'abas-esperadas.txt'), 'utf8'))
    check('o painel direito continua aberto', await run(`!!document.querySelector('aside.right')`))
    await vaultList()
    await waitFor(`document.querySelectorAll('.vault-item').length === 3`, 'lista de cofres')
    await run(`[...document.querySelectorAll('.vault-item button')].filter((b) => b.textContent === 'Tirar da lista')[0].click()`)
    check('tirar da lista não apaga a pasta', (await soon(() => run(`document.querySelectorAll('.vault-item').length === 2`))) && existsSync(join(other, 'Do outro.md')))
    key('Escape')
    await noDialog()
    check('sem erros no console', t.errors.length === 0, t.errors.join(' | '))
    finish()
  }
  async function vaultList() {
    await press('Configurações')
    await click('Cofres')
    await click('Trocar de cofre')
  }
  function finish() {
    console.log(failed ? `${failed} falha(s)` : 'Tudo certo')
    // Fecha como uma pessoa fecharia, para as preferências irem para o disco.
    t.app.on('will-quit', () => t.app.exit(failed ? 1 : 0))
    t.win.close()
  }
}

main().catch((error) => {
  console.log(error.stack, shownErrors.join('\n'))
  process.exit(1)
})
