# Instrucoes para assistentes de IA

Este arquivo orienta agentes que executam, mantem ou alteram o Meu Espaco. Leia tambem o [README.md](./README.md), que e a referencia detalhada de funcionalidades, dados, estrutura e fluxos de desenvolvimento.

## Conclusao integral das tarefas

- Trate o pedido do usuario como um objetivo a concluir, nao como convite para fazer apenas uma alteracao isolada ou um prototipo. Integre todas as partes solicitadas nos fluxos existentes, incluindo interface, estado, persistencia, processo principal, preload, estilos, documentacao e empacotamento quando aplicavel.
- Antes de responder, confira o pedido original e valide cada requisito solicitado. Continue trabalhando enquanto houver partes autorizadas e necessarias pendentes; nao encerre com uma promessa de continuar depois, uma lista de itens ainda por fazer ou uma mudanca parcial apresentada como entrega.
- Se houver uma limitacao real, primeiro conclua tudo que puder sem essa dependencia. Entao explique precisamente o bloqueio, o que foi concluido e qual requisito depende da limitacao. Nao invente conclusao nem alegue testes ou validacoes que nao executou.
- Para tarefas de codigo, leia as instrucoes locais, inspecione o fluxo completo antes de editar, integre a solucao, rode as validacoes aplicaveis e revise o diff antes da resposta final. Quando o usuario pedir um executavel ou o fluxo do projeto exigir distribuicao, gere-o e confira os artefatos antes de encerrar.
- Mantenha o foco no objetivo completo do usuario. Nao substitua a implementacao por planejamento, comentarios de andamento ou alteracoes cosmeticas fora do escopo.

## Contexto rapido

- Aplicativo desktop para Windows, feito com Electron e JavaScript sem framework de interface.
- O processo principal e `main.cjs`; a interface principal esta em `index.html` e `renderer/`.
- `package.json` e a fonte da versao usada pelo instalador. Mantenha a versao raiz do `package-lock.json` e a versao documentada no README coerentes ao lancar uma versao.
- Os textos da interface sao em portugues do Brasil. Siga os nomes, estilos e padroes existentes.
- Consulte o README antes de mudar um comportamento documentado, principalmente persistencia, janelas flutuantes e fluxos de arquivos.

## Executar e validar

```powershell
npm install
npm start
```

Para gerar o instalador NSIS do Windows:

```powershell
npm run dist
```

O projeto nao configura atualmente `npm test`. Para alteracoes JavaScript, valide os arquivos modificados com `node --check <arquivo>` e execute `git diff --check`. Para alteracoes visuais ou de comportamento, inicie o app com `npm start` e percorra o fluxo afetado. Gere o instalador quando solicitado para distribuicao, nao como substituto de validacao funcional.

## Mapa do codigo

- `main.cjs`: processo principal Electron; cria janelas, registra IPCs e atalhos globais, abre seletores e arquivos, e valida operacoes do sistema.
- `preload.cjs`: unica ponte entre renderer e Electron. Expoe metodos especificos via `contextBridge`.
- `index.html`: estrutura e estilos da interface principal e dos widgets. Os scripts de `renderer/features/` sao carregados antes de `renderer/app.js`.
- `renderer/app.js`: inicializa contexto compartilhado, persistencia, notificacoes, janelas destacadas e modulos de funcionalidades.
- `renderer/features/`: modulos independentes da interface. Cada arquivo registra sua inicializacao em `window.MeuEspacoFeatures`.
- `browser.html` e `renderer/features/browser.js`: interface propria do navegador flutuante. As paginas web sao exibidas em `WebContentsView` criadas pelo processo principal.
- `background-removal.cjs` e `renderer/features/background-removal.js`: processamento local de imagens/GIFs e interface de pre-visualizacao/edicao.
- `package.json`: scripts, dependencias e configuracao do Electron Builder.
- `README.md`: inventario completo das funcionalidades, campos persistidos, arquitetura e passos detalhados para adicionar widgets e IPCs.

## Arquitetura e convencoes

1. Antes de criar um modulo, procure uma funcionalidade semelhante e reutilize seu padrao. Mantenha a logica da funcionalidade no modulo correspondente, nao em um novo bloco monolitico de `app.js`.
2. Modulos da interface usam o contexto compartilhado (`context.state`, `context.saveState()`, `context.showToast()`, `context.desktop`, `context.onStorage()` e `context.onBeforeUnload()`). Nao substitua o objeto de estado inteiro; preserve campos de outras funcionalidades e sincronize janelas quando necessario.
3. Qualquer acesso ao sistema operacional deve seguir o fluxo estreito `renderer -> preload.cjs -> main.cjs`. Exponha apenas a operacao necessaria, valide origem e argumentos no processo principal e apresente erros relevantes ao usuario.
4. Preserve as protecoes Electron existentes: `contextIsolation: true`, `nodeIntegration: false` e `sandbox: true`. Nunca exponha `ipcRenderer`, `require`, `fs` ou IPC generico ao renderer.
5. Prefira APIs e recursos nativos ja usados no projeto. Evite novas dependencias para tarefas que o codigo atual resolve sem elas.
6. Preserve acessibilidade, estados vazios, cancelamentos e mensagens de erro. Use `textContent` para texto dinamico e siga a sanitizacao existente ao aceitar HTML.
7. Dados em `localStorage` nao sao um cofre: nao persista senhas ou segredos. Arquivos da galeria, notas abertas e PDFs permanecem no computador; guarde referencias/caminhos quando esse for o comportamento existente, sem copiar ou salvar automaticamente os originais.
8. Ao alterar a estrutura de um widget, mantenha coerentes o ID do elemento, o registro em `dashboard.js`, o checkbox, o botao de destacar e os scripts em `index.html`. O README tem o passo a passo completo.

## Janelas flutuantes e midia

- As janelas destacadas reutilizam `index.html`; `?widget=<tipo>` identifica um widget e `?media=<id>` identifica uma janela de midia. O navegador e separado.
- Janelas flutuantes devem continuar limitadas a, no maximo, 65% da largura e da altura da area de trabalho, para nao cobrir a maior parte da tela.
- A bolinha de minimizar e controlada por `desktop:floating-bubble-state`. A inicializacao do renderer deve cobrir tanto `detachedWidget` quanto `detachedMediaId`; nao exiba a bolinha antes do evento de minimizacao.
- GIFs destacados devem preservar a experiencia limpa descrita no README. Teste arrastar, minimizar/restaurar, fechar e o menu contextual sem introduzir controles permanentes sobre a animacao.
- `alwaysOnTop` nao garante sobreposicao em jogos que usam tela cheia exclusiva; isso depende do Windows e do jogo.

## Processamento e limites

- Remocao de fundo deve continuar apresentando pre-visualizacao antes de salvar e nunca sobrescrever o original. GIFs mantem edicoes por quadro e animacao.
- Respeite os limites de entrada existentes para proteger memoria e estabilidade. Consulte a validacao de `background-removal.cjs` antes de alterar formatos ou limites.
- O comparador e independente das notas; mantem suporte a ate tres textos/arquivos e nao altera os arquivos de origem.

## Cuidados com o repositorio

- Verifique `git status` antes de editar. O diretorio pode conter trabalho nao commitado do usuario; integre somente o que for necessario e nunca descarte alteracoes que nao pertencem a tarefa.
- Mantenha as mudancas cirurgicas. Atualize README quando um comportamento, comando ou estrutura documentada mudar.
- `dist/` e saida de build ignorada pelo Git. Nao tente adiciona-la ao controle de versao nem apague instaladores existentes sem pedido explicito.
- Nao crie testes ou scripts genericos apenas para satisfazer uma convencao externa; use os comandos e validacoes reais deste projeto.
