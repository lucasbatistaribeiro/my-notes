# Recursos

O que o My Notes faz hoje e como usar cada parte.

- [Arquivos](#arquivos)
- [Interface](#interface)
- [Editor](#editor)
- [Canvas](#canvas)
- [Timeline](#timeline)
- [Bases](#bases)
- [Configurações](#configurações)
- [Atualização](#atualização)
- [Atalhos](#atalhos)

## Arquivos

- **Criar:** botões acima da árvore, menu do botão direito ou `Ctrl+N`. A nota nova já pede o título. Clicar num link sem nota cria a nota.
- **Renomear:** com duplo clique na lista de arquivos, clicando no título, com `F2` ou pelo menu. Vale para páginas, canvas, timelines, bases, imagens, PDFs e pastas.
- **Mover:** arrastando ou em "Mover para…". Ao arrastar, a pasta de destino fica contornada, e uma linha mostra onde o item vai ficar. Parar em cima de uma pasta fechada a abre. No fim de uma pasta, levar o mouse para a esquerda põe o item fora dela.
- **Ordem:** é livre. Arraste arquivos e pastas para qualquer posição. O que é novo fica no topo da pasta em que está. O botão à direita de uma pasta organiza o que está direto nela por nome, data de modificação ou data de criação, e dá para desfazer. Editar uma nota não muda a data de criação, a não ser num cofre dentro do OneDrive ou de um serviço parecido. Depois, a ordem continua livre. Ela fica no cofre, em `.mynotes/ordem.json`.
- **Excluir:** com `Delete` ou pelo menu. O aviso traz "Desfazer", e a lixeira fica no pé do painel esquerdo.
- **Imagens:** PNG, JPG, GIF, WebP e SVG abrem numa aba, só para ver. A imagem aparece inteira. Dois cliques ou `1` mostram o tamanho real, e `0` volta. `Ctrl` + rolar muda o zoom, e arrastar move.
- **PDF:** abre numa aba, só para ler. Dá para rolar, escrever o número da página, selecionar e copiar o texto e buscar com `Ctrl+F`, que não liga para acentos. `Ctrl` + rolar muda o zoom, `1` mostra o tamanho real e `0` ajusta à janela. Enquanto a aba existir, o app volta à página em que você parou. Sites abrem no navegador, e os scripts do PDF não são executados. Um PDF com senha ou com defeito mostra um aviso. As páginas têm sempre as cores do documento, também no tema escuro. Não dá para anotar, nem procurar o texto de um PDF pela busca do cofre.
- **Árvore:** cada tipo de arquivo tem um ícone, e uma linha liga a pasta aberta ao que está dentro dela. Pastas vazias também aparecem. Ao abrir um arquivo, a lista vai até ele. Abrir, fechar ou renomear outra coisa depois não tira a lista do lugar.
- **Pastas grandes:** uma pasta com mais de 100 itens mostra os 50 primeiros e, embaixo, "Ver todos os 490 restantes". Um clique mostra o resto, e "Mostrar menos", no fim, volta. O arquivo aberto aparece mesmo se estiver entre os escondidos.

### Como os links são atualizados

- Um link só é reescrito se deixar de levar ao mesmo arquivo. Mover uma nota de pasta não mexe em `[[Nota]]`.
- Se o nome passar a existir em dois lugares, o link recebe o caminho completo.
- Apelidos, títulos (`#`), propriedades e textos de cartões são mantidos. Trechos de código não mudam.
- Nos canvas, só o caminho do cartão muda. A formatação do arquivo continua igual.
- Links no formato `[texto](nota.md)` e `![texto](imagem.png)` também são atualizados e contam nos links inversos. Só o endereço muda: o texto, o título entre aspas e o resto do arquivo ficam iguais.
- O endereço pode ser relativo à nota, a partir da raiz do cofre ou só o nome, nessa ordem. O link continua do jeito que foi escrito, com `%20` ou entre `<` e `>`. Abrir o link segue a mesma regra.
- Mover uma nota corrige os links relativos dela. Numa nota na raiz, os dois jeitos são iguais, então o link conta como relativo.
- Dá para continuar escrevendo numa nota enquanto os links dela são atualizados: as duas mudanças se juntam. O app só pergunta se você estiver mexendo no próprio link.
- Endereços da internet, links que já não levavam a um arquivo e links no formato `[texto][referência]` não mudam.

## Interface

- **Abas:** um clique abre na aba atual. `Ctrl`+clique ou o botão do meio abrem em outra. Se o arquivo já estiver em uma aba, o app vai para ela, sem repetir. Quando não cabem todas, a ponta some aos poucos, e a roda do mouse anda por elas. Dá para arrastar para mudar a ordem e reabrir a última fechada com `Ctrl+Shift+T`.
- **Histórico:** cada aba tem o seu, com `Alt+←`, `Alt+→` ou os botões laterais do mouse.
- **Ao voltar para uma aba,** o cursor, a rolagem e o desfazer continuam como estavam. No canvas, a posição do quadro também.
- **Texto não salvo:** a aba não fecha se a nota ainda tiver um conflito ou um erro ao gravar. Depois de um erro ao gravar, como um arquivo que outro programa está usando, o app tenta de novo sozinho: 1, 3 e 10 segundos depois, e daí a cada 30. Fechar o app espera a gravação. Se ela não puder ser feita, o app pergunta antes: voltar para a nota ou fechar sem salvar.
- **Mudanças de fora:** a nota aberta é lida de novo quando outro programa a muda, sem tirar o cursor de onde ele está. Se você estiver escrevendo numa propriedade, num comentário ou numa célula de tabela, ela espera você sair do campo.
- **Tema:** o botão ao lado do painel direito alterna entre claro e escuro. Para seguir o Windows, use as configurações.
- **Painel direito:** links inversos, sumário, anotações e tags. As listas acompanham o que é escrito, no app ou por fora. Clicar numa tag busca as notas dela.
- **Janela estreita:** os painéis nunca espremem a página. Sem lugar para os dois, um dá lugar ao outro, e sem lugar para nenhum, só a página aparece. Os botões dos painéis continuam abrindo cada um, e eles voltam quando a janela cresce.
- **Busca rápida** (`Ctrl+O`): procura pelo nome, sem acentos nem maiúsculas. Sem texto, mostra as últimas notas abertas e começa na anterior: `Ctrl+O` e `Enter` vão de uma à outra. Se nada tiver o nome digitado, oferece criar a nota.
- **Paleta de comandos** (`Ctrl+P`): todas as ações do app, com os atalhos.
- **Busca no cofre** (`Ctrl+Shift+F`, ou `/` fora de um texto): a barra fica sempre no alto do painel esquerdo. Ao escrever, os resultados tomam o lugar dos arquivos, e o X ou `Esc` volta para eles. Aceita palavras e `#tag`. `#projeto` também acha `#projeto/casa`. Mostra os 50 melhores resultados. `Enter` abre o primeiro, e as setas andam pela lista.
- **Filtro por pasta:** o botão abaixo do texto escolhe a pasta, e o `x` ao lado volta ao cofre todo. "Buscar nesta pasta", no botão direito da lista de arquivos, faz o mesmo. As subpastas entram, e dá para somar palavras e `#tag`. Só com a pasta, aparecem as notas dela, das mais novas para as mais antigas, e depois os anexos.
- **`path:` na busca:** o botão e o texto são o mesmo filtro. Escolher uma pasta escreve `path:"/Projetos/"`, e escrever um `path:` muda o botão. Com `/` no começo, o caminho conta a partir da raiz do cofre e o nome é exato. Sem ela, como em `path:Projetos` ou `path:"Pasta com espaço"`, vale qualquer parte do caminho, sem acentos nem maiúsculas, então também acha `Projetos 2026` e arquivos com esse nome. Com mais de um `path:`, valem todos juntos.
- **Cofres recentes:** o app abre no último cofre, com as abas de antes. "Trocar de cofre", na paleta e nas configurações, mostra a lista. Tirar um cofre da lista não apaga nada.
- **Teclado e leitor de tela:** a lista de arquivos é uma parada só do `Tab`, e as setas andam nela. Ao fechar um menu com `Esc`, o foco volta para onde estava. O leitor de tela diz o nível e o arquivo aberto na lista, os títulos, o texto de cada tarefa, a linha da tabela e, no canvas, o que cada seta liga.
- **Animações:** janelas, menus, avisos, painéis, a abertura de cada arquivo e a mudança de ordem das visualizações têm uma transição curta. Com os efeitos de animação desligados no Windows, tudo aparece na hora.
- **Pasta dos cofres:** todos os cofres ficam numa pasta só. O app pergunta qual é ela na primeira vez, e dá para mudar em Configurações, Cofres. Cada pasta dentro dela é um cofre e aparece sozinha na barra, também as que você criar depois pelo Explorador de Arquivos, quando voltar ao app. Notas soltas na própria pasta, fora de um cofre, não aparecem. A escolha vale só neste computador.
- **Reinstalar o app:** a pasta dos cofres tem um arquivo `my-notes.json`, que o app cria sozinho. Depois de reinstalar, ou se a pasta mudar de lugar, o app procura esse arquivo nas suas pastas e nos discos e oferece a que encontrar, com um clique. A ordem dos cofres na barra volta junto. Uma pasta muito funda pode não ser achada: aí é só escolhê-la.
- **Cofres de fora:** um cofre em outro lugar só abre depois de ser trazido para a pasta dos cofres. O app pergunta ao abrir, ao trocar de pasta e ao escolher uma pasta do computador. **Copiar** deixa a pasta antiga onde está, e o app passa a usar a cópia. **Mover** tira a pasta do lugar antigo. Entre discos diferentes, ou ao entrar ou sair do OneDrive, mover copia, confere cada arquivo e só então manda a pasta antiga para a Lixeira. Se já houver um cofre com o mesmo nome, o novo ganha um número. Quem deixar para depois continua vendo o cofre na barra, apagado, e um clique nele pergunta de novo.
- **Barra dos cofres:** na ponta esquerda, cada quadrado é um cofre, e um clique troca para ele. O nome do cofre aberto fica no alto do painel, em cima da busca. O `+` cria um cofre. O botão direito renomeia o cofre, muda a ordem, que fica guardada neste computador, tira o cofre da lista ou o exclui.
- **Renomear e excluir um cofre:** valem para a pasta. Excluir pede confirmação e manda a pasta inteira para a Lixeira do Windows. O app recusa pastas importantes, como Documentos, e as que têm outro cofre dentro.
- **Aparência do cofre:** clique no quadrado do cofre aberto, ou use o botão direito em qualquer um. Dá para gerar degradês, escolher uma cor da paleta ou uma imagem, que é cortada num quadrado. Fica guardada no cofre e aparece igual em outro computador. Sem escolha, o degradê vem do nome do cofre. Na mesma janela, um clique no nome renomeia o cofre.
- **Links inversos** distinguem notas com o mesmo nome em pastas diferentes.

**Criar um cofre:** clique no `+` e escreva o nome. Ele nasce na pasta dos cofres. Para usar uma pasta que você já tem, escolha "Trazer um cofre que já existe".

## Editor

- **Título:** o nome da página aparece grande no topo. Escrever nele renomeia o arquivo e atualiza os links.
- **Propriedades:** aparecem abaixo do título. Passe o mouse ali para adicionar, esconder ou editar como texto. Também dá para adicionar com `Ctrl+;`, pelo menu `/` ou pelo menu da nota. O ícone de cada uma muda o tipo, e cada valor de lista tem uma cor. No arquivo, elas ficam entre duas linhas `---` no começo. Um título ou um texto ali, sem nenhum `nome: valor`, continua sendo parte da página.
- **Tipos:** texto, lista, número, caixa de seleção e data. As tags são uma lista chamada `tags`, com sugestões das que já existem.
- **Opções de uma lista:** um clique no valor abre as opções da propriedade, na página e na tabela. Escreva para procurar, e use as setas e `Enter` ou um clique para escolher. Um nome novo vira uma opção. Os três pontos ao lado de cada uma mudam o nome, a cor e a ordem, ou a excluem. Mudar o nome muda também as páginas que a usam. Excluir só a tira da lista, e as páginas continuam com ela. "Só uma opção por página" faz a escolha nova trocar a de antes. As opções são do cofre: valem em todas as páginas e bases que têm uma propriedade com esse nome. Enquanto nenhuma é criada, aparecem os valores que as páginas já usam. `tags` e `aliases` continuam livres.
- **Editar a lista inteira:** "Editar opções…", no menu da coluna da tabela ou embaixo das opções, abre uma janela com todas elas. Ali dá para criar, renomear, trocar a cor, excluir e mudar a ordem, arrastando pela alça ou com as setas `↑` e `↓` nela.
- **Menu `/`:** cada bloco tem um ícone e o atalho à direita. Tem texto, títulos, listas, tarefas, citação, tabela, código, linha divisória, link, imagem ou arquivo, propriedade e data de hoje.
- **Links:** `[[` sugere notas e canvas, e `![[` também sugere imagens. `[[Nota#` sugere os títulos dela. Clicar nesse link leva ao título.
- **Tags:** `#` e uma letra sugerem as tags do cofre.
- **Botão `+`:** aparece à esquerda da linha com o mouse ou o cursor. Clique para adicionar um bloco abaixo, ou `Alt`+clique para adicionar acima. Abre a mesma lista do menu `/`. Se você desistir com `Esc`, sobra só a linha vazia. Tabelas, códigos, citações e itens de lista não são cortados ao meio. Nos cartões do canvas, use o `/`.
- **Arrastar blocos:** a alça ao lado do `+` leva a linha para outro lugar. Uma linha mostra onde ela vai ficar, e `Esc` cancela. Tabelas, códigos e citações vão inteiros, e um item de lista leva os filhos. Levar o mouse para a direita põe o item dentro do de cima. Listas numeradas são renumeradas. Com um trecho selecionado, ele vai junto. Um clique na alça seleciona o bloco. Pelo teclado, `Alt+↑` e `Alt+↓` movem a linha.
- **Zoom da página:** de 50% a 200%, de 10 em 10. Muda na barra de baixo, com `Ctrl` `+` e `Ctrl` `-`, ou com `Ctrl` + rolar. `Ctrl` `0`, ou clicar na porcentagem, volta a 100%. Texto, título, imagens, tabelas e bases mudam juntos; os menus, não. Vale para todas as páginas e fica guardado neste computador, porque depende da tela. Os cartões do canvas e da timeline não mudam.
- **Capa da página:** uma cor sólida ou uma imagem, só no topo da página. Adicione pelo menu `⋮` da nota, pelo menu `/` ou ao passar o mouse no título. São doze cores, mais apagadas no tema escuro. Fica na propriedade `capa da página`, com o nome da cor, como `azul`, ou o link da imagem, que vai para a pasta de anexos. Um código como `"#336699"`, escrito como texto, também vale. "Ocultar capas", na própria capa, no menu `⋮` ou na paleta de comandos, esconde a capa de todas as páginas, sem mudar os arquivos.
- **Imagem do Card:** a imagem que representa a página no canvas, na timeline e nos cards das bases. É outra propriedade, `imagem do card`, e na página aparece na lista, com o nome do arquivo. Um clique nela troca a imagem. As notas que já usam `capa`, `cover` ou `banner` continuam como estão: essa imagem vale como Imagem do Card. Imagens da internet não são carregadas.
- **Imagens e arquivos:** cole, arraste ou escolha pelo menu `/`. Uma cópia vai para a pasta de anexos e o link entra no texto. Nomes repetidos ganham um número. O limite é de 200 MB por arquivo. Uma imagem sozinha na linha ocupa a largura do texto. As menores que 200 pixels, as que estão no meio de uma frase e as das tabelas ficam no tamanho delas.
- **Texto sem códigos:** as marcas do Markdown, como `**` e o endereço dos links, ficam escondidas também ao editar. O arquivo continua em Markdown, e digitar as marcas ainda funciona. Só as pontas de um bloco de código aparecem, com o cursor na linha delas.
- **Tabelas:** clique numa célula para escrever nela, com a mesma formatação e os mesmos links do texto. `Tab` e as setas andam entre as células, `Enter` desce, `Shift+Enter` quebra a linha e `Esc` volta ao texto. `Tab` ou `Enter` no fim cria uma linha. O botão `⋮` da célula, ou o clique direito, insere, move e apaga linhas e colunas. Com o mouse na tabela, há um `+` à direita para colunas e um embaixo para linhas.
- **Formatação:** escolher um texto mostra uma barra com negrito (`Ctrl+B`), itálico (`Ctrl+I`), riscado (`Ctrl+Shift+S`), código (`Ctrl+E`) e link (`Ctrl+K`).

![Página com grifos e a coluna de comentários](imagens/anotacoes.png)

- **Modos da página:** o botão no alto da página escolhe entre Edição, Visualização e Anotações. O modo vale só para aquela página e fica guardado neste computador. Também dá para trocar pela paleta de comandos.
- **Visualização:** nada na página muda: texto, título, propriedades, tarefas e tabelas. Dá para rolar, escolher, copiar e abrir links. Renomear pelo menu ou com `F2` continua valendo, e uma base mostrada dentro da página ainda pode ser editada, porque muda outros arquivos.
- **Anotações:** o texto fica travado, mas dá para grifar e comentar. Escolher um texto mostra cinco cores e "Comentar". Clicar num grifo abre o comentário, as cores e a lixeira, que tira só o grifo. `Enter` ou `Esc` fecha e `Shift+Enter` quebra a linha. Desfazer só volta anotações. Nos outros modos, o comentário aparece com o mouse em cima do grifo.
- **Coluna de comentários:** entrar no modo Anotações abre, à direita, a aba "Anotações", com todos os grifos e comentários da página, na ordem do texto, e a data de cada comentário. Um clique leva ao trecho, e dois cliques editam o comentário ali mesmo, ou criam um, se o grifo ainda não tem. `Enter` ou `Esc` termina. No modo Visualização, dois cliques não editam. Também dá para vê-la nos outros modos, pelo painel direito.
- **Tags e links nos comentários:** `#` sugere tags e páginas do cofre, e `[[` sugere páginas, com o ícone e o tipo de cada uma. Clicar numa tag busca as páginas com ela, e clicar num link abre a página. As tags contam na lista de tags, e os links aparecem nos links inversos e acompanham o arquivo se ele for renomeado.
- **Como as anotações são gravadas:** na própria página. `==texto==` é um grifo amarelo, e `==texto==<!--azul 2026-12-29 14:30: comentário-->` guarda a cor, a data em que o comentário foi escrito e o comentário. Digitar assim na edição também funciona. Elas não entram na contagem de palavras nem no texto copiado nos modos travados.
- **Mudar um link:** com o mouse em cima, aparecem o endereço e os botões Copiar, Editar e Remover. Colar um endereço sobre um texto escolhido também cria um link.
- **Rodapé:** palavras, caracteres e links inversos.

### Como as propriedades são gravadas

- Só a propriedade alterada é reescrita. O resto, com comentários e formatação, fica igual.
- Um objeto dentro de outro só pode ser editado como texto.
- Se o YAML tiver um erro, ele aparece como texto, com um aviso, e o app não o altera.
- Com o painel na tela, apagar todo o texto da nota não apaga as propriedades.

A pasta de anexos começa como `Anexos/` e muda nas [configurações](#configurações). Dentro dela, cada anexo novo vai para uma subpasta do seu tipo, criada quando for preciso:

| Subpasta | Arquivos |
|---|---|
| `imgs` | Imagens, como PNG, JPG, GIF, WebP e SVG |
| `PDF` | PDF |
| `EPUB` | EPUB |
| `word` | Documentos, como DOCX, DOC, ODT e RTF |
| `videos` | Vídeos, como MP4, MOV e MKV |
| `powerpoint` | Apresentações, como PPTX, PPT e ODP |
| `audio` | Áudios, como MP3, WAV e M4A |

Os outros tipos ficam direto na pasta de anexos. "Organizar anexos em subpastas", nas configurações, desliga isso no cofre. Os anexos que já existem não mudam de lugar sozinhos.

Para organizar também os antigos, use "Organizar os anexos que já existem", logo abaixo. O app mostra quantos estão soltos na pasta de anexos, leva cada um para a subpasta e corrige os links nas páginas, nos canvas e nas bases. Um nome repetido ganha um número. O que estiver em outras pastas não muda.

## Canvas

- **Cartões de nota:** mostram a Imagem do Card, o nome, as propriedades e o começo do texto. O nome também fica acima do cartão.
- **Configurações do canvas:** pela barra da direita. Cada canvas tem as suas, guardadas no campo `mynotes` do próprio arquivo. **Editar páginas nos cartões** começa desligada. Ligada, `Enter` ou Editar no botão direito editam a nota ali mesmo, e dois cliques continuam abrindo a página. **Barra de status** também começa desligada, e nas páginas de texto ela sempre aparece.
- **Barra de ferramentas:** embaixo, no jeito do Figma. Grupo (`F`), texto livre (`T`), post-it (`S`), seta (`L`), página (`P`) e imagem ou arquivo (`I`). Grupo, texto e post-it aceitam um clique ou o desenho do tamanho. O texto livre fica sem fundo, com o tamanho do que foi escrito. Puxar a lateral fixa a largura, e o botão direito a devolve ao texto. Ele some se ficar vazio. Ao escrever ou escolher um deles, uma barra acima muda cor, fonte, tamanho e peso. O post-it tem a ponta dobrada e dez cores, as mesmas nos dois temas, e cresce se o texto não couber. No arquivo, os dois são cartões de texto com o campo `mynotes`, e em outros programas aparecem como cartões comuns. A seta vai de um cartão a outro, ou ao vazio, onde cria um cartão já ligado. Depois de usar, a ferramenta é solta. `Esc`, ou clicar nela de novo, também solta.
- **Cartões de texto:** dois cliques no quadro. Dois cliques no cartão, ou `Enter`, editam o texto, que usa o mesmo editor das notas, com menu `/` e sugestões.
- **Cartões de nota:** pela barra, pelo botão direito ou arrastando da árvore. Dois cliques abrem a nota em outra aba, ou vão para a aba em que ela já está. `Enter` faz o mesmo. O cartão só mostra a nota. Com o cartão escolhido, a roda do mouse rola o conteúdo.
- **Imagens e arquivos:** arraste do computador, cole ou escolha pela barra. Uma cópia vai para a pasta de anexos.
- **Setas:** arraste da borda de um cartão até outro. Se soltar no vazio, nasce um cartão já ligado. Com o botão direito, mude o texto, a cor e as pontas. Arraste uma ponta para religar.
- **Grupos:** `Ctrl+G` agrupa os escolhidos. Mover um grupo leva o que está inteiro dentro dele. Remover um grupo mantém os cartões. Com um grupo escolhido, uma barra acima dele muda a cor, com as mesmas dez do post-it, e o nome, alinha ou organiza o conteúdo em linha, coluna ou grade, põe uma imagem de fundo, aproxima e remove. Os mesmos comandos estão no botão direito. A imagem de fundo usa os campos `background` e `backgroundStyle` do formato.
- **Vários de uma vez:** arraste no vazio ou use `Shift`+clique. Dá para alinhar, colorir, duplicar, copiar e colar, também entre canvas.
- **Transformar em nota:** cria a nota na pasta do canvas, com a primeira linha como nome.
- **Arquivo que não existe mais:** o cartão mostra o caminho e deixa escolher outro.
- **Mover o quadro:** roda do mouse, botão do meio ou `Espaço`+arrastar. Arrastar com o botão esquerdo seleciona.
- O botão `?` lista todos os gestos e atalhos.

### Desfazer no canvas

- `Ctrl+Z` e `Ctrl+Y` valem para os últimos 200 passos, enquanto o canvas estiver aberto numa aba. O texto de um cartão vira um passo só.
- O texto de uma nota tem o histórico do próprio editor.
- Se o arquivo do canvas mudar por fora, o histórico recomeça, para desfazer não apagar essa mudança. Renomear uma nota que está no canvas também muda o arquivo.
- Desfazer pelo botão enquanto se escreve num cartão volta o texto inteiro dele e sai da edição. Refazer o traz de volta.

Um cartão de link mostra só o endereço.

## Timeline

Um arquivo `.timeline` põe páginas do cofre em ordem de data, numa pista em perspectiva. Crie pelo alto do painel esquerdo, pelos menus ou pela paleta de comandos.

- **Andar no tempo:** a roda do mouse para cima avança e para baixo volta. As setas, `Home` e `End` também. A faixa de baixo mostra todas as páginas, e clicar ou arrastar nela leva até o ponto. Numa timeline grande, o app só lê o texto das páginas perto da frente, então ela abre rápido. Num salto longo, um cartão pode mostrar só o nome por um instante.
- **Espaço:** as páginas ficam à mesma distância umas das outras, e o ano aparece ao lado. Séculos vazios não ocupam a tela.
- **Data:** vem das propriedades da página. O app procura nomes como `data`, `início`, `nascimento` e `ano`, e, para o fim, `fim` e `morte`. As configurações da timeline escolhem outras. Valem `1796`, `07/1796`, `02/07/1796`, `1796-07-02`, `44 a.C.` e, para uma data aproximada, `c. 1300`. Uma página que só tem o fim fica no lugar dele, como "até c. 4000 a.C.".
- **Data à mão:** pelo botão direito. Fica só na timeline e vale mais que a da página.
- **Adicionar:** uma página, uma página nova, ou todas as páginas com data de uma pasta. Também dá para arrastar da árvore. As que ficam sem data aparecem num botão, no alto.
- **Bases:** arraste uma base da árvore, ou use "Páginas de uma base" no botão Adicionar, para trazer todas as páginas dela que têm data. Os filtros de cada visualização não contam. Se as páginas têm mais de uma data, o app pergunta qual delas vale na timeline e qual é o fim. Antes de adicionar, você também escolhe quais propriedades aparecem nos cartões dela. Páginas criadas depois na base não entram sozinhas: arraste a base de novo, e só entra o que falta. Isso também serve para trocar a data escolhida. As páginas entram todas juntas, na hora, mesmo numa base grande, e desfazer tira todas num passo só. Vale também para as pastas.
- **Propriedades nos cartões:** nas configurações da timeline, ou pelo botão direito num cartão, marque as que aparecem. Cada base tem a sua escolha, e as páginas que não vieram de uma base têm outra. Uma página que está em duas bases fica com a última que você adicionou. A escolha vale só naquela timeline, e as páginas não mudam. Uma propriedade criada depois aparece, até você desmarcar.
- **Linha de baixo:** mostra a timeline inteira. O botão ao lado de Adicionar esconde ou mostra, e a escolha vale para todas as timelines deste computador.
- **Marcações:** "Marcação", no botão Adicionar, marca um período com nome, início, fim e uma das cores dos post-its. Ele aparece na pista, com uma linha e uma bandeira em cada ponta. Sem fim, ela é só uma linha com o nome. O fundo colorido entre as duas pontas pode ser desligado, e aí ficam só as linhas e as bandeiras. Um clique na bandeira abre a marcação, e o que você muda nela vale na hora. Já o botão direito troca a cor, leva até uma das pontas ou exclui. A pista anda por página, então o tamanho de uma marcação depende de quantas páginas há nela, e não dos anos.
- **Cartões:** um clique traz para a frente, e dois abrem a página em outra aba. `Enter` abre o cartão escolhido ou, sem nenhum, o da frente. `Delete` tira da timeline, sem apagar a página. `Ctrl+Z` desfaz.

O arquivo é um JSON com a lista `nodes`, como num canvas, sem posições. Renomear uma página atualiza a timeline.

## Bases

Um arquivo `.base` mostra páginas do cofre numa tabela ou em cards. Na tabela, cada linha é uma página, e cada coluna é uma propriedade dela. Crie pelo alto do painel esquerdo, pelos menus ou pela paleta de comandos.

- **Visualizações:** uma base pode ter várias, cada uma com seus filtros, sua ordem e suas colunas. Elas ficam no alto: um clique troca, o duplo clique renomeia e o `+` cria. Outro clique na que está aberta, ou o botão direito, abre o menu, que também troca o formato, duplica e exclui. Para mudar a ordem, arraste, ou use "Mover para a esquerda" e "Mover para a direita" no menu. A primeira é a que abre na página que mostra a base. `Ctrl+Z` desfaz.
- **Cards:** cada página é um card com a Imagem do Card, o nome e as propriedades visíveis que têm valor. Um clique abre a página, e pelo teclado, `Tab` anda entre os cards e `Enter` abre. Os valores são mudados na página ou numa tabela. A imagem preenche o espaço dela, com as sobras cortadas. No menu da visualização, "Imagem inteira" mostra tudo, com bordas quando a proporção é outra.
- **Filtrar, Ordenar e Exibir** abrem embaixo do botão, e a base muda à vista enquanto você escolhe. Um clique fora ou `Esc` fecha.
- **De onde vêm as páginas:** uma pasta com tudo dentro dela, uma tag, ou o cofre todo. Também dá para escolher várias pastas e páginas, uma a uma. A escolha pode ser trocada no alto.
- **Base nova:** começa vazia. Crie ali mesmo as propriedades e as páginas, ou use páginas que já estão no cofre. Criada do zero, a base mostra só as páginas criadas nela, que já nascem com as propriedades dela.
- **Propriedades diferentes:** ao importar uma pasta ou páginas escolhidas para uma base nova, o app mostra as propriedades que só algumas têm. Para cada uma, dá para deixar como está, criar vazia em todas as páginas ou descartar. Descartar apaga a propriedade e o valor dela das páginas. A janela diz quantas páginas mudam antes de confirmar, e `Ctrl+Z` logo depois desfaz. Numa base pronta, a mesma janela abre em **Comparar propriedades…**, no menu de onde vêm as páginas.
- **Editar:** clique na célula. O valor é gravado na própria página. `Enter` grava e desce, `Tab` grava e vai para o lado, `Esc` desiste, `Delete` esvazia. `Tab` entra na tabela, as setas andam por ela, e `Ctrl+Z` desfaz.
- **Abrir:** um clique no nome. Com `Ctrl`, abre em outra aba. O botão direito também renomeia (`F2`) e exclui.
- **Página nova:** o botão no alto cria a página na pasta da base, já com o que os filtros simples pedem, como a tag ou `status` igual a `ler`.
- **Nova propriedade:** o `+` no fim das colunas pede o tipo, como Data ou Texto, e o nome, que é livre. Se as páginas já têm uma propriedade com esse nome, a coluna mostra os valores dela.
- **Anos e datas aproximadas:** com o formato "Ano (a.C. / d.C.)", a coluna mostra e aceita `4000 a.C.`, `476` e, para uma data aproximada, `c. 1300`. A ordem, os filtros e as fórmulas usam o ano, sem o `c.`. Na página, um ano exato depois de Cristo é gravado como número, e os outros como foram escritos: `início: c. 4000 a.C.`. Uma propriedade de texto que só tem anos também pode ter esse formato.
- **Formato do número:** ao criar uma propriedade de número, ou depois, no menu da coluna, escolha entre número, com separador de milhar, porcentagem, ano, real, dólar, euro e libra, e quantas casas decimais. Vale também para fórmulas. O formato é da base: na página, o valor continua um número puro. Trocar a moeda não converte o valor. Numa porcentagem, digite 25 para ter 25%: na página fica `0.25`, para as contas darem certo. Se a coluna já tinha números maiores que 1, a janela oferece dividi-los por 100.
- **Fórmulas:** o `+` também cria uma coluna calculada, como `nota * 2`. A janela tem listas de propriedades e de funções para inserir, e mostra o resultado numa página enquanto se escreve. Uma fórmula mal escrita não pode ser salva. Se a conta não dá certo nas páginas, a base avisa no alto. Uma divisão por zero fica vazia. Na tabela, o menu da coluna muda e exclui a fórmula. Excluir a tira de todas as visualizações.
- **Exibir:** mostra e oculta as propriedades da base e o que toda página tem, como tags, pasta e datas. Ocultar não apaga nada, e a propriedade continua na lista.
- **Colunas:** o duplo clique no alto da coluna muda o nome dela, só na base. O menu ordena, muda o nome, move, oculta e tira da base. Tirar da base também não muda as páginas. A largura muda arrastando a borda.
- **Dentro de uma página:** `![[Nome.base]]` mostra a base ali mesmo, na primeira visualização, e `![[Nome.base#Visualização]]` mostra a pedida. As sugestões depois do `#` são as visualizações. Tudo funciona como na aba da base. Trocar a visualização vale só para aquele lugar, e o nome da base, no canto, a abre. Nos filtros, `this` é a página onde a base está.
- **Filtrar e ordenar:** condições em campos, conforme o tipo da propriedade, e uma ordem com várias colunas.

Limites:

| No arquivo | Como aparece |
|---|---|
| Mudar o nome de uma fórmula | Muda só o título da coluna. O nome usado nas outras fórmulas continua o mesmo |
| Listas, quadros e mapas | Aparecem como tabela, com um aviso |
| Imagem, altura e tamanho dos cards | Valem como estão no arquivo, mas só mudam nele. Sem a opção `image`, vale a Imagem do Card. Imagens da internet não aparecem |
| Agrupamento e resumos | Um aviso. Nada sai do arquivo |
| Condições com funções que o app não conhece | Um aviso, e a condição não esconde nenhuma página |
| Base dentro de um cartão de canvas, ou num bloco de código `base` | Aparece só o texto |
| Links para uma visualização, depois de mudar o nome dela | Não são corrigidos. A base mostra a primeira, com um aviso |

Renomear uma pasta corrige os filtros que a citam. Uma página com erro nas propriedades aparece na tabela, mas não é editada. Os filtros são lidos pelo app, e nunca executados como código.

## Configurações

Abrem com `Ctrl+,`, pelo pé da barra dos cofres ou pela paleta, numa página sobre o app inteiro. `Esc` ou "Voltar ao app" fecham. Tudo vale na hora.

As seções ficam à esquerda: **Sobre**, **Aparência**, **Editor**, **Arquivos e links**, **Cofres** e **Atalhos**. A busca procura em todas.

| Configuração | Opções | Onde fica |
|---|---|---|
| **Atualizar o app sozinho** | Ligado ou desligado | Neste computador |
| **Tema** | Escuro, claro ou igual ao Windows | No cofre |
| **Fonte das notas** | Padrão, com serifa ou monoespaçada | No cofre |
| **Pasta dos cofres** | A pasta com todos os cofres | Neste computador |
| **Ocultar capas** | Mostrar ou não a capa nas páginas | No cofre |
| **Largura do texto** | Estreita, normal, larga ou toda a janela | No cofre |
| **Pasta de anexos** | Qualquer pasta do cofre | No cofre |
| **Organizar anexos em subpastas** | Ligado ou desligado. Começa ligado | No cofre |
| **Criar notas novas** | Na pasta em uso ou numa pasta fixa | No cofre |
| **Atualizar links** | Corrigir ou não os links ao renomear | No cofre |
| **Verificar a ortografia** | Desligada, português, inglês ou os dois | No cofre |

- As do cofre ficam em `.mynotes/settings.json`. Se esse arquivo tiver um erro, valem os valores padrão e o app não grava por cima.
- **Tema e capas ocultas** também acompanham o cofre. Abrir um cofre não grava nada nele: enquanto você não muda uma dessas opções ali, vale a última escolha do computador.
- Uma configuração mudada em outro computador, por exemplo com o cofre no OneDrive, vale assim que o arquivo chega, sem reabrir o cofre.
- Painéis, abas abertas, páginas recentes, zoom das páginas e posição da janela ficam em cada computador.
- Se a pasta de anexos ou a de notas novas for renomeada no app, a configuração acompanha.
- **Ortografia:** o botão direito na palavra mostra as sugestões. O dicionário pode ser baixado da internet, do servidor do Chromium. Com os dois idiomas ligados, as sugestões vêm só em inglês.
- **Tamanho de tudo:** `Ctrl` `+`, `Ctrl` `-` e `Ctrl` `0` mudam o zoom do app inteiro. Com uma página aberta, eles mudam só a página, e o zoom do app fica em `Ctrl` `Alt` `+`, `-` e `0`.

A janela não tem a barra do Windows. Minimizar, maximizar e fechar ficam na linha das abas, e a parte vazia dessa linha arrasta a janela. O app também lembra o tamanho e a posição dela. Abrir o app de novo traz a janela que já existe, para dois programas não gravarem no mesmo cofre.

## Atualização

O app instalado se atualiza sozinho.

- Ele procura versões ao abrir e a cada 4 horas, nas [releases do GitHub](https://github.com/lucasbatistaribeiro/my-notes/releases). Nenhuma nota é enviada.
- A versão nova é baixada em segundo plano e entra quando o app fecha. Durante o download, um cartão no canto da janela mostra uma barra de progresso, que também aparece em Configurações, Sobre. Dá para fechar o cartão sem parar o download. O rodapé também mostra um botão para reiniciar na hora. Antes de reiniciar, o app grava o que estiver aberto.
- O arquivo baixado só é instalado se a soma SHA-512 bater com a publicada.
- Nas configurações, dá para desligar a atualização ou procurar na hora.

## Atalhos

| Atalho | Ação |
|---|---|
| `Ctrl+O` | Busca rápida |
| `Ctrl+P` | Paleta de comandos |
| `Ctrl+Shift+F`, ou `/` fora de um texto | Busca no cofre |
| `Ctrl+,` | Configurações |
| `Ctrl+N` | Nova nota |
| `Ctrl+T` / `Ctrl+W` | Nova aba / fechar aba |
| `Ctrl+Shift+T` | Reabrir aba fechada |
| `Ctrl+Tab` / `Ctrl+Shift+Tab` | Próxima aba / aba anterior |
| `Alt+←` / `Alt+→` | Voltar / avançar |
| `Ctrl+Z` / `Ctrl+Y` | Desfazer / refazer |
| `Ctrl` com `+`, `-` ou `0` | Zoom da página; fora de uma página, do app inteiro |
| `Ctrl+Alt` com `+`, `-` ou `0` | Zoom do app inteiro |
| `Shift+1` / `Shift+2` no canvas | Ver tudo / ver só os escolhidos |
| `Ctrl+G` / `Ctrl+D` no canvas | Agrupar / duplicar |
| `Delete` no canvas | Remover do canvas, sem apagar o arquivo |
