# Meu Espaço

Aplicativo de desktop para Windows com relógio, notas, tarefas, galeria, gerador de senhas, dados de RPG e navegador. A **Aba principal** e **Todas as funcionalidades** exibem os recursos em linhas com os mesmos controles: checkbox para ativar ou desativar o recurso na aba principal e botão **Destacar** para abrir uma janela própria. O botão do navegador é **Abrir**. Desativar um recurso não apaga seus dados. **Destacar todas** abre os componentes e mantém o painel aberto como central de controle. No navegador flutuante, digite um endereço ou termo de pesquisa; apenas páginas HTTP e HTTPS são abertas.

As caixas de seleção controlam quais componentes aparecem na aba principal. As janelas destacadas abrem em primeiro plano e podem ser movidas pelo cabeçalho, minimizadas e redimensionadas pelo canto inferior direito. Use **Mostrar** na lista para restaurar uma janela minimizada. Em **Configurações**, escolha uma imagem de fundo, ajuste o enquadramento e o escurecimento, personalize a cor de destaque e ligue ou desligue o fundo translúcido. O bloco de notas permite negrito, itálico, sublinhado e listas, preservando a formatação. **Salvar** grava no arquivo escolhido anteriormente; na primeira vez, abre o seletor de local. **Salvar como...** permite escolher outro arquivo. O texto também é salvo automaticamente neste dispositivo e, ao fechar o bloco, vai para **Notas guardadas**.

O painel também pode ser aberto no navegador, mas sites não podem manter pop-ups sempre no topo de outros aplicativos nem continuar depois que o navegador fecha. Para usar as janelas independentes, abra o aplicativo Meu Espaço, não o arquivo `index.html`.

## Executar

Instale o [Node.js](https://nodejs.org/) e, nesta pasta, execute:

```powershell
npm install
npm start
```

## Criar atualizador do Windows

```powershell
npm run dist
```

O atualizador será criado na pasta `dist` com a versão no nome. Execute o atualizador da versão mais recente para atualizar a instalação existente; os instaladores das versões anteriores são mantidos.
