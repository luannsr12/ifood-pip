# Revisão de código — 0.1.0

Revisão feita sobre o diff completo da 0.0.9 para a 0.1.0 (lógica, interface, testes e documentação), com as suítes de módulo e de navegador rodando a cada correção. Os itens abaixo foram encontrados durante a revisão e já estão corrigidos nesta versão.

## Achados corrigidos

| # | Severidade | Onde | Problema | Correção |
| --- | --- | --- | --- | --- |
| 1 | Alta | `view.js` | O encaixe progressivo media `documentElement.scrollHeight`, que não enxerga o conteúdo recortado pelo `body`; o expandido podia transbordar sem reagir. | A medição usa a altura do próprio contêiner `#app`. Coberto por `test:events` (troca de idioma e janela curta). |
| 2 | Alta | `view.js`, `pip.css` | Um expandido aberto cedo (≈160 px) não comportava entregador e código chegando depois. | Altura mínima de 180 px e quinto nível de encaixe, que une entregador e código em uma faixa como a do compacto. |
| 3 | Média | `polling.js`, `locales` | Qualquer erro HTTP (inclusive 503) aparecia como "Atualização não autorizada". | Mensagem genérica para falhas; sessão expirada e verificação têm mensagens e tratamento próprios. |
| 4 | Média | `arrival.js` | Uma previsão do iFood ultrapassada, com a faixa da loja ainda válida, virava "agora · chegando" por até 10 minutos. | A regra "trajeto mais longo enquanto a faixa vale" passou a valer para qualquer origem da previsão. Teste em `route.test.cjs`. |
| 5 | Média | `view.js`, `pip.css` | No compacto, um aviso com código de entrega visível era cortado até ficar ilegível. | O aviso ocupa a linha da loja; a faixa inferior mantém só a ação. |
| 6 | Média | `presenter.js` | Atrasos eram exibidos como "+~20 min". | Minutos exatos para atraso e tempo em rota; "~" só para estimativas. |
| 7 | Média | `presenter.js` | Acima de 99 minutos, a previsão mostrava a faixa da loja com a legenda de outro horário. | Faixa e legenda "previsão" juntas. |
| 8 | Baixa | `arrival.js`, `presenter.js` | Faixas lidas sem "Hoje,"/"Amanhã," ficavam com espaço inicial. | Texto normalizado; teste dedicado. |
| 9 | Baixa | `polling.js` | O anel de contagem só começava no próximo tique do relógio (até 10 s). | O agendamento renderiza a janela imediatamente. |
| 10 | Baixa | `view.js` | Clicar em expandir disparava um segundo redimensionamento pelo ajuste no clique. | O ajuste ignora o próprio botão de modo. |
| 11 | Baixa | `presenter.js` | A linha do entregador repetia o status principal ("Pedido saiu para entrega"). | Texto da fase do entregador quando os dois coincidem. |
| 12 | Baixa | `view.js`, `pip.css` | No compacto, a distância podia reduzir o nome do entregador a poucas letras. | O nome tem prioridade; a distância sai quando o nome seria cortado. |

## Pontos verificados sem alteração

- **Segurança do DOM:** todo conteúdo dinâmico entra por `textContent`; `innerHTML` recebe só marcação estática de ícones. Imagens continuam restritas a HTTPS sem credenciais na URL e com `referrerPolicy: no-referrer`.
- **Credenciais:** continuam só em memória; nenhuma é copiada entre janelas, registrada ou persistida. A reconexão não lê tokens nem armazenamento do site.
- **Permissões:** nenhuma permissão nova; o manifest só muda a versão.
- **Armazenamento:** apenas `ifood-pip-language` e a nova `ifood-pip-theme`, ambas validadas contra uma lista fechada de valores.
- **Visibilidade:** as regras de `visibility.js` não mudaram; o modelo de apresentação as aplica antes de qualquer exibição.
- **Acessibilidade:** status e aviso do compacto são regiões `aria-live`; ações têm rótulos; foco visível; o painel de ajustes fecha com Esc; `prefers-reduced-motion` desliga as animações.

## Riscos residuais

- **Entregas agrupadas:** o recálculo depende de um `GOING_TO_DESTINATION` emitido pelo menos 5 minutos após a saída (ou do texto explícito da página). Não foi possível confirmar com um pedido real como o iFood emite esses eventos; em entregas comuns o comportamento é idêntico ao anterior.
- **Previsão revisada pelo iFood:** passa a ser usada quando chega depois da saída. Se o iFood repetir nesse momento o fim da faixa original, a contagem fica mais conservadora — nunca mais otimista.
- **Cloudflare:** a detecção segue o cabeçalho documentado (`cf-mitigated: challenge`). A recuperação depende de o próprio site renovar a sessão quando a aba volta a ficar visível; quando só um recarregamento resolve, a PiP fecha junto (limitação do Chromium) e é reaberta pelo botão da página.
- **Tipografia no Windows:** as capturas foram feitas com Inter; a Segoe UI Variable é um pouco mais estreita, o que só aumenta a folga. Vale conferir em 125% e 150% de escala.
- **Ajustes:** idioma e tema ficam no expandido; o compacto não tem espaço para um quarto botão sem prejudicar o nome do entregador.

## O que conferir em um pedido real

1. Abrir a PiP, deixar a aba do pedido em segundo plano por mais de 30 minutos e observar se aparece "iFood pediu verificação" e se **Reconectar** retoma sem recarregar.
2. Em uma entrega com mais de um pedido na rota, verificar se surge "Entregador com outra entrega na rota" e se a previsão é recalculada sem "Atrasado".
3. Conferir se, após a saída, a legenda "previsão do iFood" aparece (indica que o iFood envia `newEta` depois do despacho).
