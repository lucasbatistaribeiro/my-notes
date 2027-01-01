// Tema, configurações do cofre e posição da janela. Rodado por scripts/testar.mjs.
const { existsSync, mkdirSync, readFileSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { session } = require('electron')
const { start, sleep, until } = require('./driver.cjs')

const vault = process.env.MYNOTES_COFRE
const at = (path) => join(vault, path)
const read = (path) => (existsSync(at(path)) ? readFileSync(at(path), 'utf8') : '')
const saved = () => JSON.parse(read('.mynotes/settings.json') || '{}')
const soon = (test) => until(test, 'espera', 4_000).catch(() => false)
let failures = 0
const check = (name, ok, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? 'ok   ' : 'FALHA'} ${name}${ok ? '' : `  ${detail}`}`)
}

async function main() {
  const { win, page, errors, run, waitFor, click, key, ready, open, press, fill, menuOf } = await start()
  const q = JSON.stringify
  const region = (selector) => run(`getComputedStyle(document.querySelector(${q(selector)})).webkitAppRegion`)
  const photo = async (name) => {
    if (!process.env.MYNOTES_FOTOS) return
    // A foto precisa do quadro já desenhado.
    await sleep(200)
    writeFileSync(join(process.env.MYNOTES_FOTOS, `config-${name}.png`), (await page.capturePage()).toPNG())
  }
  const color = (selector, property = 'backgroundColor') => run(`getComputedStyle(document.querySelector(${q(selector)})).${property}`)
  const WHITE = 'rgb(255, 255, 255)'
  const FRAME = 'rgb(235, 235, 235)'
  await ready()

  if (process.env.MYNOTES_ETAPA === '2') {
    check('o tema continua claro ao reabrir', (await color('html')) === FRAME && win.getBackgroundColor().toLowerCase() === '#ebebeb', win.getBackgroundColor())
    const { width, height } = win.getNormalBounds()
    check('a janela volta com o mesmo tamanho', Math.abs(width - 900) <= 2 && Math.abs(height - 640) <= 2, `${width}x${height}`)
    await open('Nota')
    check('a fonte e a largura continuam', (await color('.cm-scroller', 'fontFamily')).startsWith('Georgia') && (await color('.cm-content', 'maxWidth')) === '1008px')
    check('sem erros no console', !errors.length, errors.join(' | '))
    return
  }

  check('a pasta com o nome antigo do app vira a nova, com tudo dentro', !existsSync(at('.mynotion')) && saved().doFuturo?.x === 1 && existsSync(at('.mynotes/trash/antigo.json')))

  /** Os nomes das páginas da raiz, na ordem da lista. */
  const listed = () => run(`[...document.querySelectorAll('.row')].map((r) => r.textContent).filter((n) => ['Capa', 'Nota'].includes(n)).join()`)
  const hasCover = () => run(`!!document.querySelector('.cm-editor img[src*="Ponto.png"]')`)

  if (process.env.MYNOTES_ETAPA === '3') {
    check('em outro computador, o tema vem do cofre', (await color('html')) === FRAME && win.getBackgroundColor().toLowerCase() === '#ebebeb', win.getBackgroundColor())
    await open('Capa')
    await sleep(300)
    check('e as capas continuam ocultas', !(await hasCover()) && (await run(`localStorage.getItem('capas-ocultas')`)) === null)
    // O OneDrive traz o arquivo de outro computador com o app aberto.
    const before = saved()
    writeFileSync(at('.mynotes/settings.json'), '{"theme": "da')
    await sleep(500)
    check('um arquivo pela metade não muda nada', (await color('html')) === FRAME)
    writeFileSync(at('.mynotes/settings.json'), JSON.stringify({ ...before, theme: 'dark', hideCovers: false, sort: 'name', font: 'mono' }))
    check('o tema mudado fora do app vale na hora', await soon(async () => (await color('html')) === 'rgb(22, 22, 22)'))
    check('as capas e a fonte também', await soon(async () => (await hasCover()) && !(await color('.cm-scroller', 'fontFamily')).startsWith('Georgia')), q([await listed(), await hasCover()]))
    check('sem gravar por cima', saved().theme === 'dark' && saved().sort === 'name' && saved().font === 'mono')
    check('sem erros no console', !errors.length, errors.join(' | '))
    return
  }

  const show = async () => {
    key(',', ['control'])
    await waitFor(`document.querySelector('dialog[open][aria-label="Configurações"] .setting')`, 'configurações')
  }
  /** Vai para uma seção do menu. */
  const section = async (label) => {
    await click(label)
    await waitFor(`document.querySelector('.settings h2')?.textContent === ${q(label)}`, label)
  }
  const hide = async () => {
    await run(`document.querySelector('dialog[open]').close()`)
    await waitFor(`!document.querySelector('dialog')`, 'fechar')
  }
  const control = (label) => `document.getElementById([...document.querySelectorAll('.setting label')].find((l) => l.textContent === ${q(label)})?.htmlFor)`
  const choose = (label, value) =>
    waitFor(
      `(() => { const s = ${control(label)}; if (!s || ![...s.options].some((o) => o.value === ${q(value)})) return false; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, ${q(value)}); s.dispatchEvent(new Event('change', { bubbles: true })); return true })()`,
      `${label}: ${value}`
    )
  const toggle = (label) => waitFor(`(() => { const c = ${control(label)}; c?.click(); return !!c })()`, label)
  const attach = (name) => run(`window.mynotes.attach(${q(name)}, new ArrayBuffer(3))`)

  // Tema
  check('abrir um cofre não grava nada nele', !('theme' in saved()) && !('sort' in saved()) && !('hideCovers' in saved()))
  check('começa no tema escuro', (await color('html')) === 'rgb(22, 22, 22)')
  await open('Quadro')
  await waitFor(`document.querySelector('.card')`, 'canvas')
  const darkCard = await color('.card')
  check('o canvas usa o tema escuro', (await color('.canvas', 'colorScheme')) !== 'light' && darkCard === 'rgb(43, 43, 43)', darkCard)
  // O botão de tema
  const themeButton = () => run(`document.querySelector('.tab-row [aria-label^="Usar o tema"]')?.getAttribute('aria-label')`)
  check('o botão de tema fica à esquerda do painel direito', await run(`document.querySelector('.tab-row [aria-label="Painel direito"]').previousElementSibling?.getAttribute('aria-label') === 'Usar o tema claro'`))
  await press('Usar o tema claro')
  check('o botão muda para o tema claro', (await soon(async () => (await color('html')) === FRAME && (await themeButton()) === 'Usar o tema escuro')) && (await run('window.mynotes.theme()')) === 'light')
  check('o tema fica guardado no cofre', await soon(() => saved().theme === 'light' && saved().doFuturo?.x === 1), read('.mynotes/settings.json'))
  await show()
  check('abrem numa página sobre a janela inteira, em Sobre', await soon(() => run(`(() => { const r = document.querySelector('dialog[open].page').getBoundingClientRect(); return r.x === 0 && r.y === 0 && r.width === innerWidth && r.height === innerHeight && document.querySelector('.settings h2').textContent === 'Sobre' })()`)))
  check('a busca já está pronta para escrever', await run(`document.activeElement.getAttribute('aria-label') === 'Buscar configurações'`))
  await photo('sobre')
  await section('Aparência')
  await photo('aparencia')
  check('as configurações acompanham o botão', await soon(() => run(`${control('Tema')}?.value === 'light'`)))
  await hide()
  await press('Usar o tema escuro')
  check('e volta para o escuro', await soon(async () => (await color('html')) === 'rgb(22, 22, 22)' && (await themeButton()) === 'Usar o tema claro'))
  await show()
  check('voltam na última seção', await run(`document.querySelector('.settings h2').textContent === 'Aparência'`))
  await choose('Tema', 'light')
  check('o tema claro vale na hora', await soon(async () => (await color('html')) === FRAME))
  check('o canvas também muda', (await color('.card')) === WHITE && (await color('.canvas')) === WHITE)
  // Contraste do texto com o fundo, como pede a WCAG AA.
  const weakTexts = () => run(`(() => {
    const parse = (c) => { const x = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); x.fillStyle = c; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data] }
    const light = (rgb) => { const [r, g, b] = rgb.map((v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
    const behind = (el) => { const layers = []; for (; el; el = el.parentElement) { const c = parse(getComputedStyle(el).backgroundColor); if (c[3]) layers.push(c); if (c[3] === 255) break } return layers.reduceRight((under, [r, g, b, a]) => [r, g, b].map((v, i) => v * a / 255 + under[i] * (1 - a / 255)), [255, 255, 255]) }
    return [...document.querySelectorAll('body *')].filter((el) => el.offsetParent && !el.disabled && (el.matches('.file-kind') || [...el.childNodes].some((n) => n.nodeType === 3 && n.data.trim()))).map((el) => {
      const [a, b] = [light(parse(getComputedStyle(el, el.matches('.file-kind') ? '::after' : undefined).color).slice(0, 3)), light(behind(el))]
      return [el.className + ':' + el.textContent.trim().slice(0, 20), (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)]
    }).filter(([, ratio]) => ratio < 4.5)
      // A borda de um campo precisa de 3 para 1 com o que está em volta.
      .concat([...document.querySelectorAll('.search-box, .settings-search input, .setting select')].filter((el) => el.offsetParent).map((el) => {
        const [a, b] = [light(parse(getComputedStyle(el).borderTopColor).slice(0, 3)), light(behind(el.parentElement))]
        return ['borda ' + el.className, (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)]
      }).filter(([, ratio]) => ratio < 3))
  })()`)
  const weak = await weakTexts()
  await photo('claro')
  check('os textos têm contraste no tema claro', !weak.length, q(weak))
  await choose('Tema', 'dark')
  await soon(async () => (await color('html')) === 'rgb(22, 22, 22)')
  const weakDark = await weakTexts()
  check('os textos têm contraste no tema escuro', !weakDark.length, q(weakDark))
  await choose('Tema', 'light')
  await soon(async () => (await color('html')) === FRAME)

  // Ordem da lista e capas
  await hide()
  check('a lista começa em ordem alfabética', (await listed()) === 'Capa,Nota', await listed())
  await open('Capa')
  check('a capa aparece', await soon(hasCover))
  await click('Ocultar capas')
  check('ocultar as capas também fica no cofre', await soon(async () => !(await hasCover()) && saved().hideCovers === true))
  await show()
  check('as configurações mostram as capas ocultas', await run(`${control('Ocultar capas')}.checked`))

  // Configurações do cofre
  await choose('Fonte das notas', 'serifa')
  await section('Editor')
  await choose('Largura do texto', 'larga')
  check('grava no cofre e mantém o que não conhece', (await soon(() => saved().lineWidth === 'larga' && saved().font === 'serifa')) && saved().doFuturo?.x === 1, read('.mynotes/settings.json'))
  await section('Arquivos e links')
  await photo('arquivos')
  await choose('Pasta de anexos', '/Pasta')
  await soon(() => saved().attachmentsFolder === 'Pasta')
  check('os anexos vão para a pasta escolhida', (await attach('a.bin')) === 'Pasta/a.bin' && existsSync(at('Pasta/a.bin')))
  await choose('Pasta de anexos', '/')
  await soon(() => saved().attachmentsFolder === '')
  check('ou para a raiz do cofre', (await attach('b.bin')) === 'b.bin')
  // Subpastas por tipo
  const kinds = { 'f.PNG': 'imgs', 'a.pdf': 'PDF', 'l.epub': 'EPUB', 't.docx': 'word', 'v.mp4': 'videos', 's.pptx': 'powerpoint', 'm.mp3': 'audio' }
  await choose('Pasta de anexos', '/Anexos')
  await soon(() => saved().attachmentsFolder === 'Anexos')
  const placed = []
  for (const name of [...Object.keys(kinds), 'x.zip', 'sem extensão']) placed.push(await attach(name))
  check('cada tipo de anexo vai para a sua subpasta', q(placed) === q([...Object.entries(kinds).map(([name, folder]) => `Anexos/${folder}/${name}`), 'Anexos/x.zip', 'Anexos/sem extensão']) && placed.every((path) => existsSync(at(path))), q(placed))
  check('um nome repetido ganha um número na subpasta', (await attach('a.pdf')) === 'Anexos/PDF/a 1.pdf')
  mkdirSync(at('Outros/Pdf'), { recursive: true })
  writeFileSync(at('Outros/word'), 'um arquivo')
  await run(`window.mynotes.saveVaultSettings({ attachmentsFolder: 'Outros' })`)
  check('usa a subpasta que já existe, com outras maiúsculas', (await attach('a.pdf')) === 'Outros/Pdf/a.pdf')
  check('um arquivo no lugar da subpasta não atrapalha', (await attach('t.docx')) === 'Outros/t.docx')
  await photo('subpastas')
  await toggle('Organizar anexos em subpastas')
  await soon(() => saved().organizeAttachments === false)
  check('desligado, tudo fica direto na pasta', (await attach('b.pdf')) === 'Outros/b.pdf' && (await attach('f.png')) === 'Outros/f.png')
  check('e o que já existia não muda de lugar', placed.every((path) => existsSync(at(path))))
  await toggle('Organizar anexos em subpastas')
  await soon(() => saved().organizeAttachments === true)
  // Os anexos que já existiam
  await run(`window.mynotes.saveVaultSettings({ attachmentsFolder: 'Velhos', updateLinks: false })`)
  mkdirSync(at('Velhos/imgs'), { recursive: true })
  mkdirSync(at('Velhos/Minha'), { recursive: true })
  for (const name of ['praia.png', 'conta.pdf', 'igual.png', 'dados.xlsx', 'nota solta.md', 'imgs/igual.png', 'Minha/fica.png']) writeFileSync(at(`Velhos/${name}`), name)
  writeFileSync(at('Com anexos.md'), '---\ncapa da página: "[[Velhos/praia.png]]"\n---\n![[praia.png]] [[Velhos/conta.pdf]] ![](Velhos/igual.png) ![[Velhos/imgs/igual.png]]\n')
  writeFileSync(at('Quadro velho.canvas'), JSON.stringify({ nodes: [{ id: 'a', type: 'file', file: 'Velhos/praia.png', x: 0, y: 0, width: 100, height: 100 }], edges: [] }))
  await soon(() => run(`Promise.all([window.mynotes.pages(), window.mynotes.backlinks('Velhos/conta.pdf')]).then(([, b]) => b.length === 1)`))
  const old = (code) => run(`(() => { const s = [...document.querySelectorAll('dialog[open] .setting')].find((s) => s.textContent.startsWith('Organizar os anexos que já existem')); return ${code} })()`)
  await hide()
  await show()
  await section('Arquivos e links')
  check('conta os anexos soltos', await soon(() => old(`/3 anexos estão soltos em Velhos/.test(s?.textContent)`)), await old('s?.textContent'))
  check('sem pedir, nada muda', existsSync(at('Velhos/praia.png')))
  await photo('antigos')
  await old(`s.querySelector('button').click()`)
  check('organiza os anexos antigos', await soon(() => old(`/3 anexos foram para as subpastas/.test(s.textContent) && /Nenhum anexo solto/.test(s.textContent) && s.querySelector('button').disabled`)), await old('s?.textContent'))
  await photo('organizados')
  check('cada um na sua subpasta, e o de nome repetido ganha um número', ['imgs/praia.png', 'PDF/conta.pdf', 'imgs/igual 1.png'].every((name) => existsSync(at(`Velhos/${name}`))) && readFileSync(at('Velhos/imgs/igual.png'), 'utf8') === 'imgs/igual.png' && readFileSync(at('Velhos/imgs/igual 1.png'), 'utf8') === 'igual.png')
  check('os outros ficam onde estavam', ['dados.xlsx', 'nota solta.md', 'Minha/fica.png'].every((name) => existsSync(at(`Velhos/${name}`))))
  check('os links são corrigidos, mesmo com a atualização desligada', read('Com anexos.md') === '---\ncapa da página: "[[Velhos/imgs/praia.png]]"\n---\n![[praia.png]] [[Velhos/PDF/conta.pdf]] ![](<Velhos/imgs/igual 1.png>) ![[Velhos/imgs/igual.png]]\n' || read('Com anexos.md') === '---\ncapa da página: "[[Velhos/imgs/praia.png]]"\n---\n![[praia.png]] [[Velhos/PDF/conta.pdf]] ![](Velhos/imgs/igual%201.png) ![[Velhos/imgs/igual.png]]\n', read('Com anexos.md'))
  check('também no canvas', JSON.parse(read('Quadro velho.canvas')).nodes[0].file === 'Velhos/imgs/praia.png')
  await run(`window.mynotes.saveVaultSettings({ updateLinks: true })`)
  await hide()
  await show()
  await section('Arquivos e links')
  await choose('Pasta de anexos', '/Pasta')
  await choose('Criar notas novas', '/Pasta/Entrada')
  await soon(() => saved().newNotesFolder === 'Pasta/Entrada' && saved().attachmentsFolder === 'Pasta')
  await hide()
  await open('Nota')
  check('a fonte e a largura valem na nota', (await color('.cm-scroller', 'fontFamily')).startsWith('Georgia') && (await color('.cm-content', 'maxWidth')) === '1008px')
  win.setBounds({ width: 1800, height: 800 })
  const gaps = () => run(`(() => { const [a, b] = ['.editor', '.cm-content'].map((s) => document.querySelector(s).getBoundingClientRect()); return [b.left - a.left, a.right - b.right, b.width] })()`)
  check('numa janela larga, o texto fica no centro', await soon(async () => { const [left, right, width] = await gaps(); return left > 100 && Math.abs(left - right) <= 20 && Math.round(width) === 1008 }), q(await gaps()))
  key('n', ['control'])
  await fill('Nova')
  check('a nota nova vai para a pasta escolhida', await soon(() => existsSync(at('Pasta/Entrada/Nova.md'))))
  await menuOf('Vazia')
  await click('Nova nota')
  await fill('Aqui')
  check('mas pelo menu de uma pasta fica nela', await soon(() => existsSync(at('Vazia/Aqui.md'))))

  // Pastas renomeadas e links
  await run(`window.mynotes.move('Pasta', 'Arquivo')`)
  check('renomear a pasta corrige as configurações', saved().attachmentsFolder === 'Arquivo' && saved().newNotesFolder === 'Arquivo/Entrada', read('.mynotes/settings.json'))
  check('o link foi atualizado', await soon(() => read('Nota.md').includes('[[Arquivo/Alvo]]')), read('Nota.md'))
  await show()
  await section('Arquivos e links')
  check('a tela mostra a pasta renomeada', (await run(`${control('Pasta de anexos')}.value`)) === '/Arquivo')
  await toggle('Atualizar links')
  await soon(() => saved().updateLinks === false)
  await run(`window.mynotes.move('Arquivo/Alvo.md', 'Alvo novo.md')`)
  await sleep(400)
  check('desligado, renomear não mexe nas notas', read('Nota.md').includes('[[Arquivo/Alvo]]') && existsSync(at('Alvo novo.md')))

  // Ortografia. Ligar de verdade baixaria os dicionários.
  check('a ortografia começa desligada', !session.defaultSession.isSpellCheckerEnabled())

  // Valores e arquivos errados
  const kept = read('.mynotes/settings.json')
  await run(`window.mynotes.saveVaultSettings({ attachmentsFolder: '../fora', font: 'x', newNotesFolder: '.git', lineWidth: 'constructor', theme: 'rosa', sort: 'toString', hideCovers: 'sim', inventado: 1 })`)
  check('valores inválidos são ignorados', q(saved()) === q(JSON.parse(kept)), read('.mynotes/settings.json'))
  writeFileSync(at('.mynotes/settings.json'), '{"font": "mono",')
  const broken = await run(`Promise.all([window.mynotes.vaultSettings().then((s) => s.attachmentsFolder), window.mynotes.saveVaultSettings({ font: 'mono' }).then(() => 'gravou', (e) => e.message)])`)
  check('um arquivo com erro não é sobrescrito', broken[0] === 'Anexos' && /tem um erro/.test(broken[1]) && read('.mynotes/settings.json') === '{"font": "mono",', q(broken))
  await toggle('Atualizar links')
  check('e a tela explica', await waitFor(`/tem um erro/.test(document.querySelector('dialog[open] [role="alert"]')?.textContent)`, 'aviso').catch(() => false))
  writeFileSync(at('.mynotes/settings.json'), kept)
  check('tema inválido é recusado', (await run(`window.mynotes.setTheme('rosa').then(() => 'aceitou', () => 'recusou')`)) === 'recusou')

  // Atualização. Aqui o app não está instalado, então os avisos são simulados.
  await section('Sobre')
  const about = () => run(`document.querySelector('.settings [role="status"]').textContent`)
  check('fora do app instalado, não procura versões', (await about()) === 'Só o app instalado se atualiza.', await about())
  await toggle('Atualizar o app sozinho')
  check('dá para desligar a atualização', await soon(() => run(`window.mynotes.autoUpdate().then((on) => on === false)`)))
  await toggle('Atualizar o app sozinho')
  check('e ligar de novo', await soon(() => run(`window.mynotes.autoUpdate()`)))
  page.send('update:event', { step: 'downloading', version: '9.9.9', percent: 42 })
  check('mostra o progresso', await soon(async () => (await about()) === 'Baixando a versão 9.9.9: 42%'))
  const filled = (box) => run(`(() => { const p = document.querySelector('${box} .progress'); return p ? Math.round((p.firstElementChild.getBoundingClientRect().width / p.offsetWidth) * 100) : null })()`)
  check('com uma barra que enche até ali', await soon(async () => (await filled('.settings')) === 42), await filled('.settings'))
  check('um cartão no canto mostra o mesmo', await soon(async () => (await filled('.update-card')) === 42 && (await run(`document.querySelector('.update-percent').textContent`)) === '42%'))
  page.send('update:event', { step: 'downloading', version: '9.9.9', percent: 80 })
  check('a barra acompanha o download', await soon(async () => (await filled('.update-card')) === 80), await filled('.update-card'))
  page.send('update:event', { step: 'ready', version: '9.9.9' })
  check('o rodapé avisa que a versão está pronta', await soon(() => run(`document.querySelector('footer .update')?.textContent === 'Versão 9.9.9 pronta: reiniciar'`)))
  check('o cartão troca a porcentagem pelo botão de reiniciar', await run(`(() => { const c = document.querySelector('.update-card'); return c.querySelector('strong').textContent === 'Versão 9.9.9 pronta' && !c.querySelector('.update-percent') && !!c.querySelector('.primary') })()`))
  await run(`document.querySelector('.update-card .icon').click()`)
  check('fechar o cartão deixa só o aviso do rodapé', await soon(() => run(`!document.querySelector('.update-card') && !!document.querySelector('footer .update')`)))
  await run(`document.querySelector('footer .update').click()`)
  check('sem uma versão baixada, nada é instalado', await soon(() => run(`/Nenhuma atualização pronta/.test(document.querySelector('.notice')?.textContent)`)))
  page.send('update:event', { step: 'error', message: 'Sem conexão.' })
  await show()
  check('mostra o erro', (await about()) === 'Não deu para atualizar. Sem conexão.')

  // Sobre
  check('mostra a versão', await soon(() => run(`/Versão \\d+\\.\\d+\\.\\d+/.test(document.querySelector('.settings').textContent)`)))
  await click('Ver licenças')
  check('mostra as licenças', await waitFor(`/react \\d/.test(document.querySelector('.licenses')?.textContent) && /better-sqlite3 \\d/.test(document.querySelector('.licenses').textContent)`, 'licenças').catch(() => false))
  await click('Voltar')
  await waitFor(`document.querySelector('.setting-group')`, 'voltar')

  // Busca
  const labels = () => run(`[...document.querySelectorAll('.settings h2, .setting label')].map((e) => e.textContent).join()`)
  await run(`document.querySelector('.settings-search input').focus()`)
  await fill('PASTA nota', false)
  check('a busca acha em qualquer seção', await soon(async () => (await labels()) === 'Arquivos e links,Criar notas novas'), await labels())
  await fill('ortografía', false)
  check('sem ligar para acentos', await soon(async () => (await labels()) === 'Editor,Verificar a ortografia'), await labels())
  await fill('xyz', false)
  check('e avisa quando não há nada', await soon(() => run(`/Nada encontrado/.test(document.querySelector('.settings').textContent)`)))
  await fill('ctrl', false)
  await soon(async () => (await labels()) === 'Atalhos')
  await photo('busca')
  await section('Cofres')
  check('escolher uma seção limpa a busca', await run(`document.querySelector('.settings-search input').value === ''`))
  await photo('cofres')
  await click('Mudar')
  check('a aparência do cofre abre dali', await waitFor(`document.querySelector('.look') && !document.querySelector('dialog.page')`, 'aparência').catch(() => false))
  await hide()

  // Atalhos: os da paleta de comandos precisam estar na lista.
  await open('Nota')
  key('p', ['control'])
  await waitFor(`document.querySelector('.picker-list small')`, 'paleta')
  const inPalette = await run(`[...document.querySelectorAll('.picker-list small')].map((k) => k.textContent)`)
  await hide()
  await show()
  await section('Atalhos')
  await photo('atalhos')
  const listedKeys = await run(`[...document.querySelectorAll('.setting kbd')].map((k) => k.textContent)`)
  check('todos os atalhos da paleta estão na lista', inPalette.length > 15 && inPalette.every((k) => listedKeys.includes(k)), q(inPalette.filter((k) => !listedKeys.includes(k))))
  win.setBounds({ width: 560, height: 500 })
  await section('Arquivos e links')
  await sleep(200)
  await photo('estreita')
  check('numa janela estreita, nada sai para o lado', await run(`(() => { const c = document.querySelector('.settings-content'); return c.scrollWidth <= c.clientWidth && c.getBoundingClientRect().right <= innerWidth })()`))
  check('a barra da página arrasta a janela', (await region('dialog.page > .window-bar')) === 'drag')
  await section('Sobre')
  key('Escape')
  // A animação, quadro a quadro
  const frames = (start) => run(`(async () => {
    const seen = []
    ${start}
    for (const end = performance.now() + 450; performance.now() < end; ) {
      await new Promise(requestAnimationFrame)
      const d = document.querySelector('dialog.page')
      const css = d && getComputedStyle(d)
      seen.push(d && css.display !== 'none' ? { o: +css.opacity, grid: css.display, top: d.querySelector('.settings-menu').offsetTop, clicks: css.pointerEvents } : null)
    }
    return seen
  })()`)
  await waitFor(`!document.querySelector('dialog')`, 'esc')
  const steady = (list, up) => list.every((f, i) => !i || (up ? f.o >= list[i - 1].o : f.o <= list[i - 1].o))
  const shown = (await frames(`document.querySelector('.ribbon-settings').click()`)).filter(Boolean)
  check('a página aparece aos poucos, sem piscar', shown[0].o < 0.5 && shown.at(-1).o === 1 && shown.filter((f) => f.o > 0 && f.o < 1).length > 3 && steady(shown, true), q(shown.map((f) => f.o)))
  const all = await frames(`document.querySelector('.settings-close').click()`)
  const gone = all.filter(Boolean)
  check('e some aos poucos, sem desmontar o desenho nem prender cliques', gone.filter((f) => f.o > 0 && f.o < 1).length > 3 && steady(gone, false) && gone.every((f) => f.grid === 'grid' && f.top === gone[0].top && f.clicks === 'none') && gone.at(-1).o < 0.3, q(gone))
  check('sem voltar depois de sumir', all.at(-1) === null && all.slice(all.indexOf(null)).every((f) => f === null) && (await run(`!document.querySelector('dialog')`)))
  await show()
  key('Escape')
  check('Esc volta para o app', await waitFor(`!document.querySelector('dialog')`, 'esc').catch(() => false))
  await press('Configurações')
  check('o botão da barra abre as configurações', await waitFor(`document.querySelector('.settings')`, 'botão').catch(() => false))
  await hide()

  // Janela sem a barra do Windows. Os botões dela ficam sobre a interface e não podem cobrir nada.
  const covered = () => run(`(() => {
    const free = navigator.windowControlsOverlay.getTitlebarAreaRect()
    const under = [...document.querySelectorAll('button, [role=tab], input')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && !e.closest('.tabs') && r.right > free.right + 1 && r.top < free.bottom - 1 })
    const tabs = document.querySelector('.tabs').getBoundingClientRect()
    return { visible: navigator.windowControlsOverlay.visible, buttons: Math.round(innerWidth - free.right), under: under.map((e) => e.ariaLabel || e.textContent), tabs: tabs.right <= free.right + 1 }
  })()`)
  const clear = async (name) => check(name, await soon(async () => { const c = await covered(); return c.visible && c.buttons > 60 && !c.under.length && c.tabs }), q(await covered()))
  win.setBounds({ width: 900, height: 640 })
  check('a janela não tem a barra do Windows', win.getContentBounds().height >= 632, q([win.getBounds(), win.getContentBounds()]))
  const hasRight = () => run(`!!document.querySelector('aside.right')`)
  if (await hasRight()) await press('Painel direito')
  await clear('minimizar, maximizar e fechar não cobrem nada')
  await press('Painel direito')
  await waitFor(`document.querySelector('aside.right')`, 'painel direito')
  await clear('nem com o painel direito aberto')
  page.setZoomFactor(0.6)
  await sleep(200)
  await clear('nem com o zoom diminuído')
  page.setZoomFactor(1.5)
  await sleep(200)
  await clear('nem com o zoom aumentado')
  page.setZoomFactor(1)
  check('a linha das abas arrasta a janela', (await region('.tab-row')) === 'drag' && (await region('.tab')) === 'no-drag' && (await region('.tab-row > button')) === 'no-drag')
  await show()
  check('com um diálogo aberto, não', (await region('.tab-row')) === 'no-drag')
  await hide()
  await press('Painel direito')
  await sleep(200)
  check('sem erros no console', !errors.length, errors.join(' | '))
}

main()
  .catch((error) => {
    failures++
    console.log(`FALHA ${error.stack}`)
  })
  .finally(async () => {
    const { app, BrowserWindow } = require('electron')
    // Fecha como o usuário fecharia, para a posição da janela ser guardada.
    app.once('will-quit', (event) => {
      event.preventDefault()
      app.exit(failures ? 1 : 0)
    })
    BrowserWindow.getAllWindows()[0]?.close()
  })
