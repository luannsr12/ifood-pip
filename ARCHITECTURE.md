# Desenvolvimento do iFood PiP

## Conceito

O iFood PiP existe para uma única coisa: **manter o pedido à vista** sem que a pessoa precise voltar à aba do iFood ou ao celular. A janela é uma comodidade — do tamanho de uma notificação, sempre por cima, atualizada sozinha — e nunca pede dados, login ou chaves: usa apenas a sessão que já está aberta no site. Toda decisão de interface e de regra parte disso: densidade de informação alta, espaço mínimo, nenhuma informação inventada.

## Organização

O manifest executa `content.js` no mundo `MAIN`, em `document_start`, nas páginas de `https://www.ifood.com.br/*`. A inicialização precisa preceder a navegação interna da página inicial até o pedido: limitar o match a `/pedido/*` deixava o script ausente no documento SPA e exigia F5. O botão e a abertura da PiP continuam restritos a `/pedido/<id>/acompanhar`. A observação de `fetch` e XHR permanece no mesmo contexto, antes das primeiras consultas do pedido. Credenciais continuam apenas em memória.

| Fonte | Responsabilidade |
| --- | --- |
| `src/app.js` | Inicialização, composição dos módulos, navegação, tamanhos e ciclo de vida da PiP |
| `src/launcher.js`, `src/launcher.css` | Botão da página e feedback no Shadow DOM |
| `src/traffic.js` | Observação de fetch/XHR, captura de detalhes, repetição autenticada e recusas do próprio site |
| `src/polling.js` | Um único timer na PiP, exclusão de consultas simultâneas, orçamento de falhas e pausa por sessão recusada |
| `src/session.js` | Classificação de respostas (Cloudflare, sessão, limite, servidor) e o fluxo de reconexão |
| `src/order.js` | Normalização, conciliação de etapas, distâncias, linha do tempo e resumo de eventos |
| `src/page.js` | Leitura complementar do DOM do iFood |
| `src/arrival.js` | Regras de previsão, recálculo de percurso e separação entre atraso da loja e do trajeto |
| `src/visibility.js` | Regras de visibilidade de cada informação conforme os eventos |
| `src/presenter.js` | Modelo de apresentação puro: o que cada modo mostra, sem DOM |
| `src/view.js` | DOM único da PiP, renderização a partir do modelo e encaixe progressivo |
| `src/pip.css`, `src/theme.js`, `src/icons.js` | Layouts compacto/expandido, tokens dos temas claro/escuro e ícones |
| `src/preferences.js` | Preferências locais validadas (idioma, tema) e tolerância a storage indisponível |
| `src/i18n.js`, `src/format.js` | Mensagens, interpolação e formatação com Intl |

Cada módulo recebe suas dependências explicitamente. Existe um estado de sessão privado, criado pela inicialização; regras de eventos não acessam esse estado. Não há objetos adicionados ao escopo global, mensagens entre mundos ou dependências de frameworks.

A interface segue três camadas: `arrival.js` calcula fatos (faixa, minutos, origem da previsão, atrasos), `presenter.js` decide o que é exibido em cada modo e idioma, e `view.js` apenas aplica esse modelo ao DOM. Assim, as regras de exibição são testadas em Node, sem navegador.

## Build e Manifest V3

`node scripts/build.cjs` gera um único script clássico estático, com um pequeno carregador local de módulos CommonJS. Não há `eval`, importações dinâmicas, servidor ou dependências de build. Isso evita presumir suporte a módulos ES no carregamento declarativo de content scripts.

Os três catálogos e o CSS são incorporados no pacote. `_locales` é a única fonte editável de traduções; o build apenas gera a cópia distribuída. Não é necessário expor arquivos com `web_accessible_resources`, buscar traduções pelo site ou solicitar permissões. `chrome.i18n.getMessage()` continua sendo usado implicitamente pelo manifest para nome/descrição; a interface usa os catálogos para permitir escolher outro idioma.

Depois de editar fontes, execute:

```sh
npm run build
npm test
npm run check
git diff --check
```

O pacote gerado é versionado para permitir carregar a extensão sem ferramentas de desenvolvimento. `npm run check` detecta pacote desatualizado.

## Internacionalização

Adicione a mesma chave semântica aos três `_locales/*/messages.json`, no formato Chrome `{ "message": "..." }`. Mensagens dinâmicas usam placeholders nomeados como `$count$` e a declaração Chrome `placeholders` correspondente. Consuma com `t('pip_expand')` ou `t(message('order_arrives', {count: 5}))`. Use `textContent` para inserir conteúdo dinâmico.

O idioma padrão é português brasileiro. Preferências válidas anteriores (`pt`, `en`, `es`) são preservadas. Mensagens ausentes no idioma selecionado caem em português; os testes exigem catálogos completos. As durações usam a unidade invariável `min`. Horários e números são formatados separadamente, com Intl e o locale escolhido.

As expressões em português que permanecem em `page.js` e `order.js` (`readPageStatus`, `readOtherDelivery`) são contratos de reconhecimento da página do iFood, não traduções de interface. Nomes, códigos e dados do serviço não são traduzidos. Eventos e consultas guardam timestamps numéricos, formatados somente na apresentação.

## Interface

### Modos

A PiP sempre abre no **modo compacto**, sem restaurar o modo da abertura anterior.

- **Compacto — 340 × 98 px.** Uma "notificação": selo da etapa (com o logo da loja no canto), status curto, loja e número do pedido; à direita, a previsão e sua legenda; abaixo, as quatro barras de progresso; na última linha, o entregador (foto, veículo no selo, nome resumido e distância) ou o último horário de atualização, o código de entrega em uma pílula e as ações (atualizar, abrir o pedido no iFood, expandir). A altura é fixa porque o Chromium só redimensiona a PiP durante um gesto: toda informação que chega depois cabe na mesma grade. O nome do entregador tem prioridade sobre a distância, que é ocultada quando o nome seria cortado.
- **Expandido — 360 px de largura, altura natural.** O mesmo cabeçalho, maior, seguido da linha de contexto (distância, veículo, horário de saída, faixa da loja e etiquetas como "outra entrega na rota"), das etapas com os horários recebidos, do cartão do entregador, do cartão do código e do rodapé com atualização, ajustes, atualizar, abrir pedido e recolher.

As duas versões usam o mesmo DOM; somente o CSS muda a grade. Não há elementos movidos entre contêineres nem rolagem.

### Encaixe progressivo

A altura do expandido é medida no clique (`naturalHeight`), com mínimo de 180 px. Se eventos posteriores trazem entregador, código ou avisos sem um novo gesto, `view.js` aplica níveis cumulativos (`fit-1` … `fit-5`): esconde horários das etapas e textos auxiliares, depois a linha de contexto, o subtítulo do entregador, as etapas e, por fim, une entregador e código em uma faixa como a do compacto. O próximo clique dentro da janela usa a ativação do usuário para restaurar a altura natural. Status, previsão, progresso, entregador, código e ações nunca são escondidos.

### Avisos

No compacto, um aviso substitui a linha da loja (nunca é cortado) e a faixa inferior mostra apenas a ação, quando houver ("Reconectar" ou "Recarregar"). No expandido, o aviso ocupa uma linha própria com a ação à direita.

### Temas, tipografia e movimento

`theme.js` define um único conjunto de tokens para o claro e o escuro. Por padrão, a PiP segue o sistema operacional (`prefers-color-scheme`); a escolha "Claro", "Escuro" ou "Sistema" fica nos ajustes do expandido e é salva em `ifood-pip-theme`. A tipografia usa a fonte do sistema (Segoe UI Variable no Windows, SF no macOS, Inter/Roboto em outros), com algarismos tabulares nos horários e códigos. As animações são curtas e funcionais: varredura na barra da etapa atual, pulso do selo ativo, troca suave de status e previsão, anel de contagem até a próxima consulta e entrada de novos blocos. `prefers-reduced-motion` desativa todas.

### Ícones e marca

O ícone da extensão (`icons/icon.svg`) representa o próprio produto: a mini janela flutuando sobre a página do pedido, com o selo da etapa, a linha de status e as barras de progresso. `icons/icon-16.svg` é uma versão simplificada e alinhada à grade de pixels para a barra do navegador. Os PNGs de 16, 48 e 128 px e `store-assets/store-logo-300.png` são gerados a partir desses SVGs por `npm run icons` (`scripts/icons.cjs`). O de 128 px segue a diretriz da Chrome Web Store: arte de 96 × 96 px com 16 px de margem transparente em cada lado.

`icons.js` reúne um conjunto único de ícones de contorno (24 px, traço 1,8) desenhado para tamanhos pequenos, incluindo moto com baú, bicicleta e carro para o veículo. A marca iFood permanece como ícone do botão que abre o pedido no iFood. Imagens ausentes usam SVGs locais de loja e retrato de entregador; o fallback permanece enquanto uma imagem real carrega.

## Previsão e eventos de entrega

Antes de `DISPATCHED`/`GOING_TO_DESTINATION` (incluindo o alias `DELIVERY_GOING_TO_DESTINATION`), a interface mantém a faixa inteira fornecida pela loja. Um `newEta` isolado não substitui a faixa por horário final nem por minutos restantes. Quando a faixa termina antes da saída, ela continua visível com indicação de atraso — um atraso do lado da loja.

`COLLECTED` e `DELIVERY_COLLECTED` representam retirada na loja e permanecem na fase anterior à saída; `collectedAt` não serve como início da estimativa de trajeto.

Depois da saída, `arrival.js` escolhe o alvo nesta ordem:

1. **Previsão do iFood** — um `newEta` emitido depois da saída (`etaUpdatedAt ≥ saída − 1 min`) e posterior a ela. É a revisão do próprio serviço e substitui a estimativa local; a legenda informa "previsão do iFood".
2. **Estimativa local** — distância loja → destino (metros informados pelo iFood ou distância geográfica × 1,3), velocidade por veículo (moto 22 km/h, carro 18 km/h, bicicleta 12 km/h) e 2 minutos de margem, ancorada na saída.

**Recálculo com outra entrega na rota.** O iFood permite que o entregador faça outras entregas antes da sua. Se um `GOING_TO_DESTINATION` chega pelo menos 5 minutos depois da saída, o entregador só começou a vir até este endereço naquele momento: a estimativa local passa a ser ancorada nesse evento e a interface informa "Entregador com outra entrega na rota". Em entregas comuns os dois eventos chegam juntos e nada muda. A mesma etiqueta aparece quando a página do pedido diz explicitamente que há outra entrega antes (`readOtherDelivery`). Atualizações, eventos repetidos, mudança de modo e reabertura não reiniciam a âncora.

**Atraso separado por origem.**

- Se a estimativa local foi ultrapassada mas a faixa da loja ainda não terminou, não há atraso: a previsão passa a ser a própria faixa, com a legenda "trajeto mais longo" (ou "outra entrega antes").
- Até 2 minutos depois do alvo, a previsão é "agora · chegando".
- "Atrasado" só aparece quando todas as promessas conhecidas (alvo e fim da faixa) passaram; os minutos de atraso contam a partir da mais tardia.
- Sem faixa da loja, uma estimativa local ultrapassada nunca vira atraso: mostra há quanto tempo o pedido está em rota.
- Se a saída aconteceu depois do fim da faixa, o atraso é atribuído à loja ("Saiu da loja N min após a previsão"), separado do trajeto.

Se faltarem horário de saída, distância e veículo e não houver previsão do iFood, não é fabricada uma contagem. A contagem do compacto é limitada a dois dígitos; acima de 99 minutos é usada a faixa da loja.

Os estados do entregador preservam os rótulos de atribuição, aceite, deslocamento, chegada à loja e retirada. A linha do entregador nunca repete o status principal. O nome compacto é primeiro nome e inicial do segundo; o nome completo aparece no expandido e no título acessível.

A presença de um campo na API ou no DOM não basta para exibi-lo. A política em `visibility.js` libera identidade/previsão após a identificação do estado do pedido, dados do entregador após atribuição ou etapa de entrega, trajeto apenas na saída e código somente durante transporte/chegada, nunca após validação ou conclusão. Criação e recebimento não destacam a etapa "Confirmado" antes do evento de confirmação. As etapas mostram somente horários realmente recebidos.

## Sessão, Cloudflare e reconexão

O problema: em pedidos longos, com a aba do pedido em segundo plano, o iFood (protegido pela Cloudflare) passava a exigir que a página fosse atualizada, e a extensão continuava tentando até pausar. Enquanto a aba permanece visível, a conexão se mantém. A explicação mais consistente com a documentação da Cloudflare e com esse comportamento: a liberação (`cf_clearance`, 30 minutos por padrão) é renovada por scripts que rodam na página — as JavaScript Detections, injetadas apenas em respostas HTML, e o Precursor, que reavalia a sessão continuamente —, enquanto as chamadas `fetch`/XHR repetidas pela PiP não renovam nada. Com a aba escondida por muito tempo, a liberação expira e a próxima consulta recebe um desafio. Não foi possível confirmar isso contra o iFood real nesta versão; o tratamento abaixo funciona para qualquer uma das causas (liberação da Cloudflare ou token de sessão do site).

O que a extensão faz agora:

1. **Detecta a recusa com precisão.** `session.js` classifica cada resposta: `cf-mitigated: challenge` (marcador documentado pela Cloudflare para desafios servidos a fetch/XHR) ou HTML no lugar de JSON é **verificação**; 401/403 em JSON é **sessão expirada**; 429 é limite; 5xx é falha do servidor.
2. **Para na primeira recusa.** Repetir uma requisição recusada não renova nada e, para uma proteção contra robôs, parece automação desacompanhada. Verificação ou sessão expirada pausam o polling imediatamente, sem novas tentativas. Falhas de rede, servidor e formato mantêm o orçamento de quatro tentativas.
3. **Oferece "Reconectar".** O clique traz a aba do pedido para a frente (`window.focus()`, que exige o gesto); com a página visível, o próprio iFood renova a sessão e volta a consultar os eventos. A primeira resposta válida observada na página retoma a PiP. Depois de 4 segundos é feita uma única consulta de teste; se em 20 segundos nada se resolver, a ação muda para **"Recarregar"**, que recarrega a página do pedido (a PiP fecha junto e é reaberta pelo botão da página). Uma recusa observada na própria requisição do site leva direto a "Recarregar".

A extensão nunca resolve, contorna ou simula uma verificação: não falsifica visibilidade, foco ou atividade, não carrega o site em quadros ocultos e não automatiza desafios. A renovação acontece sempre pela página real, diante da pessoa e por ação dela. Também foi considerado — e descartado — carregar a página do pedido em um iframe oculto: os cabeçalhos de enquadramento do site são desconhecidos, isso criaria uma segunda instância completa do aplicativo e executaria a verificação sem a pessoa diante dela, exatamente o que a proteção existe para impedir.

## Ciclo de vida e consultas

A alternância atualiza o mesmo DOM e chama `resizeTo()` diretamente no clique. As medidas da moldura nativa são obtidas após dois frames de renderização ou no primeiro redimensionamento: medir logo na resolução de `requestWindow()` pode retornar dimensões transitórias. A moldura medida é somada à largura de cada modo para evitar deriva por arredondamento em escalas fracionárias do Windows. A extensão não fecha/reabre a PiP para alternar e permite que o navegador preserve sua colocação anterior (`preferInitialWindowPlacement: false`). Se o navegador recusar o redimensionamento, o layout troca mesmo assim e permanece legível.

A API bloqueia `moveTo()` e `moveBy()`: a posição inicial e o encaixe exato no canto pertencem ao navegador/usuário. A API de abertura existe desde Chrome 116; redimensionamento por gesto está disponível desde Chrome 121. Referência: [Document Picture-in-Picture](https://developer.chrome.com/docs/web-platform/document-picture-in-picture) e [restrições de posicionamento](https://wicg.github.io/document-picture-in-picture/#positioning).

Polling automático a cada 60 s, com timers e fetch na PiP. O anel em volta do botão Atualizar mostra o tempo até a próxima consulta. Atualizações recentes do site adiam a consulta independente; HTTP 429 também usa 60 s. A atualização manual pode consultar imediatamente. Trocar idioma, tema ou modo não agenda timers, descarta dados nem repete requisições. Fechar a PiP limpa o timer de consulta e o relógio de renderização. Sair da página desconecta o observador e limpa os timers de navegação/DOM. Não há alteração dos endpoints ou dos headers capturados.

`pollFailures` conta falhas consecutivas de rede, servidor e formato. Uma consulta bem-sucedida zera a contagem. Na quarta falha, nenhum novo timer é agendado e o botão Atualizar é desabilitado; fechar e reabrir a PiP não contorna essa pausa. Uma resposta válida observada na página zera falhas e recusas e permite retomar. Conclusão ou cancelamento, vindos dos eventos ou do status explícito na página, marcam `pollCompleted` e encerram consultas automáticas e manuais para o pedido. A navegação para outro pedido limpa esses estados. As requisições realizadas pelo próprio site não são bloqueadas.

Mudanças de URL no mesmo documento são detectadas pelo evento `navigation.currententrychange`, sem sobrescrever `history.pushState` ou `replaceState`, e por `popstate`. O observador do DOM e a checagem periódica existente permanecem como apoio. Ao sair da rota, o botão é ocultado e a PiP é fechada; voltar não reinstala os interceptadores de tráfego. Uma restauração do documento por BFCache reativa apenas o acompanhamento de navegação/DOM, depois da limpeza de `pagehide`.

## Testes e depuração

`npm test` cobre contratos dos catálogos, preferências (idioma e tema), fallback, interpolação, normalização, progressão sem regressão, código validado, estimativas, recálculo de percurso, atrasos separados, classificação de respostas, pausa por verificação, reconexão, agendamento e o modelo de apresentação dos dois modos nos três idiomas. Os dados são sintéticos.

As suítes de navegador usam Playwright e, por padrão, o Microsoft Edge. `IFOOD_PIP_CHANNEL` escolhe outro canal instalado (por exemplo `chrome`) e `IFOOD_PIP_EXECUTABLE` aponta para um binário Chromium (`tests/launch.cjs`). Todas usam perfil temporário e respostas sintéticas.

- `npm run test:navigation` verifica página inicial → acompanhamento sem reload, mudanças de URL sem mutação de DOM, voltar/avançar, `replaceState`, recriação do botão após substituição do body, ausência de duplicatas, permanência do mesmo interceptador de fetch e acesso direto/recarregado.
- `npm run test:events` simula os 27 marcos reconhecidos e três casos de metadados nos dois modos e nos três idiomas, verificando ausência de rolagem, recortes e sobreposição, títulos sem corte, texto mínimo de 11 px, faixa antes da saída, contagem só na entrega, código e entregador conforme a visibilidade, nomes longos, limites de minutos, combinações de campos, atualização do compacto sem gesto, encaixe progressivo do expandido curto com restauração no clique e o tema escuro. A galeria fica em `test-results/events/`.
- `npm run test:browser` (`node tests/browser.cjs`) percorre o ciclo completo: abertura compacta, alternância sem deriva nem requisições, idiomas, polling real de 60 s em segundo plano, 429, trajeto mais longo sem atraso falso, verificação da Cloudflare com pausa imediata, reconexão pela página, reabertura, tema, recusa de redimensionamento, pausa após quatro falhas e encerramento.
- `npm run test:recovery` (`node tests/recovery.cjs`) usa relógio controlado para o orçamento de falhas, verificação e sessão expirada, a sequência Reconectar → consulta única → Recarregar e a retomada pela página.

### Simulação interativa em tempo real

`npm run simulate:realtime` abre um perfil isolado com a extensão real e uma página de pedido fictício. Todo o tráfego desse contexto é interceptado; não usa conta, pagamento ou API real do iFood. A PiP usa o mesmo adaptador de transporte sintético dos testes, preservando seus timers e interface reais.

O pedido recebe um UUID e o horário atual; a janela da loja é de T+20 a T+30 minutos. Os timers de `tests/simulation/scenario.cjs` emitem confirmação em 30 s, preparo em 2 min, atribuição em 8 min, chegada à loja em 12 min, retirada em 14 min, saída em 15 min, chegada ao destino em 22 min e conclusão em 23 min e 30 s. O botão **"Iniciar com outra entrega na rota"** usa o mesmo plano, mas o entregador só segue para o destino aos 24 min (a página anuncia a outra entrega enquanto isso), com conclusão em 32 min e 30 s. O botão **"Simular verificação do Cloudflare"** faz todas as consultas do pedido responderem 403 com `cf-mitigated: challenge` até ser desligado, para exercitar Reconectar/Recarregar.

Os payloads são progressivos: não incluem entregador antes da atribuição, trajeto antes da saída nem código antes do evento de geração na saída. Logs, estado e capturas ficam em `test-results/realtime/`, ignorado pelo Git. Nenhum arquivo do simulador entra no ZIP de produção.

### Imagens das lojas

`npm run store-assets` (`scripts/store-assets.cjs`, requer Playwright) captura a PiP real com dados fictícios nos três idiomas e compõe as imagens de `store-assets/`: cinco capturas 1280 × 800 por idioma (PNG de 24 bits, sem alfa), o bloco promocional 440 × 280 e o letreiro 1400 × 560, além das prévias `ui-*`. Seguindo as diretrizes da loja, os blocos promocionais não têm texto, usam cor saturada e ocupam toda a área — por isso são iguais nos três idiomas. Os `.svg` de mesmo nome apontam para o PNG correspondente.

Para depurar manualmente, recarregue a extensão em `edge://extensions` ou `chrome://extensions`, recarregue o pedido e inspecione separadamente a aba e a janela PiP. Confira a origem das consultas, o intervalo, o encerramento, nomes longos, dados ausentes, HTTP 429, verificação, storage bloqueado, preferências e ambos os tamanhos. Não copie headers de sessão para logs ou issues.
