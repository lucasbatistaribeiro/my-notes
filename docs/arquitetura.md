# Arquitetura

Como o My Notes funciona por dentro. Para rodar e testar, veja [Desenvolvimento](desenvolvimento.md).

## Princípios

- **Os arquivos são a fonte da verdade.** Notas são `.md` e canvas são `.canvas`, numa pasta comum. Índices podem ser apagados e refeitos a partir deles.
- **O app não reescreve o que você não mudou.** Abrir uma nota não altera o arquivo.
- **Trabalho pesado não trava a tela.** Ler e indexar acontecem fora da interface.
- **Funciona sem internet.** O app sempre lê e grava na pasta do aparelho.
- **Sem conta.** Não há login, e as notas não saem do computador.

## Stack

| Camada | Tecnologia | Papel |
|---|---|---|
| Front-end | React, TypeScript, Vite | Interface e lógica |
| App | Electron | Empacota o front-end e dá acesso a arquivos e janelas |
| UI | CSS e componentes próprios, em `src/ui` | Botões, menus, diálogos e ícones |
| Editor | CodeMirror 6 | Edição de Markdown com formatação ao vivo |
| Canvas | React Flow (`@xyflow/react`) | Zoom, cartões, setas e seleção |
| PDF | pdf.js (`pdfjs-dist`) | Desenha as páginas, o texto selecionável e a busca |
| Propriedades | `yaml` | Lê e grava o bloco YAML no topo da nota |
| Índice e busca | SQLite com FTS5 | Nomes, texto, links, tags e propriedades. Usa o `better-sqlite3` |
| Estado de UI | React, sem biblioteca | Abas, painéis e seleção |

### Por que essas escolhas

- **Electron e não Tauri:** é a mesma base do Obsidian, já provada num app de notas em arquivos, e tudo fica em TypeScript. O custo é um instalador maior e mais uso de memória.
- **Desempenho:** o Tauri usaria menos memória e leria arquivos mais rápido. Mas, no Windows, os dois desenham a tela com o motor do Chromium, então digitar e mover o canvas tende a ser igual.
- **SQLite e não um índice em memória:** o índice fica em disco, então o app não precisa carregar o texto do cofre inteiro para abrir ou buscar.
- **CodeMirror 6 e não BlockNote ou Milkdown:** o CodeMirror edita o próprio texto Markdown, então o arquivo só muda onde você digitou. Editores de blocos convertem a nota para um formato interno e de volta. Nessa conversão, podem perder ou reformatar partes que não conhecem, o que seria ruim para um cofre também usado em outro editor.
- **pdf.js e não o visualizador do Chromium:** o do Chromium exige ligar os plugins na janela, executa os scripts do PDF e tem uma barra própria, que não segue o tema nem os botões do app. O pdf.js roda na mesma janela isolada, sem mudar as regras de segurança, e funciona sem internet, porque as fontes e as tabelas de letras vão no app. O custo é um instalador uns 1,5 MB maior.
- **JSON Canvas:** é um formato aberto (MIT) e simples, usado como ponto de partida. Seguir os formatos de outros apps não é um requisito: canvas e bases podem ganhar campos próprios, desde que os arquivos já criados no My Notes continuem abrindo.

## Visão de componentes

```mermaid
flowchart LR
    UI["Interface<br/>abas, editor, canvas, timeline e bases"]
    CORE["Processo principal<br/>ler, gravar, mover"]
    FILES[("Pasta do cofre<br/>.md, .canvas e anexos")]
    IDX[("Índice SQLite<br/>busca, links, tags e propriedades")]
    UI <--> CORE
    CORE <--> FILES
    FILES --> IDX
    IDX --> UI
```

### Camada de plataforma

A interface não chama o Electron diretamente. Ela usa os serviços definidos em `src/platform/types.ts`:

| Serviço | Como é feito |
|---|---|
| Arquivos | Módulo `fs` do Node, no processo principal |
| Observar a pasta | `fs.watch` do Node, na pasta inteira |
| Índice | `better-sqlite3`, em processo separado |

No Electron, a interface roda isolada: `contextIsolation` e `sandbox` ligados, `nodeIntegration` desligado e só as funções necessárias expostas pelo `preload`. O HTML dentro das notas é limpo antes de aparecer, para uma nota copiada da internet não executar código.

Um PDF também não é confiável. Ele é lido num processo à parte da tela (um Web Worker por aba), que é encerrado ao sair, e nenhum script dele é executado. O front-end pede o arquivo ao processo principal por partes, e só de arquivos `.pdf` do cofre. Assim, um PDF grande não vai inteiro para a memória, e só as páginas próximas da tela são desenhadas. Os links passam pelo mesmo caminho dos outros: só `http` e `https` abrem, no navegador.

## Estrutura de um cofre

```text
Design/
├── 00 Inbox/
│   └── Ideias.canvas
├── 01 Biografias/
│   └── Michael Thonet.md
├── Anexos/
│   └── cadeira-14.jpg
├── Início.md
└── .mynotes/
    ├── settings.json       # tema, fonte, pasta de anexos, opções das listas e outras preferências
    ├── aparencia.json      # o quadrado do cofre na barra: degradê, cor ou uma cópia pequena da imagem
    ├── ordem.json          # a ordem da árvore
    └── trash/              # lixeira do cofre
```

- O app ignora outras pastas que começam com ponto, como `.obsidian` e `.git`: não mostra e não altera.
- Todo cofre fica direto na pasta dos cofres, que a pessoa escolhe ou o app cria com o nome `My Notes`. O caminho dela é de cada computador, em `pasta-dos-cofres.json`, nos dados do app. O processo principal recusa abrir um cofre de outro lugar.
- **`my-notes.json`**, na pasta dos cofres, a identifica e guarda a ordem da barra, pelo nome dos cofres. Sem um `pasta-dos-cofres.json` que valha, o app procura esse arquivo (`electron/find-homes.ts`) em Documentos, na Área de Trabalho, no OneDrive e na pasta do usuário, até três pastas para dentro, e depois nos discos, até duas, por no máximo quatro segundos. Só lê nomes de arquivos. Um campo desconhecido no arquivo é mantido, e um arquivo com erro ainda marca a pasta.
- **Trazer um cofre de fora** (`electron/bring-vault.ts`): no mesmo disco, mover só muda a pasta de lugar. Nos outros casos, os arquivos vão para uma pasta provisória, `.my-notes-recebendo-…`, e cada um é comparado com o original por SHA-256. A pasta só ganha o nome do cofre quando está inteira, e a antiga só vai para a Lixeira depois disso. Um erro, um cancelamento ou o fechamento do app apagam a provisória. Um cofre com atalhos de pasta é recusado.
- Abas abertas e tamanho dos painéis são de cada computador e ficam fora do cofre.

### Nota

```markdown
---
tipo: biografia
nome: Michael Thonet
nascimento: 1796-07-02
morte: 1871-03-03
movimentos:
  - Biedermeier
  - Industrialização do mobiliário
tags:
  - biografia
  - mobiliario
---

Criador da [[Cadeira nº 14]].
```

As datas são gravadas no formato `AAAA-MM-DD` e mostradas como `DD/MM/AAAA`. Mudar uma propriedade preserva a ordem e os comentários das outras.

### Canvas

```json
{
  "nodes": [
    { "id": "a1", "type": "text", "text": "# teste", "x": 0, "y": 0, "width": 260, "height": 60 },
    { "id": "b2", "type": "file", "file": "01 Biografias/Michael Thonet.md", "x": 0, "y": 160, "width": 420, "height": 420 }
  ],
  "edges": [
    { "id": "e1", "fromNode": "a1", "fromSide": "bottom", "toNode": "b2", "toSide": "top", "label": "exemplo" }
  ]
}
```

| Tipo no arquivo | Uso no app |
|---|---|
| `text` | Cartão de texto em Markdown |
| `file` | Nota, imagem ou outro arquivo do cofre |
| `link` | Página da web. Mostra só o endereço |
| `group` | Grupo de cartões |

Campos que o app não conhece são mantidos ao salvar.

### Timeline

Um `.timeline` é um JSON com a lista de páginas, como num canvas. Não há posições: o lugar de cada página vem da data.

```json
{
  "nodes": [
    { "id": "a1", "type": "file", "file": "01 Biografias/Michael Thonet.md" },
    { "id": "b2", "type": "file", "file": "Cadeira nº 14.md", "date": "1859", "end": "c. 1930" }
  ],
  "marks": [
    { "id": "m1", "name": "Revolução Industrial", "color": "3", "start": "1760", "end": "1840" }
  ],
  "startKey": "nascimento",
  "endKey": "morte"
}
```

| Campo | Significado |
|---|---|
| `nodes[].date`, `nodes[].end` | Datas escritas à mão. Valem mais que as da página |
| `nodes[].startKey`, `nodes[].endKey` | As propriedades com a data desta página, quando ela veio de uma base. `endKey` com `null` é sem fim |
| `nodes[].base` | O `id` da base que trouxe a página, em `bases`. Sem ele, a página não veio de uma base |
| `bases[]` | As bases já adicionadas: `id`, `file`, com o caminho, e `hiddenProps`, as propriedades que os cartões das páginas dela não mostram |
| `hiddenProps` | O mesmo, para as páginas que não vieram de uma base |
| `startKey`, `endKey` | As propriedades com a data, para a timeline toda. Sem elas, o app procura nomes comuns, como `data` e `nascimento` |
| `marks` | As marcações: um período com nome |
| `marks[].color` | A cor, com os mesmos valores dos post-its: um número de `1` a `6` ou um código como `#b9d4ff` |
| `marks[].end` | Sem ele, a marcação é só uma linha com o nome |
| `marks[].background` | `false` tira o fundo colorido |

As datas aceitam o que a tela aceita: `1796`, `07/1796`, `1796-07-02`, `44 a.C.` e `c. 1300`. Campos desconhecidos são mantidos.

### Base

Um `.base` é um YAML que partiu do formato do Obsidian. Ele guarda só a pergunta: as páginas continuam nos arquivos delas.

```yaml
filters:
  and:
    - file.inFolder("01 Biografias")
formulas:
  idade: morte.year - nascimento.year
properties:
  nascimento:
    displayName: Nasceu em
    type: date
  preco:
    type: number
    format: BRL
    decimals: 2
views:
  - type: table
    name: Todos
    order: [file.name, nascimento, formula.idade]
    sort:
      - property: nascimento
        direction: ASC
    columnSize:
      file.name: 280
  - type: cards
    name: Retratos
    order: [file.name, tipo]
    filters:
      and:
        - tipo == "biografia"
    image: note.foto
    imageFit: contain
```

| Campo | Significado |
|---|---|
| `filters` | Quais páginas entram. Os grupos são `and`, `or` e `not`, e podem ficar um dentro do outro. Na raiz, vale para a base toda |
| `formulas` | As colunas calculadas |
| `properties` | Por propriedade: o nome na tela (`displayName`), o tipo (`type`) e, nos números, `format` e `decimals` |
| `views[].type` | `table` ou `cards` |
| `views[].order` | As colunas, na ordem |
| `views[].sort` | A ordem das linhas, com `ASC` ou `DESC` |
| `views[].filters`, `views[].limit` | Filtros e número máximo de páginas só desta visualização |
| `views[].columnSize` | A largura das colunas, em pixels |
| `views[].image`, `imageFit`, `imageAspectRatio`, `cardSize` | Nos cards: a propriedade da imagem, `contain` para não cortar, a altura dividida pela largura e a menor largura |

- **Nomes das colunas:** `file.` é algo do arquivo, como `file.name`, `formula.` é uma fórmula, e o resto é uma propriedade da página. `note.status` e `status` são a mesma.
- **Tipos:** `text`, `list`, `number`, `check` e `date`. O tipo fica guardado porque uma propriedade nova ainda não tem valor em nenhuma página.
- **Formatos de número:** `grouped`, `percent`, `year`, `BRL`, `USD`, `EUR` e `GBP`. Sem `format`, o número aparece como está.
- **Cada mudança mexe só no trecho dela.** Comentários e opções que o app não conhece continuam no arquivo.
- O agrupamento (`groupBy`), os resumos (`summaries`) e outros tipos de visualização do Obsidian são mantidos no arquivo, e a tela avisa que não os mostra.
- As opções de uma lista não ficam na base. Elas valem para o cofre inteiro e estão em `settings.json`.

### Ordem da árvore

`.mynotes/ordem.json` guarda a ordem que a pessoa escolheu, uma lista de nomes por pasta. A raiz do cofre é a pasta com nome vazio.

```json
{
  "": ["Início.md", "01 Biografias", "00 Inbox"],
  "01 Biografias": ["Michael Thonet.md", "Alvar Aalto.md"]
}
```

- Uma pasta fora do arquivo aparece em ordem de nome, com as subpastas primeiro.
- Um item que ainda não está na lista é novo e fica em cima.
- Ao gravar, o app lê o arquivo de novo e troca só as pastas que mudaram neste computador. Assim, a ordem vinda de outro não se perde.
- Com o arquivo pela metade ou com erro, a ordem da tela não muda.

## Índices

Cada cofre tem um banco SQLite no aparelho, fora da pasta do cofre. Ele pode ser apagado: o app refaz tudo a partir dos arquivos.

| Índice | Usado em |
|---|---|
| Nomes e caminhos | Árvore, busca rápida e sugestões de `[[ ]]` |
| Texto | Busca no cofre |
| Links e links inversos | Navegação e renomear |
| Tags e propriedades | Busca e bases |

### Cofres grandes

- **Primeira abertura:** o app lê o cofre inteiro em segundo plano e mostra o progresso. A árvore e o editor já podem ser usados, e a busca avisa que está incompleta.
- **Aberturas seguintes:** compara tamanho e data dos arquivos e lê só o que mudou.
- **Opções das listas:** ficam no campo `propertyLists` das configurações do cofre, uma lista por nome de propriedade, com `options` (`name` e `color`) e `single`. As páginas guardam só os nomes. A janela tem uma cópia em `src/ui/property-lists.ts`, e as regras estão em `src/vault/property-lists.ts`. A lista só é criada quando a pessoa muda algo nela.
- **Páginas das bases e da timeline:** as propriedades das páginas ficam numa cópia só para a janela (`src/ui/pages-store.ts`). As bases e as bases dentro de uma página usam o cofre inteiro: ele é lido uma vez, e depois só as páginas que mudam. A timeline pede ao índice só as páginas dela, e usa as do cofre inteiro se uma base já o leu.
- **Cartões da timeline:** as datas vêm do índice, e o texto só é lido para os cartões perto da frente (`src/timeline/lazy-texts.ts`). Abrir uma timeline com milhares de páginas não lê milhares de arquivos. Enquanto o índice confere o cofre, ao abrir o app, a timeline espera por ele, como as bases.
- **Linhas de uma base:** o resultado dos filtros e os valores da ordem ficam guardados por página (`src/base/rows.ts`). Gravar uma página calcula só ela e a põe no lugar. O que depende de outras páginas é refeito quando alguma muda, e o que depende da hora, a cada vez.
- **Lista de arquivos:** vai inteira do índice para a tela uma vez, ao abrir o cofre. Depois, cada arquivo criado, apagado ou movido manda só a diferença (`src/vault/file-list.ts`).
- **Busca:** o FTS5 ignora acentos e maiúsculas e encontra pelo começo da palavra.
- **Tela:** a árvore, os resultados, as notas longas e o canvas desenham só o que está visível.
- **Anexos:** entram no índice pelo nome. O texto dentro de PDFs não é indexado.

Metas com um cofre de 10 mil notas, todas atingidas nas [medições](desenvolvimento.md#medições):

| Ação | Meta |
|---|---|
| Abrir um cofre já indexado | Até 2 segundos |
| Buscar no texto | Até 200 ms |
| Digitar numa nota de 5 MB | Sem atraso perceptível |
| Mover um canvas de 500 cartões | Sem travar |

**Mudanças feitas fora do app:** o app observa a pasta e atualiza a tela. Um arquivo que outro programa estava usando na hora da leitura, como o antivírus ou o backup, é tentado de novo sozinho, em intervalos que vão de 1 a 30 segundos. Se a pasta deixar de ser observada, como acontece num disco externo ou de rede que sai do ar, o app volta a observar assim que der e lê o cofre de novo (`electron/observe.ts`). Num disco que nunca avisa das mudanças, o cofre abre do mesmo jeito, com um aviso: o que outro programa mudar só aparece ao abrir o cofre de novo.

## Sincronização experimental

O repositório tem um motor que sincroniza um cofre com um banco [Apache CouchDB](https://couchdb.apache.org/). Ele fica **desligado até a pessoa conectar um servidor próprio** e escolher o que vai para a nuvem, em Configurações, Sincronização. Essa parte só aparece rodando pelo código, até ser testada pela internet: o app instalado não a mostra. Só foi testado com um servidor no mesmo computador. Cada cofre usa um banco próprio, com nome `vault_` seguido do identificador.

### Conexão com o servidor

- O app não traz nenhum servidor. Cada pessoa digita o endereço, o usuário e a senha do seu.
- Só aceita HTTPS. A exceção é um servidor no mesmo computador, usado nos testes.
- Os dados são guardados depois que o servidor os aceita, em `servidor.json`, na pasta de dados do app. Eles ficam fora do cofre e valem só naquele computador.
- A senha é criptografada com o `safeStorage` do Electron, que no Windows usa a conta de quem está logado. Ela não volta para a interface.
- Se o endereço redirecionar para outro, o app para e avisa, sem enviar a senha ao destino.

### Preparar o servidor

O comando `servidor/instalar.sh` prepara uma VPS com Ubuntu ou Debian.

- **CouchDB e Caddy** rodam no Docker, em `/opt/my-notes`. O CouchDB não abre porta para fora do Docker. Só o Caddy responde na internet, com o certificado HTTPS que ele mesmo pede e renova.
- **Só passam os caminhos que o app usa:** `/_up`, `/_session`, `/my_notes` e `/vault_…`. Um caminho novo no app precisa entrar também no `Caddyfile`.
- **Dois usuários**, com nome e senha sorteados: o administrador, que cria os cofres, e o do app, que só lê e grava os que foram liberados para ele. O nome é sorteado porque o CouchDB bloqueia um usuário depois de várias senhas erradas.
- **Rodar de novo** atualiza tudo e mantém `.env`, onde ficam as senhas.
- **Cópia de segurança:** `instalar.sh copiar` para o banco por alguns segundos e guarda os cofres e as senhas num arquivo. Ele precisa ser baixado para fora da VPS e guardado com cuidado, porque nada nele é cifrado.
- **Voltar uma cópia:** `instalar.sh voltar <arquivo>` troca os cofres do servidor pelos da cópia, na mesma VPS ou numa nova. Cada cofre ganha outro `instance`, e por isso os aparelhos comparam tudo de novo em vez de trocar as notas novas pelas antigas. Uma cópia da máquina inteira, devolvida pelo painel da VPS, não muda o `instance`. Mesmo assim o aparelho percebe, porque a cada rodada pergunta se o servidor ainda conhece a última versão que viu. O que mudou depois da cópia fica, e um mesmo arquivo com dois textos vira uma cópia de conflito. Um arquivo apagado depois da cópia volta. Se algo falhar no meio, o servidor volta ao que era.
- **Aparelho perdido:** `instalar.sh trocar-senha` cria outro usuário do app, com acesso aos mesmos cofres, e tira o antigo. O nome também muda, porque as tentativas do aparelho perdido com a senha errada bloqueariam os outros. Os dois usuários abrem tudo até a troca terminar, e só então o antigo sai. Se o comando parar no meio, rodá-lo de novo termina a mesma troca. Depois, cada aparelho precisa ser conectado de novo. As notas que já estavam no aparelho perdido continuam nele.
- **Teste:** `servidor/testar.sh` instala de verdade numa máquina descartável do GitHub Actions, com e sem o Docker já instalado, sempre que a pasta `servidor` muda. O certificado do teste é interno. O da Let's Encrypt só é pedido numa VPS real.

### Cofres na nuvem

- **Lista:** o banco `my_notes` guarda o nome de cada cofre do servidor. Um usuário comum do CouchDB não pode listar os bancos, então a lista precisa de um lugar próprio.
- **Colocar na nuvem:** só um administrador do CouchDB cria bancos. O app pede a senha dele, usa uma vez e não guarda. Depois, libera o banco para o usuário comum.
- **Baixar:** o cofre vai para a pasta dos cofres e só aparece na barra quando chega inteiro. Aberto antes, cada arquivo que chegasse iria para o topo da árvore. Se o app fechar no meio, o download continua na próxima vez.
- **Deixar de sincronizar:** apaga só a ligação e o estado guardado no aparelho. Os arquivos ficam nos dois lados. Para voltar, é preciso baixar o cofre de novo.
- A ligação entre a pasta e o cofre do servidor fica em `nuvem.json`, na pasta de dados do app, e acompanha o cofre renomeado pelo app. Uma pasta movida por fora vira um cofre local. Uma pasta apagada por fora deixa o cofre livre para ser baixado de novo, e um cofre novo com o mesmo nome não herda a ligação.

### O que fica no banco

```mermaid
erDiagram
    COFRE ||--o{ ARQUIVO : "contém"
    ARQUIVO ||--o| ANEXO : "guarda binário ou texto grande em"

    COFRE {
        string _id "vault"
        string name
        string instance "identifica o banco"
        number schemaVersion
    }

    ARQUIVO {
        string _id "file_ seguido de UUID"
        string _rev "revisão do CouchDB"
        string path "caminho dentro do cofre"
        string kind "text, canvas ou binary"
        string content "texto de até 1 MB"
        string hash
        number mtime
        number created
    }

    ANEXO {
        string content_type
        binary data
    }
```

- O identificador do arquivo não depende do caminho. Assim, renomear ou mover pelo app não vira "apagar e criar de novo".
- A ligação entre caminho e identificador, junto com a última versão sincronizada de cada arquivo de texto, fica no aparelho.
- Notas, canvas, timelines, bases e anexos sincronizam. Lixeira e pastas vazias não.
- As configurações, a ordem da árvore e a aparência do cofre vão em documentos próprios, com `_id` começado por `config_`. As duas primeiras se juntam campo a campo. Se o mesmo campo mudou nos dois lados, vale o que já está no servidor.
- A data de criação do primeiro aparelho vai junto, em `created`, e os outros a dão ao arquivo que chega. A das pastas não vai.
- O limite é de 20 MB por arquivo. Acima disso, o arquivo fica só no aparelho.
- Um cofre na nuvem ocupa mais espaço no aparelho, porque a última versão sincronizada das notas e dos canvas também é guardada. Imagens e outros binários não são duplicados.
- Se o banco do servidor for recriado, o `instance` muda. O aparelho compara tudo de novo, sem apagar nada.

### Fluxo

Quando um arquivo muda, o motor compara o hash e envia a versão nova. O feed de mudanças do CouchDB avisa os outros aparelhos, que gravam o arquivo na pasta. Sem internet, o envio espera e é refeito depois.

O hash evita um ciclo: quando o sincronizador grava um arquivo recebido, a mudança na pasta não é enviada de volta.

O motor fala com o CouchDB por HTTP, com `fetch`, sem o PouchDB: a pasta e o SQLite já guardam tudo no aparelho, e o CouchDB recusa um envio feito sobre uma versão antiga, o que basta para detectar conflitos.

### Proteções

- Se o cofre inteiro sumir da pasta, de qualquer tamanho, ou mais da metade dos arquivos (e mais de 20), nada é apagado no servidor sem confirmação. O cofre inteiro é conferido antes de receber, para um arquivo que chega não esconder o sumiço. O app avisa e oferece trazer tudo de volta ou apagar lá também. A confirmação vale só para os arquivos da pergunta. Sem resposta, ela continua valendo, mesmo que alguns voltem ou o app reabra.
- O `schemaVersion` é conferido a cada rodada. Se for maior que o `SCHEMA` de `src/sync/couch.ts`, o app para antes de ler ou gravar qualquer arquivo e pede a atualização. Ele sobe quando uma versão antiga do app não puder mais gravar no mesmo servidor.
- Se a pasta do cofre não for encontrada ou não puder ser lida, a sincronização para.
- O que foi apagado em outro aparelho vai para a lixeira.
- Um caminho recebido do servidor nunca é gravado fora do cofre nem em pastas com ponto.
- Antes de gravar na pasta o que chegou, o aparelho anota no estado o que vai gravar. Se o app cair no meio, ele reconhece o arquivo ao voltar e não o confunde com uma edição feita ali.
- Um arquivo que outro programa prendeu, como uma planilha aberta no Excel, fica para depois, e os outros seguem. O app tenta de novo sozinho.
- Um pedido grande continua enquanto o servidor responder a outros, por mais lenta que seja a internet. Os anexos de mais de 1 MB vão depois das notas.
- Os arquivos que ficam de fora aparecem com o motivo em Configurações, Sincronização.

### Conflitos

Acontecem quando o mesmo arquivo muda em dois aparelhos antes de sincronizar.

| Caso | Solução |
|---|---|
| Nota alterada em trechos diferentes | Junta as duas a partir da última versão em comum |
| Nota alterada no mesmo trecho | Mantém a mais recente e salva a outra como `Nome (conflito AAAA-MM-DD HHmm).md` ao lado |
| Canvas | Junta por cartão, seta e campo. Se o mesmo texto mudou nos dois, vale o canvas mais recente e o outro é salvo como cópia. Se só a posição ou o tamanho divergem, vale o mais recente |
| Imagem ou outro binário | Mantém a mais recente e salva a outra como cópia |
| Dois arquivos novos com o mesmo caminho | Mantém os dois e renomeia um deles |
| Apagado num aparelho e editado no outro | O arquivo editado volta |
| Arquivo num aparelho com o nome de uma pasta do outro | A pasta fica, e o arquivo muda de nome |
| Pastas que só diferem nas maiúsculas ou nos acentos, como `Projetos` e `projetos` | Cada aparelho mantém a sua, com os mesmos arquivos. Renomear a pasta de propósito chega aos outros |
| O mesmo nome com o acento gravado de dois jeitos, como fazem o Windows e o Mac | É tratado como o mesmo nome: os dois textos ficam, e um vira cópia |
| Renomeado por fora para um nome longo demais | Nos outros aparelhos, continua com o nome de antes, e as edições seguem chegando |

As cópias aparecem em Configurações, Sincronização, e são reconhecidas pelo nome. Dá para abrir, descartar ou usar a cópia no lugar do arquivo. Nos dois últimos casos, a versão que sai vai para a lixeira.

## Regras de negócio

- **Salvar:** 800 ms depois da última tecla, e na hora ao trocar de aba, trocar de cofre ou sair. A gravação usa um arquivo temporário e depois troca, para não corromper a nota. A data de criação continua a mesma, com um recurso do Windows explicado em `tempFor`, em `electron/files.ts`. Dentro do OneDrive e de serviços parecidos, ela ainda vira a da última gravação.
- **Arquivo mudou fora do app:** sem edição pendente, a tela atualiza. Com edição pendente, o app pergunta qual versão manter.
- **Renomear ou mover:** atualiza os links `[[ ]]` e `[texto](nota.md)` e os cartões de canvas que apontam para o arquivo.
- **Nomes repetidos:** `[[Nota]]` leva à nota mais perto da raiz do cofre e, se empatar, à primeira em ordem alfabética. Ao atualizar um link, o app usa o caminho completo quando o nome sozinho levaria a outra nota. Um `[[link]]` não aceita `#` no caminho, porque dali em diante é um título: numa pasta com esse sinal no nome, criada fora do app, fica só o nome da nota, e, se ele não bastar, o link não muda e o app avisa.
- **Acentos do Mac:** o Mac pode gravar o acento separado da letra no nome do arquivo. Os links comparam os nomes sem essa diferença.
- **Excluir:** move para `.mynotes/trash/<id>/`, com o caminho de origem e a data em `<id>.json`. Restaurar nunca passa por cima de outro arquivo. Links para a nota ficam sem destino, mas não são apagados.
- **Nomes inválidos:** o app bloqueia caracteres e nomes que o Windows não aceita, como `?` e `CON`.

## Estrutura de pastas

```text
my-notes/
├── src/
│   ├── app/                 # layout, painéis e abas
│   ├── vault/               # regras do cofre: nomes, links, propriedades e texto
│   ├── editor/              # CodeMirror, propriedades e menu /
│   ├── canvas/              # React Flow e JSON Canvas
│   ├── timeline/            # a estrada e os arquivos .timeline
│   ├── base/                # a tabela, os cards, os filtros, as fórmulas e os arquivos .base
│   ├── image/               # a imagem aberta numa aba
│   ├── pdf/                 # o PDF aberto numa aba, com o pdf.js
│   ├── platform/            # a interface entre a tela e o Electron
│   ├── sync/                # cliente do CouchDB e junção de versões
│   ├── ui/                  # o que mais de uma área usa: botões, menus, diálogos e ícones, o arquivo aberto e o desfazer
│   └── theme.css            # cores, tipografia, espaços, cantos, sombras, tempos e camadas
├── electron/                # processo principal, índice e preload
│   ├── handlers/            # o que a tela pode pedir: cofres, arquivos, app e nuvem
│   └── sync/                # o motor da sincronização
├── scripts/                 # testes, medições e ferramentas
├── servidor/                # instala o servidor de sincronização numa VPS
└── docs/                    # esta documentação
```

**Interface:** cada área tem a própria folha de estilo, ao lado do código.

- O que aparece em mais de uma área fica em `src/ui`. Mudar lá muda em todo o app.
- `src/ui` não usa nada de `app`, `canvas`, `timeline` ou `base`, e só `main.tsx` usa `app`.
- **O app (`src/app`):** `App.tsx` junta as partes e desenha a janela. Cada assunto tem o seu módulo: `use-vault-data.ts` (o cofre aberto), `use-file-actions.ts` (criar, mover e excluir), `use-vault-switcher.tsx` (trocar de cofre), `use-tree.ts`, `use-panels.ts`, `use-editor-tools.ts` (o que as telas recebem), `commands.ts` e `menus.ts`. `Screen.tsx` escolhe a tela pelo tipo do arquivo.
- **Canvas, timeline e base** usam o mesmo arquivo aberto (`ui/open-file.ts`), o mesmo desfazer (`ui/open-doc.ts`) e as mesmas regras de teclado (`ui/use-screen-keys.ts`). No canvas e na timeline, cada passo é o conteúdo inteiro de antes. Na base, cada passo sabe como voltar, porque pode ser uma mudança numa página.
- Dentro do texto, o CodeMirror trabalha sem o React. `ui/dom.ts` cria os botões, e `ui/open-menu.tsx` abre o mesmo menu do app.
- Cores, tipografia, espaços, cantos, sombras, tempos de animação e camadas vêm de `theme.css`. As paletas ficam em `vault/colors.ts`. A lista completa e os componentes estão em [Interface](interface.md).

**Processo principal:** `main.ts` só liga as partes.

- `startup.ts` decide de onde vêm os dados do app, antes de tudo.
- `session.ts` guarda o cofre aberto e as filas: uma troca de cofre e uma gravação por vez.
- `open-vault.ts` abre um cofre, com o índice e a pasta observada. `vault-sync.ts` liga a sincronização dele.
- `moving.ts` renomeia, muda de pasta e corrige os links.
- `window.ts` cria a janela e manda os avisos para a tela. `vault-images.ts` entrega as imagens.
