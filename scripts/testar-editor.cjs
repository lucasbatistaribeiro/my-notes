// Propriedades, menu /, sugestões, formatação e anexos. Iniciado por testar.mjs.
const { existsSync, readdirSync, readFileSync, statSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { start, sleep, until } = require('./driver.cjs')

const vault = process.env.MYNOTES_COFRE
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
  const { run, open, key, waitFor, click } = t
  const q = JSON.stringify
  const soon = (test) => until(async () => test(), '', 5000).then(() => true, () => false)
  const fileIs = async (name, file, wanted) => check(name, await soon(() => read(file) === wanted), q(read(file)))
  const write = (text) => t.page.insertText(text)
  const field = async (label) => {
    await waitFor(`(() => { const e = document.querySelector('[aria-label=${q(label)}]'); e?.focus(); e?.select?.(); return document.activeElement === e && !!e })()`, label)
  }
  const choose = (label, value) =>
    run(`(() => { const e = document.querySelector('select[aria-label=${q(label)}]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(e, ${q(value)}); e.dispatchEvent(new Event('change', { bubbles: true })) })()`)
  const body = async () => {
    await run(`document.querySelector('.cm-content').focus()`)
    await waitFor(`document.activeElement?.classList.contains('cm-content')`, 'foco no texto')
    key('End', ['control'])
    await sleep(60)
  }
  const options = () => run(`[...document.querySelectorAll('.cm-tooltip-autocomplete li')].map((e) => e.textContent).join()`)
  const optionsAre = async (name, wanted) => check(name, await soon(async () => (await options()) === wanted), `${await options()} em vez de ${wanted}`)
  const accept = async () => {
    // O editor ignora o Enter por um instante depois de a lista aparecer.
    await waitFor(`document.querySelector('.cm-tooltip-autocomplete li[aria-selected]')`, 'sugestões')
    await sleep(120)
    key('Return')
    await waitFor(`!document.querySelector('.cm-tooltip-autocomplete') || document.querySelector('.cm-content').textContent.endsWith('[[')`, 'aceitar')
  }
  const slash = async (text) => {
    await write(text)
    await accept()
  }
  await t.ready()

  // Propriedades
  const front = "# topo\ntítulo:   'Uma nota'  # comentário\nnota: 7\nlida: false\nquando: 2026-01-31\ntags:\n- um\n- dois # segundo\n\n# do objeto\nobjeto:\n  a: 1\nlink: \"[[Outra]]\"\n"
  const note = (yaml) => `---\n${yaml}---\n# Corpo\n`
  const step = (from, to) => (current) => {
    if (!current.includes(from)) throw new Error(`O teste esperava ${from}`)
    return current.replace(from, to)
  }
  let yaml = front
  const yamlIs = (name, change) => fileIs(name, 'Props.md', note((yaml = change(yaml))))
  await open('Props')
  const names = () => run(`[...document.querySelectorAll('.prop-name')].map((e) => e.value ?? e.textContent).join()`)
  check('o painel mostra as propriedades', await soon(async () => (await names()) === 'título,nota,lida,quando,tags,objeto,link'), await names())
  check('com o tipo de cada uma', (await run(`[...document.querySelectorAll('.prop select')].map((e) => e.value).join()`)) === 'text,number,check,date,list,other,text')
  await t.saved()
  check('abrir não altera o arquivo', read('Props.md') === note(front))
  const { birthtimeMs } = statSync(at('Props.md'))
  await field('Valor de título')
  await write("D'água: 1")
  await yamlIs('mudar um texto mantém aspas, comentário e o resto', step("título:   'Uma nota'  # comentário", "título: 'D''água: 1' # comentário"))
  await field('Valor de nota')
  await write('8.5')
  await yamlIs('mudar um número', step('nota: 7', 'nota: 8.5'))
  check('salvar mantém a data de criação', statSync(at('Props.md')).birthtimeMs === birthtimeMs, statSync(at('Props.md')).birthtimeMs - birthtimeMs)
  await run(`document.querySelector('[aria-label="Valor de lida"]').click()`)
  await yamlIs('marcar a caixa', step('lida: false', 'lida: true'))
  await field('Valor de tags')
  await write('#três coisas')
  key('Return')
  await yamlIs('acrescentar uma tag mantém a lista como estava', step('- dois # segundo\n', '- dois # segundo\n- três-coisas\n'))
  await run(`document.querySelector('[aria-label="Tirar um"]').click()`)
  await yamlIs('tirar uma tag', step('- um\n', ''))
  await field('Nome de nota')
  await write('nota final')
  key('Return')
  await yamlIs('mudar o nome', step('nota: 8.5', 'nota final: 8.5'))
  await field('Nome de nota final')
  await write('lida')
  key('Return')
  check('nome repetido é recusado', await soon(async () => (await run(`document.querySelector('.props [role=alert]')?.textContent ?? ''`)).includes('Já existe')))
  await choose('Tipo de título', 'number')
  check('não troca o tipo se o valor se perderia', await soon(async () => (await run(`document.querySelector('.props [role=alert]')?.textContent ?? ''`)).includes('não serve como número')))
  await choose('Tipo de quando', 'text')
  await yamlIs('data como texto ganha aspas', step('quando: 2026-01-31', 'quando: "2026-01-31"'))
  await run(`document.querySelector('[aria-label="Remover objeto"]').click()`)
  await yamlIs('remover tira só a propriedade', step('objeto:\n  a: 1\n', ''))
  await body()
  key('z', ['control'])
  await fileIs('desfazer traz de volta', 'Props.md', note((yaml = yaml.replace('link:', 'objeto:\n  a: 1\nlink:'))))
  key('a', ['control'])
  await sleep(60)
  key('Delete')
  await sleep(100)
  key('Backspace')
  await fileIs('apagar todo o texto não apaga as propriedades', 'Props.md', note(yaml).replace('# Corpo\n', ''))
  await write('novo')
  await fileIs('e o texto novo entra depois delas', 'Props.md', note(yaml).replace('# Corpo\n', 'novo'))
  await write('\n\nvárias\nlinhas')
  await fileIs('várias linhas de uma vez não se perdem', 'Props.md', note(yaml).replace('# Corpo\n', 'novo\n\nvárias\nlinhas'))
  key('Home', ['control'])
  await sleep(60)
  key('Backspace')
  await write('_')
  await fileIs('apagar no começo não junta o texto às propriedades', 'Props.md', note(yaml).replace('# Corpo\n', '_novo\n\nvárias\nlinhas'))
  await click('Editar como texto')
  check('dá para editar como texto', await soon(() => run(`!document.querySelector('.props') && document.querySelector('.cm-content').textContent.includes('# topo')`)))
  await body()
  check('ao sair, o painel volta', await soon(() => run(`!!document.querySelector('.props')`)))

  await open('Quebrada')
  check('YAML com erro aparece como texto, com aviso', await soon(() => run(`!!document.querySelector('.props-warning') && document.querySelector('.cm-content').textContent.includes('a: [1')`)))
  await open('Grudada')
  await body()
  await write('oi')
  await fileIs('sem linha depois do ---, o texto não gruda nele', 'Grudada.md', '---\na: b\n---\noi')

  // Propriedade numa nota sem nenhuma
  await open('Vazia')
  await body()
  key(';', ['control'])
  await field('Nome da propriedade')
  await write('tags')
  key('Return')
  await fileIs('a primeira propriedade cria o bloco', 'Vazia.md', '---\ntags: []\n---\n')
  await run(`document.querySelector('[aria-label="Remover tags"]').click()`)
  await fileIs('tirar a última remove o bloco', 'Vazia.md', '')

  // Menu /
  await body()
  await write('/')
  check('o menu / abre', await soon(async () => (await options()).startsWith('Texto,Título 1#,Título 2##')), await options())
  await write('titulo')
  await optionsAre('e filtra sem acentos', 'Título 1#,Título 2##,Título 3###,Título 4####')
  await sleep(120)
  key('Down')
  await accept()
  await write('Seção')
  key('Return')
  await slash('/tarefas')
  await write('comprar')
  await fileIs('título e lista de tarefas', 'Vazia.md', '## Seção\n- [ ] comprar')
  await slash(' /cita')
  await fileIs('trocar o tipo da linha', 'Vazia.md', '## Seção\n> comprar ')
  key('Return')
  key('Return')
  await sleep(100)
  await slash('/tabela')
  await write('x')
  check('tabela', await soon(() => read('Vazia.md').includes('| Coluna 1 | Coluna 2 |\n| --- | --- |\n| x |  |\n')), q(read('Vazia.md')))
  await body()
  await slash('/codigo')
  await write('/')
  await sleep(300)
  check('bloco de código, sem menu dentro dele', (await options()) === '' && (await soon(() => read('Vazia.md').endsWith('```\n/\n```'))), `${await options()} ${q(read('Vazia.md'))}`)

  // Links e tags
  await open('Escrita')
  await body()
  await write('[[agua')
  await optionsAre('sugestões de notas sem acentos', 'Água,Água parada')
  await accept()
  await fileIs('aceitar fecha o link', 'Escrita.md', '[[Água]]')
  await write(' [[igual')
  await optionsAre('nomes repetidos mostram a pasta', 'Igual,IgualPasta')
  await sleep(120)
  key('Down')
  await accept()
  await fileIs('e usam o caminho quando precisa', 'Escrita.md', '[[Água]] [[Pasta/Igual]]')
  await write(' [[Água#')
  await optionsAre('sugere os títulos da nota', 'Rio,Mar aberto')
  await sleep(120)
  key('Down')
  await accept()
  await fileIs('link para um título', 'Escrita.md', '[[Água]] [[Pasta/Igual]] [[Água#Mar aberto]]')
  await write(' #natu')
  await optionsAre('sugere tags', 'natureza')
  await accept()
  await write(' `[[ag`')
  await sleep(150)
  key('Escape')
  key('Left')
  await write('u')
  await sleep(300)
  check('sem sugestões num código', (await options()) === '', await options())
  key('End')
  key('Return')
  await write('fim')
  await waitFor(`document.querySelector('[data-target="Água#Mar aberto"]')`, 'link')
  await run(`document.querySelector('[data-target="Água#Mar aberto"]').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }))`)
  await waitFor(`document.querySelector('header .title')?.textContent === 'Água'`, 'abrir Água')
  await sleep(150)
  await write('>')
  check('clicar leva ao título', await soon(() => read('Água.md').includes('\n## >Mar aberto')), q(read('Água.md')))

  // Formatação
  await open('Forma')
  await body()
  await write('uma palavra')
  key('b', ['control'])
  await fileIs('Ctrl+B na palavra', 'Forma.md', 'uma **palavra**')
  key('i', ['control'])
  await fileIs('Ctrl+I junto', 'Forma.md', 'uma ***palavra***')
  key('b', ['control'])
  await fileIs('Ctrl+B de novo tira só o negrito', 'Forma.md', 'uma *palavra*')

  // Anexos
  await open('Anexo')
  await body()
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
  const send = (type, files, text) =>
    run(`(() => {
      const data = new DataTransfer(); const bytes = Uint8Array.from(atob(${q(png)}), (c) => c.charCodeAt(0))
      for (const name of ${q(files)}) data.items.add(new File([bytes], name, { type: 'image/png' }))
      ${text ? `data.setData('text/plain', ${q(text)})` : ''}
      const target = document.querySelector('.cm-content'); const r = target.getBoundingClientRect()
      target.dispatchEvent(${q(type)} === 'paste' ? new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })
        : new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true, clientX: r.x + 30, clientY: r.y + 5 })) })()`)
  await send('paste', ['image.png'])
  await write('depois')
  const [image] = (await soon(() => existsSync(at('Anexos/imgs')) && readdirSync(at('Anexos/imgs')).length === 1)) ? readdirSync(at('Anexos/imgs')) : ['']
  check('colar uma imagem cria o anexo com data no nome', /^Imagem \d{4}-\d\d-\d\d \d{6}\.png$/.test(image) && (await soon(() => readFileSync(at(`Anexos/imgs/${image}`)).toString('base64') === png)), image)
  check('e o link entra onde se colou', await soon(() => [`![[${image}]]depois`, `depois![[${image}]]`].includes(read('Anexo.md'))), q(read('Anexo.md')))
  key('Return')
  check('a imagem aparece na nota', await soon(() => run(`document.querySelector('.lp-image')?.naturalWidth === 1`)))
  await body()
  await send('drop', ['foto [1].png', 'foto [1].png'])
  check('soltar arquivos não sobrescreve nada', await soon(() => read('Anexo.md').includes('![[foto -1-.png]]\n![[foto -1- 1.png]]')), q(read('Anexo.md')))
  await body()
  await send('paste', ['image.png'], 'texto da planilha')
  check('se vem texto junto, cola o texto', (await soon(() => read('Anexo.md').includes('texto da planilha'))) && readdirSync(at('Anexos/imgs')).length === 3)
  const refused = await run(`Promise.all(['../fora.png', 'a/b.png', '..', ''].map((n) => window.mynotes.attach(n, new ArrayBuffer(1)).then(() => n, () => null))).then((r) => r.filter((x) => x !== null).join('|'))`)
  check('anexos não saem da pasta', refused === '' && !existsSync(join(vault, '../fora.png')), refused)

  // O tamanho das imagens na página
  const svg = (w, h) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="#9aaec9"/></svg>`
  for (const [name, w, h] of [['media', 300, 240], ['grande', 3000, 2400], ['icone', 40, 40]]) writeFileSync(at(`${name}.svg`), svg(w, h))
  writeFileSync(at('Tamanhos.md'), 'texto\n\n![[media.svg]]\n\n![](grande.svg)\n\n![[icone.svg]]\n\nno meio ![[media.svg]] do texto\n\n| a |\n| --- |\n| ![[media.svg]] |\n\nfim\n')
  await waitFor(`[...document.querySelectorAll('.row')].some((r) => r.title === 'Tamanhos.md')`, 'Tamanhos na árvore')
  await open('Tamanhos')
  // Só o que está perto da tela é montado, então cada uma é medida depois de rolar até ela.
  const sizes = () => run(`(async () => {
    const box = document.querySelector('.cm-scroller'); const found = {}
    for (let y = 0; ; y += 200) {
      box.scrollTop = y
      await new Promise((done) => setTimeout(done, 60))
      const line = document.querySelector('.cm-line:not(.lp-props)'); const style = getComputedStyle(line)
      found.text = Math.round(line.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight))
      for (const i of document.querySelectorAll('.lp-image')) if (i.naturalWidth) found[(i.closest('.lp-cell') ? 'tabela ' : i.closest('.cm-line')?.textContent.includes('meio') ? 'meio ' : '') + i.alt] = [Math.round(i.offsetWidth), Math.round(i.offsetHeight)]
      if (y > box.scrollHeight) return found
    }
  })()`)
  const found = await sizes()
  const detail = q(found)
  const filled = (size) => !!size && Math.abs(size[0] - found.text) <= 2 && Math.abs(size[1] - size[0] * 0.8) <= 2
  check('uma imagem menor que o texto cresce até a largura dele', found.text > 300 && filled(found['media.svg']), detail)
  check('e uma maior encolhe, inteira', filled(found['grande.svg'] ?? found['']), detail)
  check('um ícone fica no tamanho dele', found['icone.svg']?.[0] === 40, detail)
  check('no meio de uma frase, a imagem não cresce', found['meio media.svg']?.[0] === 300, detail)
  check('nem numa tabela', found['tabela media.svg']?.[0] <= 300, detail)
  if (process.env.MYNOTES_FOTOS) {
    await run(`document.querySelector('.cm-scroller').scrollTop = 0`)
    await sleep(200)
    writeFileSync(join(process.env.MYNOTES_FOTOS, 'imagem-pagina.png'), (await t.page.capturePage()).toPNG())
  }

  // Capa da página
  const chooseImage = async (name, action) => {
    // No lugar da janela do sistema.
    await run(`(() => { const old = HTMLInputElement.prototype.click; HTMLInputElement.prototype.click = function () {
      HTMLInputElement.prototype.click = old
      const data = new DataTransfer(); data.items.add(new File([Uint8Array.from(atob(${q(png)}), (c) => c.charCodeAt(0))], ${q(name)}))
      this.files = data.files; this.onchange() } })()`)
    await action()
  }
  const cover = (code) => soon(() => run(`(() => { const c = document.querySelector('.cover'); return ${code} })()`))
  /** Escolhe uma cor ou uma opção no menu da capa. */
  const inMenu = async (label) => {
    await waitFor(`document.querySelector('.menu [aria-label="Cor da capa"]')`, 'menu da capa')
    await run(`[...document.querySelectorAll('.menu button')].find((b) => (b.ariaLabel || b.textContent) === ${q(label)}).click()`)
  }
  const more = () => run(`document.querySelector('[aria-label="Mais opções"]').click()`)
  await open('Capa')
  await body()
  await slash('/capa')
  await inMenu('Azul')
  await fileIs('a capa pode ser uma cor', 'Capa.md', '---\ncapa da página: azul\n---\ntexto\n')
  check('ela aparece no topo, na largura toda', await cover(`c && !c.querySelector('img') && getComputedStyle(c).backgroundColor === 'rgb(154, 174, 201)' && Math.abs(c.offsetWidth - document.querySelector('.cm-scroller').clientWidth) < 2`), await run(`getComputedStyle(document.querySelector('.cover')).backgroundColor`))
  await click('Trocar capa')
  await waitFor(`document.querySelector('.menu')`, 'menu')
  check('o menu mostra as doze cores e marca a de agora', await run(`document.querySelectorAll('.menu .swatches button').length === 12 && document.querySelector('.menu [aria-checked=true]').ariaLabel === 'Azul'`))
  await inMenu('Areia')
  await fileIs('dá para trocar de cor', 'Capa.md', '---\ncapa da página: areia\n---\ntexto\n')
  await click('Trocar capa')
  await chooseImage('praia.png', () => inMenu('Escolher imagem…'))
  await fileIs('ou por uma imagem', 'Capa.md', '---\ncapa da página: "[[praia.png]]"\n---\ntexto\n')
  check('que também ocupa a largura toda', await cover(`c?.querySelector('img')?.naturalWidth === 1 && Math.abs(c.offsetWidth - document.querySelector('.cm-scroller').clientWidth) < 2 && document.querySelector('.cm-scroller').scrollWidth <= document.querySelector('.cm-scroller').clientWidth`))
  await run(`window.mynotes.move('Anexos/imgs/praia.png', 'Anexos/imgs/monte.png')`)
  await fileIs('renomear a imagem corrige a capa', 'Capa.md', '---\ncapa da página: "[[monte.png]]"\n---\ntexto\n')
  check('e ela continua na tela', await cover(`c?.querySelector('img')?.src.endsWith('monte.png')`))
  await click('Remover capa')
  await fileIs('e remover', 'Capa.md', 'texto\n')
  check('a capa some da página', await cover(`!c`))
  writeFileSync(at('Capa.md'), '---\ncapa da página: "#336699"\n---\ntexto\n')
  check('um código de cor escrito à mão também vale', await cover(`c && getComputedStyle(c).backgroundColor === 'rgb(51, 102, 153)'`))
  await more()
  await click('Adicionar ou trocar a capa')
  await chooseImage('lago.png', () => inMenu('Escolher imagem…'))
  await fileIs('também pelo menu da nota', 'Capa.md', '---\ncapa da página: "[[lago.png]]"\n---\ntexto\n')

  // Imagem do Card
  const cardImage = () => run(`(() => { const b = document.querySelector('.prop-image'); return b && { name: b.textContent, plain: !b.querySelector('img'), label: b.previousElementSibling.textContent } })()`)
  await chooseImage('retrato.png', () => click('Adicionar Imagem do Card'))
  await fileIs('a Imagem do Card é outra propriedade', 'Capa.md', '---\ncapa da página: "[[lago.png]]"\nimagem do card: "[[retrato.png]]"\n---\ntexto\n')
  check('aparece na lista, só com o nome do arquivo', await soon(async () => { const i = await cardImage(); return i?.plain && i.label === 'Imagem do Card' && i.name === 'retrato.png' }), q(await cardImage()))
  check('e não muda a capa', await cover(`c?.querySelector('img')?.src.endsWith('lago.png')`))
  await chooseImage('perfil.png', () => run(`document.querySelector('.prop-image').click()`))
  await fileIs('um clique nela troca', 'Capa.md', '---\ncapa da página: "[[lago.png]]"\nimagem do card: "[[perfil.png]]"\n---\ntexto\n')
  await run(`document.querySelector('[aria-label="Remover a Imagem do Card"]').click()`)
  await fileIs('e dá para remover', 'Capa.md', '---\ncapa da página: "[[lago.png]]"\n---\ntexto\n')

  // Notas de antes, em que a mesma imagem era a capa e a do card
  await open('Capa antiga')
  await more()
  await chooseImage('rio.png', () => click('Adicionar ou trocar a Imagem do Card'))
  check('uma nota com banner continua com o nome dele', await soon(() => read('Capa antiga.md').includes('Banner: "[[rio.png]]"') && read('Capa antiga.md').includes('ano: 2020 # nota')), q(read('Capa antiga.md')))
  check('e a imagem é só do card', (await cover(`!c`)) && (await soon(async () => (await cardImage())?.name === 'rio.png')))
  await click('Adicionar capa')
  await inMenu('Verde')
  check('a capa entra em outra propriedade', await soon(() => read('Capa antiga.md').includes('capa da página: verde') && read('Capa antiga.md').includes('Banner: "[[rio.png]]"')), q(read('Capa antiga.md')))

  // Ocultar a capa vale para todas as páginas
  const saved = read('Capa antiga.md')
  await click('Ocultar capas')
  check('ocultar tira a capa da página aberta', await cover(`!c`))
  await open('Capa')
  await sleep(200)
  check('e a das outras páginas', await cover(`!c && document.querySelector('.page-title textarea')?.value === 'Capa'`))
  check('sem mudar o arquivo', read('Capa antiga.md') === saved && read('Capa.md').includes('lago.png'))
  check('a escolha fica guardada no cofre', await soon(() => JSON.parse(read('.mynotes/settings.json') || '{}').hideCovers === true))
  await click('Mostrar capas')
  check('mostrar traz de volta', await cover(`!!c`))
  await run(`document.querySelector('[aria-label="Mais opções"]').click()`)
  await click('Ocultar capas em todas as páginas')
  check('também pelo menu da página', await cover(`!c`))
  await run(`document.querySelector('[aria-label="Mais opções"]').click()`)
  await click('Adicionar ou trocar a capa')
  await inMenu('Rosa')
  check('escolher uma capa nova volta a mostrar', await cover(`!!c`))

  // O nome no topo da página
  await open('Forma')
  const pageTitle = () => run(`document.querySelector('.page-title textarea')?.value ?? null`)
  const onTitle = () => run(`document.querySelector('.page-title textarea').focus(); document.querySelector('.page-title textarea').select()`)
  const crumb = (name) => soon(async () => (await t.text('header .title')) === name)
  check('a página mostra o nome no topo, com 36px', (await pageTitle()) === 'Forma' && (await run(`getComputedStyle(document.querySelector('.page-title textarea')).fontSize`)) === '36px')
  await onTitle()
  await write('Forma nova')
  key('Return')
  check('escrever nele renomeia o arquivo', (await crumb('Forma nova')) && existsSync(at('Forma nova.md')) && !existsSync(at('Forma.md')))
  check('e Enter leva ao texto', await soon(() => run(`document.activeElement.classList.contains('cm-content')`)))
  await onTitle()
  await write('Água')
  key('Return')
  check('um nome que já existe é recusado', (await soon(() => run(`!!document.querySelector('.page-title [role=alert]')`))) && existsSync(at('Forma nova.md')))
  key('Escape')
  check('e Esc volta ao nome de antes', (await soon(async () => (await pageTitle()) === 'Forma nova')) && (await crumb('Forma nova')))
  key('F2')
  await soon(() => run(`document.activeElement === document.querySelector('.page-title textarea')`))
  await write('Forma')
  key('Return')
  check('F2 também edita o nome', (await crumb('Forma')) && existsSync(at('Forma.md')))
  await open('Capa antiga')
  check('a capa não se repete nas propriedades', (await names()) === 'ano,Imagem do Card', await names())
  await click('Ocultar propriedades')
  check('dá para esconder as propriedades', await soon(async () => (await names()) === '' && (await run(`document.querySelector('.props').textContent`)).includes('Mostrar 2 propriedades')))
  await click('Mostrar 2 propriedades')
  await soon(async () => (await names()).startsWith('ano'))

  // Botão + ao lado da linha
  const plus = () => run(`(() => { const b = document.querySelector('.add-block'); if (!b || b.parentElement.hidden) return null; const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, right: r.right } })()`)
  const lineBox = (text) => run(`(() => { const l = [...document.querySelectorAll('.cm-line')].find((l) => l.textContent.includes(${q(text)})); if (!l) return null; const r = l.getBoundingClientRect(); return { x: r.x + 60, y: r.y + r.height / 2, left: r.x, top: r.top, bottom: r.bottom } })()`)
  const point = (type, at, more = {}) => t.page.sendInputEvent({ type, x: Math.round(at.x), y: Math.round(at.y), ...more })
  const hover = async (text) => {
    const at = await lineBox(text)
    // Mover para o mesmo ponto não gera evento.
    point('mouseMove', { x: at.x + 9, y: at.y })
    point('mouseMove', at)
    await soon(async () => { const b = await plus(); return b && b.y > at.top && b.y < at.bottom })
    return { button: await plus(), line: await lineBox(text) }
  }
  const press = async (text, modifiers = []) => {
    const { button } = await hover(text)
    point('mouseMove', button)
    await sleep(60)
    point('mouseDown', button, { button: 'left', clickCount: 1, modifiers })
    point('mouseUp', button, { button: 'left', clickCount: 1, modifiers })
    await waitFor(`document.querySelector('.cm-tooltip-autocomplete li')`, 'lista do +')
  }
  const pick = async (label) => {
    await write(label)
    await accept()
  }
  const reset = async () => {
    key('Escape')
    await waitFor(`!document.querySelector('.cm-tooltip-autocomplete')`, 'fechar lista')
    await sleep(80)
  }
  const blocks = read('Blocos.md')
  await open('Blocos')
  const { button, line } = await hover('primeira')
  check('o + aparece ao lado da linha, fora do texto', button && button.right <= line.left + 24 && Math.abs(button.y - line.y) < 6, q({ button, line }))
  const second = await hover('segunda')
  check('e acompanha o mouse', second.button.y > button.y, q(second))
  await press('primeira')
  check('o + abre a lista de blocos', (await options()).startsWith('Texto,Título 1#'), await options())
  const menu = await run(`(() => { const m = document.querySelector('.add-menu'); const items = [...m.querySelectorAll('li')]; return { width: m.offsetWidth, icons: items.every((li) => li.querySelector('.add-icon svg path')), sections: [...m.querySelectorAll('completion-section')].map((e) => e.textContent).join() } })()`)
  check('com ícones, seções e mais larga', menu.width >= 320 && menu.icons && menu.sections === 'Blocos básicos,Inserir,Página', q(menu))
  // A lista ainda pode mudar de lugar logo depois de aparecer.
  await sleep(150)
  const option = await run(`(() => { const r = document.querySelectorAll('.add-menu li')[3].getBoundingClientRect(); return { x: r.x + 80, y: r.y + r.height / 2 } })()`)
  point('mouseMove', { x: option.x + 5, y: option.y })
  point('mouseMove', option)
  const marked = () => run(`[...document.querySelectorAll('.add-menu li[aria-selected]')].map((e) => e.querySelector('.cm-completionLabel').textContent).join()`)
  check('o destaque segue o mouse', await soon(async () => (await marked()) === 'Título 3'), await marked())
  await sleep(120)
  key('Down')
  check('e as setas continuam dali, sem prévia ao lado', (await soon(async () => (await marked()) === 'Título 4')) && !(await run(`!!document.querySelector('.cm-completionInfo')`)), await marked())
  const foot = await run(`(() => { const r = document.querySelector('.add-menu').getBoundingClientRect(); return { x: r.x + 60, y: r.bottom - 12 } })()`)
  point('mouseDown', foot, { button: 'left', clickCount: 1 })
  point('mouseUp', foot, { button: 'left', clickCount: 1 })
  check('Fechar menu fecha a lista', await soon(async () => (await options()) === ''), await options())
  // A linha que o + criou precisa chegar ao disco. Antes disso, não parece haver nada a desfazer.
  await soon(() => read('Blocos.md') !== blocks)
  await run(`document.querySelector('.cm-content').focus()`)
  for (let n = 0; n < 6 && read('Blocos.md') !== blocks; n++) {
    key('z', ['control'])
    await sleep(500)
  }
  await press('primeira')
  await pick('h2')
  await write('Novo')
  check('o + some enquanto se escreve', !(await plus()))
  await fileIs('escolher cria o bloco abaixo', 'Blocos.md', blocks.replace('primeira\n', 'primeira\n\n## Novo\n\n'))
  await body()
  await run(`document.querySelector('.cm-content').focus()`)
  for (let n = 0; n < 10 && read('Blocos.md') !== blocks; n++) {
    key('z', ['control'])
    await sleep(500)
  }
  check('desfazer volta ao que era', read('Blocos.md') === blocks, q(read('Blocos.md')))
  await press('primeira', ['alt'])
  await pick('cita')
  await write('Antes')
  await fileIs('Alt e clique cria acima', 'Blocos.md', `> Antes\n\n${blocks}`)
  const now = `> Antes\n\n${blocks}`
  await press('item um')
  await reset()
  const gave = now.replace('  - filho\n', '  - filho\n\n\n\n')
  await fileIs('desistir com Esc tira a barra', 'Blocos.md', gave)
  check('a linha vazia mostra a dica', await run(`(() => { const l = document.querySelector('.cm-line[data-hint]'); return !!l && getComputedStyle(l, '::before').content.includes('Pressione /') && l.textContent === '' })()`), await run(`'página em foco: ' + document.hasFocus() + ', editor em foco: ' + !!document.querySelector('.cm-focused') + ', dica: ' + !!document.querySelector('.cm-line[data-hint]')`))
  await press('const x')
  await pick('separador')
  await fileIs('o código não é cortado ao meio', 'Blocos.md', gave.replace('y = 2\n```\n', 'y = 2\n```\n\n---\n\n\n\n'))

  // Arrastar pela alça
  const grip = () => run(`(() => { const b = document.querySelector('.drag-block'); if (!b || b.parentElement.hidden || b.style.visibility) return null; const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })()`)
  /** Leva o bloco de uma linha para antes ou depois de outra. dx: quanto para a direita do começo do texto. */
  const drag = async (text, onto, { after = true, dx = -20, drop = true } = {}) => {
    await hover(text)
    const from = await grip()
    const line = await lineBox(onto)
    const to = { x: line.left + 6 + dx, y: after ? line.bottom - 3 : line.top + 3 }
    point('mouseMove', from)
    point('mouseDown', from, { button: 'left', clickCount: 1 })
    for (const part of [0.3, 0.7, 1]) {
      point('mouseMove', { x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part }, { button: 'left', modifiers: ['leftButtonDown'] })
      await sleep(30)
    }
    const shown = await soon(() => run(`!!document.querySelector('.drag-ghost') && !!document.querySelector('.drop-line:not([hidden])')`))
    if (drop) point('mouseUp', to, { button: 'left', clickCount: 1 })
    return { shown, to }
  }
  const original = read('Arrastar.md')
  let text = original
  const dragged = (name, to) => fileIs(name, 'Arrastar.md', (text = to(text)))
  await open('Arrastar')
  await hover('segunda')
  // A página se abre crescendo um pouco. A medida vale depois disso.
  await waitFor(`!document.getAnimations().some((a) => a.playState === 'running' && a.effect.target?.contains(document.querySelector('.add-block')))`, 'fim da animação')
  const drawn = await run(`['.add-block path', '.drag-block svg'].map((s) => { const r = document.querySelector(s).getBoundingClientRect(); return Math.min(r.height, 99) })`)
  check('os ícones têm pelo menos 16 px', drawn.every((size) => size >= 16), q(drawn))
  const first = await drag('segunda', 'primeira', { after: false })
  await dragged('arrastar pela alça muda a linha de lugar', (s) => s.replace('primeira\nsegunda', 'segunda\nprimeira'))
  check('a sombra e a linha de destino aparecem', first.shown)
  check('e somem ao soltar', await run(`!document.querySelector('.drag-ghost, .drop-line')`))
  await drag('um', 'dois')
  await dragged('um item leva os filhos', (s) => s.replace('- um\n  - filho\n- dois', '- dois\n- um\n  - filho'))
  await drag('dois', 'filho', { dx: 60 })
  await dragged('para a direita, ele entra no item de cima', (s) => s.replace('- dois\n- um\n  - filho', '- um\n  - filho\n    - dois'))
  await drag('const x', 'fim')
  await dragged('um código vai inteiro', (s) => s.replace('```\nconst x = 1\n\ny = 2\n```\n\nfim', 'fim\n\n```\nconst x = 1\n\ny = 2\n```'))
  await drag('terceiro', 'primeiro', { after: false })
  await dragged('a lista numerada é renumerada', (s) => s.replace('1. primeiro\n2. segundo\n3. terceiro', '1. terceiro\n2. primeiro\n3. segundo'))
  const { to } = await drag('segunda', 'fim', { drop: false })
  key('Escape')
  await soon(() => run(`!document.querySelector('.drag-ghost')`))
  point('mouseUp', to, { button: 'left', clickCount: 1 })
  await t.saved()
  check('Esc cancela', read('Arrastar.md') === text, q(read('Arrastar.md')))
  await hover('um')
  const handle = await grip()
  point('mouseDown', handle, { button: 'left', clickCount: 1 })
  point('mouseUp', handle, { button: 'left', clickCount: 1 })
  check('clicar na alça seleciona o bloco', await soon(async () => (await run(`getSelection().toString()`)).replace(/\s+/g, ' ').includes('filho')), await run(`getSelection().toString()`))
  await drag('um', 'segunda', { after: false })
  await dragged('uma seleção vai junta', (s) => `- um\n  - filho\n    - dois\n\n${s.replace('- um\n  - filho\n    - dois\n\n', '')}`)
  for (let n = 0; n < 12 && read('Arrastar.md') !== original; n++) {
    key('z', ['control'])
    await sleep(450)
  }
  check('desfazer volta cada arrasto', read('Arrastar.md') === original, q(read('Arrastar.md')))

  await open('Props')
  const panel = await run(`(() => { const r = document.querySelector('.props').getBoundingClientRect(); return { x: r.x + 60, y: r.y + r.height / 2 } })()`)
  point('mouseMove', panel)
  check('nas propriedades não há +', await soon(async () => !(await plus())))

  // Um título entre duas linhas divisórias, e links de fora
  const lines = read('Linhas.md')
  await open('Linhas')
  check('um título entre duas linhas divisórias no começo aparece', await soon(() => run(`document.querySelector('.cm-content')?.textContent.includes('Entre linhas')`)))
  const outside = []
  require('electron').shell.openExternal = async (url) => void outside.push(url)
  for (const target of ['mailto:ana@exemplo.com', 'tel:+5511999990000']) {
    await waitFor(`document.querySelector('[data-target="${target}"]')`, target)
    await run(`document.querySelector('[data-target="${target}"]').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }))`)
  }
  check('links de e-mail e de telefone abrem fora do app', await soon(() => outside.join() === 'mailto:ana@exemplo.com,tel:+5511999990000'), outside.join())
  await t.saved()
  check('e a página continua igual', read('Linhas.md') === lines)

  await open('Forma')
  check('rodapé com palavras e caracteres', await soon(async () => (await t.text('.size')) === '2 palavras, 13 caracteres'), await t.text('.size'))
  check('sem erros no console', t.errors.length === 0, t.errors.join(' | '))
  console.log(failed ? `${failed} falha(s)` : 'Tudo certo')
  process.exit(failed ? 1 : 0)
}

main().catch((error) => {
  console.log(error.stack, shownErrors.join('\n'))
  process.exit(1)
})
