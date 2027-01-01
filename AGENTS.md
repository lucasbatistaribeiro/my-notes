# Guia do projeto para assistentes de IA

Este arquivo reúne as regras do My Notes para quem vai mudar o código, pessoa ou IA. Leia antes de começar. O `CLAUDE.md` aponta para cá.

## O que é

App de notas para Windows, de código aberto e domínio público. As notas são arquivos Markdown numa pasta do computador, chamada cofre. O app também abre canvas (`.canvas`), linhas do tempo (`.timeline`), bases (`.base`), imagens e PDFs. Não tem login.

**Os arquivos do cofre são a fonte da verdade.** O índice de busca é um cache que pode ser apagado e refeito.

## Stack

| Parte | Tecnologia |
|---|---|
| Casca do app | Electron 45, empacotado com electron-builder (NSIS) |
| Interface | React 19, TypeScript, Vite com electron-vite |
| Editor de texto | CodeMirror 6 |
| Canvas | React Flow (`@xyflow/react`), formato JSON Canvas |
| Índice e busca | SQLite (`better-sqlite3`), num processo separado |
| Markdown nos cartões | `marked` e `dompurify` |
| PDF | `pdfjs-dist` |
| Atualização | `electron-updater`, pelas releases do GitHub |
| Sincronização (experimental, escondida no app instalado) | CouchDB, com `node-diff3` para juntar textos |

É preciso ter Windows e o Node.js 22.12 ou mais novo.

## Comandos

| Comando | O que faz |
|---|---|
| `npm install` | Instala. O `.npmrc` impede o npm de compilar o SQLite |
| `npm run dev` | Abre o app e recarrega a cada mudança |
| `npm run typecheck` | Confere os tipos, da tela e do processo principal |
| `npm run lint` | Confere as regras de pastas, as promessas soltas e as dependências dos hooks |
| `npm run build` | Compila para `out/` |
| `node scripts/testar.mjs <bateria>` | Roda uma bateria de testes. Exige `npm run build` antes |
| `npm test` | Compila e roda todas as baterias |
| `npm run instalador` | Gera o instalador em `dist/` |

As baterias são `regras`, `unidade`, `app`, `arquivos`, `editor`, `escrita`, `anotacoes`, `zoom`, `tabela`, `canvas`, `grupo`, `base`, `opcoes`, `imagem`, `pdf`, `timeline`, `config`, `interface`, `animacoes`, `primeiro`, `cofres`, `listas` e `perdas`. Só `regras` e `unidade` rodam sem abrir o app.

## Onde fica cada coisa

| Pasta | Conteúdo | Pode importar de |
|---|---|---|
| `src/vault` | Regras do cofre: nomes, links, propriedades, texto. Sem React | nada de `src` |
| `src/sync` | Cliente do CouchDB e junção de versões | nada de `src` |
| `src/platform` | O contrato entre a tela e o Electron (`types.ts`) | tipos de `vault` |
| `src/ui` | Componentes compartilhados e ícones | `vault`, `platform` |
| `src/editor` | CodeMirror, propriedades, menu `/` | `ui`, `vault` |
| `src/canvas`, `src/timeline`, `src/base`, `src/pdf`, `src/image` | Uma tela por tipo de arquivo | `ui`, `vault`, `platform`, `editor` |
| `src/app` | Layout, abas, árvore, configurações | todas as outras |
| `electron` | Processo principal, índice, sincronização, preload | `src/vault`, `src/sync`, `src/platform/types` |
| `scripts` | Testes, medições e ferramentas | |
| `servidor` | Instalação do servidor de sincronização numa VPS | |
| `docs` | Documentação para quem usa e para quem desenvolve | |
| `planos` | Planos e ideias. Fora do Git | |

Só `src` e `electron` chegam a quem instala o app. O resto é cozinha: serve para desenvolver, testar e publicar. A lista completa está em [docs/desenvolvimento.md](docs/desenvolvimento.md#o-que-vai-para-o-cliente-e-o-que-é-cozinha).

Regras de dependência:

- Só `src/main.tsx` importa `src/app`.
- `src/ui` não importa `app`, `canvas`, `timeline` nem `base`.
- `src` nunca importa `electron` nem módulos `node:`. A tela roda em sandbox. O `tsconfig.json` da raiz confere a tela sem os tipos do Node, e o `electron/tsconfig.json` confere o processo principal sem os da tela.
- A tela fala com o Electron só por `platform.x()`. Nunca use `window.mynotes` direto.
- O que aparece em mais de uma área fica em `src/ui`. Cada área tem o seu CSS, ao lado do código.

`npm run lint` confere essas regras, com a tabela acima escrita no `oxlint.config.mts`. Há desvios conhecidos, liberados nesse arquivo um por um, que não devem ser copiados: `base` e `timeline` se importam nos dois sentidos, e `timeline` usa `canvas/operations`.

## Regras que não podem ser quebradas

1. **Abrir não altera.** O app nunca muda um arquivo que a pessoa só abriu.
2. **Nunca gravar por cima de uma mudança de fora.** Toda gravação usa `replaceFile` (`electron/files.ts`): arquivo temporário, conferência do hash esperado e troca. Com edição pendente e mudança de fora, o app pergunta.
3. **Todo caminho vindo da tela passa por `resolveInVault`.** Nada é lido, gravado ou apagado fora do cofre aberto.
4. **Argumentos de IPC chegam como `unknown`** e são validados no processo principal.
5. **Campos desconhecidos são mantidos** ao gravar um canvas, as configurações ou a ordem da árvore.
6. **Arquivos antigos continuam abrindo.** Não é preciso ser compatível com o Obsidian, mas os arquivos que já existem não podem quebrar.
7. **Os trechos do nome antigo ficam.** O app se chamava `mynotion`. `electron/old-name.ts`, a pasta `.mynotion`, os temporários `.mynotion-*.tmp` e o `guid` do `electron-builder.yml` mantêm cofres e atualizações de quem veio de lá. Não "limpe" isso.
8. **HTML de uma nota nunca executa código.** Passa pelo DOMPurify. A janela mantém `contextIsolation`, `sandbox` e o CSP.
9. **Sem dados pessoais no código.** Nenhum endereço de servidor, senha, e-mail ou caminho de máquina. Cada pessoa configura o próprio servidor no app.
10. **Excluir vai para a lixeira** do cofre (`.mynotes/trash`). Nada some de vez sem a pessoa pedir.

## Interface

Os valores de design e os componentes estão em [docs/interface.md](docs/interface.md). Leia antes de mexer numa tela.

- **Nada é escrito à mão,** no CSS nem no código: cor, tamanho de texto, medida em pixels, canto, borda, opacidade, peso, tempo de animação e camada vêm de uma variável de `src/theme.css`.
- **Dois níveis de token:** os primitivos (`--size-N`, `--space-N`, `--gray-N`, `--radius-N`, `--font-N`, `--duration-N`) ficam só no `theme.css`. As telas usam os papéis (`--control-height`, `--gap-s`, `--bg`, `--radius-control`, `--type-body-m`, `--time-move`).
- **O que não tem escala própria segue a tabuada do 4:** tamanhos e cantos.
- **No código,** leia os valores com `src/ui/tokens.ts` (`size('row-height')`, `space('gap-s')`, `time('move')`). Cores ficam só em `src/vault/colors.ts`.
- **Antes de criar um botão, menu, diálogo ou campo,** procure em `src/ui`.
- **Confira a mudança no tema claro e no escuro.**
- `node scripts/testar.mjs regras` confere essas regras sem abrir o app.

## Convenções de código

- **Idioma:** identificadores, classes CSS e canais de IPC em inglês. Comentários, textos da interface, mensagens de erro, nomes de testes e de scripts em português.
- **Estilo:** sem ponto e vírgula, aspas simples, 2 espaços, sem vírgula no fim, parênteses sempre nas arrow functions. Não há formatador: siga o arquivo vizinho.
- **Não use:** `any`, `@ts-ignore`, `console.`, `enum` (use objeto constante com `keyof typeof`) nem `export default`.
- **Promessa solta** leva `void` na frente. O `npm run lint` acusa a que não tiver.
- **Nomes de arquivo:** componentes em `PascalCase.tsx`, módulos em `kebab-case.ts`, hooks em `use-*.ts`.
- **Constantes de módulo** em MAIÚSCULAS.
- **Comentários:** uma frase em `/** */`, dizendo o porquê e não o quê.
- **Lógica sem React** fica em módulo próprio, puro, para poder ser testada sem abrir o app, na bateria `unidade`.
- **Textos para quem usa:** português simples e direto, sem termos de código.

## Receitas

**Função nova entre a tela e o Electron**

1. Assinatura na interface `Platform`, em `src/platform/types.ts`.
2. Ponte em `electron/preload.ts`, com canal no formato `dominio:acao`.
3. `ipcMain.handle` no arquivo do assunto, em `electron/handlers/`, validando cada argumento.
4. Se grava no cofre, dentro de `change()` (`electron/session.ts`), que faz uma alteração por vez.
5. Avisos do Electron para a tela vão por `emit({ type })` e chegam em `onVaultEvent`.

**Configuração nova do cofre**

1. Campo em `VaultSettings`, `DEFAULTS` e `VALID`, em `src/vault/vault-settings.ts`.
2. Controle em `src/app/SettingsPage.tsx`.
3. Linha em `docs/recursos.md` e verificação em `scripts/testar-config.cjs`.

**Tipo de arquivo novo**

1. Extensão e predicado em `src/vault/names.ts`.
2. Tela em `src/app/Screen.tsx`, criação em `src/app/use-file-actions.ts`, comando em `src/app/commands.ts`, item de menu em `src/app/menus.ts` e ícone em `src/app/FileTree.tsx`. Se ela tem desfazer, o documento parte de `src/ui/open-doc.ts` e as teclas de `src/ui/use-screen-keys.ts`.
3. Índice em `electron/indexer.ts` e atualização de links em `electron/moving.ts`.
4. Tipo na sincronização, em `electron/sync/engine.ts`.

**Dependência nova no processo principal:** além do `package.json`, ela precisa entrar em `files` no `electron-builder.yml` ou ser embutida pelo `electron.vite.config.ts`. Sem isso, funciona no desenvolvimento e quebra no app instalado. O `npm run build` confere isso e para com um aviso (`scripts/conferir-pacote.mjs`). O programa empacotado se confere com `node scripts/testar-pacote.mjs`.

## Testes

As baterias dirigem o app de verdade, por teclado e mouse simulados, num cofre temporário em `.tmp/`.

- **Janela sempre oculta.** É o padrão. Não abra o app em primeiro plano para testar.
- **Nunca teste num cofre real.** Só nos temporários.
- **Toda mudança ganha uma verificação**, no formato `check('frase em português sobre o comportamento', condição, detalhe)`.
- **Estado que demora** se espera com `soon` ou `waitFor`, nunca com `sleep` de tempo fixo. Antes de conferir que um arquivo não mudou, `t.saved()` espera o app não ter mais nada para gravar. O fim de uma animação se espera com `t.still()`. Antes de mudar um arquivo por fora, espere a gravação do app chegar ao disco.
- **Desenho à toa:** o que o app entrega às telas não pode mudar a cada desenho, ou um aviso redesenha todos os cartões. `t.given()` lê o que uma tela recebeu e `t.redraw()` faz o app se desenhar de novo, para comparar.
- **Bateria nova:** crie o cofre dela em `scripts/testar.mjs` e registre em `suites`.
- **Antes de entregar:** `npm run typecheck`, `npm run lint`, `npm run build` e as baterias da área mudada. Antes de uma versão, todas.
- **Não rode muitas baterias juntas:** três por vez é o limite seguro, e é o que `npm test` faz. `MYNOTES_JUNTAS=1` roda uma por vez. Uma falha que some ao repetir sozinha é disputa de tempo, e precisa de causa antes de ser ignorada.
- `MYNOTES_OCULTA=0` mostra a janela. `MYNOTES_FOTOS=<pasta>` salva imagens das telas durante o teste.

## Git e versões

- **Ajustes se acumulam** numa branch `feat/ajustes-X.Y`, um commit por ajuste, já testado.
- **Merge e release só quando o dono do projeto pedir.**
- **Mensagem de commit:** em português, sem prefixo, sem ponto final, dizendo o resultado para quem usa. Exemplo: `Botão para esconder a linha de baixo da timeline`.
- **Versão:** um commit `Versão X.Y.Z`, PR para a `main` com merge commit e tag `vX.Y.Z`. O passo a passo está em [docs/releases.md](docs/releases.md).
- **`planos/` nunca vai para o Git.** O repositório é público: planos e ideias de recursos ficam só na máquina.
- **Mudou algo para quem usa?** Atualize [docs/recursos.md](docs/recursos.md) no mesmo commit.

## Onde ler mais

| Documento | Conteúdo |
|---|---|
| [docs/recursos.md](docs/recursos.md) | Tudo o que o app faz, configurações e atalhos |
| [docs/interface.md](docs/interface.md) | Valores de design, tipografia, paletas e componentes |
| [docs/arquitetura.md](docs/arquitetura.md) | Processos, índice, sincronização, regras de negócio e pastas |
| [docs/desenvolvimento.md](docs/desenvolvimento.md) | Comandos, testes, instalador e medições |
| [docs/releases.md](docs/releases.md) | Como uma versão é publicada |
