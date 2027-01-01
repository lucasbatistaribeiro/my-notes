// O que já fez alguém perder texto ou travou o app: mudanças de fora, renomear enquanto se escreve, pastas que somem e fechar. Iniciado por testar.mjs.
const { spawnSync } = require('node:child_process')
const { existsSync, readdirSync, readFileSync, renameSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { start, until } = require('./driver.cjs')

const vault = process.env.MYNOTES_COFRE
const step = process.env.MYNOTES_ETAPA
const at = (name) => join(vault, name)
const read = (name) => (existsSync(at(name)) ? readFileSync(at(name), 'utf8') : null)
const q = JSON.stringify
let failed = 0
const check = (name, ok, detail = '') => {
  if (!ok) failed++
  console.log(`${ok ? 'ok   ' : 'FALHA'} ${name}${ok ? '' : `\n      ${typeof detail === 'string' ? detail : q(detail)}`}`)
}
const soon = (test, time = 8_000) => until(async () => test(), '', time).then(() => true, () => false)
const closed = at('Fechada')
const access = (...rule) => spawnSync('icacls', [closed, ...rule], { windowsHide: true })

/** Mudanças de fora e renomear, com a pessoa escrevendo. */
async function writing(t) {
  const { run, key, type, open, waitFor } = t
  const call = (method, ...args) => run(`window.mynotes[${q(method)}](...${q(args)}).then((r) => r ?? 'ok', (e) => 'ERRO ' + e.message)`)
  const notices = () => run(`[...document.querySelectorAll('.notice')].map((n) => n.textContent).join(' | ')`)
  const body = async () => {
    await run(`document.querySelector('.cm-content').focus()`)
    key('End', ['control'])
    await t.frame()
  }

  // Uma nota no lugar de uma pasta prendia a fila das gravações para sempre
  await open('Aberta')
  check('criar dentro de uma nota é recusado, com o motivo', /Há um arquivo com o nome/.test(await call('createFile', 'Citada.md/Nova.md')))
  await body()
  await type('escrito')
  check('e o que se escreve depois é gravado', await soon(() => read('Aberta.md').endsWith('original\nescrito')), read('Aberta.md'))
  await t.saved()

  // A busca com o foco, e a nota muda por fora
  const search = `document.querySelector('.search-box > input')`
  await run(`${search}.focus()`)
  await type('ab')
  writeFileSync(at('Aberta.md'), '---\nautor: Lem\n---\nde fora\n')
  check('a nota aberta acompanha a mudança de fora', await soon(async () => (await t.text('.cm-content')).includes('de fora')))
  await t.frame()
  await type('cd')
  check('e o que se escreve na busca fica na busca', await soon(() => run(`${search}.value === 'abcd'`)), await run(`${search}.value`))
  await t.saved()
  check('sem ir parar na nota', read('Aberta.md') === '---\nautor: Lem\n---\nde fora\n', read('Aberta.md'))
  await run(`${search}.select()`)
  key('Backspace')
  await soon(() => run(`${search}.value === ''`))

  // O texto com o foco continua com ele
  await open('Aberta')
  await body()
  writeFileSync(at('Aberta.md'), '---\nautor: Lem\n---\noutra vez\n')
  await soon(async () => (await t.text('.cm-content')).includes('outra vez'))
  check('com o cursor no texto, ele continua lá', await soon(() => run(`document.activeElement === document.querySelector('.cm-content')`)))

  // Uma propriedade sendo escrita
  const author = `document.querySelector('[aria-label="Valor de autor"]')`
  await run(`${author}.focus(); ${author}.select()`)
  await t.page.insertText('Stanis')
  writeFileSync(at('Aberta.md'), '---\nautor: Lem\n---\nterceira\n')
  // Outro arquivo avisa quando a mudança já chegou à tela.
  writeFileSync(at('Chegou.md'), '')
  await waitFor(`[...document.querySelectorAll('.row')].some((r) => r.textContent === 'Chegou')`, 'o aviso da pasta')
  await t.page.insertText('law')
  check('uma mudança de fora não leva a propriedade que está sendo escrita', await run(`document.activeElement === ${author} && ${author}.value === 'Stanislaw'`), await run(`document.activeElement.outerHTML.slice(0, 200)`))
  key('Escape')
  await run(`document.activeElement.blur()`)
  check('e a nota é lida de novo ao sair dela', (await soon(async () => (await t.text('.cm-content')).includes('terceira') || /mudou fora/.test(await notices()))), await t.text('.cm-content'))
  if (/mudou fora/.test(await notices())) await t.click('Usar a versão de fora')
  await soon(async () => !(await notices()))

  // Renomear uma nota muito citada e continuar escrevendo em outra que a cita
  await open('Cita')
  await body()
  await t.saved()
  const moving = call('move', 'Citada.md', 'Trocada.md')
  let typed = ''
  for (let done = false; !done; ) {
    await type('x')
    typed += 'x'
    done = await Promise.race([moving.then(() => true), t.frame().then(() => false)])
  }
  await moving
  await type('fim')
  const wanted = `---\nsobre: "[[Trocada]]"\n---\nliga [[Trocada]] aqui\n\n${typed}fim`
  check('renomear enquanto se escreve numa nota que cita junta as duas mudanças', (await soon(() => read('Cita.md') === wanted)) && !(await notices()), `${await notices()} ${read('Cita.md')}`)
  await t.saved()
  check('e o texto na tela tem o nome novo', (await t.text('.cm-content')).includes('Trocada') && typed.length > 1, `${typed.length} letras: ${await t.text('.cm-content')}`)
  check('as outras notas também', read('Fechada/n149.md') === 'liga [[Trocada]]\n', read('Fechada/n149.md'))
}

/** A pasta do cofre muda de nome com ele aberto. */
async function renamed(t) {
  const { run, open } = t
  const call = (method, ...args) => run(`window.mynotes[${q(method)}](...${q(args)}).then((r) => r ?? 'ok', (e) => 'ERRO ' + e.message)`)
  await open('Aberta')
  await t.saved()
  renameSync(vault, `${vault} novo`)
  check('sem a pasta do cofre, mudar uma configuração avisa', /A pasta do cofre não foi encontrada/.test(await call('saveVaultSettings', { spelling: 'off' })))
  check('criar uma nota também', /A pasta do cofre não foi encontrada/.test(await call('createFile', 'Nova.md')))
  await call('organize', '', 'nameDown')
  check('e a pasta antiga não nasce de novo', !existsSync(vault), existsSync(vault) && readdirSync(vault, { recursive: true }).join())
  check('nem nada muda na que está com outro nome', readFileSync(join(`${vault} novo`, 'Aberta.md'), 'utf8').endsWith('original\n') && !existsSync(join(`${vault} novo`, 'Nova.md')))
}

/** Uma pasta que o Windows não deixa ler, e fechar com texto que não pode ser gravado. */
async function closing(t) {
  const { run, key, type, open, click, waitFor } = t
  const rows = () => run(`[...document.querySelectorAll('.row')].map((r) => r.textContent).join()`)
  check('uma pasta que não deixa ler não esconde o resto do cofre', (await rows()) === 'Fechada,Aberta,Cita,Citada', await rows())
  check('e o app diz qual é', await soon(() => run(`/não deixou ler a pasta Fechada/.test(document.querySelector('.notice')?.textContent)`)), await t.text('.notice'))
  access('/remove:d', process.env.USERNAME)
  // Um arquivo numa pasta nova faz o cofre ser lido de novo por inteiro.
  await run(`window.mynotes.createFolder('')`)
  await run(`[...document.querySelectorAll('.row')].find((r) => r.textContent === 'Fechada').click()`)
  check('com a pasta liberada, as notas dela aparecem', await soon(async () => (await rows()).includes('Dentro')), await rows())

  await open('Aberta')
  await run(`document.querySelector('.cm-content').focus()`)
  key('End', ['control'])
  await type('meu texto')
  writeFileSync(at('Aberta.md'), 'de outro programa\n')
  await soon(() => run(`/mudou fora do app/.test(document.querySelector('.content')?.parentElement.textContent)`))
  const asks = `document.querySelector('dialog[open]')?.textContent.includes('Fechar sem salvar?')`
  t.win.close()
  check('fechar com texto não salvo pergunta antes', await soon(() => run(asks)))
  await click('Voltar')
  await waitFor(`!document.querySelector('dialog')`, 'voltar para a nota')
  check('voltar mantém o app aberto, com o texto', !t.win.isDestroyed() && (await t.text('.cm-content')).includes('meu texto'))
  t.win.close()
  await soon(() => run(asks))
  t.app.on('will-quit', () => {
    check('fechar sem salvar fecha, com a versão de fora no arquivo', read('Aberta.md') === 'de outro programa\n', read('Aberta.md'))
    console.log(failed ? `${failed} falha(s)` : 'Tudo certo')
    t.app.exit(failed ? 1 : 0)
  })
  check('sem erros no console', t.errors.length === 0, t.errors.join(' | '))
  await click('Fechar sem salvar').catch(() => {})
  await soon(() => t.win.isDestroyed())
  check('a janela fecha', t.win.isDestroyed())
}

async function main() {
  if (step === '3') access('/deny', `${process.env.USERNAME}:(RD)`)
  const t = await start()
  await t.ready()
  await { 1: writing, 2: renamed, 3: closing }[step](t)
  if (step === '3') return
  check('sem erros no console', t.errors.length === 0, t.errors.join(' | '))
  console.log(failed ? `${failed} falha(s)` : 'Tudo certo')
  process.exit(failed ? 1 : 0)
}

main().catch((error) => {
  console.log(`FALHA ${error.stack}`)
  process.exit(1)
}).finally(() => step === '3' && access('/remove:d', process.env.USERNAME))
