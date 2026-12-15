# Testes e simulação

## Verificações sem dependências adicionais

Com Node.js 20+ na raiz do repositório:

```sh
npm run build
npm test
npm run check
git diff --check
```

Os 57 testes de módulo verificam traduções, preferências de idioma e tema, normalização e ordem dos eventos, histórico recebido, visibilidade por etapa, estimativas ancoradas na saída, **recálculo com outra entrega na rota**, **previsão revisada pelo iFood**, **atraso da loja separado do trajeto**, **classificação de respostas (Cloudflare, sessão, limite, servidor)**, **pausa imediata em verificação**, **reconexão**, o **modelo de apresentação** dos dois modos nos três idiomas, agendamento de polling, limite de quatro falhas, encerramento na conclusão e o cenário de tempo real com relógio controlado. O polling de produção está configurado para 60.000 ms; o relógio usado nesses testes não precisa esperar um minuto real.

## Testes no navegador

Requerem Playwright e um navegador Chromium. Se o Playwright estiver em outra instalação, configure `NODE_PATH` para o respectivo `node_modules`. Todos abrem um perfil temporário e carregam a extensão pelo manifest (`tests/launch.cjs`):

| Variável | Efeito |
| --- | --- |
| *(nenhuma)* | Microsoft Edge (`channel: msedge`) |
| `IFOOD_PIP_CHANNEL=chrome` | Outro canal instalado do Playwright |
| `IFOOD_PIP_EXECUTABLE=/caminho/chrome` | Um binário Chromium específico |
| `IFOOD_PIP_EXTENSION=/pasta/extraida` | Carrega outra cópia da extensão, como o ZIP extraído |

| Comando | Escopo |
| --- | --- |
| `npm run test:navigation` | Entrada pelo início do site, navegação interna, voltar/avançar, recriação do botão e acesso direto |
| `npm run test:events` | 30 cenários × 2 modos × 3 idiomas, limites de minutos, campos do entregador, janela compacta sem gesto, expandido curto com encaixe progressivo e tema escuro |
| `npm run test:browser` | PiP real, alternância sem deriva, idiomas, polling real em segundo plano, 429, trajeto mais longo, verificação da Cloudflare, reconexão, tema, recusa de redimensionamento e interrupção ao fechar |
| `npm run test:recovery` | Quatro falhas de rede/JSON/HTTP, verificação e sessão expirada com pausa imediata, Reconectar → consulta única → Recarregar, retomada pela página e conclusão |

O teste completo (`test:browser`) aguarda até 65 segundos pela consulta periódica e observa mais 62 segundos após fechar a PiP. Esse tempo faz parte da verificação do intervalo real de 60 segundos.

O teste de recuperação usa relógio controlado e executa os callbacks agendados para verificar as falhas e a espera da reconexão sem aguardar minutos reais. A interface é a PiP real; o transporte usa respostas sintéticas.

As verificações de layout conferem, em cada estado: ausência de rolagem, nenhum bloco recortado ou sobreposto, títulos e previsões sem corte, texto visível de pelo menos 11 px, colunas das etapas iguais nos três idiomas, código e entregador conforme as regras de visibilidade e ausência de chaves de tradução.

Os pedidos e as respostas são sintéticos. Na PiP, somente o transporte de teste é adaptado; interface, Request, headers, timers e callbacks pertencem à extensão real. Imagens pedidas pela PiP não são interceptadas pelo Playwright, por isso os testes conferem os SVGs locais de fallback. Nenhum desses testes confirma uma entrega autenticada real no iFood.

## Simulação interativa

```sh
npm run simulate:realtime
```

O teste começa com o horário atual e uma janela de entrega de T+20 a T+30 minutos. Timers Node.js confirmam o pedido em 30 segundos, iniciam o preparo em 2 minutos, atribuem o entregador em 8 minutos, registram a retirada em 14 minutos e a saída em 15 minutos. O código só é gerado na saída. A chegada ocorre em 22 minutos, a validação em 23 minutos e a conclusão em 23 minutos e 30 segundos.

- **Iniciar com outra entrega na rota:** o entregador só segue para o destino aos 24 minutos (a página anuncia a outra entrega enquanto isso). A mini janela recalcula a estimativa e não acusa atraso falso.
- **Simular verificação do Cloudflare:** todas as consultas do pedido passam a responder 403 com `cf-mitigated: challenge`. A mini janela pausa na primeira recusa e oferece Reconectar; desligue a simulação para ver a página renovar o acompanhamento.
- **Pausar consultas da aba:** deixa apenas o polling independente da PiP.

Fechar apenas a PiP não reinicia o pedido. Fechar a aba encerra o ambiente.

## Resultados

`test-results/events/index.html` reúne as capturas comparativas dos dois modos e do tema escuro. `languages.html` compara os três idiomas e `stress.html` mostra nomes longos, combinações de campos e limites de minutos. `test-results/realtime/latest.json` identifica a sessão interativa mais recente. Tudo em `test-results/` é ignorado pelo Git e excluído do ZIP de produção.

Consulte [VALIDATION.md](VALIDATION.md) para saber o que foi executado e quais limitações permanecem.
