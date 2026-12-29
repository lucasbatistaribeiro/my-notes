# My Notes

[![Versão](https://img.shields.io/github/v/release/lucasbatistaribeiro/my-notes?label=vers%C3%A3o)](https://github.com/lucasbatistaribeiro/my-notes/releases/latest)
[![Licença: Unlicense](https://img.shields.io/badge/licen%C3%A7a-Unlicense-blue)](LICENSE)

Um app de notas livre e gratuito para **Windows**. Suas notas são arquivos Markdown comuns, numa pasta do seu computador, com links entre páginas, canvas, linha do tempo e bases de dados.

**[Baixar para Windows](https://github.com/lucasbatistaribeiro/my-notes/releases/latest)** · [Recursos](docs/recursos.md) · [Relatar um problema](https://github.com/lucasbatistaribeiro/my-notes/issues)

![Canvas com biografias em cartões, post-its, setas e um grupo](docs/imagens/canvas.png)

## Por que usar

- **Suas notas são suas.** Cada página é um arquivo `.md` que abre em qualquer editor. Se um dia você parar de usar o app, nada fica preso nele.
- **Sem conta e sem internet.** Não há login, e suas notas não são enviadas a ninguém.
- **Escrita sem códigos.** O arquivo é Markdown, mas você vê o texto já formatado.
- **Abre as pastas que você já tem.** Qualquer pasta com arquivos `.md` pode ser um cofre.
- **Livre de verdade.** O código está em domínio público: use, mude e distribua como quiser.

## O que dá para fazer

| Páginas | Linha do tempo |
|---|---|
| ![Página com capa, propriedades e texto](docs/imagens/pagina.png) | ![Biografias em ordem de data numa pista em perspectiva](docs/imagens/timeline.png) |
| Capa, propriedades, tags, tabelas, tarefas, imagens e links `[[ ]]`. O menu `/` insere blocos, e a alça ao lado da linha os arrasta. | Páginas em ordem de data, pelas propriedades delas. A roda do mouse anda no tempo. |

| Bases | Canvas |
|---|---|
| ![Base com seis páginas em cards](docs/imagens/base.png) | ![Cartões ligados por setas](docs/imagens/canvas.png) |
| Suas páginas em tabela ou em cards, com filtros, ordem e fórmulas. | Um quadro infinito com páginas, textos, post-its, imagens, setas e grupos. |

### Grifos e comentários

![Página com trechos grifados e uma coluna de comentários à direita](docs/imagens/anotacoes.png)

No modo **Anotações**, você grifa em cinco cores e comenta sem mexer no texto. Os comentários da página ficam numa coluna à direita, com a data, e podem ter `#tags` e links para outras páginas. No modo **Visualização**, a página fica só para leitura.

E também:

- **Busca** por nome e no texto, com filtro por pasta e tag
- **Links inversos**, sumário, anotações e tags no painel direito
- **Vários cofres** numa barra lateral, cada um com nome, cor ou imagem
- **Abas**, histórico e paleta de comandos
- **PDFs e imagens** abertos no próprio app
- **Lixeira** em cada cofre
- **Tema** claro e escuro, e zoom nas páginas
- **Sincronização** entre computadores por um [servidor seu](docs/servidor.md), opcional e ainda experimental
- **Atualização automática**, que pode ser desligada

A lista completa, com os atalhos, está em [Recursos](docs/recursos.md).

## Instalar

1. Baixe o `my-notes-<versão>-instalador.exe` na [última versão](https://github.com/lucasbatistaribeiro/my-notes/releases/latest).
2. Execute o arquivo. A instalação é só para o seu usuário e não pede senha de administrador.
3. Crie o seu primeiro **cofre**. O app pergunta onde fica a pasta `My Notes`, que guarda todos eles. Se você já tem uma pasta com notas em Markdown, abra-a em vez disso.

O instalador não tem assinatura digital, então o Windows pode mostrar um aviso. Clique em "Mais informações" e em "Executar assim mesmo". A soma SHA-256 de cada versão está na descrição dela, para você conferir o arquivo.

> [!IMPORTANT]
> O app é novo. Tenha um backup das suas notas.

A interface está só em português, e o app é feito para Windows de 64 bits.

## Privacidade

Suas notas ficam no seu computador, e o app não traz nenhum servidor. Ele só usa a internet para:

- procurar e baixar versões novas, nos releases deste repositório;
- baixar o dicionário, se você ligar a verificação ortográfica;
- abrir no navegador os links em que você clicar;
- sincronizar com o seu próprio servidor, se você conectar um.

## Perguntas comuns

**Como uso o mesmo cofre em dois computadores?**
Com um [servidor seu](docs/servidor.md), que o app ajuda a preparar, ou com um serviço de arquivos, como abaixo. Use só um dos dois em cada cofre.

**Posso usar com o OneDrive, o Google Drive ou o Dropbox?**
Sim, se a pasta do cofre ficar guardada no computador. Quem sincroniza os arquivos é o serviço, não o My Notes. Evite editar a mesma página em dois computadores ao mesmo tempo.

**Posso abrir os arquivos em outro programa?**
As páginas, sim: são Markdown e abrem em qualquer editor de texto. Canvas, linhas do tempo e bases são feitos para o My Notes, e o formato deles pode mudar sem seguir o de outros apps.

**O que acontece com minhas notas se eu desinstalar?**
Nada. Os cofres são pastas suas, e o desinstalador não toca neles.

## Rodar pelo código

É preciso ter Windows e o [Node.js](https://nodejs.org/) 22 ou mais novo.

```bash
git clone https://github.com/lucasbatistaribeiro/my-notes.git
cd my-notes
npm install
npm run dev
```

O app é feito com Electron, React, TypeScript, CodeMirror, React Flow e SQLite.

| Documento | Conteúdo |
|---|---|
| [Recursos](docs/recursos.md) | Tudo o que o app faz, configurações e atalhos |
| [Servidor](docs/servidor.md) | Como sincronizar os cofres com uma VPS sua |
| [Arquitetura](docs/arquitetura.md) | Como o app funciona por dentro e o formato dos arquivos |
| [Desenvolvimento](docs/desenvolvimento.md) | Comandos, testes, instalador e medições |
| [Releases](docs/releases.md) | Como uma versão é publicada |

## Contribuir

Problemas, ideias e correções são bem-vindos.

- **Achou um problema?** Abra uma [issue](https://github.com/lucasbatistaribeiro/my-notes/issues) com a versão do app, o que você fez e o que aconteceu. Não envie notas pessoais.
- **Quer mudar o código?** Para algo grande, abra uma issue antes, para combinarmos o caminho. Depois, siga o guia de [desenvolvimento](docs/desenvolvimento.md) e envie um pull request.

Ao contribuir, você concorda em colocar sua contribuição em domínio público, como o resto do projeto.

## Créditos

A organização da interface e o conceito de cofres têm o [Obsidian](https://obsidian.md/) como referência, e a escrita em blocos, o [Notion](https://www.notion.com/). O My Notes é um projeto independente, sem ligação com nenhum dos dois.

Os canvas usam o formato aberto [JSON Canvas](https://jsoncanvas.org/). O [obsidian-livesync](https://github.com/vrtmrz/obsidian-livesync) e o [notion-clone](https://github.com/adityaphasu/notion-clone), ambos MIT, serviram de estudo. As licenças dos componentes usados estão no próprio app, em Configurações.

## Licença

Domínio público, sob [The Unlicense](LICENSE).
