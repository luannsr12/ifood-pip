# Segurança — iFood PiP

## Versões

Utilize a versão mais recente publicada em [Releases](https://github.com/luannsr12/ifood-pip/releases). A versão de referência deste código-fonte e do pacote de distribuição é 0.1.0. Publicar no GitHub e publicar na Chrome Web Store são processos independentes.

## Relatos

Relate problemas pelo [repositório do projeto](https://github.com/luannsr12/ifood-pip/issues). Informe versão, navegador, passos para reprodução e impacto observado. Para um relato sensível, solicite primeiro um canal privado, sem publicar a exploração ou os dados envolvidos.

Não inclua cookies, tokens, cabeçalhos de autenticação, códigos reais de entrega, endereços ou dados de outras pessoas em issues, logs ou capturas públicas. Os testes podem usar os dados fictícios do simulador.

## Escopo

A extensão utiliza a sessão já aberta no iFood, mantém dados do pedido e cabeçalhos em memória e armazena localmente apenas as preferências de idioma e tema. Recusas de verificação (Cloudflare) ou de sessão pausam as consultas na primeira ocorrência; a extensão não tenta resolver nem contornar verificações. Não há servidor do desenvolvedor nem telemetria. Consulte [PRIVACY.md](PRIVACY.md) para os detalhes.

Os ZIPs de distribuição contêm apenas arquivos de execução, ícones, catálogos e licença. Fontes de desenvolvimento, simuladores, testes, capturas e configurações locais não devem ser incluídos nesses pacotes.
