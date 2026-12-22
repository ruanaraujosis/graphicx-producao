# Plano do CRM (roadmap de vendas, item 2)

Plano de implementação do CRM do graphicX com as 15 ideias levantadas em 2026-12-21. Substitui a
seção 2 do `roadmap-vendas-e-relacionamento.md` como fonte do detalhe. É documento de decisão: cada
etapa só começa depois que o modelo de dados dela for aprovado, como pede o `AGENTS.md`.

Base: `develop` em 2026-12-21 (v1.8.0 em produção; Fases A e B do pacote seguinte na homologação).

> **Regra fiscal:** nada no CRM emite nem sugere emitir nota. A NF-e (Fase 6) continua adiada.

## Visão geral

| Onda | PR  | Entrega                                               | Ideias      | Esforço |
| ---- | --- | ----------------------------------------------------- | ----------- | ------- |
| A    | 1   | Cadastro ampliado: contatos, consentimento, etiquetas | 1, 2, 3, 13 | M       |
| A    | 2   | Ficha do cliente + condições comerciais + refazer     | 4, 6        | M       |
| A    | 3   | Anotações e linha do tempo                            | —           | P       |
| A    | 4   | Follow-ups, regras e WhatsApp com mensagem pronta     | 7           | M       |
| A    | 5   | Segmentos e exportação CSV                            | —           | P       |
| B    | 6   | Recompra prevista (4ª regra de follow-up)             | 5           | P       |
| B    | 7   | Classificação RFV                                     | 9           | P       |
| B    | 8   | Funil de orçamentos em kanban e motivos de perda      | 8           | M       |
| C    | 9   | Pesquisa de satisfação (NPS) pós-entrega              | 10          | M       |
| C    | 10  | Juntar clientes duplicados                            | 11          | M       |
| C    | 11  | Importar clientes por CSV                             | 12          | P       |
| C    | 12  | Eventos novos na API                                  | 14          | P       |
| D    | —   | Portal do cliente (fase própria)                      | 15          | G       |

Ideias numeradas como na conversa de 2026-12-21: 1 contatos, 2 consentimento, 3 etiquetas,
4 condições comerciais, 5 recompra, 6 refazer pedido, 7 WhatsApp pronto, 8 funil, 9 RFV, 10 NPS,
11 duplicados, 12 importar CSV, 13 indicação, 14 eventos da API, 15 portal.

**Ordem:** a onda A é o CRM mínimo e fecha o item 2 do roadmap. A onda B precisa de histórico de
pedidos e conversa com o item 4 (performance). A onda C são melhorias independentes entre si, em
qualquer ordem. O portal (D) é uma fase à parte.

## Regras que valem para todas as etapas

- **Permissão nova `crm`** com `crm.ver` e `crm.gerenciar`, em `src/lib/auth/permissions.ts` **e**
  em `private.valid_permissions()`. Na migration do PR 1, os perfis que têm `vendas.gerenciar`
  recebem as duas.
- Toda tabela nova: `organization_id`, RLS com `private.is_member` (ler) e
  `private.has_permission(organization_id, 'crm.gerenciar')` (escrever), trigger
  `private.audit_row_change()` e teste pgTAP de isolamento entre gráficas.
- Valores em R$ na ficha, no RFV e nos segmentos só para quem tem `financeiro.ver`.
- **LGPD:** `anonymize_customer` passa a limpar contatos, anotações, textos de follow-up, respostas
  de NPS e o vínculo de indicação. A exportação de dados do titular (`[id]/dados`) passa a incluir
  contatos, consentimentos e anotações.
- Cada PR roda `format`, `lint`, `typecheck`, `test`, `build` e `db:checar`; passa pelos revisores
  de banco e de segurança (`revisor-banco`, `revisor-seguranca`, `database-reviewer`,
  `security-reviewer`); a migration vai para a homologação depois do CI verde.
- Telas em tema claro e escuro, no celular com alvos ≥ 44px; tabelas viram cards.

---

## Onda A: CRM mínimo

### PR 1. Cadastro ampliado (ideias 1, 2, 3 e 13)

**Modelo de dados:**

- `customer_contacts`: `id`, `organization_id`, `customer_id`, `name` (2 a 120), `role` (texto
  livre, ex.: compras, financeiro), `email`, `phone`, `whatsapp`, `is_primary` (um por cliente,
  índice único parcial), `notes` (até 500), `created_at`, `updated_at`. O telefone e o e-mail do
  cadastro atual continuam como o contato principal do cliente; nada é migrado à força.
- `customer_consents` (histórico, só inserção): `id`, `organization_id`, `customer_id`,
  `contact_id` (opcional), `channel` (`whatsapp`, `email`, `sms`), `granted` (sim/não), `source`
  (`balcao`, `formulario`, `whatsapp`, `importacao`, `outro`), `recorded_by`, `recorded_at`. A
  situação atual é o último registro por canal (view `customer_consent_status`). Sem update nem
  delete pela aplicação: é a prova do consentimento.
- `customers.tags text[]`: até 10 etiquetas, mesmo padrão dos arquivos da 10.1 (sem tabela própria).
- `customers.owner_id` (membro, opcional): responsável pela carteira.
- `customers.referred_by_customer_id` (opcional, mesma gráfica, não pode apontar para si): quem
  indicou o cliente (ideia 13).

**Telas:** no formulário do cliente, abas Contatos e Comunicação (consentimento por canal com data e
origem); campo de etiquetas com sugestão das já usadas; responsável e "indicado por".

### PR 2. Ficha do cliente (ideias 4 e 6)

**Página `/cadastros/clientes/[id]`** com permissão `cadastros.ver`:

- Resumo: total comprado (sem devoluções), ticket médio, última compra, dias sem comprar, número de
  pedidos, etiquetas, responsável e consentimentos.
- Abas: pedidos e orçamentos, contas em aberto, artes, arquivos e contatos.
- **Alerta de inadimplência:** faixa vermelha quando há conta a receber vencida (com ícone e texto,
  não só cor).
- **Condições comerciais (ideia 4):** `customers.default_payment_terms_days` (0 a 180) e
  `customers.default_discount_pct` (0 a 30, abaixo do limite de autorização da 9.x). O orçamento e a
  nova venda já vêm preenchidos com esses valores; o desconto acima do limite continua pedindo
  autorização.
- **Refazer pedido (ideia 6):** botão em cada pedido entregue. Cria um orçamento novo com os mesmos
  itens e o preço **atual** da tabela, e liga a arte aprovada do pedido antigo como referência
  (`orders.reorder_of_id`). Exige `pedidos.criar`. Não reaproveita o arquivo se a arte tiver sido
  apagada.

### PR 3. Anotações e linha do tempo

- `customer_notes`: `id`, `organization_id`, `customer_id`, `contact_id` (opcional), `body` (até
  2000), `channel` (nulo; reservado para a Fase 14), `author_id`, `created_at`, `updated_at`. Só o
  autor edita; `crm.gerenciar` apaga.
- Linha do tempo na ficha, em ordem: pedidos e mudanças de etapa, aprovações de arte, anotações,
  follow-ups concluídos e mudanças de consentimento. Paginada (20 por vez).

### PR 4. Follow-ups, regras e WhatsApp pronto (ideia 7)

**Modelo de dados:**

- `customer_tasks`: `id`, `organization_id`, `customer_id`, `contact_id` e `order_id` (opcionais),
  `kind` (`ligar`, `whatsapp`, `email`, `enviar_proposta`, `visita`, `outro`), `title`, `notes`
  (até 1000), `assigned_to` (membro ou nulo = fila da equipe), `due_at`, `status` (`aberta`,
  `feita`, `cancelada`), `source` (`manual`, `orcamento_vencendo`, `pos_entrega`,
  `cliente_inativo`, depois `recompra`), `created_by`, `completed_at`, `completed_by`, `created_at`,
  `updated_at`. Índice único parcial em (`customer_id`, `order_id`, `source`) para as abertas,
  para a rotina nunca duplicar sugestões.
- `crm_settings` (uma linha por gráfica): cada regra com ligada/desligada e dias. Padrão:
  orçamento vencendo 3 dias antes, pós-entrega 7 dias depois, cliente inativo 90 dias, todas ligadas.
- `message_templates`: `id`, `organization_id`, `name`, `channel` (`whatsapp`, `email`), `body`
  (até 1000) com variáveis fechadas (`{cliente}`, `{contato}`, `{pedido}`, `{validade}`,
  `{gráfica}`). Vem com 3 modelos prontos, editáveis.

**Comportamento:**

- Rotina diária no pg_cron gera as sugestões. Quem recebe: o responsável pela carteira; sem ele, o
  vendedor do último pedido; sem nenhum, a fila da equipe.
- **Visibilidade:** cada pessoa vê os seus e a fila da equipe; `crm.gerenciar` vê todos e reatribui.
- Bloco **"Meus follow-ups"** no Início: hoje e atrasados.
- **WhatsApp pronto:** no follow-up do tipo WhatsApp, o botão abre `https://wa.me/<número>?text=...`
  com o modelo preenchido. Não envia nada sozinho e não usa API da Meta. Se o cliente recusou
  WhatsApp no consentimento, o botão avisa e pede confirmação (contato de serviço, como cobrança ou
  pedido pronto, continua permitido; oferta, não).

### PR 5. Segmentos

- `customer_segments`: `id`, `organization_id`, `name`, `filters jsonb` (validado por schema zod e
  por check no banco), `created_by`, `created_at`.
- Filtros: dias sem comprar, 1ª compra no período, total comprado, etiquetas, responsável, cidade,
  origem, consentimento por canal e, depois, faixa RFV.
- Exportação CSV com `crm.gerenciar`, registrada na auditoria (quem, quando, quantas linhas). Por
  padrão exporta só quem consentiu no canal escolhido.

---

## Onda B: inteligência comercial

### PR 6. Recompra prevista (ideia 5)

- Para cada cliente e categoria de produto com ao menos 2 compras, calcula o intervalo médio entre
  compras (view materializada atualizada pela rotina diária).
- Nova regra `recompra` em `crm_settings`: sugere o follow-up N dias antes da data prevista (padrão
  14). Aparece na ficha como "Próxima compra prevista: cartões, por volta de 10/03".

### PR 7. Classificação RFV (ideia 9)

- Recência, frequência e valor dos últimos 12 meses, de 1 a 5 cada, em quintis dentro da própria
  gráfica. Rótulos: campeão, fiel, promissor, em risco, perdido.
- Calculado na rotina diária em `customer_scores` (`customer_id`, notas, rótulo, `computed_at`). O
  rótulo aparece na ficha e vira filtro dos segmentos; a nota de valor só para quem vê o financeiro.

### PR 8. Funil de orçamentos e motivos de perda (ideia 8)

- Novas colunas em `orders` (só para orçamentos): `quote_stage` (`rascunho`, `enviado`,
  `negociando`), `lost_at`, `lost_reason` (`preco`, `prazo`, `sem_resposta`, `concorrente`,
  `outro`) e `lost_note`. "Perdido" não vira status novo do enum: o orçamento perdido continua
  `orcamento` com `lost_at` preenchido, e sai do funil.
- Tela kanban em Pedidos → Orçamentos, com arrastar entre colunas (e botões no celular).
- O relatório de vendas ganha os motivos de perda e a conversão por vendedor. Fecha os itens 4.2 e
  4.3 do roadmap.

---

## Onda C: melhorias independentes

### PR 9. Pesquisa de satisfação pós-entrega (ideia 10)

- `nps_surveys`: `id`, `organization_id`, `order_id`, `token_hash`, `sent_at`, `answered_at`,
  `score` (0 a 10), `comment` (até 1000), `expires_at` (30 dias).
- Link público `/p/[token]` no mesmo padrão do link de aprovação de arte: token guardado como hash,
  limite por IP, sem dados pessoais na página, uma resposta por link.
- Enviado pelo WhatsApp pronto (botão) ou junto com a regra pós-entrega. Nota ≤ 6 cria follow-up
  para o responsável. Painel com NPS do mês na ficha e nos relatórios.
- Precisa do `revisor-seguranca` por ser rota pública.

### PR 10. Juntar clientes duplicados (ideia 11)

- Tela de sugestões: mesmo documento, mesmo telefone ou mesmo e-mail na gráfica.
- RPC `merge_customers(manter, apagar)` (security definer, `crm.gerenciar` + `cadastros.gerenciar`)
  move pedidos, contas, arquivos, contatos, notas, tarefas e consentimentos, e desativa o duplicado
  (não apaga). Tudo numa transação e auditado. Não junta cliente anonimizado.

### PR 11. Importar clientes por CSV (ideia 12)

- Modelo de planilha para baixar; pré-visualização com erros por linha; até 5.000 linhas.
- Detecta duplicados pelo documento e pergunta se pula ou atualiza.
- Consentimento importado só entra com origem `importacao` se a coluna vier preenchida; nunca é
  presumido.

### PR 12. Eventos novos na API (ideia 14)

- Webhooks `cliente.criado` e `followup.concluido`, no padrão dos eventos atuais (`pedido.criado`,
  `pedido.etapa`, `arte.respondida`, `estoque.abaixo_minimo`): mesma assinatura, mesma proteção de
  SSRF, mesmo limite.
- Escopo de leitura `clientes.ler` passa a incluir contatos (sem consentimentos nem anotações).

---

## Onda D: portal do cliente (ideia 15)

Fase própria, com plano separado. Área pública onde o cliente vê os seus pedidos, a etapa de cada
um, as artes para aprovar, as propostas e a 2ª via de boleto quando houver. Decisões em aberto:

- acesso por link mágico por e-mail/WhatsApp ou por senha;
- se o cliente pode pedir orçamento e "refazer pedido" pelo portal;
- marca da gráfica (logo e cores) no portal.

Depende das ondas A e C (contatos e NPS) e passa pelos revisores de segurança antes de qualquer
código, por expor dados fora do login da equipe.

---

## Decisões

**Aprovadas em 2026-12-21** (padrões recomendados):

1. Follow-ups: cada um vê os seus e a fila da equipe; `crm.gerenciar` vê todos.
2. Regras iniciais ligadas: orçamento vencendo (3 dias antes), pós-entrega (7 dias), inativo (90).
3. Responsável pela carteira no cliente, opcional.
4. Perfis com `vendas.gerenciar` recebem `crm.ver` e `crm.gerenciar`.
5. Contatos, consentimento, etiquetas e indicação entram no PR 1; refazer pedido no PR 2;
   WhatsApp pronto no PR 4.

**A decidir antes de cada etapa:**

- ~~PR 2: o desconto padrão do cliente pode passar do limite que dispensa autorização?~~
  Decidido em 2026-12-22: o desconto padrão só preenche a tela; acima do limite do vendedor a
  venda continua pedindo a liberação do gerente. O prazo do pedido acima do prazo do cadastro
  exige crm.gerenciar ou financeiro.gerenciar.
- PR 6: recompra por categoria (proposta) ou por produto?
- PR 8: lista de motivos de perda fixa (proposta) ou editável por gráfica?
- PR 9: enviar o NPS automaticamente ou só pelo botão?
- Portal: os três itens acima.
