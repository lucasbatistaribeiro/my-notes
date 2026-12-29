// Os modos de uma página: só visualização, que bloqueia a edição, e anotações, com grifos e comentários. Iniciado por testar.mjs.
const { readFileSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { start, sleep, until } = require('./driver.cjs')

const at = (name) => join(process.env.MYNOTES_COFRE, name)
const read = (name = 'Lida.md') => readFileSync(at(name), 'utf8')
let failed = 0
const check = (name, ok, detail = '') => {
  if (!ok) failed++
  console.log(`${ok ? 'ok   ' : 'FALHA'} ${name}${ok ? '' : `\n      ${detail}`}`)
}

async function main() {
  const t = await start()
  const { run, open, key, waitFor } = t
  const q = JSON.stringify
  const soon = (test) => until(async () => test(), '', 4000).then(() => true, () => false)
  let text = read()
  /** O arquivo muda só no que se espera. */
  const change = async (name, from, to) => {
    if (!text.includes(from)) throw new Error(`O teste esperava ${from}`)
    text = text.replace(from, to)
    check(name, await soon(() => read() === text), q(read()))
  }
  const same = async (name) => {
    await sleep(1000)
    check(name, read() === text, q(read()))
  }
  const photo = async (name) => process.env.MYNOTES_FOTOS && (await sleep(250), writeFileSync(join(process.env.MYNOTES_FOTOS, `notas-${name}.png`), (await t.page.capturePage()).toPNG()))
  /** Põe o cursor antes da letra n de um texto que aparece na página, com um clique, ou escolhe o trecho arrastando. */
  const place = (text, n) =>
    run(`(() => { const w = document.createTreeWalker(document.querySelector('.cm-content'), 4); for (let e; (e = w.nextNode()); ) { const i = e.data.indexOf(${q(text)}); if (i < 0) continue; const r = document.createRange(); const at = i + ${n}; const last = at >= e.length; r.setStart(e, last ? at - 1 : at); r.setEnd(e, last ? at : at + 1); const b = r.getBoundingClientRect(); return { x: Math.round(last ? b.right : b.left), y: Math.round(b.y + b.height / 2) } } return null })()`)
  const mouse = (type, at, more = {}) => t.page.sendInputEvent({ type, ...at, button: 'left', clickCount: 1, ...more })
  const clickAt = async (text, n) => {
    const at = await place(text, n)
    if (!at) throw new Error(`Não achei ${text}`)
    mouse('mouseDown', at)
    mouse('mouseUp', at)
    await sleep(80)
  }
  const select = async (text, from = 0, to = text.length) => {
    const [a, b] = [await place(text, from), await place(text, to)]
    mouse('mouseDown', a)
    mouse('mouseMove', { x: Math.round((a.x + b.x) / 2), y: b.y }, { modifiers: ['leftButtonDown'] })
    mouse('mouseMove', b, { modifiers: ['leftButtonDown'] })
    mouse('mouseUp', b)
    await sleep(120)
  }

  const mode = () => run(`document.querySelector('.page-mode')?.textContent.trim()`)
  const setMode = async (name) => {
    await run(`document.querySelector('.page-mode').click()`)
    await waitFor(`document.querySelector('.menu')`, 'menu')
    await run(`[...document.querySelectorAll('.menu button')].find((b) => b.textContent === ${q(name)}).click()`)
    await waitFor(`document.querySelector('.page-mode').textContent.trim() === ${q(name)}`, name)
    await sleep(80)
  }
  const has = (selector) => run(`!!document.querySelector(${q(selector)})`)
  const press = (label) => run(`document.querySelector('.cm-tooltip [aria-label=${q(label)}]').click()`)
  const marks = () => run(`[...document.querySelectorAll('.cm-content .lp-mark')].map((e) => e.dataset.mark + ':' + e.textContent).join('|')`)
  const titled = (name) => soon(() => run(`document.querySelector('.page-title textarea')?.value === ${q(name)}`))
  const followLink = async (name) => {
    await clickAt('Outra', 2)
    check(name, await titled('Outra'))
    await open('Lida')
    await titled('Lida')
    await sleep(100)
  }
  await t.ready()
  await open('Lida')

  const lineTop = () => run(`[...document.querySelectorAll('.cm-line')].find((e) => e.textContent.startsWith('Uma')).getBoundingClientRect().top`)
  await sleep(400)
  const before = await lineTop()

  // Visualização
  check('uma página abre no modo de edição', (await mode()) === 'Edição', await mode())
  await setMode('Visualização')
  check('a página não pula ao trocar de modo', (await lineTop()) === before, `${before} ${await lineTop()}`)
  await clickAt('Uma frase', 3)
  await t.page.insertText('xyz')
  key('Backspace')
  key('Return')
  key('b', ['control'])
  key('Delete')
  await select('Uma frase')
  check('escolher um texto não mostra a barra de formatar', !(await has('.format-bar')))
  key('Backspace')
  key('x', ['control'])
  const box = await run(`(() => { const r = document.querySelector('.lp-checkbox').getBoundingClientRect(); return { x: Math.round(r.x + 8), y: Math.round(r.y + 8) } })()`)
  mouse('mouseDown', box)
  mouse('mouseUp', box)
  await clickAt('célula um', 2)
  check('uma célula não abre para escrever', !(await has('.lp-cell .cm-editor')))
  await t.page.insertText('xyz')
  await same('nada muda a página: teclas, tarefas e tabelas')
  check('a tarefa continua por fazer na tela', !(await run(`document.querySelector('.lp-checkbox').checked`)))
  check('o título, as propriedades e os botões do topo ficam travados', await run(`document.querySelector('.page-title textarea').readOnly && document.querySelector('.props fieldset').disabled && getComputedStyle(document.querySelector('.page-actions')).visibility === 'hidden'`))
  await photo('ver')
  await followLink('na visualização, um link abre com um clique')
  await open('Outra')
  check('o modo vale só para aquela página', (await mode()) === 'Edição')
  await open('Lida')
  check('e fica guardado', (await mode()) === 'Visualização')
  await run(`window.mynotes.move('Lida.md', 'Nova.md')`)
  check('também quando a página muda de nome', (await soon(() => run(`document.querySelector('.page-title textarea').value === 'Nova'`))) && (await mode()) === 'Visualização', await mode())
  await run(`window.mynotes.move('Nova.md', 'Lida.md')`)
  await soon(() => run(`document.querySelector('.page-title textarea').value === 'Lida'`))

  // Anotações
  await setMode('Anotações')
  await followLink('nas anotações também')
  await select('Uma frase')
  await soon(() => has('.format-bar'))
  await photo('barra')
  await press('Grifar de azul')
  await change('grifar com uma cor', 'Uma frase', '==Uma frase==<!--azul-->')
  check('a cor aparece no texto, sem as marcas', (await marks()) === 'azul:Uma frase', await marks())
  await t.page.insertText('xyz')
  key('Backspace')
  key('Return')
  await same('mas o texto não pode ser mudado')
  const [a, b] = [await place(' com ', 1), await place('negrito no meio', 7)]
  mouse('mouseDown', a)
  mouse('mouseMove', b, { modifiers: ['leftButtonDown'] })
  mouse('mouseUp', b)
  await soon(() => has('.format-bar'))
  await press('Grifar de amarelo')
  await change('um grifo que corta um negrito inclui ele todo', 'com **negrito no meio**', '==com **negrito no meio**==')
  await select('um link')
  await soon(() => has('.format-bar'))
  await run(`document.querySelector('.mark-comment').click()`)
  check('comentar abre o campo, já com o foco', await soon(() => run(`document.activeElement?.matches('.note-card textarea')`)))
  await t.page.insertText('conferir -- o endereço')
  await change('o comentário fica ao lado do grifo', '[um link](https://exemplo.com)', '==[um link](https://exemplo.com)==<!--amarelo: conferir — o endereço-->')
  await photo('comentario')
  key('Return')
  check('Enter fecha a anotação', await soon(async () => !(await has('.note-card'))))
  check('e um balão marca o comentário', await run(`document.querySelectorAll('.lp-comment').length`) === 1)
  await clickAt('Uma frase', 4)
  check('clicar num grifo abre a anotação', await soon(() => has('.note-card')))
  await run(`document.querySelector('.note-card textarea').focus()`)
  await t.page.insertText('primeira')
  key('Return', ['shift'])
  await t.page.insertText('segunda')
  await change('um comentário de duas linhas', '<!--azul-->', '<!--azul: primeira<br>segunda-->')
  await run(`document.querySelector('.note-card [aria-label="Grifar de rosa"]').click()`)
  await change('mudar a cor mantém o comentário', '<!--azul:', '<!--rosa:')
  key('Escape')
  await soon(async () => !(await has('.note-card')))
  key('z', ['control'])
  await change('desfazer volta a cor', '<!--rosa:', '<!--azul:')
  key('y', ['control'])
  await change('e refazer', '<!--azul:', '<!--rosa:')
  await clickAt('célula um', 2)
  await soon(() => has('.lp-cell .cm-editor'))
  await t.page.insertText('xyz')
  await select('célula um', 0, 6)
  await soon(() => has('.format-bar'))
  await press('Grifar de verde')
  await change('dá para grifar numa célula, sem escrever nela', 'célula um', '==célula==<!--verde--> um')
  await select('tarefa')
  await soon(() => has('.format-bar'))
  await press('Grifar de roxo')
  await change('e numa tarefa', 'tarefa', '==tarefa==<!--roxo-->')
  await clickAt('tarefa', 2)
  await soon(() => has('.note-card'))
  await run(`document.querySelector('.note-card [aria-label="Tirar o grifo"]').click()`)
  await change('tirar o grifo devolve o texto', '==tarefa==<!--roxo-->', 'tarefa')

  // Painel
  await t.press('Painel direito')
  await run(`[...document.querySelectorAll('aside.right nav button')].find((b) => b.textContent === 'Anotações').click()`)
  const listed = () => run(`[...document.querySelectorAll('.item.note')].map((e) => e.dataset.mark + ':' + e.innerText.replace(/\\n+/g, '/')).join('|')`)
  const wanted = 'rosa:Uma frase/primeira/segunda|amarelo:com negrito no meio|amarelo:um link/conferir — o endereço|verde:célula'
  check('o painel lista os grifos e comentários', await soon(async () => (await listed()) === wanted), await listed())
  await run(`document.querySelectorAll('.item.note')[2].click()`)
  check('e clicar em um abre a anotação dele', await soon(() => run(`document.querySelector('.note-card textarea')?.value === 'conferir — o endereço'`)))
  check('as abas do painel cabem', await run(`(() => { const nav = document.querySelector('aside.right nav'); return nav.scrollWidth <= nav.clientWidth && [...nav.children].every((b) => b.offsetHeight < 40) })()`))
  await photo('painel')
  if (process.env.MYNOTES_FOTOS) {
    await run(`window.mynotes.setTheme('light')`)
    await sleep(300)
    await photo('painel-claro')
    await run(`window.mynotes.setTheme('dark')`)
  }
  key('Escape')

  // De volta à edição
  await setMode('Edição')
  check('na edição, os grifos continuam', (await marks()).startsWith('rosa:Uma frase|amarelo:com '), await marks())
  await clickAt('Uma frase', 9)
  key('Backspace')
  await change('apagar no fim do grifo tira a letra, e não as marcas', '==Uma frase==', '==Uma fras==')
  await clickAt('Uma fras', 3)
  key('Return')
  await change('partir um grifo em duas linhas não repete o comentário', '==Uma fras==<!--rosa: primeira<br>segunda-->', '==Uma==<!--rosa: primeira<br>segunda-->\n==fras==<!--rosa-->')
  check('uma conta com == não vira grifo', !(await marks()).includes('b e c'), await marks())
  await open('Quadro')
  check('num cartão do canvas, o grifo aparece e o comentário não', await soon(() => run(`(() => { const m = document.querySelectorAll('.card mark[data-mark="azul"]'); return m.length === 1 && m[0].innerHTML === 'grifo <strong>forte</strong>' && !document.querySelector('.card').textContent.includes('segredo') })()`)), await run(`document.querySelector('.card')?.innerHTML`))
  check('sem erros no console', !t.errors.length, t.errors.join('\n'))
  t.app.exit(failed ? 1 : 0)
}

main().catch((error) => {
  console.log(error.stack)
  process.exit(1)
})
