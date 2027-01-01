# Interface

Como a aparência do My Notes é montada: os valores de design, os componentes compartilhados e as regras para mudar uma tela. Vale para pessoas e para assistentes de IA.

- [Regras](#regras)
- [Cores](#cores)
- [Tipografia](#tipografia)
- [Espaços](#espaços)
- [Tamanhos](#tamanhos)
- [Cantos, linhas e sombras](#cantos-linhas-e-sombras)
- [Estados](#estados)
- [Opacidades, pesos e alturas de linha](#opacidades-pesos-e-alturas-de-linha)
- [Animações](#animações)
- [Camadas](#camadas)
- [No código](#no-código)
- [Paletas](#paletas)
- [Componentes](#componentes)
- [Estilos por área](#estilos-por-área)

## Regras

1. **Nada é escrito à mão.** Cor, tamanho de texto, medida em pixels, canto, borda, opacidade, peso, tempo de animação e camada vêm de uma variável de [`src/theme.css`](../src/theme.css), no CSS e no código. A bateria `regras` confere isso sem abrir o app.
2. **Precisa de um valor que não existe?** Use o mais próximo. Se não servir, crie a variável no `theme.css`. O que não tem escala própria segue a tabuada do 4.
3. **Antes de criar um botão, menu, diálogo ou campo, procure em [`src/ui`](../src/ui).** O que aparece em mais de uma área fica lá.
4. **Cada cor tem o valor do tema claro e o do escuro**, com `light-dark()`. Confira a mudança nos dois temas.
5. **As paletas ficam em [`src/vault/colors.ts`](../src/vault/colors.ts)**, e não nos componentes.
6. **O estilo de cada área fica num arquivo só**, ao lado do código, com as classes prefixadas pelo nome da área.

## Cores

A interface usa só pretos, cinzas e brancos. A cor vem do conteúdo: capas, post-its, grifos e etiquetas.

As cores têm duas camadas:

- **Primitivas:** a paleta, no começo do `theme.css`. Os cinzas vão de `--gray-4` a `--gray-100`, pelo tom (0 é preto, 100 é branco). `--black-N` e `--white-N` são véus, pela opacidade. É o único lugar com cor escrita, e só o tema usa.
- **Papéis:** dizem para que a cor serve e apontam para a paleta, uma para o tema claro e outra para o escuro. É o que as telas usam.

Para mudar um cinza em todo lugar, mude a primitiva. Para mudar a cor de uma coisa só, aponte o papel dela para outra primitiva.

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
| `--field-line` | A borda de um campo ou seletor. Tem contraste de 3 para 1 com o fundo |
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

## Tipografia

Os papéis abaixo apontam para os primitivos `--font-N` (tamanho da letra) e `--line-N` (altura da linha), que ficam só no tema. Os pesos `--weight-strong` e `--weight-heavy` apontam para `--weight-600` e `--weight-700`.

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
- **Dentro de uma nota**, os títulos são em `em` (2, 1,5 e 1,375, em `--type-h1` a `--type-h3`), para acompanhar o tamanho do texto. Com o texto em 16px, dão 32, 24 e 22. O mesmo vale para os cartões de texto livre do canvas, em que a pessoa escolhe o tamanho.

A altura da linha é em pixels. Por isso, quem muda o tamanho do texto muda a altura da linha junto, sempre com o par do mesmo papel.

## Espaços

Os espaços têm duas camadas:

- **Primitivos:** `--space-N`, na tabuada do 4, mais o 2 para ajustes finos. O nome é a medida em pixels. Só o `theme.css` usa.
- **Papéis:** dizem que tipo de espaço é. São três famílias, cada uma com os mesmos nove degraus.

| Família | Para quê | Onde |
|---|---|---|
| `--inset-*` | Por dentro de uma coisa | `padding` |
| `--gap-*` | Entre duas coisas | `gap` e `margin` |
| `--offset-*` | Tirar uma coisa do lugar | `top`, `left`, `inset`, `translate` e contas de medida |

| Degrau | `xxs` | `xs` | `s` | `m` | `l` | `xl` | `2xl` | `3xl` | `4xl` |
|---|---|---|---|---|---|---|---|---|---|
| Pixels | 2 | 4 | 8 | 12 | 16 | 20 | 24 | 32 | 48 |

Os mais comuns são `--gap-s` (entre elementos), `--inset-xs` (dentro de botões e linhas) e `--inset-m` e `--inset-l` (dentro de painéis e cartões).

Para um valor negativo, use `calc(-1 * var(--gap-xs))`.

## Tamanhos

Os tamanhos têm duas camadas, como no Material Design:

- **Primitivos:** `--size-N`, sempre na tabuada do 4. O nome é a medida em pixels. Só o `theme.css` usa.
- **Papéis:** dizem para que o tamanho serve e apontam para um primitivo. É o que as telas usam.

| Papel | Valor | Para quê |
|---|---|---|
| `--mark-thick` | 4 | Uma barra de destaque: a citação, a linha de soltar, o contorno do cartão escolhido |
| `--grip` | 8 | O que se arrasta ou enche: a borda de um painel, a barra de progresso |
| `--knob` | 12 | Uma alça de canto |
| `--icon`, `--icon-large` | 16 e 20 | Ícones, caixas de marcar e amostras de cor |
| `--indent` | 20 | O recuo de cada nível da árvore |
| `--control-tiny` | 24 | Um botão pequeno |
| `--row-height` | 28 | Linhas da árvore, abas e botões só com desenho |
| `--control-small` | 32 | Um botão ou uma opção |
| `--control-height` | 36 | Campos, seletores e linhas das bases e das propriedades |
| `--bar-height` | 40 | Barras |
| `--control-large`, `--control-xlarge` | 48 e 56 | Linhas altas, como a de uma configuração |
| `--square-small`, `--square`, `--square-large` | 32, 56 e 72 | O quadrado de um cofre |
| `--field-small` a `--field-large` | 80 a 240 | Larguras de campos e rótulos (`--label-width`, `--name-width`, `--field-medium`, `--field-wide`) |
| `--column-min`, `--column`, `--column-wide` | 60, 180 e 280 | Colunas de uma base |
| `--side-width`, `--panel-min`, `--panel-max` | 240, 288 e 560 | Laterais e painéis |
| `--main-min` | 400 | O menor espaço do que está aberto, entre os painéis |
| `--popup-narrow`, `--popup-width` | 280 e 320 | A largura do que flutua |
| `--popup-height`, `--popup-height-tall` | 320 e 400 | A altura do que flutua |
| `--dialog-narrow`, `--dialog`, `--dialog-wide`, `--dialog-page` | 480 a 680 | A largura de uma janela |
| `--cover-height`, `--media-height` | 220 e 480 | A capa de uma nota e uma imagem |
| `--card-height`, `--card-height-tall` | 400 e 560 | Um cartão da timeline |

Mudar a altura de todos os campos é mudar `--control-height`.

Precisa de um tamanho que não existe? Procure um papel que sirva. Se não houver, crie o papel no `theme.css`, apontando para um `--size-N`. A largura do texto de uma nota tem nomes próprios: `--note-narrow`, `--note-normal` e `--note-wide`.

Quando uma medida depende de outras, escreva a conta: `calc((var(--control-height) - var(--icon)) / 2)` centraliza um ícone num campo.

## Cantos, linhas e sombras

As telas usam os papéis. Os números (`--radius-4` a `--radius-16`) ficam por baixo, só no tema.

| Variável | Valor | Para quê |
|---|---|---|
| `--radius-small` | 4px | Etiquetas, grifos e detalhes pequenos |
| `--radius-control` | 8px | Campos e botões |
| `--radius-card` | 12px | O que flutua e os cartões |
| `--radius-panel` | 16px | Painéis e janelas |
| `--radius-round` | 50% | Círculos |
| `--radius-pill` | | Pílulas, como a chave de ligar e desligar |
| `--border` | 1px | Bordas e linhas |
| `--border-thick` | 2px | Bordas fortes: foco, seleção, o que está sendo editado |
| `--icon-line` | 1,4px | O traço dos ícones |
| `--shadow-card` | nível 1 | Cartões. Só no tema claro |
| `--shadow-bar` | nível 2 | Barras de botões sobre o conteúdo |
| `--shadow-pop` | nível 3 | Menus e janelas |

Os níveis de elevação (`--elevation-1` a `--elevation-3`) são os primitivos, e ficam só no tema.

## Estados

Os estados são véus sobre o fundo, nos níveis do Material Design 3:

| Variável | Véu | Para quê |
|---|---|---|
| `--faint` | 4% | Uma área marcada de leve |
| `--hover` | 8% | O mouse em cima |
| `--strong` | 12% | O que está escolhido: a aba, a linha, a opção |
| `--select` | 16% | Texto selecionado e o que está sendo arrastado |

O foco do teclado é um anel de `--accent`. Num botão com fundo `--accent`, o anel é `--on-accent`, por dentro, e numa caixa de marcar ele fica em volta.

O escolhido usa 12%, e não os 10% do Material, para não se confundir com o mouse em cima.

## Opacidades, pesos e alturas de linha

| Variável | Valor | Para quê |
|---|---|---|
| `--opacity-wash` | 0,12 | Uma área mal marcada |
| `--opacity-off` | 0,38 | O que está desligado, como no Material |
| `--opacity-soft` | 0,6 | O que é secundário, menos texto: para ele, use `--muted` inteiro |
| `--weight-strong` | 600 | Títulos e destaques |
| `--weight-heavy` | 700 | O título da página |
| `--leading-flat` | 1 | Uma linha só, como um rótulo dentro de um botão |
| `--leading-tight` | 1,4 | Títulos e textos curtos dentro de uma nota |
| `--leading-page`, `--leading-note` | 1,5 e 1,6 | O texto de uma página e o de uma nota |

As misturas de cor (`--mix-*`) e as escalas de movimento (`--scale-*`) também são variáveis, com o uso de cada uma escrito no `theme.css`.

## Animações

Os tempos e as curvas são os do Material Design 3. Os tempos apontam para os primitivos `--duration-100` a `--duration-400`, que ficam só no tema.

| Variável | Valor | Para quê |
|---|---|---|
| `--time-press` | 0,1 s | Resposta ao toque: mouse em cima, pressionar, ligar e desligar |
| `--time-pop` | 0,15 s | Menus e avisos que aparecem |
| `--time-move` | 0,2 s | O que entra na tela, abre ou desliza para o lugar |
| `--time-fade` | 0,3 s | Uma cor que muda, uma aba que troca de lugar |
| `--time-slow` | 0,4 s | Barras de progresso |
| `--time-loop` | 1,4 s | O que se repete enquanto algo carrega |
| `--ease` | | A curva de quase tudo |
| `--ease-enter` | | Para o que entra: começa rápido e pousa devagar |
| `--ease-exit` | | Para o que sai: começa devagar e some rápido |
| `--ease-loop` | | Para o que vai e volta |
| `--ease-pop` | | Passa um pouco do ponto. Para o que salta na tela |

Não use as curvas pelo nome do CSS (`ease-in`, `ease-out`): use as variáveis.

[`Presence`](../src/ui/Presence.tsx) segura na tela o que está saindo até a animação acabar.

## Camadas

Dentro de um componente, a ordem vai de -1 a 5 e é escrita direto no `z-index`: ela só vale ali.

Do que fica por cima da tela, de baixo para cima:

| Variável | Valor | O quê |
|---|---|---|
| `--layer-splitter` | 6 | A borda que muda a largura de um painel |
| `--layer-notice` | 14 | O cartão de atualização |
| `--layer-toast` | 15 | Avisos que somem sozinhos |
| `--layer-menu` | 20 | Menus |
| `--layer-drag` | 30 | O bloco que está sendo arrastado |
| `--layer-label` | 100 | A etiqueta que acompanha o mouse |
| `--layer-top` | 1000 | As barras do canvas, sobre os cartões |

Os diálogos usam `<dialog>`, que o navegador já põe por cima de tudo.

## No código

O TypeScript não repete medidas, tempos nem cores. [`src/ui/tokens.ts`](../src/ui/tokens.ts) lê os valores do tema:

```ts
import { ease, size, time } from '../ui/tokens'

rowHeight={size('row-height')}                         // --row-height
element.animate(frames, { duration: time('move'), easing: ease() })
```

- `size('row-height')` devolve um papel de tamanho. Não existe leitura pelo número.
- `space('gap-s')` devolve um papel de espaço.
- `border()`, `time('move')`, `ease()` e `layer('top')` devolvem o valor da variável de mesmo nome.
- Chame dentro de um componente ou de uma função, nunca no topo do arquivo: o tema precisa estar carregado.
- Cores no código ficam só em [`src/vault/colors.ts`](../src/vault/colors.ts).
- Ficam de fora os números que não são de design: o tamanho que um cartão do canvas guarda no arquivo, as contas da perspectiva da timeline e o desenho de cada ícone.

## Paletas

Todas em [`src/vault/colors.ts`](../src/vault/colors.ts):

| Paleta | O quê |
|---|---|
| `PAPERS` | Capas das páginas e cofres de uma cor só. Cada cor tem o valor do tema claro e o do escuro |
| `STICKIES` | Post-its e grupos do canvas, e marcações da timeline. Iguais nos dois temas |
| `MARKS` | Grifos e comentários: cinco das cores dos post-its |
| `CANVAS_COLORS` | As seis cores do formato JSON Canvas, nas setas e nas bordas |
| `TAGS` | Etiquetas. A cor é escolhida pelo texto, e o mesmo texto tem sempre a mesma cor. `TAG_COLORS` dá um nome a cada uma, para a cor escolhida de uma opção |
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
| `Menu` | O menu do app: itens, separadores e listas de cores. Ao fechar, o foco volta para quem o abriu |
| `openMenu` | Abre o mesmo menu a partir de fora do React, como no editor de texto |
| `Dialog` | Uma janela sobre o app, com título e botões. Com `under`, abre embaixo do botão, sem escurecer o resto |
| `PageDialog` | Uma página sobre a janela inteira. `Esc` fecha |
| `FilePicker` | Escolher um arquivo do cofre |
| `QuickOpen`, `CommandPalette` | A abertura rápida e a paleta de comandos |

**Campos**

| Componente | Quando usar |
|---|---|
| `NameInput` | Renomear no lugar. `Enter` e sair do campo gravam, e `Esc` desiste |
| `OptionInput` | O campo de uma propriedade do tipo lista, com as opções embaixo. Quem o usa é o `PropertyInput` |
| `OptionsDialog` | A janela com a lista inteira de opções de uma propriedade. Abre com `editList` |
| `OptionColors` | As cores de uma opção, no campo e na janela |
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
| `iconOf` | O ícone de um arquivo pelo tipo dele, em `file-icon.ts`. O mesmo na árvore e nas listas de escolha |
| `VirtualList` | Uma lista que monta só as linhas visíveis. Use em qualquer lista que possa passar de algumas centenas de itens |

**Estrutura e movimento**

| Componente | Quando usar |
|---|---|
| `Splitter` | A borda que muda a largura de um painel |
| `Reveal` | Um painel que desliza ao abrir e fechar |
| `Presence`, `useLeaving` | Manter na tela o que está saindo, até a animação acabar |
| `DragLabel` | A etiqueta que acompanha o mouse durante um arrasto |

**Outros**

- **Ícones:** em `icons.tsx`, todos com o nome terminado em `Icon`. Desenhe um novo numa área de 16 por 16, sem preenchimento. O tamanho na tela e o traço vêm do tema, pela classe `glyph`.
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
