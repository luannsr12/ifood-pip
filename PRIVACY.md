# Política de Privacidade — iFood PiP

**Versão da extensão:** 0.1.0

**Última atualização:** 15 de dezembro de 2026

O **iFood PiP** é uma extensão independente que permite acompanhar pedidos do iFood em uma janela flutuante (*Document Picture-in-Picture*), inclusive enquanto você utiliza outros aplicativos.

A privacidade faz parte do funcionamento do projeto: **a extensão não possui servidores próprios, não inclui anúncios ou ferramentas de análise e não envia informações dos pedidos ao desenvolvedor**.

Esta política descreve o comportamento da versão 0.1.0.

**O que mudou na 0.1.0:** além do idioma, a extensão passa a guardar localmente a preferência de tema (claro, escuro ou seguir o sistema). Ela também passa a ler os cabeçalhos técnicos das respostas do iFood para reconhecer uma verificação de segurança e oferecer a reconexão (seção 3). Nenhum dado novo do pedido ou pessoal é coletado, e nada é enviado ao desenvolvedor.

## 1. Onde a extensão funciona

A extensão é inicializada nas páginas do domínio oficial `https://www.ifood.com.br/*` para detectar a navegação interna até um pedido sem exigir recarregamento. O botão e a mini janela são disponibilizados somente nas páginas de acompanhamento de pedidos.

A observação de rede reconhece os endpoints de eventos e detalhes de pedidos do iFood; não armazena o histórico de navegação nem os conteúdos das demais páginas. As consultas periódicas independentes só ocorrem enquanto a mini janela está aberta.

Ela não solicita acesso ao histórico de navegação, a outras abas ou a sites não relacionados ao iFood.

## 2. Informações utilizadas

Para montar e atualizar a mini janela, a extensão pode processar informações já disponibilizadas na página e nas respostas dos serviços do próprio iFood, como:

- Identificador, situação, etapas e horários do pedido;
- Nome e imagem do estabelecimento;
- Nome, imagem e tipo de veículo do entregador, quando disponíveis;
- Previsões de entrega, distâncias e coordenadas relacionadas ao percurso, quando disponíveis;
- Código de entrega e outros detalhes apresentados no acompanhamento, quando disponíveis;
- Avisos exibidos na página do pedido, como a indicação de que o entregador fará outra entrega antes, usados apenas para ajustar a previsão;
- Informações de autenticação e cabeçalhos usados pelas requisições que o próprio site realiza, estritamente para consultar a atualização do pedido na sessão já aberta.

Esses dados são utilizados para exibir o acompanhamento e, quando aplicável, calcular ou recalcular uma estimativa local aproximada de chegada.

**Eles não são coletados nem recebidos pelo desenvolvedor.**

## 3. Comunicação com serviços externos

A extensão observa as consultas realizadas pela página do iFood. Enquanto a mini janela está aberta, pode repetir consultas aos **serviços do próprio iFood**, usando a sessão autenticada existente, com intervalo automático de **60 segundos**. Atualizações recentes da página podem adiar consultas redundantes; o usuário também pode solicitar uma atualização manual.

As imagens do estabelecimento ou do entregador podem ser carregadas dos endereços HTTPS fornecidos pelo iFood, inclusive de serviços de distribuição de imagens (CDNs). Essas requisições seguem o funcionamento normal do navegador e estão sujeitas às práticas dos respectivos serviços.

### Verificações de segurança do iFood

O site do iFood é protegido por serviços de segurança (como a Cloudflare), que podem pedir uma nova verificação quando a página do pedido fica muito tempo em segundo plano. Para reconhecer isso, a extensão lê os cabeçalhos técnicos das respostas que já recebe do iFood (por exemplo, `cf-mitigated` e `content-type`) e o código de status. Esses cabeçalhos não contêm dados pessoais e não são guardados.

Quando o iFood recusa uma consulta por verificação ou sessão expirada, a extensão **para de consultar imediatamente** e mostra a opção **Reconectar**. Ao clicar, a aba do pedido é trazida para a frente para que o próprio site renove a sessão; se isso não bastar, a opção **Recarregar** recarrega a página do pedido (a mini janela fecha junto). As duas ações só acontecem por clique seu. A extensão não resolve, contorna nem simula verificações e não executa o site em segundo plano.

A extensão **não envia pedidos, identificadores, códigos de entrega, coordenadas, credenciais ou dados pessoais para servidores do desenvolvedor**.

Não há serviço de telemetria, publicidade ou análise de uso integrado ao projeto.

O simulador de desenvolvimento usa dados fictícios e um perfil isolado do navegador, sem se comunicar com a API real do iFood. Logs e capturas locais desse teste ficam na pasta `test-results/` do ambiente de desenvolvimento. O simulador e seus artefatos não integram o pacote distribuído da extensão.

## 4. Armazenamento e retenção

Os dados do acompanhamento e as informações necessárias para repetir as consultas do iFood permanecem **temporariamente na memória da página**.

Não são gravados pela extensão em banco de dados, arquivo ou armazenamento remoto do desenvolvedor. O fechamento ou recarregamento da página encerra esse estado temporário.

As preferências persistidas intencionalmente pela extensão são o idioma selecionado (**português, inglês ou espanhol**), na chave `ifood-pip-language`, e o tema (**sistema, claro ou escuro**), na chave `ifood-pip-theme`, ambas no `localStorage` do site do iFood. Nenhuma delas contém dados do pedido. A PiP sempre abre recolhida. A chave antiga `ifood-pip-mode`, caso exista de uma versão anterior, não é mais lida nem gravada.

Essas preferências podem permanecer salvas após o fechamento da janela e podem ser apagadas ao limpar os dados do site no navegador.

Ao fechar a mini janela, a extensão interrompe suas consultas periódicas independentes. A página original do iFood, se continuar aberta, pode seguir realizando suas próprias requisições normalmente.

Quatro falhas consecutivas de rede ou do servidor também pausam as consultas independentes, incluindo o botão de atualização; uma verificação de segurança ou sessão expirada pausa já na primeira recusa. A PiP oferece reconectar pela página do pedido; uma resposta válida observada no site permite retomar. Ao concluir ou cancelar o pedido, as consultas da extensão são encerradas para esse pedido durante a sessão da página.

## 5. Compartilhamento e comercialização

O desenvolvedor não recebe, vende, comercializa nem compartilha dados de acompanhamento obtidos pela extensão.

A comunicação necessária ao funcionamento acontece com o iFood e, para exibir imagens, com os endereços fornecidos pelo serviço.

O uso do próprio site do iFood continua sujeito aos termos e à política de privacidade do iFood, independentemente desta extensão.

## 6. Controle do usuário

Você pode fechar a mini janela a qualquer momento, interrompendo as atualizações independentes da extensão.

Também pode desativar ou desinstalar o iFood PiP nas configurações de extensões do navegador e apagar as preferências de idioma e tema limpando os dados do site `www.ifood.com.br`.

## 7. Alterações nesta política

Esta política poderá ser atualizada caso o funcionamento da extensão seja modificado.

Alterações relevantes serão documentadas neste arquivo do repositório.

## 8. Contato e transparência

O código-fonte do iFood PiP está disponível neste repositório.

Dúvidas sobre privacidade ou relatos de problemas podem ser enviados pela seção **Issues** do projeto no GitHub.

## 9. Independência

O **iFood PiP** é um projeto independente, não desenvolvido, patrocinado ou endossado pelo iFood.

Os nomes e marcas citados pertencem aos respectivos titulares.
