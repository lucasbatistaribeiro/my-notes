# Desenvolvimento

## Começar

É preciso ter Windows e o Node.js 22.12 ou mais novo.

```bash
npm install
npm run dev
```

A primeira execução baixa o Electron, então demora um pouco mais. O `.npmrc` do projeto impede o npm de compilar o SQLite, que já vem pronto, e por isso não é preciso ter o Visual Studio.

O app pede a pasta de um cofre. Use uma pasta de teste, não as suas notas.

## Comandos

| Comando | O que faz |
|---|---|
| `npm run dev` | Abre o app e recarrega a tela a cada mudança |
| `npm run typecheck` | Confere os tipos, da tela e do processo principal |
| `npm run lint` | Confere quem pode importar de quem, as promessas soltas e as dependências dos hooks |
| `npm test` | Compila e roda todas as baterias num cofre temporário |
| `node scripts/testar.mjs editor` | Roda só uma bateria, depois de `npm run build` |
| `npm run test:sync` | Testa a sincronização experimental ([preparar o CouchDB](#preparar-o-couchdb-de-teste)) |
| `npm run gerar-cofre` | Cria um cofre fictício de 10 mil notas em `.tmp/cofre-teste` |
| `npm run medir` | Compila e mede o app com esse cofre |
| `npm run medir:sync` | Mede a sincronização com o cofre fictício |
| `npm run instalador` | Cria o [instalador](#instalador) em `dist/` |

## Testes

As baterias são `regras`, `unidade`, `app`, `arquivos`, `editor`, `escrita`, `anotacoes`, `zoom`, `tabela`, `canvas`, `grupo`, `base`, `opcoes`, `imagem`, `pdf`, `timeline`, `config`, `interface`, `animacoes`, `primeiro`, `cofres`, `listas` e `perdas`. Elas controlam o app de verdade, por teclado e mouse simulados. Só `regras` e `unidade` rodam sem abrir o app: a primeira confere as regras das bases, dos links e da interface, e a segunda as funções puras, como nomes, abas, ordem da árvore e junção da sincronização.

- A janela fica oculta e não tira o foco do que você está fazendo. Para ver o teste, use `MYNOTES_OCULTA=0`.
- `MYNOTES_ZOOM=150` roda uma bateria com as páginas nesse zoom.
- `MYNOTES_FOTOS=<pasta>` salva imagens das telas durante as baterias que têm fotos. A pasta precisa existir.
- `config` e `interface` abrem o app mais de uma vez, para conferir o que ele lembra. `MYNOTES_ETAPA` diz ao teste em qual abertura ele está. Quem preenche é o `scripts/testar.mjs`.
- `npm test` roda três baterias por vez. `MYNOTES_JUNTAS=1` roda uma por vez, para um computador ocupado, e `MYNOTES_LIMITE=240` dá mais tempo a cada uma, em segundos.
- Quando uma bateria falha, o fim do que o app escreveu de erro aparece junto do resultado.
- Em todo PR, o GitHub confere os tipos, o `npm run lint` e as baterias `regras` e `unidade`. As outras abrem o app e só rodam no Windows.
- Cada bateria usa um cofre e uma pasta de dados temporários, em `.tmp/`.

Entre outras coisas, elas conferem:

- abrir uma nota ou um canvas não altera o arquivo;
- editar muda só o trecho editado, mantendo BOM, quebras de linha e o resto do Markdown;
- uma mudança feita fora do app nunca é sobrescrita sem perguntar;
- fechar o app logo depois de digitar não perde texto;
- a busca ignora acentos e encontra arquivos criados fora do app;
- campos desconhecidos do canvas são mantidos;
- a interface não lê arquivos fora do cofre, e o HTML de uma nota não executa código.

## Antes de enviar uma mudança

As regras do projeto, as convenções de código e as receitas estão em [AGENTS.md](../AGENTS.md), para pessoas e para assistentes de IA.

- Rode `npm run typecheck`, `npm run lint` e as baterias da área que você mudou.
- Acrescente um teste para o que mudou.
- Atualize [Recursos](recursos.md) se algo mudou para quem usa.
- O que aparece em mais de uma área fica em `src/ui`, e os valores de design vêm de `src/theme.css`. Veja [Interface](interface.md) e a [estrutura de pastas](arquitetura.md#estrutura-de-pastas).
- O app nunca pode mudar um arquivo que a pessoa só abriu, nem gravar por cima de uma mudança feita fora dele.

## O que vai para o cliente e o que é cozinha

**Cliente** é quem instala o app. **Cozinha** é tudo o que usamos para fazer o app e que não chega a essa pessoa.

| Onde | O que tem | Cliente | GitHub |
|---|---|---|---|
| `src/`, `electron/` | O código do app | Sim, compilado em `out/` | Sim |
| `package.json` | O nome, a versão e as dependências | Sim | Sim |
| `node_modules/` | As bibliotecas | Só as que o app usa | Não |
| `out/` | O app compilado e as licenças das bibliotecas | Sim | Não |
| `build/` | O ícone | Só o ícone, dentro do programa | Sim |
| `electron-builder.yml`, `electron.vite.config.ts` | A receita do instalador e da compilação | Não | Sim |
| `scripts/` | Testes, medições e ferramentas | Não | Sim |
| `docs/`, `README.md`, `README.en.md`, `AGENTS.md`, `CLAUDE.md` | Documentação | Não | Sim |
| `servidor/` | A instalação do servidor de sincronização | Não | Sim |
| `.github/` | As conferências automáticas do GitHub | Não | Sim |
| `LICENSE`, `package-lock.json`, `tsconfig.json`, `oxlint.config.mts`, `.npmrc`, `.gitignore`, `.gitattributes` | A licença e as configurações do projeto | Não | Sim |
| `dist/` | O instalador pronto | É de onde saem os arquivos da release | Não |
| `planos/` | Planos e ideias | Não | Não, só na máquina |
| `.tmp/` | Cofres de teste e arquivos provisórios | Não | Não, só na máquina |

- **Na release** vão três arquivos de `dist/`: o instalador, o `.blockmap` e o `latest.yml`. O "Source code" que aparece junto é criado pelo GitHub, com tudo o que está no repositório.
- **Quem decide o que o cliente recebe** é a lista `files` do `electron-builder.yml`. Uma pasta nova na raiz é cozinha até entrar nela.
- **O repositório é público.** Um arquivo de cozinha no Git não chega ao cliente, mas qualquer pessoa pode ler. O que é pessoal fica em `planos/` ou fora do projeto.

## Instalador

`npm run instalador` cria `dist/my-notes-<versão>-instalador.exe`, com cerca de 115 MB.

- Instala só para o seu usuário do Windows, sem pedir senha de administrador, e cria os atalhos.
- **Aviso do Windows:** o instalador não tem assinatura digital, que é paga. Por isso o SmartScreen pode avisar na primeira vez. Clique em "Mais informações" e em "Executar assim mesmo".
- **Desinstalar:** não apaga os cofres nem as preferências.

O `npm run build` para com um aviso quando o processo principal usa uma biblioteca que o instalador não leva (`scripts/conferir-pacote.mjs`). Ela precisa entrar em `files`, no `electron-builder.yml`, ou ser embutida pelo `electron.vite.config.ts`.

`node scripts/testar-pacote.mjs` confere o programa empacotado.

`node scripts/testar-atualizacao.mjs` instala uma cópia de teste com o nome antigo do app, `mynotion-teste`, e a atualiza de verdade para `My Notes Teste`, sem tocar no app instalado. Leva cerca de 2 minutos.

O passo a passo para publicar está em [Releases](releases.md).

## Medições

Feitas em dezembro de 2026 num AMD Ryzen 5 5600 com 32 GB de RAM e Windows 11, com um cofre fictício de 10 mil notas, uma nota de 5 MB e um canvas de 500 cartões. Um computador mais simples terá números piores.

| Ação | Meta | Medido |
|---|---|---|
| Abrir um cofre já indexado | Até 2 s | 0,5 s desde o início do app |
| Primeira abertura | Sem meta | Árvore em 0,5 s. Índice completo em 11 s, em segundo plano |
| Buscar no texto | Até 200 ms | Até 20 ms |
| Abrir a nota de 5 MB | Sem meta | 41 ms |
| Digitar na nota de 5 MB | Sem atraso perceptível | 9 a 12 ms por tecla; pior caso, 18 ms |
| Ir ao fim da nota de 5 MB | Sem meta | 30 ms. A formatação aparece 1,2 s depois |
| Mover o canvas de 500 cartões | Sem travar | 60 quadros por segundo; pior quadro, 33 ms |
| Mudar o zoom do canvas | Sem travar | 60 quadros por segundo; pior quadro, 50 ms |

| Memória e disco | Medido |
|---|---|
| Memória com o cofre aberto | Cerca de 300 MB |
| Memória depois da nota de 5 MB e do canvas | Cerca de 700 MB |
| Índice SQLite | 66 MB |

No canvas, os cartões mostram só o título abaixo de 30% de zoom. O resultado com os 500 cartões na tela já conta com isso.

| Outras ações | Medido |
|---|---|
| Renomear uma nota citada em 6 outras | 0,1 a 0,9 s |
| Renomear uma pasta com mais de mil notas | 0,5 a 1,7 s |
| Digitar num cartão, com 500 no canvas | 7 ms por tecla; pior caso, 38 ms |
| Abrir uma base com 10 mil páginas | 0,3 s |

## Preparar o CouchDB de teste

O teste não precisa de Docker nem instala nada no Windows. Só é preciso fazer uma vez:

1. Baixe o instalador para Windows em [couchdb.apache.org](https://couchdb.apache.org/#download) e confira a soma SHA-256.
2. Extraia sem instalar: `msiexec /a "C:\caminho\apache-couchdb.msi" /qn TARGETDIR="C:\caminho\extraido"`.
3. Mova a pasta `Apache CouchDB`, que fica em `Program Files` dentro da pasta extraída, para `.tmp/couchdb/servidor`.

Cada teste inicia um servidor com senha aleatória, acessível só neste computador, e apaga os dados no fim.
