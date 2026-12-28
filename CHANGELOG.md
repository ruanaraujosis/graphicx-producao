# Changelog

Todas as mudanças relevantes deste projeto. Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e [versionamento semântico](https://semver.org/lang/pt-BR/).

## [Não lançado]

### Adicionado

- **CRM, cadastro do cliente (roadmap de vendas, item 2):** vários contatos por cliente, com um principal; aceite de ofertas por canal (WhatsApp, e-mail e SMS), com histórico de quando e onde foi registrado; etiquetas, responsável pela carteira e quem indicou. Nova permissão de CRM (ver e gerenciar), dada a quem já gerencia vendas.
- **Ficha do cliente:** resumo de compras, aviso de conta vencida e abas de pedidos, contas em aberto, arquivos e contatos. O cliente pode ter prazo de pagamento e desconto padrão, que já preenchem o pedido e a venda (desconto acima do limite continua pedindo liberação). **Refazer pedido** entregue cria um orçamento novo com o preço atual.
- **Anotações e linha do tempo:** pedidos, artes, propostas, devoluções, anotações e aceites de ofertas do cliente num só lugar.
- **Follow-ups:** lista por pessoa e fila da equipe, bloco **Meus follow-ups** no Início e sugestões diárias (orçamento vencendo, pós-entrega e cliente sem comprar). O botão de WhatsApp abre a mensagem pronta; o sistema não envia nada sozinho. Regras e modelos em _Configurações → CRM_.
- **Segmentos de clientes:** filtros salvos e exportação CSV/Excel. Por padrão saem só os clientes que aceitaram ofertas, nunca os que recusaram, e cada exportação fica na auditoria.
- **Recompra prevista:** por categoria de produto, a ficha mostra a próxima compra esperada e uma regra sugere o follow-up antes dela.
- **LGPD no CRM:** anonimizar o cliente e exportar os dados dele passam a cobrir as informações novas.

### Alterado

- **Ranking e comissão da equipe:** devoluções de vendas (totais ou parciais) passam a sair do valor vendido e, com isso, da comissão do vendedor.

- **Desconto em pedidos e orçamentos:** os limites de desconto (vendedor e, com a liberação do gerente, gerente) passam a valer também para pedidos e orçamentos, não só para vendas. No formulário, o desconto mostra o percentual e, acima do limite, o botão **Pedir liberação ao gerente**. Editar um pedido sem aumentar um desconto já liberado não pede nova liberação.
- **Cancelar pedido** (ou reabrir um cancelado) passa a exigir a mesma permissão que cancela vendas (**Cancelar pedidos e vendas**). Cancelar um orçamento recusado continua com quem gerencia pedidos.
- **Observação interna:** o pedido ganha um campo que só a equipe vê e que nunca sai na impressão, na etiqueta nem nos links do cliente. O motivo do cancelamento também deixa de sair na venda impressa.
- **Venda "Pagamento recebido agora":** só dá baixa na conta para quem tem permissão de gerenciar o financeiro. Para os demais, a venda é lançada e a conta fica em aberto até o financeiro dar baixa.
- **Links do cliente** (proposta e arte): só quem gerencia pedidos (ou artes, no caso da arte) vê o link na tela.
- **Custo e margem:** custo médio dos insumos, valor do estoque e margem do produto só aparecem para quem vê o financeiro ou gerencia cadastros.
- **Backup:** sem a chave de criptografia configurada no servidor, o backup não é gravado, e a tela da plataforma mostra o aviso "Backup desligado". A faxina de backups antigos registra as falhas e tenta de novo na próxima vez.

### Corrigido

- **Erros que pareciam "vazio" ou "deu certo":** a ficha técnica é trocada de uma vez só, então uma falha ao salvar mantém a ficha antiga. Quando o banco não responde, as telas do Início, Financeiro, Estoque, PCP e Expedição mostram "Não foi possível carregar" em vez de listas vazias ou R$ 0,00, e o PCP e a Expedição avisam quando a lista foi cortada no limite. Dar baixa, reabrir ou cancelar uma conta que já tinha sido alterada avisa em vez de dizer que deu certo. A API responde erro (500) em vez de lista vazia. A TV, numa queda passageira, mostra "Sem conexão" e tenta de novo, sem esquecer o pareamento. Também foram ajustados modelos de etiqueta, a loja da Shopee e uma tela de erro em português com "Tentar de novo".
- **Números e exportações:** os totais do Início, da visão geral do Financeiro e do ranking da equipe passam a ser somados no banco. Antes, com mais de 1000 pedidos ou contas, saíam menores sem aviso. As exportações trazem todas as linhas (até 5000), avisam quando o banco falha e mostram as datas com hora no dia de São Paulo. Textos que o Excel leria como fórmula saem como texto. Um número como "1.250", sem vírgula, é ambíguo (mil duzentos e cinquenta ou 1,25?) e passa a ser recusado com o pedido de usar a vírgula, em vez de virar 1,25 sem aviso. O ranking não envia valores em R$ para quem não vê o financeiro.
- **Webhooks e Shopee:** a entrega de webhook só conecta a endereços públicos (conferido na hora da conexão), espera no máximo 8 s, e as entregas interrompidas voltam sozinhas para a fila. Na Shopee, a loja só é gravada depois que a Shopee confirma a autorização; a renovação do token acontece uma de cada vez e só marca a loja como expirada quando a Shopee recusa; avisos de pedido que falham ao gravar são recebidos de novo. Falhas ao enfileirar tarefas passam a aparecer na tela em vez de serem ignoradas.
- **Equipe e login:** quem gerencia a equipe sem ser admin não altera, desativa nem redefine a senha ou o MFA de quem tem mais permissões que ele (o Administrador, só outro admin), e não edita perfis com permissões que não tem. O limite de tentativas (login, senha do gerente, links públicos, API, TV) passa a barrar quando não consegue conferir, e o login conta a tentativa antes de conferir a senha. Trocar a senha no perfil tem limite de tentativas e desconecta os outros aparelhos. Cadastrar um novo autenticador exige confirmar o atual. Ao adicionar alguém que já tem conta, o nome da pessoa não aparece mais.
- **Permissões do banco:** a função antiga da venda rápida, que a tela de venda substituiu, foi removida. A baixa de insumos pela ficha técnica passa a exigir permissão de estoque. O SuperAdmin vê na auditoria só o que é da plataforma. Visitas ao link de arte deixaram de gerar linhas de auditoria. O endereço de webhook também é conferido no banco.
- **Envio de arquivos:** o link da arte e a tela de Arquivos aceitam só formatos de arte, imagem, PDF e ZIP, e o tamanho e o tipo registrados passam a ser os do arquivo guardado. Renomear um arquivo mantém a extensão.
- **LGPD:** anonimizar o cliente também limpa os dados dele nas propostas, nas observações dos pedidos e nas contas avulsas, e remove os arquivos ligados só a ele.
- **API:** o limite de requisições vale antes de conferir a chave; o pedido criado pela API aceita até 100.000 unidades por item.
- **Telas:** botões maiores no celular na aprovação de arte, em produtos e em perfis. Textos do cadastro e do perfil Financeiro deixam de sugerir que o sistema emite nota. Filtros de relatório aceitam só uma das datas; valores desconhecidos na URL voltam ao padrão. Ajuste de preço por canal em branco é "sem ajuste" e valor inválido é recusado. Remover foto de produto avisa se não conseguir.
- **Reproduzir na TV:** só quem configura a gráfica ou gerencia a produção troca a tela das TVs.
- **Auditoria do link da proposta:** cada visita do cliente ao link (inclusive robôs de pré-visualização do WhatsApp) gravava uma linha na auditoria. Agora o link só é auditado quando é criado, revogado, muda de prazo ou é excluído.

### Adicionado

- **Agentes revisores (desenvolvimento):** `revisor-seguranca`, `caca-falhas-silenciosas` e `revisor-next` em `.claude/agents/`, adaptados do projeto aberto ECC (licença MIT) às regras do graphicX, ao lado do `revisor-banco`.

### Adicionado

- **Checagem das migrations (desenvolvimento):** `npm run db:checar` confere as regras do banco antes do push: delimitador `$$` quebrado, tabela nova sem RLS, políticas, auditoria, `organization_id` ou `revoke ... from anon`, função `security definer` sem `search_path` fixo ou executável por qualquer um, valor de enum criado e usado na mesma migration, `grant all` para anon e tabela sem teste pgTAP. Roda no CI (teste que confere todas as migrations) e como hook do Claude Code ao gravar uma migration. Inclui o agente `revisor-banco` (`.claude/agents/`), que revisa o diff com o checklist de segurança e multi-empresa do projeto. Ideia adaptada do revisor de banco do projeto aberto ECC (licença MIT), com as regras do graphicX.

## [1.8.0] - 2026-12-10

### Adicionado

- **Orçamentos com proposta e aceite do cliente (roadmap de vendas, item 1):** o orçamento ganha **validade** (15 dias por padrão) e **condições** (pagamento, prazo), editáveis em cada um. No pedido, o bloco **Proposta** tem o botão **Enviar proposta**, que guarda uma versão com os itens e totais daquele momento e gera um link para o cliente (botão para mandar pelo WhatsApp ou copiar). Sem login, o cliente confere a proposta e escolhe **Aceitar** (o orçamento vira pedido na hora, em Novo ou Aguardando arte, como no botão "Aprovar orçamento") ou **Pedir ajuste** (com comentário). As respostas ficam no histórico do pedido com nome, data, IP e navegador, e a equipe recebe um aviso na tela. Se o orçamento for editado depois do envio, o link deixa de aceitar e mostra que a gráfica está revisando; reenviar cria a versão seguinte e as anteriores ficam guardadas. Depois da validade, o link mostra "Proposta vencida" e não aceita mais (a equipe ainda pode aprovar pelo pedido). **Proposta impressa** com dados da gráfica, validade, condições e campo de "de acordo". A aba Orçamentos da lista de pedidos ganha os filtros **Vencem em até 3 dias** e **Vencidos** e um selo de validade. A proposta não é documento fiscal.
- **Configurações → Pedido de venda:** validade padrão do orçamento, condições padrão e como a proposta mostra os preços (preço de cada item ou só o total).

### Alterado

- Orçamentos que já existiam ganharam validade de 15 dias contados da criação.

## [1.7.0] - 2026-12-09

### Adicionado

- **Pedido de venda (Fase 9.1):** a venda rápida virou **Nova venda** (`/vendas/nova`; o endereço antigo redireciona). O preço vem sempre do cadastro e os totais são recalculados no banco. A venda guarda o **vendedor** (pode ser outra pessoa da equipe; o ranking do Início passa a usar ele), o marcador **1ª compra** e a observação padrão.
- **Desconto em dois níveis:** quem tem a permissão nova **Vendas** dá desconto até o limite do vendedor (15% por padrão). Acima disso, até o limite do gerente (30%), um gerente com **Liberar desconto** digita o próprio usuário e senha (e o código do autenticador, se tiver) no aparelho do vendedor; a liberação vale 5 minutos, para uma venda, e fica no histórico do pedido. Tentativas limitadas por gráfica.
- **Configurações → Pedido de venda:** limites de desconto, pagamento obrigatório, aviso de cliente com contas em atraso, marcador de 1ª compra, observação padrão e opções de impressão.
- **Status Vendido e tela Vendas (Fase 9.2):** o pedido de venda termina em **Vendido** (com data e hora da venda), só vendas chegam a esse status, e a venda concluída não pode ser editada nem apagada — só cancelada ou devolvida. Vendas ficam fora do quadro de Produção. Nova tela **Vendas** (`/vendas`) com período, busca, vendido no período, ticket médio, descontos, vendedor e marcador de 1ª compra.
- **Documento do pedido de venda (Fase 9.3):** botão **Imprimir** na venda (e no pedido de venda) abre o documento para conferência e assinatura: dados da gráfica, cliente, vendedor, pagamento, itens com SKU e descrição complementar, totais com desconto, observações, campos de assinatura e data. Imprime ou salva em PDF pelo navegador e avisa que não é nota fiscal. Segue as opções de Configurações → Pedido de venda: QR Code ou código de barras, foto dos produtos e ordem dos itens. Venda cancelada sai com a marca CANCELADA.
- **Cancelamento e devolução de vendas (Fase 9.4):** na venda concluída, quem tem a permissão nova **Cancelar e devolver vendas concluídas** (só o Administrador, por padrão) pode **devolver itens** (total ou parcial) ou **cancelar a venda**, sempre com motivo e confirmando a própria senha. Produtos prontos voltam ao estoque; o valor, com o desconto da venda, é abatido do a receber em aberto ou vira uma conta a pagar "Estorno da venda #N" se já foi recebido. Clicar duas vezes não duplica a operação. Tudo fica no histórico do pedido, que não aceita exclusão de ocorrências. Produtos sob encomenda não voltam ao estoque (os insumos já foram usados).
- **Nota fiscal nos pedidos da Shopee (anexar XML):** a Shopee Brasil só libera a etiqueta com a NF-e. No pedido da Shopee, quem tem a permissão **NF-e → gerenciar** anexa o XML da nota autorizada, emitida no emissor que a gráfica já usa. O GraphicX confere o arquivo (NF-e modelo 55, autorizada pela SEFAZ, fora de homologação, emitida pelo CNPJ da gráfica cadastrado em Configurações → Empresa, até 1 MB), guarda em armazenamento privado e envia à Shopee pela fila da integração, mostrando número, série, chave e situação do envio. Avisa quando o valor da nota difere do pedido. Organizar o envio sem nota passa a explicar que falta anexar o XML. O GraphicX **não emite** nota: a emissão própria segue planejada em `docs/fases/shopee-brasil-e-nfe.md`.
- **Shopee Brasil:** a integração passa a usar o endereço da Shopee Brasil em produção e acompanha a conferência da nota: quando a Shopee aceita a NF-e, o pedido mostra a nota como enviada; quando recusa, mostra o motivo para a gráfica corrigir e anexar de novo.
- **Dados fiscais do produto para a Shopee:** no cadastro do produto, além de NCM, CEST e CFOP, entram CFOP para outro estado, CSOSN, origem da mercadoria e unidade comercial; na variação, o GTIN/EAN (código de barras). A publicação na Shopee envia esses dados (a Shopee usa na nota fiscal) e passa a exigir o NCM. Alterar os dados de um produto já anunciado atualiza os anúncios.
- **Ordem de serviço impressa:** botão **Imprimir OS** no pedido, com dois modelos à escolha de quem imprime (a última escolha fica guardada no aparelho): **uma folha por item**, com produto, medida e quantidade em letra grande para acompanhar a peça na produção, ou **uma folha por pedido**, com os itens em tabela. A OS traz dados da gráfica e do cliente, canal e rastreio, medida, quantidade, acabamento, área em m², miniatura da arte aprovada (avisa quando ainda não foi aprovada), datas, atendente, caixinhas das etapas e o QR Code do pedido.
- **Medida e acabamento no item do pedido:** largura e altura (cm) e acabamento em cada item, no cadastro e na edição do pedido, mostrados na tela do pedido e na OS.
- **Artes em tempo real:** o link de aprovação do cliente se atualiza sozinho (consulta leve a cada 15 s) e avisa quando chega uma prova nova; com a permissão do cliente, o aparelho também avisa enquanto a página estiver aberta. Na equipe, o pedido e a fila de Artes se atualizam na hora, e quem está logado recebe um aviso (na tela e, se permitir, do computador) quando o cliente envia um arquivo, aprova ou pede alteração.
- **Relatório de vendas (Fase 10.2):** novo menu **Relatórios** (permissão **Relatórios → ver**) com `/relatorios/vendas`. Filtros de período (atalhos ou datas), canal, status, colaborador e cliente. Cards de receita bruta, receita líquida (menos taxas), pedidos, ticket médio, cancelados e devoluções, com variação sobre o período anterior e a definição de cada número na tela. Evolução por dia, semana ou mês com o período anterior e o mesmo período do ano passado; vendas por colaborador e por equipe (sem Shopee), por canal, produtos e variações mais vendidos, clientes com histórico, dias e horários de pico e conversão de orçamentos. Lista dos pedidos que entraram na conta e exportação em CSV ou Excel. Orçamentos e cancelados ficam fora da receita, como no DRE.
- **Painel touch de produção** (`/painel/producao`, atalho em Produção): tela cheia para TV ou tablet na fábrica com as filas **Fila para imprimir**, **Imprimindo** e **Acabamento**, em ordem de prazo. Cada cartão mostra número, cliente, prazo, canal, miniatura da arte aprovada, itens com medida e acabamento, e um botão grande para concluir a etapa (o pedido segue para a próxima na hora, com **Desfazer** por 10 segundos). Setores para cada TV (Tudo, Impressão, Acabamento), aba **Feito hoje** com quem concluiu e a que horas, atualização em tempo real, relógio e botão de tela cheia.
- **SLA das ordens de serviço:** cada OS de produção mostra quanto do prazo ainda resta, de **100%** na confirmação a **0%** no prazo e **negativo** quando atrasa, com o tempo em texto ("faltam 1d 4h", "atrasado 5h"). O prazo é o limite de postagem da Shopee ou o fim do dia da data de entrega; a OS conclui ao chegar em Expedição (e volta a contar se retornar de etapa). O selo aparece na lista de pedidos, no quadro de Produção e no painel touch, muda de cor em atenção (menos de 25%), crítico (menos de 10%) e atraso, e se atualiza sozinho a cada minuto.
- **Relatório de desempenho (SLA)** em `/relatorios/sla`, numa aba ao lado do relatório de vendas: OS concluídas no período, percentual no prazo, concluídas com atraso, tempo médio de produção, atraso médio e SLA médio na conclusão; situação atual da produção (em aberto, atrasadas, em risco, sem prazo); desempenho por canal e por colaborador; e as 50 OS com maior atraso.
- **SLA da OS, versão 2:** o relógio **pausa** enquanto a OS espera o cliente (Orçamento, Aguardando arte e Aguardando aprovação) e o selo mostra "Pausado"; a OS conclui quando o pedido é **enviado** (ou entregue no balcão), não mais em Expedição; sem data de entrega, o prazo vem do maior **prazo de produção** dos produtos do pedido. Pedidos existentes foram recalculados pela linha do tempo.
- **Configurações → SLA da OS** (`/configuracoes/sla`): horas corridas ou **horário comercial** com o expediente de cada dia da semana, **feriados** (com atalho para os nacionais do ano) e os limites de **atenção** e **crítico** do selo. Em horário comercial o tempo aparece em "horas úteis" no selo e no relatório.
- **Responsável pela OS:** no pedido dá para designar alguém da equipe ou "Assumir a OS"; o responsável continua o mesmo quando a OS muda de etapa, até alguém designar outra pessoa. Toda troca vai para a linha do tempo, e o nome aparece no card do quadro de Produção.
- **OS mais completa:** comentários da linha do tempo aceitam **anexo** (até 50 MB); novo bloco **Tempo em cada etapa** (quanto a OS ficou em cada etapa e quem respondeu por ela); bloco **Alterações**, com o antes e depois de cada campo da OS e dos itens (só para quem administra a gráfica); e o selo do SLA no topo do pedido.
- **Relatório de OS** em `/relatorios/os`: OS confirmadas no período, com filtros por etapa, canal, responsável, situação do prazo e cliente ou número, contagem por situação do SLA e exportação em CSV ou Excel.
- **Arquivos da gráfica (Fase 10.1):** novo menu **Arquivos** (permissão nova **Arquivos**, ver e gerenciar) para guardar logos, modelos, fontes e artes num lugar só. Pastas criadas pela própria gráfica (apagar a pasta não apaga os arquivos), etiquetas, busca por nome, filtro por pasta, etiqueta, tipo (PDF, vetor, imagem, compactado) e vínculo. Aceita PDF, AI, CDR, SVG, EPS, PSD, PNG, JPG, TIFF, WEBP e ZIP até 50 MB cada, envio de vários de uma vez, download por link temporário e o espaço usado no topo da tela. O pedido e o produto ganharam o bloco **Arquivos**, com envio ali mesmo; na lista de clientes, o atalho abre os arquivos do cliente. Atendimento e Designer começam podendo gerenciar; Produção e Expedição, só ver. A Plataforma mostra o espaço usado por gráfica (sem acesso aos arquivos). O backup por gráfica guarda os dados dos arquivos, não o conteúdo.
- **API v1 e webhooks (Fase 10.3):** em **Configurações → API e webhooks** (permissão nova **Integrações (API)**, sensível, só o Administrador começa com ela) a gráfica cria **chaves de API** com acessos escolhidos (ler pedidos, criar pedidos, ler clientes, produtos e estoque). A chave aparece uma vez e o graphicX guarda só o hash; revogar é definitivo. Rotas `GET /api/v1/pedidos`, `/api/v1/pedidos/{id ou número}`, `/api/v1/clientes`, `/api/v1/produtos` e `/api/v1/estoque`, e `POST /api/v1/pedidos` com o preço sempre vindo do cadastro e o cabeçalho `Idempotency-Key` para não duplicar pedidos. Limite de 60 requisições por minuto por chave. **Webhooks** avisam pedido criado, mudança de etapa, arte respondida e estoque abaixo do mínimo, com assinatura HMAC SHA-256 (`X-GraphicX-Signature`), nova tentativa com espera crescente (até 8), reenvio manual e as últimas entregas na tela. O segredo do webhook também aparece uma vez só.
- **Permissão Alterar preço de produto com ficha técnica** (`pedidos.alterar_preco`): sem ela, o preço desses produtos fica travado no do cadastro, na venda e no pedido. Produtos sem ficha técnica continuam com preço livre no pedido.

### Alterado

- Perfis que gerenciam pedidos ganharam a permissão **Vendas**. Liberar desconto e alterar preço ficam só com o Administrador até a gráfica conceder a outros perfis.

### Segurança

- **Limite de tentativas de senha no login:** depois de 5 senhas erradas na mesma conta (ou 20 no mesmo IP) em 15 minutos, o login fica bloqueado até a janela passar, com aviso para usar “Esqueci minha senha”. Entrar com a senha certa zera a contagem da conta. A mensagem é a mesma para contas que existem ou não.

### Corrigido

- Mensagens de erro dos pedidos apareciam com acentos quebrados ("NÃ£o foi possÃ­vel").

## [1.6.2] - 2026-11-18

### Corrigido

- **Recuperação de senha com verificação em duas etapas:** quem tem app autenticador digita o código de 6 dígitos antes da tela de nova senha, e a senha passa a ser pedida uma vez só (antes, o formulário reaparecia depois do código). A verificação também é pedida para quem cadastrou o autenticador sem o cargo exigir.

## [1.6.1] - 2026-11-17

### Corrigido

- **Recuperação de senha:** o link do e-mail deixa de cair em "link inválido". O endereço de retorno vai sem parâmetros (para casar com as URLs liberadas no Supabase), e o link usa `token_hash`, que funciona mesmo abrindo o e-mail em outro navegador ou no celular. Na homologação, o link volta para o próprio endereço da `develop`, e não mais para produção.
- **Aviso de link inválido:** aparece também para quem já está logado, em vez de redirecionar direto para o painel.

### Alterado

- **E-mail de recuperação da GraphicX:** em português, com a logo GX e as cores da marca (`supabase/templates/recovery.html`). Enviado por SMTP próprio, configurado no painel de cada projeto do Supabase.
- **Depois de criar a nova senha pelo link**, a sessão é encerrada em todos os aparelhos e a pessoa volta ao login com o aviso "Senha alterada! Entre com a nova senha.". O primeiro acesso com senha provisória continua indo direto para o painel.
- **Dados de demonstração:** opção `--listar` no script `npm run demo:dados`.

## [1.6.0] - 2026-11-05

### Adicionado

- **Produto com preço e estoque no cadastro (Fase 8.2):** o produto novo pode já nascer com a primeira variação (SKU, preço, estoque inicial e mínimo). Variações ganham **estoque mínimo** e, ao serem criadas, **estoque inicial**, que entra uma única vez no histórico como "Estoque inicial" (índice único no banco; reenviar não duplica).
- **Dados de demonstração (Fase 8.5):** `npm run demo:dados -- <slug>` cria 10 insumos, 5 produtos e 7 variações com ficha técnica e estoque inicial, só em gráficas marcadas como demonstração (`organizations.is_demo`, com `--marcar-demo`). Pode rodar de novo sem duplicar; os SKUs começam com DEMO-.

### Corrigido

- **Inventário (Fase 8.3):** o ajuste de estoque deixa de somar a quantidade ao saldo. Novo botão **Inventário** no Estoque: você digita a quantidade contada, vê "saldo atual → saldo final" antes de confirmar, e ela passa a ser o saldo. O histórico guarda saldo anterior, saldo final, motivo, quem contou e quando (função `inventory_count`, com trava contra contagens simultâneas). O banco recusa ajustes lançados fora do inventário.
- **Provas (Fase 8.1):** a equipe passa a ver, na tela do pedido, os pontos que o cliente marcou na prova, no lugar exato e em qualquer tamanho de tela, com a visualização ampliada e o comentário de cada ponto. A miniatura deixa de ter proporção fixa, que deslocava os pontos. A arte original não é alterada.

### Alterado

- **Busca no lugar de listas longas (Fase 8.4):** itens das movimentações, do inventário, da baixa por ficha técnica e os insumos da ficha técnica agora se escolhem por busca (nome, SKU ou variação; teclado, celular e aviso de "nenhum item encontrado"). Novo tipo de campo `search` no formulário padrão.
- **Marca d'água das provas:** o texto passa de "PROVA #1001" para "Pedido #1001" (no PDF, "Pedido #1001 · gráfica"). Provas já enviadas continuam com o texto antigo, que está gravado no arquivo.

## [1.5.0] - 2026-11-03

### Adicionado

- **Cópia externa dos backups no Cloudflare R2:** cada backup criptografado também é enviado para um bucket do R2, fora do Supabase. Se o projeto do Supabase se perder, os backups continuam existindo. Arquivo sem criptografia nunca sai; falha no R2 não derruba o backup e aparece na Plataforma (selo "Cópia externa" ou "Cópia externa falhou"). A retenção apaga as cópias antigas nos dois lugares. Variáveis `R2_*` na Vercel; a política de privacidade passa a citar a Cloudflare.

### Corrigido

- **CI:** o E2E sobe um Supabase local e roda em todo PR, então telas que usam o banco (como o link de arte) também são testadas antes do merge.
- **Plataforma → Backups:** o cadeado do selo "Criptografado" fica na mesma linha do texto.

## [1.4.1] - 2026-11-02

### Corrigido

- **Acessibilidade (auditoria WCAG 2.1 AA):**
  - Contraste: selo "Atrasado" no tema escuro (2,77:1 → 6,95:1, novo token `--destructive-foreground`); selos de canal no tema claro (Shopee, WhatsApp e Balcão com tons mais escuros, acima de 4,5:1); abas inativas no tema claro.
  - Logo das páginas legais com nome acessível igual ao texto visível; cabeçalho da primeira coluna do DRE; campo de arquivo das fotos fora do Tab (o botão já o aciona); área de edição da etiqueta com nome e instrução para leitor de tela.

### Adicionado

- **Teste automático de acessibilidade** (`e2e/acessibilidade.spec.ts`): axe-core nas páginas públicas (login, recuperar senha, privacidade, termos, conectar TV e link de arte), no computador e no celular, temas claro e escuro.

## [1.4.0] - 2026-11-02

### Adicionado

- **Backups criptografados:** cada backup de gráfica sai criptografado com AES-256-GCM usando a chave `BACKUP_ENCRYPTION_KEY` (só na Vercel), amarrado à gráfica e com verificação de integridade. O banco guarda só a impressão da chave. A tela Plataforma → Backups mostra "Criptografado" em cada cópia e avisa se a chave faltar ou for inválida. Novo comando `npm run backup:abrir` para abrir um backup na hora de restaurar. A política de privacidade passa a citar a criptografia.

## [1.3.0] - 2026-11-02

### Alterado

- **Permissão própria para LGPD:** exportar e anonimizar clientes passa a exigir a nova permissão **Dados pessoais (LGPD)** (`lgpd.gerenciar`), em vez de "Cadastros: gerenciar". Só o Administrador começa com ela; cada gráfica pode concedê-la a outros perfis em Configurações → Perfis. O banco deixa de criar "ver" automático para módulos que não têm essa ação.

## [1.2.0] - 2026-11-02

### Adicionado

- **Política de Privacidade e Termos de Uso** (`/privacidade` e `/termos`): páginas públicas, sem login, conforme a LGPD. Explicam os papéis (gráfica controladora, GraphicX operador), os dados tratados, as bases legais, os cookies (só essenciais), os fornecedores, a retenção e os direitos dos titulares. Os Termos incluem a política de reembolso. Links no login, no link de arte do cliente e no menu do usuário. Dados do operador ficam em `src/lib/legal.ts`.
- **Registros de acesso** (Marco Civil, art. 15): cada entrada no sistema (login e link de recuperação de senha) grava data, hora, IP e navegador na tabela `access_logs`, fechada para os clientes e apagada automaticamente após 6 meses (pg_cron).
- **Teste de cobertura do RLS:** garante que toda tabela do banco tem RLS e políticas, que as views aplicam o RLS de quem consulta e que o acesso anônimo não lê nenhuma tabela.
- **LGPD no cadastro de clientes:** quem gerencia os cadastros pode **exportar os dados** de um cliente (arquivo JSON com cadastro, pedidos, itens e aprovações de arte) e **anonimizar** o cliente quando ele pedir a exclusão. A anonimização apaga nome, CPF/CNPJ, contatos, endereço e observações do cadastro, dos pedidos, do a receber e do histórico de alterações, e mantém os pedidos e valores para os relatórios. Fica bloqueada enquanto houver pedido em andamento. Função `anonymize_customer` com teste pgTAP.
- **Retenção dos dados de compradores da Shopee:** nome, telefone e identificador do comprador ficam 5 anos, contados de 1º de janeiro do ano seguinte à entrega ou ao cancelamento (CTN art. 173, CDC art. 27 e Código Civil art. 206, § 5º, I). Depois disso, uma rotina diária (pg_cron, 3h30) anonimiza esses dados nos pedidos, no a receber, nas avaliações e no histórico. Pedido e valores continuam.

### Alterado

- **Financeiro:** trocar o nome do cliente de um pedido atualiza só o nome no a receber, sem recalcular valores, taxa ou vencimento (também em contas já recebidas).

## [1.1.0] - 2026-10-26

### Alterado

- **Início:** os atalhos deram lugar ao **ranking da equipe** (Hoje, mês atual e mês passado), em tabela com colunas ordenáveis no computador e cards no celular: vendas, pedidos, ticket médio, comissão, pedidos produzidos e última venda de cada pessoa. Vendas são os pedidos confirmados que a pessoa lançou (os da Shopee não contam); produzidos são os pedidos que a pessoa levou à Expedição. Valores em R$ e comissão só aparecem para quem vê o financeiro.

### Adicionado

- **Comissão por colaborador:** percentual próprio de cada pessoa sobre as vendas que ela lança, definido no cadastro da equipe (Configurações → Equipe, coluna Comissão) por quem gerencia o financeiro. Tabela `seller_commissions` com RLS: quem vê o financeiro lê todas; cada pessoa só lê a própria. O ranking do Início usa esse percentual.

## [1.0.2] - 2026-10-26

### Alterado

- A interface ocupa a tela inteira no computador (sem a largura máxima centralizada).

## [1.0.1] - 2026-10-26

### Corrigido

- **Backup por gráfica** chega de fato à produção: a regra `backups/` do `.gitignore` escondia o código (Plataforma → Backups dava 404 e a rotina diária não existia). Agora a regra vale só para a pasta da raiz.

### Adicionado

- `npm run plataforma:superadmin:producao`: cria só o SuperAdmin, sem gráfica.

## [1.0.0] - 2026-10-26

Primeira versão em produção: um único banco Supabase de produção para todas as gráficas (isolamento por gráfica com RLS), separado do banco de desenvolvimento. Reúne as Fases 1 a 5 e 7 (a Fase 6, NF-e, foi adiada).

### Adicionado

- **Backup por gráfica** (Plataforma → Backups): rotina diária automática (Vercel Cron) que copia todos os dados de cada gráfica, separados, para um armazenamento privado; guarda os últimos 14 automáticos; o SuperAdmin acompanha data, tamanho e registros e pode fazer um backup na hora, sem ver o conteúdo.

## [0.6.0] - 2026-10-23

### Fase 7 — Marketing Shopee

#### Adicionado

- **Marketing** (menu novo, permissão própria `marketing`): impulsionamento automático dos anúncios da Shopee a cada 4 horas, com lista de prioridade em rodízio (5 por vez, pula pausados e sem estoque).
- **Avaliações da Shopee** trazidas a cada hora: 4 e 5 estrelas respondidas sozinhas; 1 a 3 estrelas ficam com resposta sugerida para revisar, editar, enviar ou ignorar.
- **Modelos de resposta** por faixa de estrelas (tom amigável), com {comprador}, {produto} e {loja}, editáveis pela gráfica; assinatura por loja.
- Verificador de ambiente confere as variáveis da Shopee e o `CRON_SECRET`.
- **Venda rápida** (Pedidos → Venda rápida): balcão em uma tela, com leitor de código (SKU + Enter), quantidade, desconto, pagamento e cliente opcional; o pedido nasce entregue, o estoque é baixado na hora e, com "pagamento recebido agora", a conta já fica recebida.
- **Início vira o dashboard:** vendas de hoje e do mês, meta, pedidos em andamento, prazos de hoje, atrasados, artes aguardando, estoque crítico, avaliações para revisar, produção por etapa, próximos prazos e últimas vendas (cada bloco conforme a permissão).

#### Segurança

- Next.js 16.4.3 e zod 4.6.7 (vulnerabilidades conhecidas); `npm audit` sem pendências.

## [0.5.0] - 2026-10-15

### Fase 5 — Shopee

#### Adicionado

- **Integrações:** Configurações → Integrações com o botão "Conectar loja da Shopee" (autorização OAuth; tokens no Supabase Vault com renovação automática), situação de cada loja, fila de sincronização com novas tentativas e últimas chamadas.
- **Pedidos da Shopee** entram sozinhos ao serem pagos (aviso da Shopee + conferência a cada 15 min), sem duplicar, com itens ligados pelo anúncio ou pelo SKU, prazo de postagem, cancelamento e envio vindos da Shopee e a **taxa real** do repasse na conta a receber.

- **Anúncios e estoque:** importação dos anúncios com vínculo pelo SKU, envio de estoque com margem de segurança por loja, preço do canal Shopee (ligado por loja) e prazo de postagem (pré-encomenda acima de 3 dias).
- **Publicar na Shopee** a partir do cadastro: categoria, atributos, formas de envio, fotos e variações, com conferência do que falta antes de publicar.
- **Expedição:** organizar o envio da Shopee em lote (agência ou coleta), etiquetas de envio da Shopee em um PDF só e rastreio do pedido.
- **QR Code de identificação** em cada pedido (e em lote na Expedição): etiqueta 10×15 cm ou folha A4 com número, cliente, prazo e itens; o QR abre o pedido no GraphicX. Também dá para **copiar o QR Code** (imagem), copiar o link ou baixar.
- **Etiqueta de envio em cada pedido:** Shopee usa a etiqueta oficial (organiza o envio na hora, se preciso); balcão e WhatsApp usam a etiqueta do GraphicX com destinatário, remetente (endereço da gráfica, novo em Dados da gráfica) e QR.
- **Reproduzir na TV** (ícone de transmitir no topo, como o do YouTube): escolhe uma TV conectada e manda a tela que está aberta (produção, prazos, artes, faturamento ou estoque), com "Parar" para voltar a girar; inclui "Vincular com código de TV". Qualquer pessoa da gráfica pode reproduzir; vincular é de quem gerencia as configurações.
- **TV: conectar com código (como no YouTube):** a TV abre `/tv` e mostra um código e um QR; quem está logado digita o código (ou lê o QR) em Configurações → Dispositivos de TV e a TV entra no painel sozinha, lembrando o aparelho. Botão **Transmitir** (Chromecast/Google Cast pelo Chrome), **Ligar** de novo uma TV desligada e **Excluir**. TV desligada ou excluída sai do painel na hora.
- **Modelos de etiqueta:** botão Excluir também dentro do editor.
- **Mensagem automática no chat da Shopee** após a compra, com o link para o cliente enviar a arte (ligada por loja em Ajustes, texto editável com {loja}, {pedido} e {link}); se a Shopee não liberar o chat para a conta, a tela de Integrações avisa. O pedido mostra quando o link foi enviado.
- **Modelos de etiqueta** (Configurações → Modelos de etiqueta): a gráfica usa o modelo do GraphicX, cria o seu do zero ou sobe a arte da própria etiqueta e posiciona por cima textos com campos do pedido, QR Code, logo, caixas e linhas; tamanho livre, um modelo padrão por tipo e escolha do modelo na hora de imprimir. Pedidos lançados à mão no canal Shopee usam a etiqueta da gráfica.
- **Cadastrar cliente ao criar o pedido**, já com nome, WhatsApp e canal digitados; o cliente fica selecionado no pedido.

#### Removido

- **Magalu e TikTok Shop** saem do produto: a GraphicX integra somente a Shopee. Canais retirados do banco, das telas e dos preços por canal.

## [0.4.0] - 2026-10-11

### Fase 4 — Dashboard TV + Financeiro básico

#### Adicionado

- **Financeiro:** visão geral com faturamento de hoje, da semana e do mês contra a **meta mensal** (dia e semana pelos dias úteis), contas em aberto e vencidas e saldo do mês.
- **Contas a receber** automáticas a partir dos pedidos confirmados (total, taxa e prazo da forma de pagamento), acompanhando total, cancelamento e reabertura; contas avulsas; baixa com data.
- **Contas a pagar** com categorias editáveis, fornecedor e recorrência mensal (a próxima parcela nasce ao pagar).
- **Fluxo de caixa** (realizado e previsto), **DRE simplificado** dos últimos 6 meses e **margem por produto** (vendas − insumos − taxas).
- Custo dos insumos guardado em cada baixa (custo médio do momento).
- Exportação em **CSV e Excel** de todos os relatórios.
- **Painel de TV** (`/tv/<link>`): tela cheia e escura, rotação automática entre produção, prazos, artes, faturamento × meta, vendas por canal e estoque crítico; atualiza a cada 30 s. Cada TV tem link próprio só de leitura, revogável, com valores em R$ desligados por padrão.

## [0.3.0] - 2026-10-08

### Fase 3 — Pedidos + PCP + Aprovação de Artes

#### Adicionado

- **Pedidos** de todos os canais numa lista só, com filtros por etapa, canal e busca, e indicadores (em andamento, atrasados, postam hoje, em aprovação).
- **Novo pedido / orçamento**: itens com o preço do canal, prazo sugerido em dias úteis, frete, desconto e forma de pagamento; orçamento vira pedido com um clique.
- **Data limite de postagem** destacada (vermelho quando atrasa ou vence hoje).
- **Linha do tempo** do pedido com mudanças de status, arte e comentários da equipe.
- **Estoque nos pedidos**: insumos reservados ao confirmar, baixados ao entrar em impressão (pronta-entrega: no envio) e devolvidos ao cancelar.
- **Aprovação de artes**: link seguro para o cliente (sem login) enviar arquivos e aprovar ou pedir alteração marcando pontos na prova; provas versionadas (v1, v2…) com **marca d'água** aplicada no servidor; arquivo final em alta separado; comprovante de aceite com data, IP e versão.
- **Fila de artes** do designer e **quadro de produção (Kanban) em tempo real**, com arrastar e soltar no computador e botão de avançar no celular.
- Permissão por etapa: artes, produção e expedição só movem o pedido nas suas etapas.
- Testes do banco (pgTAP) no CI para as regras de pedidos, estoque e aprovação.

## [0.2.0] - 2026-10-08

### Fase 2 — Cadastros + Estoque

#### Adicionado

- **Cadastros**: clientes (CPF/CNPJ validados, endereço pelo CEP, canal de origem), fornecedores, categorias, insumos e formas de pagamento (taxa e prazo).
- **Produtos** com variações (SKU, tamanho, espessura, cor, acabamento, peso e medidas), fotos em armazenamento privado e dados fiscais (NCM, CEST, CFOP).
- Produção **sob encomenda** ou **pronta-entrega**, por produto.
- **Preço por canal**: preço base + ajuste % por canal (balcão, Shopee, Magalu, TikTok Shop, WhatsApp), com valor manual opcional por variação.
- **Ficha técnica** por variação (insumo, quantidade e % de perda), com custo e margem calculados e cópia entre variações.
- **Estoque**: entradas, saídas, ajustes, perdas, reservas e liberações, com histórico que não pode ser apagado; **custo médio ponderado** atualizado a cada entrada.
- **Disponibilidade** por variação (peças prontas + quanto dá para produzir pela ficha técnica) e **baixa pela ficha técnica**.
- **Sugestão de compra** para insumos abaixo do mínimo, agrupada por fornecedor.
- Acesso aos cadastros por permissão (quem vê pedidos, estoque ou financeiro enxerga o que precisa).

## [0.1.0] - 2026-10-08

### Fase 1 — Fundação

#### Adicionado

- Projeto Next.js 16 (App Router, Cache Components) com TypeScript estrito, Tailwind CSS 4 e shadcn/ui.
- Marca da plataforma **graphicX**: logo, ícones do PWA e design system (laranja, azul-marinho, verde-azulado, azul-céu, roxo e verde-limão), fonte Poppins e tema **claro, escuro e automático**, com contraste AA conferido.
- **Multi-empresa (SaaS)**: gráficas (tenants), vínculo pessoa↔gráfica com perfil por gráfica, isolamento por RLS.
- **Perfis de acesso configuráveis** por gráfica (Ver/Gerenciar por módulo), com perfil Administrador fixo, perfis iniciais editáveis, proteção contra escalada de privilégio e MFA para perfis sensíveis.
- **Senha provisória**: quem recebe a senha de um admin cria a própria no primeiro acesso.
- Andamento do projeto visível só para o SuperAdmin, na Plataforma.
- Login único por **e-mail ou usuário** `nome.cargo`, seletor de gráfica para quem trabalha em mais de uma e troca pelo header.
- **MFA obrigatório** (app autenticador) para admins e SuperAdmin, exigido também pelo banco (`aal2`).
- Painel da **plataforma** (SuperAdmin): cadastro de gráficas e do primeiro admin, ativar/desativar.
- Recuperação de senha por e-mail (`/esqueci-senha`).
- Perfis de acesso (admin, atendimento, designer, produção, expedição, financeiro) com RLS no Postgres.
- Tabela de auditoria com trigger genérico (quem alterou o quê e quando).
- Layout responsivo: sidebar no desktop, navegação inferior no celular e menu filtrado por perfil.
- Gestão da equipe da gráfica (admin): adicionar pessoa nova ou existente, perfil, desativar, redefinir senha e MFA.
- Página _Meu perfil_: nome, troca de senha e tema.
- PWA instalável (manifest e ícones gerados).
- Script `npm run plataforma:iniciar` para a primeira gráfica e o SuperAdmin.
- CI no GitHub Actions (formatação, lint, tipos, Vitest, build, validação de migrations, Playwright), Dependabot e template de PR.
