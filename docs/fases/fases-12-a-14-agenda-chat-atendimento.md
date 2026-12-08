# Fases 12 a 14: agenda, chat da equipe e atendimento

Plano das três novidades pedidas em 2026-12-07 e alinhadas em entrevista com o usuário. Elas
entram **depois** da Shopee (Fase 5, liberação pendente) e da NF-e (Fase 6, adiada). As regras de
trabalho são as mesmas da seção "Papel e forma de trabalho" de `fases-8-a-11-evolucao.md`. Elas
valem aqui sem mudança: uma branch por etapa, modelo de dados antes de codar, RLS na mesma
migration, permissão no catálogo e em `private.valid_permissions()`, pt-BR, temas claro e escuro e
celular.

Ordem escolhida: **Agenda (12) → Chat da equipe (13) → Atendimento omnichannel (14)**.

- A agenda usa o que já existe: o responsável da OS (`orders.assignee_id`) e o expediente do SLA.
- O chat interno cria a base de mensagens em tempo real, anexos e não lidas, que a Fase 14 reusa.
- O atendimento depende da aprovação do app na Meta, que pode levar semanas. Por isso fica por
  último, e o cadastro na Meta pode começar enquanto as fases 12 e 13 são feitas.

## Referências escolhidas pelo usuário

Elas servem de inspiração para o comportamento. Não copiar telas, textos ou dados.

| Referência                 | Usada em | O que aproveitar                                                                                              |
| -------------------------- | -------- | ------------------------------------------------------------------------------------------------------------- |
| Agenda do IXC Soft         | 12       | Grade com colaboradores nas colunas e horários nas linhas; arrastar OS entre horários e pessoas               |
| OmniWhats (`/atendimento`) | 14       | Fila por setor, aceitar/transferir/resolver, notas internas, respostas rápidas, etiquetas, horário, avaliação |

O OmniWhats a que o usuário tem acesso pertence a outra empresa dele. Use só como modelo de
funcionalidade: nunca leia, copie ou exponha conversas e contatos de lá, e nunca envie mensagens
por ele.

## Decisões da entrevista (2026-12-07)

| Tema                       | Decisão                                                                                                                              |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Colunas da agenda          | Colaboradores (membros da gráfica); horários nas linhas                                                                              |
| Duração do bloco           | Definida na hora por quem agenda                                                                                                     |
| Arrastar para outra hora   | **Só muda o agendamento.** Prazo de entrega e SLA não mudam; o bloco fica em alerta se passar do prazo                               |
| Arrastar para outra pessoa | Troca o responsável da OS (`assignee_id`)                                                                                            |
| Chat interno               | Canais por setor + mensagens diretas (conversa dentro da OS e menções ficaram de fora)                                               |
| Integração                 | **API oficial da Meta** (WhatsApp Cloud API, Instagram, Messenger). Sem QR Code e sem intermediário                                  |
| Canais extras              | Chat no site da gráfica (widget) e chat da Shopee (se a Shopee liberar)                                                              |
| Atendimento                | Fila, setores e transferência; criar orçamento ou pedido pela conversa; avisos automáticos da OS; respostas rápidas e notas internas |

## Fase 12: Agenda de ordens de serviço

Uma tela `/agenda` com a grade do dia (e da semana, por colaborador). Cada OS agendada vira um bloco
que pode ser arrastado para outro horário ou outra pessoa.

### 12.1 Modelo de dados

- Tabela `order_schedule`: `id`, `organization_id`, `order_id`, `user_id` (colaborador),
  `starts_at`, `ends_at` (timestamptz), `note`, `created_by` e `created_at`/`updated_at`.
  - `check (ends_at > starts_at)`; índice em `(organization_id, user_id, starts_at)`.
  - RLS: ler com `private.is_member`, escrever com `agenda.gerenciar`; trigger de auditoria.
  - O colaborador precisa ser membro da gráfica, como em `private.orders_assignee_guard`.
- Uma OS pode ter mais de um bloco, por exemplo arte num dia e impressão no outro.
  **Decidir com o usuário:** o bloco guarda a etapa (arte, impressão, acabamento) ou é livre?
- Mover um bloco para outra pessoa chama `set_order_assignee`, que já grava o evento `responsavel`.
  Se a OS tiver blocos de pessoas diferentes, o responsável segue o bloco da etapa atual.
- Conflito de horário (dois blocos da mesma pessoa ao mesmo tempo): **aviso**, não bloqueio.
  **Decidir com o usuário** se vira bloqueio.

### 12.2 Tela

- Colunas = membros com a permissão `agenda.receber` (ou todos os membros ativos; **decidir**).
  Linhas = horários do expediente da gráfica (de `sla_settings.schedule`), em passos de 30 min.
  O passo pode ser configurável.
- Bloco mostra número da OS, cliente, etapa, selo do SLA e do prazo (`SlaBadge`, `DueBadge`).
  Fica vermelho quando `ends_at` passa da data de entrega ou do `sla_due_at`.
- Coluna lateral "Sem horário": OS confirmadas sem bloco, para arrastar para a grade.
- Arrastar e soltar com atualização otimista (mesmo padrão de `pcp/board.tsx`), esticar o bloco pela
  borda para mudar a duração e clicar para abrir a OS.
- Tempo real pelo Supabase Realtime em `order_schedule`, como o quadro de Produção.
- Celular: um colaborador por vez (seletor no topo), lista por horário e botões no lugar do arraste.
- Feriados (`sla_holidays`) aparecem como dia bloqueado.

### 12.3 Permissões

- `agenda.ver`: ver a grade. `agenda.gerenciar`: criar, mover e excluir blocos de qualquer pessoa.
- **Decidir com o usuário:** o colaborador pode mover os próprios blocos sem `agenda.gerenciar`?

### 12.4 Fora do escopo

- Sincronizar com Google Agenda; capacidade de máquinas (impressora como coluna). Ficam como
  ideias para depois.

## Fase 13: Chat da equipe

Conversa interna da gráfica, em tempo real, dentro da plataforma.

### 13.1 Modelo de dados

- `chat_channels`: `id`, `organization_id`, `kind` (`setor` | `direto`), `name` (nulo no direto),
  `created_by`, `archived_at`.
- `chat_members`: `channel_id`, `user_id`, `last_read_at`, `muted`. Serve para as não lidas e para
  o direto (sempre dois membros).
- `chat_messages`: `id`, `organization_id`, `channel_id`, `author_id`, `body`, `attachment_path`,
  `attachment_name`, `attachment_size`, `edited_at`, `deleted_at`, `created_at`.
- RLS: só membros do canal leem e escrevem. Canais de setor são criados por `chat.gerenciar`;
  o direto, por qualquer membro da gráfica. Ninguém lê o direto dos outros, nem o admin.
  **Decidir com o usuário** se o admin pode ler os canais de setor dos quais não participa.
- Anexos no Storage em `org/chat/<canal>/`, com o mesmo limite e validação dos anexos da OS.

### 13.2 Telas e comportamento

- `/chat`: lista de canais e diretos com contador de não lidas; conversa à direita; no celular,
  uma tela de cada vez.
- Ícone de balão no topo com o total de não lidas em todas as telas.
- Tempo real por Supabase Realtime (`postgres_changes` em `chat_messages` com filtro por canal).
  Rolagem infinita para mensagens antigas.
- Link de OS (`#1234`) vira atalho para o pedido.
- Notificação do navegador quando a aba não está em foco. Push no celular fica para depois.
- Editar e apagar a própria mensagem (apagar deixa "mensagem apagada").
- Retenção: **decidir com o usuário** (sem limite, ou apagar depois de N meses por LGPD).

### 13.3 Permissões

- `chat.ver` (usar o chat) e `chat.gerenciar` (criar, renomear e arquivar canais de setor e
  escolher quem participa).

## Fase 14: Atendimento omnichannel

As mensagens de WhatsApp, Instagram, Facebook, do chat do site e (se liberado) da Shopee chegam
numa caixa única de atendimento, ligada aos clientes e pedidos da gráfica.

### 14.1 Integração com a Meta (antes de codar)

- Cada gráfica conecta as próprias contas pelo **Cadastro incorporado** (Embedded Signup) da Meta.
  O graphicX precisa de um app na Meta com verificação de empresa e revisão das permissões
  (`whatsapp_business_messaging`, `instagram_manage_messages`, `pages_messaging`). Isso leva
  semanas e deve começar cedo.
- Webhook único `/api/webhooks/meta` com verificação da assinatura `X-Hub-Signature-256`.
  Processamento em fila (Vercel Queues ou tabela de eventos), nunca dentro da requisição.
- Tokens de cada gráfica guardados cifrados, como os da Shopee em `src/lib/marketplaces/`.
  Nunca versionar, imprimir ou registrar em log.
- Regras do WhatsApp: resposta livre só dentro de 24 h desde a última mensagem do cliente; fora
  disso, só **modelos aprovados** (templates). Cobrança por conversa iniciada pela empresa.
  **Decidir com o usuário** quem paga o custo da Meta: a gráfica direto no cartão dela (recomendado)
  ou o graphicX repassando.

### 14.2 Modelo de dados

- `inbox_channels`: canal conectado da gráfica (`whatsapp` | `instagram` | `messenger` |
  `site` | `shopee`), identificador externo, setor padrão, status da conexão.
- `inbox_departments` (setores) e `inbox_department_members`. **Decidir** se reaproveita os canais
  de setor da Fase 13.
- `inbox_contacts`: contato por canal (telefone, @ do Instagram, id do Messenger), ligado a
  `customers` quando identificado. Vários contatos podem apontar para o mesmo cliente.
- `inbox_conversations`: `status` (`fila` | `em_atendimento` | `resolvida`), `department_id`,
  `assignee_id`, `last_message_at`, `window_expires_at` (janela de 24 h), `order_id` opcional.
- `inbox_messages`: direção (entrada/saída/nota interna), corpo, mídia, id externo (para não
  duplicar quando o webhook repete), status de entrega (enviada, entregue, lida, falhou).
- `inbox_quick_replies` e `inbox_tags`.
- RLS por gráfica e permissão; auditoria nas transferências e resoluções. Mídia recebida vai para
  o Storage privado da gráfica (o link da Meta expira).

### 14.3 Telas e comportamento

- `/atendimento` em três colunas: lista (abas Fila, Meus, Todos), conversa e painel do cliente
  com pedidos, orçamentos e valores em aberto.
- Fila por setor: atendente **aceita**, **transfere** (para pessoa ou setor, com nota) e
  **resolve**. A conversa reabre se o cliente escrever de novo.
- Notas internas (o cliente não vê), respostas rápidas com atalho `/`, etiquetas.
- **Criar orçamento ou pedido pela conversa**: abre o formulário já com o cliente vinculado (cria
  o cliente se ainda não existir) e liga a conversa ao pedido.
- **Avisos automáticos da OS** (por modelo aprovado no WhatsApp): link de aprovação da arte,
  "pronto para retirar", código de rastreio. A gráfica liga ou desliga cada aviso. Ficam na
  conversa como mensagens enviadas pelo sistema.
- Horário de atendimento (reaproveitar o expediente do SLA) com mensagem automática fora dele.
- Avaliação no fim do atendimento (1 a 5), para um relatório simples por atendente.
- Chat do site: widget leve (script) que a gráfica cola no site dela; conversa anônima até o
  visitante deixar nome e telefone.
- Chat da Shopee: só se a Shopee liberar a API de chat para o app (ver `decisoes-fase5`).

### 14.4 Permissões

- `atendimento.ver` (atender as conversas dos setores dos quais participa),
  `atendimento.gerenciar` (ver todas, transferir qualquer uma, setores, respostas rápidas) e
  `atendimento.canais` (conectar e desconectar contas da Meta, ação sensível).

### 14.5 Etapas sugeridas

1. App na Meta, Cadastro incorporado e webhook recebendo e gravando mensagens (só leitura).
2. Caixa de atendimento: responder, fila, aceitar, transferir, resolver, notas.
3. Painel do cliente, criar orçamento ou pedido e vínculo com a OS.
4. Respostas rápidas, etiquetas, horário e avaliação.
5. Avisos automáticos da OS por modelos aprovados.
6. Chat do site; depois, chat da Shopee.

### 14.6 Fora do escopo

- Robô (chatbot) e respostas por IA: a decisão da Fase 7 é sem IA por ora.
- Campanhas e disparos em massa.
- WhatsApp por QR Code (não oficial; risco de bloqueio do número).

## Critérios de aceite

- Fase 12: arrastar um bloco para outra hora não muda `due_date` nem `sla_due_at`; arrastar para
  outra pessoa troca o responsável e aparece na linha do tempo; o bloco fica em alerta quando
  termina depois do prazo; a grade atualiza sozinha em outra aba; funciona no celular.
- Fase 13: mensagem aparece em menos de 2 s na outra aba; não lidas corretas; ninguém lê diretos
  alheios (teste pgTAP); anexos só no caminho do canal.
- Fase 14: mensagem do WhatsApp de teste chega na fila do setor certo; webhook com assinatura
  inválida é recusado; mensagem repetida pelo webhook não duplica; fora da janela de 24 h a tela
  só oferece modelos; criar pedido pela conversa já liga cliente e conversa; nenhum token aparece
  em log, tela ou repositório.
- Todas: RLS com testes pgTAP, permissões no catálogo e em `private.valid_permissions()`, temas
  claro e escuro, alvos de 44 px e CHANGELOG atualizado.

## Pendências para decidir com o usuário

1. Bloco da agenda guarda a etapa ou é livre?
2. Conflito de horário bloqueia ou só avisa?
3. Quais membros aparecem como colunas da agenda?
4. O colaborador pode mover os próprios blocos?
5. Admin lê canais de setor dos quais não participa?
6. Retenção das mensagens internas.
7. Quem paga o custo das conversas da Meta.
8. Setores do atendimento são os mesmos do chat interno?
