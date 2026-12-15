A versão 0.1.0 redesenha a mini janela por completo. A ideia continua a mesma — manter o pedido à vista sem voltar à aba do iFood —, mas agora em uma janela do tamanho de uma notificação, com visual novo, tema escuro, uma previsão que entende rotas com mais de uma entrega e uma saída simples quando o iFood pede uma nova verificação.

## Janela compacta de verdade

- **340 × 98 px** no lugar de 390 × 142 px: cerca de 40% menos área na tela, sem perder nenhuma informação.
- Em uma única leitura: selo da etapa com o logo da loja, status, loja e número do pedido, previsão com legenda ("previsão", "chega ~12:14", "previsão do iFood"), as quatro barras de progresso, entregador (foto, veículo, nome resumido e distância), código de entrega e ações.
- As ações viraram ícones: **atualizar** (com um anel que mostra o tempo até a próxima consulta), **abrir o pedido no iFood** (a marca iFood) e **expandir**.
- O nome do entregador tem prioridade: se o espaço apertar, a distância sai antes do nome ser cortado.
- Avisos ocupam o lugar da linha da loja e nunca ficam cortados; a ação, quando existe, fica na linha de baixo.

## Janela expandida

- O mesmo cabeçalho, maior, seguido de uma linha de contexto (distância, veículo, horário de saída, faixa da loja), das etapas **com os horários recebidos**, do cartão do entregador, do cartão do código de entrega e de um rodapé com o horário da última atualização.
- A altura acompanha o conteúdo. Se novas informações chegam sem um clique (o Chromium só redimensiona a PiP durante um gesto), detalhes secundários se recolhem aos poucos; o próximo clique dentro da janela devolve a altura ideal.
- **Ajustes** reúnem idioma e tema em um painel compacto.

## Visual

- Tipografia do sistema (Segoe UI Variable no Windows), algarismos tabulares em horários e códigos e um conjunto de ícones redesenhado — incluindo moto com baú, bicicleta e carro.
- **Tema claro e escuro.** Por padrão segue o sistema operacional; pode ser fixado em "Claro" ou "Escuro" nos ajustes.
- Animações curtas e funcionais: varredura na barra da etapa atual, pulso no selo enquanto o pedido está ativo, troca suave de status e previsão, entrada de novos blocos e o check animado na entrega. Quem prefere menos movimento no sistema não vê animações.
- O botão na página do iFood também foi atualizado e mostra um ponto verde enquanto a mini janela está aberta.
- **Novo ícone da extensão:** em vez do símbolo genérico de picture-in-picture, a própria mini janela — um cartão flutuando sobre a página, com o selo da etapa, a linha de status e a barra de progresso. O tamanho de 16 px tem um desenho próprio, alinhado à grade de pixels, para continuar nítido na barra do navegador. O de 128 px segue a diretriz da Chrome Web Store (arte de 96 px com 16 px de margem transparente).

## Previsão que entende o trajeto

O iFood permite que o entregador faça outras entregas antes da sua. Antes, a estimativa local era ancorada na saída da loja e podia mostrar o pedido como atrasado enquanto ele seguia normalmente. Agora:

- Se o aviso de "a caminho do seu endereço" chega 5 minutos ou mais depois da saída, a estimativa é **recalculada** a partir desse momento e a janela informa "Entregador com outra entrega na rota". O mesmo aviso aparece quando a própria página do pedido diz que há outra entrega antes.
- Uma **previsão atualizada pelo iFood** depois da saída tem prioridade sobre a estimativa local.
- Uma estimativa local ultrapassada **não vira atraso** enquanto a faixa prometida pela loja ainda vale: a janela mostra a faixa com "trajeto mais longo".
- "Atrasado" só aparece quando todas as promessas conhecidas passaram, e o atraso conta a partir da mais tardia. Sem faixa da loja, a janela mostra há quanto tempo o pedido está em rota, sem acusar atraso.
- **Atraso da loja e do trajeto separados:** se o pedido saiu da loja depois do fim da faixa, a janela diz quantos minutos depois — e o trajeto continua sendo contado normalmente.

Entregas comuns, sem outra parada, continuam exatamente como antes.

## Verificação do iFood e reconexão

Em pedidos longos, com a aba do pedido em segundo plano, o iFood (protegido pela Cloudflare) podia passar a exigir que a página fosse atualizada. A extensão continuava tentando até pausar.

- A extensão agora **reconhece** essa situação (pelo cabeçalho `cf-mitigated` que a Cloudflare usa em desafios, ou por uma página HTML no lugar dos dados) e também uma sessão expirada (401/403).
- Ela **para na primeira recusa**, em vez de repetir quatro vezes uma requisição que não pode dar certo.
- O botão **Reconectar** traz a página do pedido para a frente; o próprio iFood renova a sessão e a mini janela volta a atualizar sozinha. Se isso não bastar em 20 segundos, a opção vira **Recarregar**.
- A extensão não resolve, contorna ou simula verificações e não executa o site em segundo plano. A renovação acontece sempre pela página real, por um clique seu.

Falhas comuns de rede ou do servidor seguem a regra anterior: pausa depois de quatro falhas seguidas.

## Privacidade

A política foi atualizada para esta versão: a extensão passa a guardar também a preferência de tema (`ifood-pip-theme`) e a ler os cabeçalhos técnicos das respostas do iFood para reconhecer verificações. Nenhum dado novo do pedido ou pessoal é coletado; nada é enviado ao desenvolvedor; nenhuma permissão foi adicionada.

## Arquitetura e testes

- Novo modelo de apresentação (`presenter.js`), puro e testado em Node, separado do DOM (`view.js`). Um único DOM atende os dois modos; o CSS foi reescrito do zero com tokens de tema (`theme.js`).
- `session.js` classifica respostas e coordena a reconexão.
- 57 testes de módulo (antes 29) e quatro suítes de navegador revisadas: 30 eventos × 2 modos × 3 idiomas, limites de minutos, combinações de campos, janela curta sem gesto, tema escuro, verificação da Cloudflare, reconexão e recarga.
- As suítes de navegador aceitam `IFOOD_PIP_CHANNEL`, `IFOOD_PIP_EXECUTABLE` e `IFOOD_PIP_EXTENSION` (por exemplo, para validar o ZIP extraído).
- O simulador ganhou um pedido com outra entrega na rota e um botão de verificação simulada.
- As imagens das lojas foram refeitas a partir da interface real (`npm run store-assets`): cinco capturas por idioma (compacto, expandido, trajeto recalculado, tema escuro e idiomas) e blocos promocionais sem texto, em vermelho saturado, conforme as diretrizes da loja.

## Download e instalação

Baixe **ifood-pip-0.1.0-chrome-web-store.zip** na seção **Assets** desta release. Esse é o pacote pronto da extensão; os arquivos automáticos **Source code** incluem o repositório completo.

Para instalação manual no Chrome ou Edge, extraia o ZIP, abra a página de extensões, ative o modo do desenvolvedor e selecione **Carregar sem compactação**. Ao atualizar uma instalação local com o iFood já aberto, recarregue a extensão e a aba do pedido para carregar o novo script.

O pacote contém somente nove arquivos de produção: manifest, script compilado, três ícones, três catálogos de tradução e licença. Não inclui testes, capturas, `test-results`, `store-assets`, simulador ou dependências de desenvolvimento.

**Arquivo:** `ifood-pip-0.1.0-chrome-web-store.zip` · **Tamanho:** 62.187 bytes · **SHA-256:** `998c3c25f48f9c99642237610b7e689205222dd3f794d5d0479eef8157d26cae`.

## Validação

Foram executados 57 testes de módulo e as suítes de navegação, eventos, ciclo completo e recuperação sobre o ZIP extraído, com dados sintéticos: 30 cenários de eventos nos dois modos e nos três idiomas, nomes longos, limites de minutos, janela curta sem gesto, tema escuro, verificação da Cloudflare, reconexão e recarga. O polling real de 60 segundos e a interrupção após fechar a PiP também foram verificados. Isso não representa validação de uma entrega autenticada real no iFood. Detalhes em [tests/VALIDATION.md](../tests/VALIDATION.md).

A publicação no GitHub disponibiliza o pacote para download e não representa uma publicação automática na Chrome Web Store.

[Comparação das alterações entre 0.0.9 e 0.1.0](https://github.com/luannsr12/ifood-pip/compare/0.0.9...0.1.0).
