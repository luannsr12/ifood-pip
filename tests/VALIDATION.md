# Validação da versão 0.1.0 — 15/12/2026

## Build e pacote

- `npm run build`, `npm test` e `npm run check`: passaram, com 57 testes de módulo.
- O ZIP foi gerado com os nove arquivos de produção e extraído; cada arquivo é idêntico byte a byte ao da árvore de trabalho. Manifest e projeto indicam 0.1.0; o pacote mantém o idioma padrão `pt_BR`, nenhuma permissão adicional e polling de 60.000 ms.
- Tamanho e SHA-256 estão em [NOTES-0.1.0.md](../releases/NOTES-0.1.0.md). Os pacotes anteriores permanecem intactos.

## Interface

As quatro suítes de navegador carregaram a extensão **a partir do ZIP extraído** (`IFOOD_PIP_EXTENSION`), em perfil temporário, com Chrome for Testing 158 em Linux (`IFOOD_PIP_EXECUTABLE`). Foram usados pedidos e respostas sintéticos.

- 30 cenários de eventos nos dois modos e nos três idiomas (180 estados), além de nomes longos, campos ausentes, veículos, distâncias curtas e longas, códigos de 4 e 6 dígitos e limites de 1 a 120 minutos.
- Em todos os estados: sem rolagem, sem blocos recortados ou sobrepostos, status e previsão sem corte, texto visível ≥ 11 px, colunas das etapas iguais nos três idiomas e nenhuma chave de tradução visível.
- Compacto: 340 × 98 px desde a abertura. Entregador e código chegando 6 segundos depois, sem ativação do usuário, cabem sem redimensionar e sem mover a janela.
- Expandido curto (aberto em "Pedido criado") recebendo nove eventos sem clique: status, previsão, progresso, entregador, código e ações permaneceram visíveis pelo encaixe progressivo; um clique restaurou a altura natural.
- Faixa da loja preservada antes da saída; contagem apenas na entrega; trajeto mais longo dentro da faixa exibido como "trajeto mais longo", sem atraso.
- Código visível somente durante transporte/chegada e oculto após validação ou conclusão.
- Tema escuro escolhido nos ajustes, persistido em `ifood-pip-theme`, nos dois modos; "Sistema" remove a escolha.
- Alternância repetida na mesma PiP sem requisições extras e sem deriva de posição ou largura. Recusa de redimensionamento mantém o layout utilizável.

As capturas e relatórios ficam em `test-results/` (ignorado pelo Git).

## Sessão, Cloudflare e consultas

- Uma resposta 403 com `cf-mitigated: challenge` pausou o polling na primeira recusa (uma única requisição, nenhum timer). O mesmo para 401/403 em JSON (sessão expirada).
- **Reconectar** trouxe a página para a frente; uma resposta válida da própria página retomou a PiP e o agendamento.
- Com a página também recusada, a reconexão fez no máximo uma consulta de teste e então ofereceu **Recarregar**, com o aviso de que a mini janela fecha.
- Quatro falhas consecutivas de rede, JSON inválido e HTTP 503 interromperam consultas automáticas e manuais; uma resposta válida da página retomou.
- Navegação interna sem F5, alteração apenas da URL, voltar/avançar, `replaceState`, substituição do body, acesso direto e reload: passaram, sem botões ou interceptadores duplicados.
- Polling real de 60 segundos com a PiP em primeiro plano e a aba original em segundo plano, decremento da estimativa e 62 segundos sem novas consultas após fechar a PiP: verificados.
- Simulação interativa: pedido iniciado, PiP aberta no compacto com a faixa da loja e eventos em tempo real.

## Limites

O transporte da PiP é substituído por respostas em memória nos testes. Interface, Request, timers e callbacks pertencem à extensão real.

Não foram validados: uma sessão autenticada ou entrega real no iFood; o comportamento real da Cloudflare no iFood (o desafio foi reproduzido pelo cabeçalho documentado `cf-mitigated: challenge`); o formato real de eventos de entregas agrupadas (o recálculo usa um `GOING_TO_DESTINATION` tardio, que é o sinal disponível, e o texto explícito da página); o Microsoft Edge e o Windows nesta rodada (a tipografia final no Windows usa Segoe UI Variable, mais estreita que a Inter usada nas capturas); escalas fracionárias de tela.

O empacotamento não representa publicação ou aprovação na Chrome Web Store ou no Microsoft Edge Add-ons.
