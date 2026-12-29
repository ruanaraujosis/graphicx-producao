# Plano de uso real do graphicX

Pedido do dono em 2026-12-29: preparar o graphicX para uso real, começando pela própria gráfica
(piloto), **sem a integração com a Shopee e sem emissão de nota fiscal**, que vêm depois.

Base: `develop` em 2026-12-29 (v1.8.0 em produção; CRM etapas 1 a 7 na homologação).

## Decisões do dono (2026-12-29)

1. **Primeiro uso:** só a gráfica do dono, como piloto. Vender para outras gráficas fica para depois.
2. **Shopee e nota fiscal depois.** No lugar de só esconder esses módulos, o sistema ganha
   **planos de assinatura**: cada plano diz quais módulos a gráfica acessa.
3. **Sem planos pagos de infraestrutura por enquanto** (Supabase e Vercel no gratuito).
4. **CRM completo antes de publicar** (etapas 8 a 12 do `crm-plano.md`).
5. **Foco no que mais afeta o cliente e a produção:** aprovação de arte, acessibilidade,
   movimentação de estoque, vendas e produção.
6. **Teste de invasão e revisão jurídica:** feitos pelo Claude. A revisão jurídica não substitui
   um advogado; os achados de segurança ficam fora deste repositório público até serem corrigidos.

## Ordem

| Onda | Entrega                                                       | Depende de          |
| ---- | ------------------------------------------------------------- | ------------------- |
| 1    | Núcleo sólido: testes de ponta a ponta e correções dos fluxos | —                   |
| 2    | Planos de assinatura (o que cada plano acessa)                | modelo aprovado     |
| 3    | CRM etapas 8 a 12                                             | 2 perguntas abertas |
| 4    | Teste de invasão e revisão jurídica                           | ondas 1 a 3         |
| 5    | Publicação e piloto na gráfica do dono                        | OK do dono          |

---

## Onda 1. Núcleo sólido

Hoje os testes de ponta a ponta (Playwright) cobrem só o login e as páginas públicas. Nenhum
fluxo da produção é testado de ponta a ponta, e a acessibilidade das telas internas só é conferida
à mão. Esta onda cria uma gráfica de teste no banco local do CI e percorre cada fluxo como a equipe
faz no dia a dia, no computador e no celular, nos temas claro e escuro.

Cada fluxo é um PR: teste de ponta a ponta, revisão pelos agentes (`revisor-next`,
`caca-falhas-silenciosas`, `revisor-banco`, `revisor-seguranca`) e correção do que aparecer.

| PR  | Fluxo                   | O que o teste percorre                                                                                       |
| --- | ----------------------- | ------------------------------------------------------------------------------------------------------------ |
| 1.1 | Base dos testes logados | Gráfica de teste com perfis (administrador com MFA, atendimento, produção), login automático e dados falsos  |
| 1.2 | Vendas e orçamentos     | Orçamento → proposta → aprovação → pedido; venda no balcão; desconto com liberação; cancelamento e devolução |
| 1.3 | Aprovação de arte       | Envio da arte, link público, aprovar e pedir ajuste, nova versão, link vencido, aviso à equipe               |
| 1.4 | Produção (PCP)          | Quadro de etapas, responsável, prazo e SLA, ordem de serviço impressa, TV da produção                        |
| 1.5 | Estoque                 | Entrada, saída, consumo pela ficha técnica, inventário, compra, disponibilidade e estoque mínimo             |
| 1.6 | Expedição e financeiro  | Expedição e etiqueta; conta a receber da venda, baixa, fluxo de caixa                                        |
| 1.7 | Acessibilidade interna  | Auditoria automática (WCAG 2.1 AA) nas telas logadas, nos dois temas e no celular, e correções               |

Critério de pronto da onda: os testes de todos os fluxos passam no CI, sem violação de
acessibilidade nas telas internas.

## Onda 2. Planos de assinatura

O SuperAdmin cadastra os planos e escolhe o plano de cada gráfica. Os módulos fora do plano somem do
menu e ficam bloqueados nas telas, nas ações e no banco. Shopee, Marketing (hoje só da Shopee) e
nota fiscal ficam fora dos planos até serem liberados.

**A decidir com o dono antes do modelo de dados:**

- quais planos (nomes) e quais módulos em cada um;
- limites por plano (usuários, armazenamento de arquivos, gráficas);
- se haverá teste grátis e por quantos dias;
- cobrança: manual por enquanto (o SuperAdmin marca como pago) ou por um provedor de pagamento;
- o que acontece quando o plano vence (só leitura, aviso, bloqueio).

## Onda 3. CRM etapas 8 a 12

Seguir o `crm-plano.md`. Perguntas abertas:

- PR 8: lista de motivos de perda fixa ou editável por gráfica?
- PR 9: pesquisa de satisfação enviada automaticamente ou só pelo botão?

O portal do cliente (onda D do CRM) continua sendo uma fase própria e não entra aqui.

## Onda 4. Teste de invasão e revisão jurídica

- **Teste de invasão:** numa cópia separada, com dados falsos (decisão 005 do Brain), nunca na
  produção. Cobre login e MFA, isolamento entre gráficas, links públicos (arte, proposta, TV),
  API e webhooks, uploads, permissões e limites de uso. Relatório privado; correções antes de
  publicar.
- **Revisão jurídica:** termos de uso, política de privacidade, LGPD (bases legais, direitos do
  titular, guarda dos dados, subprocessadores e transferência internacional, porque o banco de
  produção fica nos Estados Unidos) e o contrato com as gráficas. É uma revisão técnica, não um
  parecer de advogado.

## Onda 5. Publicação e piloto

1. **Release** de `develop` para `main`, só com OK do dono.
2. **Conferências na produção** (sem ver valores):
   - chave do backup criptografado;
   - cópia externa (R2);
   - `CRON_SECRET`;
   - e-mail pelo Gmail com o modelo em português;
   - endereços de login no Supabase;
   - MFA dos administradores.
3. **Gráfica do dono:** criada pela Plataforma, com administrador com MFA, cadastros iniciais (produtos, materiais, clientes) e equipe.
4. **Acompanhamento** nas primeiras semanas: erros na Vercel, avisos do Supabase e um backup restaurado de teste.

**Riscos de seguir no plano gratuito (decisão 3):**

- O Supabase gratuito pausa o banco depois de dias sem uso. O uso diário evita a pausa.
- Ele também não faz backup automático. Só vale o nosso backup diário por gráfica, com cópia no R2.
- A proteção contra senhas vazadas só existe no plano pago.
- O plano gratuito da Vercel é para uso não comercial. Rever antes de vender para outras gráficas.
