# Interface

Como a aparência do My Notes é montada: os valores de design, os componentes compartilhados e as regras para mudar uma tela. Vale para pessoas e para assistentes de IA.

- [Regras](#regras)
- [Cores](#cores)
- [Tipografia](#tipografia)
- [Espaços](#espaços)
- [Cantos e sombras](#cantos-e-sombras)
- [Animações](#animações)
- [Camadas](#camadas)
- [Paletas](#paletas)
- [Componentes](#componentes)
- [Estilos por área](#estilos-por-área)

## Regras

1. **Os valores de design vêm de [`src/theme.css`](../src/theme.css).** Não escreva no CSS uma cor, um tamanho de texto, um espaço da escala, um tempo de animação ou uma camada: use a variável. A bateria `regras` confere isso sem abrir o app.
2. **Precisa de um valor que não existe?** Use o mais próximo. Só crie outro se ele for servir a mais de uma tela, e crie no `theme.css`.
3. **Antes de criar um botão, menu, diálogo ou campo, procure em [`src/ui`](../src/ui).** O que aparece em mais de uma área fica lá.
4. **Cada cor tem o valor do tema claro e o do escuro**, com `light-dark()`. Confira a mudança nos dois temas.
5. **As paletas ficam em [`src/vault/colors.ts`](../src/vault/colors.ts)**, e não nos componentes.
6. **O estilo de cada área fica num arquivo só**, ao lado do código, com as classes prefixadas pelo nome da área.

## Cores

A interface usa só pretos, cinzas e brancos. A cor vem do conteúdo: capas, post-its, grifos e etiquetas.

| Variável | Para quê |
|---|---|
| `--frame` | O fundo da janela, atrás dos painéis |
| `--bg` | O fundo do conteúdo |
| `--board` | O fundo do canvas e da timeline |
| `--side` | O fundo dos painéis laterais |
| `--field` | O fundo de campos e seletores |
| `--card` | O fundo de um cartão |
| `--pop`, `--pop-line` | O fundo e a borda do que flutua: menus, dicas, avisos |
| `--code` | O fundo de um bloco de código |
| `--warn` | O fundo de um aviso |
| `--line` | Linhas e bordas |
| `--text` | O texto |
| `--muted` | Texto secundário, ícones e legendas |
| `--quote` | Texto de citação |
| `--accent`, `--on-accent` | O destaque e o texto sobre ele. Branco no tema escuro e preto no claro |
| `--danger` | Erros e ações que apagam |
| `--faint`, `--hover`, `--strong`, `--select` | Véus do mais leve ao mais forte: fundo sutil, mouse em cima, pressionado e seleção |
| `--group` | A borda dos grupos do canvas e a barra de rolagem |
| `--shadow` | A cor das sombras |

Detalhes e desenhos:

| Variável | Para quê |
|---|---|
| `--backdrop` | O véu atrás de um diálogo |
| `--ring`, `--ring-light` | O contorno fino de uma amostra de cor: nos dois temas, ou só no claro |
| `--switch`, `--switch-knob` | A chave de ligar e desligar e o botão dela |
| `--on-color` | O texto sobre uma cor de post-it. Igual nos dois temas |
| `--edge`, `--dots` | As setas e os pontos do fundo do canvas |
| `--road`, `--road-line`, `--road-tick`, `--road-edge`, `--road-year` | A pista da timeline: o chão, as linhas, as marcas, as bordas e os anos |
| `--paper-select`, `--paper-link`, `--paper-find`, `--paper-found` | Sobre a folha de um PDF: a seleção, o link, o que a busca achou e o achado da vez |

Como usar:

- **Nenhuma cor é escrita no CSS de uma tela.** Nem código (`#fff`), nem `rgb()`. A bateria `regras` confere.
- **Para clarear, escurecer ou apagar uma cor,** misture com `white`, `black` ou `transparent`: `color-mix(in srgb, var(--mark) 85%, white)`.
- **O que é claro nos dois temas,** como a folha de um PDF e os post-its, declara `color-scheme: light` e usa as mesmas variáveis. Elas passam a dar o valor do tema claro.
- **Máscaras são a exceção.** Em `mask-image` e `-webkit-box-reflect`, a cor só diz quanto aparece.

## Tipografia

A escala é a do [Material Design 3](https://m3.material.io/styles/typography/type-scale-tokens), com a fonte do Windows (`--ui`, Segoe UI). Cada papel tem duas variáveis: o tamanho, em `--type-<papel>`, e a altura da linha, em `--type-<papel>-line`.

| Papel | Tamanho / linha | Onde se usa |
|---|---|---|
| `display-l` | 57 / 64 | Sem uso |
| `display-m` | 45 / 52 | Sem uso |
| `display-s` | 36 / 44 | Título da página. Nome do cartão visto de longe no canvas |
| `headline-l` | 32 / 40 | Ano em destaque na timeline. Título 1 das notas |
| `headline-m` | 28 / 36 | `<h1>` sem regra própria |
| `headline-s` | 24 / 32 | Título 2 das notas. Nome da página num cartão |
| `title-l` | 22 / 28 | Título 3 das notas. Títulos das páginas de configuração. Título 1 dentro de um cartão. `<h2>` |
| `title-m` | 16 / 24 | Título dos diálogos. Data nos cartões da timeline. Título 2 dentro de um cartão. `<h3>` |
| `title-s` | 14 / 20 | Títulos de seção, em peso 600. Nome do cofre |
| `body-l` | 16 / 24 | Texto das notas. Campo de busca dos seletores |
| `body-m` | 14 / 20 | O texto padrão da interface |
| `body-s` | 12 / 16 | Dicas, legendas, rodapé, barra do alto, contadores |
| `label-l` | 14 / 20 | Bandeiras das marcações |
| `label-m` | 12 / 16 | Títulos de grupo no menu `/` |
| `label-s` | 11 / 16 | Tipo do arquivo na árvore, porcentagem do zoom, legendas das marcas da timeline |

Como usar:

```css
.exemplo { font-size: var(--type-body-s); line-height: var(--type-body-s-line); }
.outro { font: 600 var(--type-title-s)/var(--type-title-s-line) var(--ui); }
```

Diferenças em relação ao Material:

- **Fonte:** Segoe UI no lugar da Roboto, e `--mono` (Cascadia Code) para código.
- **Peso:** o Material usa 500 em títulos pequenos e rótulos. A Segoe UI não tem esse peso, então o app usa 600.
- **Espaço entre letras:** zero. Os valores do Material foram pensados para a Roboto.
- **Dentro de uma nota**, os títulos são em `em` (2, 1,5 e 1,375), para acompanhar o tamanho do texto. Com o texto em 16px, dão 32, 24 e 22. O mesmo vale para os cartões de texto livre do canvas, em que a pessoa escolhe o tamanho.

A altura da linha é em pixels. Por isso, quem muda o tamanho do texto muda a altura da linha junto, sempre com o par do mesmo papel.

## Espaços

O nome é a medida: `--space-8` são 8px. Valem para `gap`, `padding` e `margin`.

`--space-2` `--space-4` `--space-6` `--space-8` `--space-10` `--space-12` `--space-14` `--space-16` `--space-20` `--space-24` `--space-32` `--space-48`

Os mais comuns são 8 (entre elementos), 4 e 6 (dentro de botões e linhas) e 12 e 16 (dentro de painéis e cartões).

Medidas fora da escala, como 3, 5 e 7px, existem em ajustes finos de alinhamento e ficam escritas no CSS. Valores negativos e contas com `calc()` também.

## Cantos e sombras

| Variável | Valor | Para quê |
|---|---|---|
| `--radius-xs` | 4px | Etiquetas e campos pequenos |
| `--radius-s` | 6px | Campos |
| `--radius-m` | 8px | Botões |
| `--radius-l` | 12px | O que flutua e os cartões |
| `--radius-xl` | 14px | Painéis e janelas |
| `--shadow-bar` | | Barras de botões sobre o conteúdo |
| `--shadow-pop` | | Menus e diálogos |
| `--shadow-card` | | Cartões. Só no tema claro |

## Animações

| Variável | Valor | Para quê |
|---|---|---|
| `--time-press` | 0,12 s | Resposta ao toque: mouse em cima, pressionar, ligar e desligar |
| `--time-pop` | 0,15 s | Menus, diálogos e avisos que aparecem |
| `--time-move` | 0,18 s | O que entra na tela ou desliza para o lugar |
| `--time-slow` | 0,4 s | Barras de progresso |
| `--time-loop` | 1,4 s | O que se repete enquanto algo carrega |
| `--ease` | | A curva de quase tudo |
| `--ease-pop` | | Passa um pouco do ponto. Para o que salta na tela |

As animações feitas em código, com `element.animate`, usam os mesmos tempos, escritos em milissegundos. [`Presence`](../src/ui/Presence.tsx) segura na tela o que está saindo até a animação acabar.

## Camadas

Do que fica por cima da tela, de baixo para cima:

| Variável | Valor | O quê |
|---|---|---|
| `--layer-splitter` | 6 | A borda que muda a largura de um painel |
| `--layer-notice` | 14 | O cartão de atualização |
| `--layer-toast` | 15 | Avisos que somem sozinhos |
| `--layer-menu` | 20 | Menus |
| `--layer-drag` | 30 | O bloco que está sendo arrastado |
| `--layer-label` | 100 | A etiqueta que acompanha o mouse |

Dentro de um componente, para pôr uma parte dele sobre a outra, use números de 0 a 5. Os diálogos usam `<dialog>`, que o navegador já põe por cima de tudo.

## Paletas

Todas em [`src/vault/colors.ts`](../src/vault/colors.ts):

| Paleta | O quê |
|---|---|
| `PAPERS` | Capas das páginas e cofres de uma cor só. Cada cor tem o valor do tema claro e o do escuro |
| `STICKIES` | Post-its e grupos do canvas, e marcações da timeline. Iguais nos dois temas |
| `MARKS` | Grifos e comentários: cinco das cores dos post-its |
| `CANVAS_COLORS` | As seis cores do formato JSON Canvas, nas setas e nas bordas |
| `TAGS` | Etiquetas. A cor é escolhida pelo texto, e o mesmo texto tem sempre a mesma cor |
| `GRADIENTS` | Os degradês sorteados para o quadrado de um cofre |

Em cada cor, `value` é o que o arquivo guarda e `css` é o que aparece na tela. Para mudar uma cor, mude o `css`: o `value` precisa continuar o mesmo, para os arquivos que já existem.

A cor de um grifo chega ao CSS pela variável `--mark`, que [`src/main.tsx`](../src/main.tsx) define a partir de `MARKS`.

## Componentes

Todos em [`src/ui`](../src/ui). O estilo deles fica em `ui.css` e, o dos cartões, em `card.css`.

**Botões e barras**

| Componente | Quando usar |
|---|---|
| `<button>` | Um botão comum. Com a classe `primary`, é a ação principal. Com `danger`, uma ação que apaga |
| `IconButton` | Um botão só com o desenho. Exige `label`, que vira a dica e o nome para leitores de tela |
| `MenuButton` | Um botão que abre um menu ao lado dele |
| `Bar` | Uma barra de botões que flutua sobre o conteúdo |
| `HistoryButtons` | Desfazer e refazer |
| `ZoomButtons` | Os botões de zoom, iguais no canvas, nas imagens, nos PDFs e nas páginas |

**Menus, diálogos e seletores**

| Componente | Quando usar |
|---|---|
| `Menu` | O menu do app: itens, separadores e listas de cores |
| `openMenu` | Abre o mesmo menu a partir de fora do React, como no editor de texto |
| `Dialog` | Uma janela sobre o app, com título e botões |
| `PageDialog` | Uma página sobre a janela inteira. `Esc` fecha |
| `FilePicker` | Escolher um arquivo do cofre |
| `QuickOpen`, `CommandPalette` | A abertura rápida e a paleta de comandos |

**Campos**

| Componente | Quando usar |
|---|---|
| `NameInput` | Renomear no lugar. `Enter` e sair do campo gravam, e `Esc` desiste |
| `PropertyInput`, `NewProperty` | O campo de uma propriedade, conforme o tipo dela, e a criação de uma nova |
| `Setting`, `CheckSetting`, `ChoiceSetting` | Uma linha da página de configurações |
| `ColorSample` | A cor em uso, dentro do botão que abre a lista de cores |

**Mensagens**

| Componente | Quando usar |
|---|---|
| `Hint` | Uma dica, ou o que aparece no lugar de uma lista vazia |
| `Problem` | Um erro perto do que o causou |
| `Empty` | O meio de uma aba sem nada para mostrar |
| `Notice` | Um aviso no alto da página, com o que dá para fazer |
| `Toast` | Um aviso que some sozinho |
| `ProgressBar` | Uma barra que enche aos poucos |

**Conteúdo**

| Componente | Quando usar |
|---|---|
| `Note` | Uma página dentro de um cartão: Imagem do Card, nome, propriedades e texto |
| `Tag` | Uma etiqueta: um valor de uma lista ou uma tag |
| `renderMarkdown` | HTML limpo de um texto, para mostrar fora do editor |
| `VirtualList` | Uma lista que monta só as linhas visíveis. Use em qualquer lista que possa passar de algumas centenas de itens |

**Estrutura e movimento**

| Componente | Quando usar |
|---|---|
| `Splitter` | A borda que muda a largura de um painel |
| `Reveal` | Um painel que desliza ao abrir e fechar |
| `Presence`, `useLeaving` | Manter na tela o que está saindo, até a animação acabar |
| `DragLabel` | A etiqueta que acompanha o mouse durante um arrasto |

**Outros**

- **Ícones:** em `icons.tsx`, todos com o nome terminado em `Icon`. Desenhe um novo no mesmo traço: 16 por 16, linha de 1,4, sem preenchimento.
- **Preferências deste computador:** `useSetting`, `readSetting` e `saveSetting`, em `settings.ts`. As que valem para o cofre ficam em `.mynotes/settings.json` e têm [outro caminho](../AGENTS.md#receitas).
- **Fora do React:** dentro do texto, o CodeMirror trabalha sem o React. `dom.ts` cria os botões com a mesma aparência.

## Estilos por área

| Arquivo | Área |
|---|---|
| `src/theme.css` | As variáveis e o estilo básico de botões, foco e títulos |
| `src/ui/ui.css`, `src/ui/card.css` | Os componentes compartilhados e os cartões de página |
| `src/app/app.css` | A casca: painéis, abas, árvore, busca, configurações |
| `src/editor/editor.css`, `page-head.css`, `table.css` | O texto, o cabeçalho da página e as tabelas |
| `src/canvas/canvas.css` | O canvas |
| `src/timeline/timeline.css` | A timeline |
| `src/base/base.css` | As bases |
| `src/pdf/pdf.css`, `src/image/image.css` | PDFs e imagens |

Todos são importados em [`src/main.tsx`](../src/main.tsx). Não há CSS por componente nem CSS dentro do JavaScript.
