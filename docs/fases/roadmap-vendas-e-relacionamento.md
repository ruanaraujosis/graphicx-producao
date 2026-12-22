# Roadmap: vendas, relacionamento e custos (Fase 10.4)

Proposta priorizada para os próximos módulos comerciais do graphicX. É um documento de decisão, não
de implementação: cada item vira uma fase própria (com modelo de dados apresentado antes de codar,
como pede o `AGENTS.md`) só depois de aprovado pelo usuário.

Base: o código da `develop` em 2026-12-09 (Fases 1 a 5, 7, 8, 9, 10.1 a 10.3 e SLA da OS v2).

> **Regra fiscal:** o graphicX **não emite** NF-e nem NFC-e. A Fase 6 continua adiada até haver
> vendas (`docs/fases/shopee-brasil-e-nfe.md`). Nada neste roadmap emite nota ou deve sugerir que
> emite: documentos impressos saem com "Não é documento fiscal", como o pedido de venda da 9.3.

## Escala de esforço

| Sigla | Tamanho                                                           |
| ----- | ----------------------------------------------------------------- |
| P     | 1 PR, sem tabela nova ou com uma tabela simples (até ~2 dias)     |
| M     | 2 a 3 PRs, tabelas novas com RLS, uma tela nova (~1 semana)       |
| G     | 4 PRs ou mais, fluxo novo de ponta a ponta, E2E próprio (2+ sem.) |

## Resumo priorizado

| Ordem | Tema                                   | Esforço | Depende de        | Por que nesta posição                                                        |
| ----- | -------------------------------------- | ------- | ----------------- | ---------------------------------------------------------------------------- |
| 1     | Propostas e orçamentos                 | M       | nada              | O status `orcamento` já existe; é o começo do funil e alimenta CRM e metas   |
| 2     | CRM: ficha do cliente e follow-up      | M a G   | 1 (follow-up)     | Junta o que já está espalhado; dá o "próximo passo" para orçamentos parados  |
| 3     | Comissões: regras e fechamento do mês  | M       | 9.4 (já entregue) | Já existe o percentual; falta descontar devolução e fechar o mês com extrato |
| 4     | Performance de vendas                  | P a M   | 1, 3              | O relatório 10.2 cobre o passado; falta meta por pessoa e funil por vendedor |
| 5     | Custos de e-commerce e lucro por canal | M       | Shopee liberada   | `channel_fee` e custo médio já existem; só vale a pena com pedidos reais     |
| 6     | PDV (caixa de balcão)                  | G       | Nova venda (9.1)  | Maior esforço; só compensa se a gráfica vende muito no balcão                |

A ordem segue valor sobre esforço para uma gráfica que vende sob encomenda: orçamento e
relacionamento vêm antes do caixa de balcão. Se o usuário tiver loja com fluxo de balcão alto, o PDV
pode subir para a posição 2 sem mudar as dependências.

---

## 1. Propostas e orçamentos

> **Entregue em 2026-12-10** (branch `feat/orcamentos`): validade e condições, versões da proposta, link público com aceite ou pedido de ajuste, proposta impressa e filtros de validade. Decisões: validade padrão de 15 dias; a gráfica escolhe mostrar o preço de cada item ou só o total; o aceite leva o orçamento para Novo (ou Aguardando arte) na hora.

**Já existe:** pedido com status `orcamento` (botão "Aprovar orçamento"), conversão de orçamentos
no relatório de vendas (10.2), documento imprimível do pedido de venda (9.3) e o padrão de link
público com token do aprovador de artes (`src/app/a/[token]/`).

**Proposta, em etapas:**

1. **Validade e documento da proposta (P):** colunas `quote_valid_until` e `quote_notes` no pedido;
   o documento da 9.3 ganha a variante "Proposta comercial" (sem campo de assinatura de entrega,
   com validade, condições de pagamento e prazo de produção). Configuração da validade padrão em
   Configurações → Pedido de venda.
2. **Link para o cliente aceitar (M):** mesmo padrão do link de arte (token, expiração, limite de
   tentativas, página pública acessível). O cliente vê a proposta e clica em **Aceitar** ou
   **Pedir ajuste**; aceitar move para `novo` pelo mesmo caminho do botão interno e dispara o
   webhook `pedido.etapa` (10.3). Aceite registra data, IP e navegador, como os aceites de arte.
3. **Versões (P):** ao editar um orçamento já enviado, a versão anterior fica guardada (itens e
   total) para o cliente e a equipe compararem. Sem versões, o link sempre mostra a atual.
4. **Orçamentos vencendo (P):** lista e filtro "vence em até 3 dias" / "vencido", que alimentam o
   follow-up do CRM (item 2). Vencido não apaga nada: só marca.

**Decidir com o usuário:** validade padrão (7, 15 ou 30 dias); se o aceite pelo link exige o
pagamento de sinal (depende de meio de pagamento online, hoje inexistente); se a proposta mostra
preço por item ou só o total.

## 2. CRM: ficha do cliente e follow-up

> **Plano detalhado em `docs/fases/crm-plano.md`** (2026-12-21): 15 ideias em 4 ondas e 12 PRs,
> mais o portal do cliente como fase própria. As decisões abaixo já foram tomadas lá.

**Já existe:** cadastro de clientes com LGPD (exportar e anonimizar), "clientes com histórico" no
relatório 10.2, aviso de contas em atraso na venda, marcador de 1ª compra, bloco Arquivos do
cliente (10.1). Não existe uma página que junte tudo do cliente.

**Proposta, em etapas:**

1. **Ficha do cliente (M):** `/cadastros/clientes/[id]` com resumo (total comprado, ticket médio,
   última compra, dias sem comprar), pedidos e orçamentos, contas em aberto, aprovações de arte e
   arquivos. Só leitura sobre dados que já existem; valores em R$ só para quem vê o financeiro,
   como no ranking.
2. **Tarefas de follow-up (M):** tabela `customer_tasks` (cliente, pedido opcional, responsável,
   data, tipo: ligar, WhatsApp, enviar proposta; situação). Criadas à mão ou sugeridas por regra:
   orçamento perto de vencer, cliente sem comprar há N dias, pós-entrega. Lista "Meus follow-ups"
   no Início. Permissão nova `crm.gerenciar`.
3. **Anotações e linha do tempo (P):** notas livres no cliente, na mesma linha do tempo dos pedidos.
4. **Segmentos (P):** filtros salvos (inativos há 90 dias, 1ª compra no mês, maiores clientes) com
   exportação CSV, para campanhas fora do sistema.

**Relação com outras fases:** a Fase 14 (atendimento WhatsApp/Instagram) deve gravar as conversas
na mesma ficha; desenhar `customer_tasks` sem amarrar a um canal. A Fase 12 (agenda de OS) não
depende do CRM.

**Decidir com o usuário:** quais regras de sugestão entram primeiro e com quantos dias; se o
follow-up aparece para toda a equipe ou só para o responsável.

## 3. Comissões e ranking: evolução

**Já existe (v1.1.0 e 9.1):** percentual por pessoa em `seller_commissions`, vendedor gravado na
venda, ranking no Início (Hoje, mês atual e mês passado) e meta mensal da gráfica (Fase 4).

**Proposta, em etapas:**

1. **Base de cálculo correta (P):** a comissão passa a descontar as devoluções da 9.4 no mês em que
   acontecem (estorno de comissão). Hoje o ranking soma `orders.total` e só tira os pedidos
   cancelados; a devolução parcial fica em `order_returns` (`refund_amount`) e não abate a
   comissão. Também definir o que acontece quando a venda é cancelada num mês posterior ao da venda
   (hoje ela some do mês original).
2. **Regra por produto ou categoria (M):** percentual opcional por categoria, que vence o da
   pessoa; exemplo: placas 5%, cartões 3%. Sem regra, vale o percentual da pessoa.
3. **Fechamento do mês (M):** tela Financeiro → Comissões com o extrato de cada pessoa (pedido,
   valor, percentual, estornos), botão **Fechar mês** que congela os valores (não recalcula depois)
   e, opcionalmente, lança uma conta a pagar por pessoa. Auditado; reabrir exige permissão própria.

**Decidir com o usuário:** comissão sobre o **vendido** (como hoje) ou sobre o **recebido** (só
depois que o cliente paga); se o fechamento gera conta a pagar automaticamente.

## 4. Performance de vendas

**Já existe:** relatório de vendas 10.2 (período, colaborador, canal, produto, cliente, horário,
comparação com período anterior e ano anterior, conversão de orçamentos) e relatórios de SLA e OS.

**Proposta:**

1. **Meta por pessoa (P):** meta mensal por vendedor ao lado da meta da gráfica, com barra de
   progresso no ranking do Início e no relatório.
2. **Funil por vendedor (P):** orçamentos criados → enviados → aceitos → vendidos, com taxa de
   conversão e tempo médio até fechar, por pessoa. Depende das etapas do item 1.
3. **Motivos de perda (P):** ao marcar um orçamento como perdido, escolher o motivo (preço, prazo,
   sem resposta, outro); o relatório mostra os motivos mais comuns.

**Decidir com o usuário:** se a meta por pessoa entra no cálculo da comissão (bônus ao bater a meta)
ou fica só como acompanhamento.

## 5. Custos de e-commerce e lucro por canal

**Já existe:** taxa da Shopee em `channel_fee` em cada pedido e no a receber, receita líquida no
relatório 10.2, custo médio dos produtos (Fase 2), Margem por produto e DRE no Financeiro, boost de
anúncios (Fase 7).

**Proposta:**

1. **Lucro por pedido (M):** receita − taxa do canal − frete pago pela gráfica − custo dos itens
   (custo médio no momento da venda, congelado no item). Mostrado no pedido (para quem vê o
   financeiro) e somado por canal num relatório "Lucro por canal".
2. **Custo de anúncios (P):** lançamento mensal do gasto com anúncios por canal (manual, pois a
   Shopee não expõe esse dado de forma confiável) para o relatório descontar.
3. **Simulador de preço (P):** no produto, "preço mínimo na Shopee para margem de X%", usando a
   taxa vigente e o custo médio. Só sugere; não altera o anúncio.

**Dependência:** faz sentido depois que a Shopee estiver liberada e com pedidos reais; antes disso o
relatório sai vazio. O custo congelado no item (etapa 1) pode entrar antes, para já acumular
histórico.

**Decidir com o usuário:** se o frete pago pela gráfica é lançado por pedido ou estimado por média.

## 6. PDV (caixa de balcão)

**Já existe:** Nova venda (9.1) com leitor de código de barras (SKU exato + Enter adiciona o item),
desconto em dois níveis, pagamento, documento imprimível (9.3), cancelamento e devolução (9.4) e o
Fluxo de caixa do Financeiro.

**Proposta, em etapas:**

1. **Sessão de caixa (M):** abrir caixa com saldo inicial, suprimento e sangria com motivo, fechar
   com a contagem por forma de pagamento e a diferença registrada (como o ajuste de inventário da
   8.3: a contagem é a verdade, a diferença fica no histórico). Tabelas `cash_sessions` e
   `cash_movements` com auditoria; permissão nova `caixa.operar` e `caixa.fechar`.
2. **Tela de PDV (M):** modo tela cheia sobre a Nova venda, com atalhos de teclado, busca rápida,
   troco calculado e venda só com caixa aberto. Funciona no celular, mas pensada para computador
   com leitor.
3. **Comprovante não fiscal (P):** o documento da 9.3 em formato de bobina 80 mm, com "Não é
   documento fiscal" em destaque.
4. **Relatório de caixa (P):** sessões por operador, diferenças e sangrias no período.

**Fora do escopo:** emissão de NFC-e/cupom fiscal (ver regra fiscal no topo), integração com
maquininha (TEF) e modo offline. O pagamento por cartão segue sendo registrado à mão.

**Decidir com o usuário:** se a gráfica tem mais de um caixa ao mesmo tempo; se vender sem caixa
aberto deve ser bloqueado ou só avisado.

---

## Encaixe com as outras fases

- **Fase 11 (landing page):** independente; pode andar em paralelo com qualquer item.
- **Shopee e NF-e (Fase 6):** o item 5 depende da Shopee liberada; nenhum item depende da emissão
  própria de nota.
- **Fases 12 a 14 (agenda, chat, atendimento):** ficam depois da Shopee e da NF-e, como já
  decidido. O CRM (item 2) deve ser desenhado para receber as conversas da Fase 14.
- **API v1 (10.3):** cada item novo avalia se precisa de evento de webhook (por exemplo
  `orcamento.aceito`) ou de rota de leitura; adicionar só quando houver um uso concreto.

## Critérios para começar cada item

- O usuário escolheu o item e respondeu os pontos "Decidir com o usuário".
- O modelo de dados (tabelas, RLS, permissões novas em `permissions.ts` e
  `private.valid_permissions()`) foi apresentado e aprovado antes do código.
- Nada no texto da tela, no documento impresso ou na landing sugere emissão de nota fiscal.
