# Mult-tools

**Versão atual: 1.0.37**

O **Mult-tools** é um painel pessoal para Windows feito com Electron. Ele reúne pequenos recursos — como relógio, notas e tarefas — em uma janela principal. Também permite destacar recursos em janelas flutuantes e manter imagens, GIFs ou vídeos visíveis enquanto você usa outros programas.

Este guia explica como instalar e executar o projeto, como o código está organizado, o que cada parte faz e como desenvolver uma funcionalidade nova.

Para orientações específicas a assistentes de IA que forem executar ou editar o projeto, consulte [AGENTS.md](./AGENTS.md).

## Índice

- [O que o aplicativo faz](#o-que-o-aplicativo-faz)
- [Requisitos e primeiros passos](#requisitos-e-primeiros-passos)
- [Criar o instalador do Windows](#criar-o-instalador-do-windows)
- [Como o projeto está organizado](#como-o-projeto-está-organizado)
- [Como os dados são guardados](#como-os-dados-são-guardados)
- [Detalhes de cada funcionalidade](#detalhes-de-cada-funcionalidade)
- [Como adicionar uma funcionalidade](#como-adicionar-uma-funcionalidade)
- [Como adicionar uma ação do Electron](#como-adicionar-uma-ação-do-electron)
- [Verificações antes de terminar uma alteração](#verificações-antes-de-terminar-uma-alteração)
- [Dicas para resolver problemas](#dicas-para-resolver-problemas)

## O que o aplicativo faz

Na **Aba principal** aparecem os recursos escolhidos pelo usuário. A aba **Todas as funcionalidades** lista os recursos disponíveis; nela é possível marcar quais aparecem na aba principal e abrir um recurso em uma janela própria. O botão **Destacar todas** abre várias janelas flutuantes, mantendo o painel disponível para controle.

O aplicativo também pode abrir o painel em um navegador, mas essa versão não tem acesso às janelas especiais do Windows: por exemplo, um site não consegue manter um widget sempre acima de outros programas depois que o navegador fecha.

### Recursos incluídos

| Recurso | O que faz |
| --- | --- |
| Relógio | Mostra a hora, a data e o fuso horário do dispositivo. |
| Bloco de notas | Edita notas e arquivos de texto/código, visualiza DOCX e pode ser minimizado para uma bolinha flutuante. O último arquivo de texto ou Word aberto é lembrado. |
| Leitor de PDF | Abre PDFs em uma tela própria, pode ser destacado em uma janela flutuante e lembra o último arquivo para reabri-lo. |
| Comparar códigos | Compara textos colados/digitados ou pares de dois ou três arquivos de texto/código em uma tela própria, sem alterar os originais. |
| Remover fundo | Mostra a prévia antes de salvar e permite editar com pincéis cada quadro de um GIF animado, preservando a animação. |
| Tarefas | Permite adicionar tarefas, marcá-las como concluídas e removê-las. |
| Galeria | Abre imagens, GIFs e vídeos escolhidos no computador. Arraste o GIF flutuante para mover ou use o canto inferior direito para redimensionar. O GIF inteiro se ajusta à janela mantendo a proporção. Use o menu do botão direito para fechar. A posição e o tamanho são recuperados ao reabrir. |
| Gerador de senhas | Cria senhas de 8 a 128 caracteres, com opções de maiúsculas, minúsculas, números e símbolos. |
| Dados de RPG | Rola dados de 4, 6, 8, 10, 12, 20 ou 100 lados, individualmente ou em grupos de até 20. |
| Aparência | Permite escolher imagem de fundo, enquadramento, escurecimento, cor de destaque, tema claro/escuro e transparência dos widgets. |
| Busca de funcionalidades | Filtra a lista da aba **Todas as funcionalidades** pelo nome e pela descrição, sem diferenciar acentos. |
| Atalhos globais | Permite configurar uma combinação de teclado por funcionalidade para abri-la mesmo quando o Mult-tools está em segundo plano. |
| Painel e janelas | Controla as abas, a visibilidade dos recursos e suas janelas flutuantes. Widgets como o bloco de notas podem ser reduzidos a uma bolinha clicável no canto da tela. Também configura o atalho para fechar as janelas. |
| Navegador flutuante | Abre páginas HTTP/HTTPS em abas, pesquisa na web e oferece voltar, avançar e recarregar. Permite guardar sites padrão e atalhos globais por site. |
| Personagem companheiro | Exibe um companheiro sem bloquear cliques, com até cinco estados PNG, falas ilimitadas, importação JSON, pontos de toque e imagens PNG de comidas ou itens favoritos. Reações podem ser ligadas às ferramentas, aos cumprimentos por horário e, com consentimento, a Steam, VS Code, bloco de notas e abas anônimas. |

As janelas de imagens e GIFs usam a prioridade de tela do Electron para tentar permanecer sobre outras janelas. Alguns jogos em **tela cheia exclusiva** podem ignorar qualquer janela sobreposta; esse comportamento depende do jogo e do Windows.

## Requisitos e primeiros passos

Instale uma versão atual do [Node.js](https://nodejs.org/), que também instala o `npm`. Depois, abra um terminal nesta pasta do projeto e execute:

```powershell
npm install
npm start
```

`npm install` baixa as dependências descritas no `package.json` e no `package-lock.json`. `npm start` inicia o aplicativo Electron apontando para `main.cjs`.

Para desenvolver, altere os arquivos do projeto e reinicie o aplicativo com `npm start` para conferir o resultado. O projeto não define atualmente um comando `npm test`.

## Criar o instalador do Windows

Com as dependências instaladas, execute:

```powershell
npm run dist
```

O Electron Builder gera o instalador NSIS na pasta `dist`, com nome parecido com `Mult-tools 1.0.37.exe`. A versão no nome vem do campo `version` em `package.json`; aumente esse campo antes de gerar uma nova versão para que o arquivo tenha o número correto.

## Como o projeto está organizado

```text
Multi-tools/
├── index.html                 # Interface principal, estrutura dos widgets e estilos
├── browser.html               # Interface da janela do navegador flutuante
├── background-removal.cjs     # Processamento local de imagens e quadros de GIF
├── main.cjs                   # Processo principal do Electron e janelas do aplicativo
├── preload.cjs                # Ponte segura entre a interface e o Electron
├── renderer/
│   ├── app.js                 # Inicialização, estado compartilhado e integração dos módulos
│   └── features/
│       ├── appearance.js      # Tema, fundo, cor de destaque e transparência
│       ├── background-removal.js # Interface para remover fundo de imagens e GIFs
│       ├── browser.js         # Controles da janela de navegação
│       ├── clock.js           # Relógio, data e fuso horário
│       ├── code-compare.js    # Comparador independente de dois ou três códigos
│       ├── dashboard.js       # Abas, visibilidade e janelas de widgets
│       ├── dice.js            # Dados de RPG
│       ├── feature-search.js  # Pesquisa na lista de funcionalidades
│       ├── media.js           # Galeria e mídia flutuante
│       ├── notes.js           # Notas e arquivos de texto/Word
│       ├── password.js        # Geração e cópia de senhas
│       ├── pdf.js             # Leitor de PDF independente
│       ├── shortcuts.js       # Configuração de atalhos globais para widgets
│       └── tasks.js           # Lista de tarefas
└── package.json               # Scripts, dependências e configuração do instalador
```

### As três partes do aplicativo

1. **Interface (renderer):** `index.html` contém o HTML e os estilos da interface principal. Os arquivos de `renderer/features/` implementam as interações. O `renderer/app.js` prepara os serviços compartilhados e inicializa os módulos. A página `browser.html` usa seu próprio script, `renderer/features/browser.js`.
2. **Processo principal (Electron):** `main.cjs` cria e controla as janelas, escolhe arquivos, salva o arquivo das notas, acessa a área de transferência, registra o atalho global e controla a janela do navegador. É também onde as operações do sistema operacional devem ser validadas.
3. **Ponte segura (preload):** `preload.cjs` expõe à interface um conjunto pequeno e explícito de funções por meio de `contextBridge`. A interface não recebe acesso direto a Node.js.

As janelas destacadas de widgets reutilizam `index.html`, informando qual widget mostrar na query string. A janela do navegador usa `browser.html` e uma área de conteúdo web separada.

### Como os módulos de funcionalidade se conectam

Cada módulo de `renderer/features/` registra uma função em `window.MeuEspacoFeatures`. Por exemplo, `clock.js` registra `MeuEspacoFeatures.clock`. Os arquivos de funcionalidade são carregados como scripts clássicos no final de `index.html`; por isso, devem aparecer **antes** de `renderer/app.js`.

O ponto de entrada `renderer/app.js` cria um objeto `context` e o entrega aos módulos. Ele contém as referências aos elementos e áreas compartilhadas da interface, o estado atual, `saveState()`, `showToast()` e, no aplicativo Electron, `desktop` — a API disponibilizada pelo preload. Também fornece `onStorage()` e `onBeforeUnload()` para módulos que precisam reagir à sincronização ou ao fechamento da janela.

Use esse contexto em vez de criar outra forma de persistência, notificações ou acesso ao Electron. Os módulos devem cuidar principalmente da lógica de sua própria funcionalidade.

## Como os dados são guardados

- O estado geral do aplicativo fica no `localStorage` do aplicativo, sob a chave `meu-espaco-v1`. O `renderer/app.js` lê o estado ao iniciar e oferece `context.saveState()` para persistir alterações.
- Ao iniciar o Mult-tools, arquivos ausentes da pasta de dados antiga (`meu-espaco`/`Meu Espaço`) são mesclados na pasta nova do aplicativo. Isso preserva o estado do `localStorage`, notas, PDF recente, sites salvos e outras preferências quando o nome do aplicativo muda; arquivos que já existem na pasta nova não são sobrescritos.
- As janelas do mesmo aplicativo notificam umas às outras quando o `localStorage` muda. Os módulos podem registrar uma função com `context.onStorage()` para atualizar a interface ao receber essas mudanças.
- As notas também são mantidas no estado do aplicativo. Sem um arquivo de texto aberto, **Salvar** exporta a nota como HTML; ao editar um arquivo de texto ou código, **Salvar** grava as alterações no arquivo aberto e **Salvar como...** permite escolher outro caminho.
- O último arquivo de texto ou DOCX aberto pelo bloco de notas tem seu caminho guardado na pasta de dados do Electron. Ao iniciar o app, ele é lido novamente do arquivo original. O texto aberto não é salvo automaticamente no app nem no arquivo; **Salvar** grava as alterações no computador, e ao fechar ou trocar de arquivo o app permite descartar alterações pendentes.
- O último PDF aberto no **Leitor de PDF** tem seu caminho guardado separadamente e é carregado novamente ao iniciar o app. O PDF permanece no computador; o aplicativo não cria uma cópia.
- O bloco de notas abre formatos comuns de texto e código para edição. Arquivos DOCX são pré-visualizados dentro do aplicativo; outros formatos são enviados ao programa padrão do Windows.
- O comparador é independente do bloco de notas e aceita dois ou três arquivos de texto/código, com até 5 MB cada. Com três arquivos, escolha qual par quer ver; os originais são somente leitura.
- Também é possível colar ou digitar até três textos no comparador; cada conteúdo tem limite de 5 MB e não é salvo pelo aplicativo.
- As janelas flutuantes de funcionalidades, navegador e mídia ficam limitadas a 65% da largura e da altura da área de trabalho, para não cobrirem a maior parte da tela.
- Ao destacar o bloco de notas, o botão de minimizar o transforma em uma bolinha redonda no canto inferior direito da tela. Ela fica sempre visível, pode ser arrastada e reabre a janela ao ser clicada.
- A galeria guarda referências (`filePath` e `fileUrl`) para os arquivos selecionados; os arquivos novos não são copiados para a pasta do aplicativo. Os arquivos adicionados e as janelas de mídia abertas são restaurados na próxima execução. Se o original for movido ou apagado, selecione-o novamente. O aplicativo ainda consegue ler registros antigos que foram armazenados na antiga IndexedDB.
- Os sites salvos pelo navegador ficam em `browser-sites.json` na pasta de dados do usuário do Electron. Cada site pode ser marcado para abrir em uma aba ao abrir o navegador e pode ter seu próprio atalho global. O navegador abre no máximo 20 sites salvos.
- Os atalhos globais das funcionalidades ficam no estado local do aplicativo; o processo principal registra as combinações com a API de atalhos do Electron. Uma tecla só pode ser atribuída a uma ação, e combinações já usadas pelo Windows ou por outro programa não podem ser registradas.
- Na versão aberta em um navegador, arquivos da galeria escolhidos pelo seletor ficam disponíveis apenas naquela sessão. O navegador também não oferece as mesmas capacidades de janelas flutuantes do aplicativo Electron.
- Não guarde senhas ou outros segredos no estado. O estado local do aplicativo não é um cofre de credenciais.

Ao adicionar um campo persistente, escolha um nome específico para ele, defina um valor inicial apenas quando o campo estiver ausente e chame `context.saveState()` após alterá-lo. Não substitua o objeto `context.state` inteiro: outras funcionalidades também guardam dados nele.

## Detalhes de cada funcionalidade

### Relógio — `renderer/features/clock.js`

Atualiza os elementos `clock-time`, `clock-date` e `timezone` imediatamente e depois a cada segundo. Usa `Intl.DateTimeFormat` para apresentar os dados em português e respeitar o fuso horário do sistema.

### Bloco de notas — `renderer/features/notes.js`

Edita o elemento `note` e guarda o texto e a versão formatada nos campos `note` e `noteHtml` do estado. A formatação aceita negrito, itálico, sublinhado, títulos e listas. O HTML é filtrado antes de ser guardado ou colado, para remover tags e atributos que não fazem parte da formatação permitida.

No aplicativo Electron, **Abrir arquivo** carrega formatos comuns de texto e código para edição; **Salvar** grava no caminho originalmente selecionado e **Salvar como...** permite escolher outro. DOCX é convertido para HTML pelo Mammoth e filtrado antes de ser exibido. Outros formatos são encaminhados ao programa padrão do Windows. PDFs são abertos na funcionalidade independente **Leitor de PDF**.

Se nenhum arquivo de texto estiver aberto, os botões de salvar exportam a nota como HTML pela API `desktop.saveNoteFile()`.

Ao minimizar a janela destacada do bloco de notas, o processo principal guarda seu tamanho e posição, reduz a janela a uma bolinha sempre no topo e permite arrastá-la dentro dos limites da tela. Clicar nela restaura a janela original. Ao fechar a janela destacada, o conteúdo atual continua sendo movido para `savedNotes`, de onde pode ser reaberto.

### Leitor de PDF — `renderer/features/pdf.js`

O leitor de PDF é uma funcionalidade própria, disponível em **Todas as funcionalidades**, e não faz parte do bloco de notas. **Abrir PDF** usa o seletor de arquivos do Windows e mostra o documento em um leitor incorporado. É possível ativá-lo na aba principal ou destacá-lo em uma janela flutuante; o último caminho é lembrado para a próxima execução. O arquivo original não é editado nem copiado para o aplicativo.

### Comparar códigos — `renderer/features/code-compare.js`

O comparador é uma funcionalidade independente na lista **Todas as funcionalidades** e pode ser ativado na aba principal ou destacado em sua própria janela. Compare textos digitados/colados ou selecione dois ou três arquivos de texto/código; cada conteúdo tem limite de 5 MB. Com três entradas, o seletor escolhe qual par comparar; cada comparação mostra duas colunas alinhadas e destaca linhas removidas e adicionadas. Os textos não são salvos e os arquivos não são editados.

### Remover fundo — `renderer/features/background-removal.js`

Escolha uma imagem PNG, JPG, GIF, WebP ou BMP. Clique na prévia para capturar a cor do fundo, ajuste a tolerância e gere uma prévia local. Nada é salvo até clicar em **Salvar imagem**. Em **Editar imagem** ou **Editar quadro a quadro**, a galeria mostra todos os quadros; selecione um para apagar sobras ou restaurar áreas do original somente naquele quadro. Depois de pintar, clique em **Ver prévia editada** para aplicar os ajustes e conferir a imagem/GIF real; salvar fica desativado enquanto houver edições ainda não aplicadas. Use **×** para retirar a imagem da tela sem apagar o arquivo original. É possível ajustar o tamanho do pincel, desfazer a última pincelada ou limpar as edições do quadro selecionado. O original nunca é sobrescrito; imagens estáticas são salvas como PNG transparente e GIFs permanecem animados, com a transparência limitada pelo formato GIF. O processamento usa Sharp e recusa imagens/animações acima de 80 milhões de pixels combinados para evitar consumo excessivo de memória.

### Tarefas — `renderer/features/tasks.js`

Guarda uma lista no campo `tasks`. Cada item tem texto e um indicador `done`. Ao marcar ou remover um item, o módulo persiste a lista e redesenha `task-list`. Também atualiza a lista quando recebe alterações feitas em outra janela.

### Galeria — `renderer/features/media.js`

No aplicativo desktop, clique em **Ver GIF** para reproduzir uma prévia na Galeria. Os GIFs destacados são desenhados na mesma janela transparente, com uma área de interação por GIF. Cada um mantém o ritmo gravado no arquivo. Arraste para mover, use o canto inferior direito para redimensionar ou abra o menu de contexto para fechar um GIF. Em **Atalhos globais**, configure **Mostrar ou ocultar GIFs flutuantes** para alternar a visibilidade do grupo.

### Memória RAM

A aba **Memória RAM** mostra o conjunto residente reportado pelos processos do Electron. Arraste os controles ou digite uma meta em MiB para o aplicativo ou para cada ferramenta com medição disponível. As metas ficam salvas nas preferências e destacam o consumo quando atingidas. Use `0` para desligar um aviso. Os processos sem medição isolada aparecem em conjunto no painel ou em **Processos compartilhados**, e as metas deixam todas as ferramentas e animações rodando.

No aplicativo Electron, chama `desktop.chooseMediaFiles()` para abrir o seletor nativo e armazena referências aos arquivos selecionados. A galeria não copia os arquivos de mídia para o aplicativo. Cada janela de mídia guarda posição e tamanho na pasta de dados do aplicativo ao fechar. O GIF pode ser movido pela animação e redimensionado pelo canto inferior direito. Use o menu do botão direito ou `Esc` para fechar. No navegador, a posição dos adesivos dentro do painel fica em `looseMedia`.

No modo de navegador, os arquivos ficam em memória durante a sessão. O módulo também mantém compatibilidade para ler ou remover itens importados por versões antigas que usavam IndexedDB.

### Gerador de senhas — `renderer/features/password.js`

Cria a senha com números aleatórios criptograficamente seguros, fornecidos pelo helper `context.secureRandomInt()` em `renderer/app.js`. O usuário pode escolher os grupos de caracteres e o tamanho, dentro dos limites aceitos. A cópia usa a API `desktop.copyText()` no aplicativo ou a Clipboard API do navegador.

### Dados de RPG — `renderer/features/dice.js`

Valida o tipo e a quantidade dos dados, e usa o mesmo helper seguro de números aleatórios. Apresenta os resultados individuais e a soma.

### Aparência — `renderer/features/appearance.js`

Aplica ao painel o tema, o fundo, a imagem, o enquadramento, o escurecimento, a cor de destaque e a transparência. Suas preferências ficam no estado compartilhado. No Electron, a imagem de fundo é selecionada como arquivo do computador; no navegador, é lida como imagem local.

Esse módulo devolve algumas funções e referências de que o painel precisa: `applyPreferences()` e `transparencyToggle`. `renderer/app.js` coloca essas referências no contexto para que `dashboard.js` possa usá-las.

### Painel — `renderer/features/dashboard.js`

Controla as abas e movimenta os elementos de widget entre `main-widget-grid` e `all-widget-grid`, de acordo com `mainWidgets`. No Electron, usa `desktop` para abrir, trazer à frente ou devolver janelas flutuantes. Também controla o atalho de fechamento e as opções específicas de desktop.

### Busca de funcionalidades — `renderer/features/feature-search.js`

Filtra os cartões `.feature-row` na aba **Todas as funcionalidades** enquanto o usuário digita. A busca considera o nome e a descrição, ignora diferenças entre maiúsculas/minúsculas e normaliza acentos. O módulo só controla a lista e não altera as funcionalidades ou os dados delas.

### Atalhos globais — `renderer/features/shortcuts.js`

Mostra em **Configurações** uma lista independente de atalhos para relógio, notas, tarefas, galeria, senhas, dados, leitor de PDF, comparador de códigos e navegador. O usuário clica no campo de um recurso, pressiona uma combinação com modificador (Ctrl, Alt, Shift ou Win) e salva. O módulo persiste as escolhas e pede ao processo principal para registrar cada uma. Ao acionar o atalho, o aplicativo abre a janela do recurso; o atalho do navegador abre os sites padrão.

As combinações são globais do sistema, não apenas teclas de navegação internas. Elas podem falhar se outro programa já as estiver usando. O atalho para fechar as janelas flutuantes também participa das verificações de conflito.

### Personagem companheiro — `renderer/features/character.js`

O personagem usa o campo `character` do estado compartilhado. `sprites` aceita um PNG para cada estado (`feliz`, `neutro`, `triste`, `bravo` e `extra`), `phrases` mantém listas ilimitadas por estado, `eventPhrases` mantém listas por evento, `touchPoints` guarda os traços do pincel em coordenadas percentuais e falas de toque, e `foods` guarda referências dos PNGs favoritos como dados locais. A camada visual usa `pointer-events: none`, então não intercepta cliques no painel; apenas as áreas de toque configuradas recebem cliques intencionais.

O balão pode ficar acima, abaixo, à esquerda ou à direita do personagem. Uma fala de minuto é disparada a cada 60 segundos, usando a lista do evento `minuto`, as falas do estado ou uma fala padrão. Abrir e fechar a janela do relógio também dispara os eventos `relogio_aberto` e `relogio_fechado`.

O botão **Importar falas JSON** aceita listas por estado e, opcionalmente, `eventPhrases`, `events` ou `eventos`. O consentimento para detectar atividade externa é separado e explícito. Quando permitido, o processo principal consulta somente o nome e a linha de comando da janela em primeiro plano para reconhecer Steam, VS Code, bloco de notas e navegadores em modo anônimo; sem consentimento, nenhuma consulta é feita.

### Navegador — `renderer/features/browser.js`

É carregado apenas por `browser.html`. Valida o endereço digitado e pede ao processo principal para navegar, voltar, avançar, recarregar, abrir e selecionar abas. Endereços são limitados a HTTP e HTTPS; texto que não parece endereço é tratado como pesquisa.

No botão **Sites**, o usuário pode cadastrar até 20 sites, escolher quais abrem automaticamente ao abrir a janela do navegador e atribuir um atalho global a cada site. O processo principal persiste esses dados na pasta de usuário, valida URLs e atalhos e usa um `WebContentsView` por aba. As abas padrão abrem na ordem salva; um atalho de site abre esse endereço em uma aba e traz o navegador para frente.

### Integração Electron — `main.cjs` e `preload.cjs`

`main.cjs` cria as janelas do painel, dos widgets, da mídia e do navegador. Também valida e persiste sites salvos e mantém o registro central dos atalhos globais para evitar combinações duplicadas. Os canais IPC são registrados ali com `ipcMain.handle()` ou `ipcMain.on()`. `preload.cjs` expõe wrappers correspondentes por meio de `window.meuEspacoDesktop`.

Por exemplo, a interface chama `desktop.chooseMediaFiles()`; o preload encaminha a solicitação pelo canal `desktop:choose-media-files`; e `main.cjs` abre o seletor do sistema e devolve somente os dados necessários. O código de interface não deve importar `electron`, `fs` ou outros módulos Node diretamente.

## Como adicionar uma funcionalidade

Há dois casos: uma funcionalidade interna simples e um novo widget que também aparece em **Todas as funcionalidades** e pode ser destacado. A sequência abaixo descreve um widget completo.

### 1. Escolha um nome e localize os pontos de integração

Use um identificador curto, em inglês e sem espaços, como `focusTimer`. Mantenha nomes de arquivos, registro JavaScript e valor `data-widget`/checkbox consistentes. Antes de alterar o painel, procure um widget parecido e siga seu padrão.

### 2. Crie o módulo JavaScript

Crie `renderer/features/focusTimer.js` e registre a função no padrão já usado pelos demais módulos:

```js
(function () {
  "use strict";

  window.MeuEspacoFeatures = window.MeuEspacoFeatures || {};
  window.MeuEspacoFeatures.focusTimer = function (context) {
    var output = document.getElementById("focus-timer-output");

    function render() {
      var seconds = Number(context.state.focusTimerSeconds) || 0;
      output.textContent = String(seconds);
    }

    render();
    context.onStorage(render);
  };
}());
```

Esse exemplo só ilustra a forma de conectar um módulo. Um recurso real deve implementar suas ações, validação, estados vazios e mensagens de erro relevantes. Não use IDs genéricos que possam colidir com outras partes da página.

### 3. Adicione a estrutura da interface

Em `index.html`, adicione:

1. Uma linha de descrição em **Todas as funcionalidades**, com um checkbox `main-widget-toggle` cujo `value` seja `focusTimer` e um botão `widget-popout-toggle` com `data-widget="focusTimer"`.
2. O HTML do widget dentro de `all-widget-grid`, com o ID `focusTimer-widget`. O painel movimenta esse elemento para a aba principal quando o usuário ativa o checkbox.
3. IDs para os controles usados pelo JavaScript, como `focus-timer-output`.

Use classes e atributos acessíveis dos widgets existentes, incluindo `type="button"` nos botões que não enviam formulários, rótulos para campos e `aria-label` quando o texto visível não explicar a ação.

### 4. Carregue e inicialize o módulo

No final de `index.html`, inclua o script do novo módulo **antes** do ponto de entrada:

```html
<script src="renderer/features/focusTimer.js"></script>
<script src="renderer/app.js"></script>
```

Em `renderer/app.js`, inicialize o módulo junto com os demais:

```js
features.focusTimer(context);
```

A ordem deve respeitar as dependências: no padrão atual, `appearance.js` é inicializado antes de `dashboard.js`, pois o painel recebe algumas referências de aparência.

### 5. Conecte-o ao painel

Em `renderer/features/dashboard.js`, inclua `focusTimer` em `widgetKinds` e uma descrição legível em `widgetNames`. O nome usado em `widgetKinds` precisa coincidir com o prefixo do ID `focusTimer-widget`, com `value` da checkbox e com `data-widget`.

Se o recurso deve aparecer por padrão na aba principal, ajuste a lista inicial usada quando `mainWidgets` ainda não existir. Não altere a seleção existente de quem já usa o aplicativo.

### 6. Decida se ele precisa de uma janela própria

Se deve funcionar como widget destacado no **aplicativo Electron**, atualize também a lista `widgetKinds` e as dimensões padrão `windowOptions` em `main.cjs`. Consulte a implementação de um widget existente: janelas destacadas reutilizam o painel com um parâmetro `widget`.

Um recurso que não precisa ser destacado não deve ser adicionado à lista de janelas só por conveniência. Navegador e mídia têm fluxos especiais e exigem integração adicional; use-os como referência somente se o recurso realmente precisar desse comportamento.

### 7. Guarde estado e trate sincronização

Se a funcionalidade precisa persistir dados, use campos próprios em `context.state`, por exemplo `context.state.focusTimerSeconds`. Preserve os outros campos e chame `context.saveState()` após a alteração. Se o widget pode estar aberto em mais de uma janela, registre `context.onStorage()` e atualize a interface ao receber mudanças.

Se criar listeners ou recursos que precisam de limpeza ao fechar uma janela, use `context.onBeforeUnload()`. Evite criar timers repetidos ao renderizar novamente: crie-os uma vez na inicialização e limpe-os quando apropriado.

## Como adicionar uma ação do Electron

Para operações que precisam do sistema operacional — abrir um seletor, escrever um arquivo ou controlar uma janela — siga estas etapas:

1. Declare uma função estreita e específica em `preload.cjs`, usando `ipcRenderer.invoke()` ou `ipcRenderer.send()`.
2. Registre o canal correspondente em `main.cjs` com `ipcMain.handle()` ou `ipcMain.on()`.
3. Valide o remetente e todos os argumentos no processo principal. Use as funções de validação de origem existentes quando aplicável.
4. No módulo de interface, chame somente a função disponibilizada por `context.desktop` e trate falhas com uma mensagem clara.

Não exponha `ipcRenderer` inteiro, `require`, `fs` ou acesso genérico ao sistema para o renderer. `main.cjs` configura `contextIsolation`, `sandbox` e `nodeIntegration: false`; preserve essas proteções ao adicionar funcionalidades.

## Verificações antes de terminar uma alteração

1. Execute `npm start` e percorra o comportamento novo na interface.
2. Confira o caso normal, campos vazios ou inválidos, cancelamento e falha da operação quando aplicável.
3. Se alterar um widget, teste tanto na aba principal como na aba **Todas as funcionalidades** e, se suportado, na janela destacada.
4. Se alterar dados compartilhados, abra mais de uma janela e confira a sincronização.
5. Se adicionar ou alterar a integração Electron, verifique também os limites de segurança e as permissões do canal IPC.
6. Antes de distribuir, execute `npm run dist` e confirme o instalador criado em `dist`.

Não há um comando de testes automatizados configurado no `package.json` atualmente; a validação de interface precisa ser feita manualmente até que testes sejam adicionados.

## Dicas para resolver problemas

- **O módulo não inicializa:** confira o caminho e a ordem do `<script>` em `index.html`, a grafia do registro `window.MeuEspacoFeatures` e a chamada em `renderer/app.js`. Verifique o console do DevTools.
- **O elemento aparece como inexistente:** confirme que o ID usado por `getElementById()` corresponde exatamente ao ID em `index.html`.
- **O widget não aparece na aba principal:** confira `widgetKinds`, `mainWidgets`, o valor do checkbox e se o elemento com ID `<tipo>-widget` está dentro de `all-widget-grid`.
- **O botão de janela flutuante não funciona:** confira os registros em `dashboard.js`, `main.cjs` e a função correspondente exposta em `preload.cjs`.
- **A imagem da galeria deixou de carregar:** o arquivo original pode ter sido movido, renomeado ou apagado; selecione-o novamente.
- **Uma janela não fica acima de um jogo:** jogos em tela cheia exclusiva podem bloquear sobreposições do Windows; teste o modo de janela sem bordas do jogo.

## Licença e distribuição

O projeto está configurado como privado em `package.json`. Consulte o responsável pelo repositório antes de publicar ou redistribuir o aplicativo.
