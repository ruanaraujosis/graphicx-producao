# Shopee Brasil e NF-e (Fase 6)

Plano e prompt de trabalho para colocar a integração da Shopee em condição de vender no Brasil e
retomar a Fase 6 (NF-e). Escrito em 2026-12-06 a partir da leitura da documentação da Shopee Open
Platform (`add_item`, `get_order_detail`, `ship_order`, `upload_invoice_doc`,
`get_pending_buyer_invoice_order_list`) comparada com `src/lib/marketplaces/shopee/`. Use junto com
`AGENTS.md`, `PROMPT.md` e as regras de trabalho de `docs/fases/fases-8-a-11-evolucao.md` (seção
"Papel e forma de trabalho"), que valem aqui sem repetição.

Nada aqui foi implementado. A Fase 6 estava adiada por decisão do usuário (2026-10-23); este plano
existe porque a Shopee Brasil **bloqueia o envio** de pedidos sem nota, então a nota deixou de ser
opcional para quem vende por lá.

## Como funciona a nota obrigatória da Shopee

- **Quem emite é a gráfica**, não o GraphicX. A nota sai no CNPJ da gráfica que usa o sistema, com o
  certificado digital dela, e é autorizada pela SEFAZ do estado dela. O GraphicX é só o software que
  prepara os dados e os entrega a um provedor de emissão (ex.: Focus NFe), que transmite à SEFAZ.
  Cada gráfica (organização) tem a própria configuração fiscal.
- **Quando é exigida:** vendedor com CNPJ precisa emitir NF-e (modelo 55) para cada pedido antes de
  despachar. Vendedor pessoa física (CPF) não emite NF-e; a Shopee usa declaração de conteúdo.
  Confirmar com o contador da gráfica o caso dela.
- **O bloqueio:** sem a nota, `ship_order` falha com `logistics.lack_of_invoice_data` ("Pending
  invoice data, can not arrange shipment") ou com a nota recusada pela SEFAZ. Não há etiqueta sem
  nota.
- **O fluxo pela API:**
  1. `get_pending_buyer_invoice_order_list`: lista os pedidos que esperam nota (até 100 por página).
  2. `get_buyer_invoice_info`: dados do comprador para a nota (CPF/CNPJ, endereço).
  3. A gráfica emite a NF-e (no GraphicX, via provedor, ou em outro emissor).
  4. `upload_invoice_doc`: envia o arquivo da nota para o pedido (`file_type` 4 = XML; também aceita
     PDF, JPEG e PNG; limite de 1 MB). Para o Brasil, enviar o **XML autorizado**.
  5. `get_order_detail` com `invoice_data` mostra número, série, chave de acesso e situação.
  6. Depois disso o `ship_order` libera a etiqueta.
- `add_invoice_data` aparece na documentação, mas nenhum tipo de app pode chamá-la hoje. Usar
  `upload_invoice_doc`.
- As chamadas de nota estão liberadas para apps dos tipos ERP System, Seller In House System e Order
  Management. **Confirmar o tipo do nosso app** no console da Shopee antes da Etapa C.

## Etapas

Ordem: A → B → C → D. A, B e C não dependem da emissão própria; D é a Fase 6 completa.

### Etapa A: ajustes Brasil na integração (pequena)

**Situação (2026-12-06):** implementada. Host do Brasil em produção; `invoice_data` lido em
`get_order_detail` e refletido na nota anexada (`valid` → enviada; `pending` com motivo → erro com
o motivo). O bloqueio por falta de nota já vinha da Etapa C. **Não** guardamos `buyer_cpf_id` (LGPD:
só quando houver emissão própria, Etapa D) nem `edt_from`/`edt_to` (o prazo já vem de `ship_by_date`).

- `config.ts`: produção passa a usar `https://openplatform.shopee.com.br` (host do Brasil, confirmado
  na documentação). Manter `SHOPEE_API_HOST` como sobrescrita.
- `orders.ts`: ampliar `DETAIL_FIELDS` com `invoice_data`, `buyer_cpf_id`, `payment_info`,
  `edt_from`/`edt_to` (confirmar os nomes exatos na documentação de `get_order_detail`). Guardar a
  situação da nota no pedido do canal; CPF é dado pessoal: guardar só se a emissão precisar,
  mascarar na tela e cobrir pela política de privacidade (LGPD).
- `logistics.ts`: traduzir `lack_of_invoice_data` para uma mensagem clara ("Este pedido precisa da
  nota fiscal antes do envio") e mostrar a situação da nota na tela do pedido.
- Testes unitários com respostas de exemplo da documentação.

### Etapa B: dados fiscais do produto

**Situação (2026-12-07):** implementada. Produto ganhou CFOP para outro estado, CSOSN, origem (0 a 8)
e unidade comercial (lista da Shopee); a variação ganhou GTIN. NCM, CEST e CFOP já existiam. O
`add_item` envia `tax_info` e `gtin_code` ("00" sem GTIN; com variações, o GTIN vai em cada modelo
do `init_tier_variation`). Publicar exige NCM. Ao salvar um produto já anunciado, a tarefa
`listing.tax` atualiza o `tax_info` pelo `update_item` (o GTIN só em anúncio sem variações; o das
variações publicadas não é atualizado). Não há "perfil tributário" separado: os campos ficam no
produto, o que basta para uma gráfica no Simples.

- Campos novos no produto/variação: NCM (8 dígitos), CEST (opcional), origem (0 a 8), unidade
  comercial, GTIN/EAN (opcional, "SEM GTIN" quando não houver).
- Perfil tributário por gráfica (CFOP mesmo estado/outro estado, CSOSN ou CST conforme o regime),
  ligado ao produto, para não repetir em cada item.
- `publish.ts`: enviar `tax_info` (ncm, cfop, csosn/cst, origin, cest, measure_unit) e `gtin_code`
  no `add_item` e no `update_item`. Confirmar os nomes exatos dos campos BR na documentação.
- Validação antes de publicar: sem NCM, a publicação avisa e não envia.
- Migration com colunas anuláveis (backfill nulo), RLS já herdada da tabela de produtos, pgTAP.

### Etapa C: anexar nota emitida fora do sistema (destrava a Shopee sem a Fase 6)

**Situação (2026-12-06):** implementada, sem a lista de pendentes. Tabela `order_invoices`,
bucket `notas-fiscais`, permissão existente `nfe.gerenciar` (em vez de criar `fiscal.anexar`),
tarefa `invoice.upload` na fila. A lista "Pedidos aguardando nota" fica para depois. A Etapa D
espera a gráfica ter CNPJ (decisão do usuário).

- No pedido da Shopee, botão "Anexar nota fiscal": a gráfica envia o **XML autorizado** emitido no
  emissor que já usa (ou no emissor gratuito da SEFAZ do estado).
- O servidor lê o XML: confere se é NF-e autorizada, se o CNPJ do emitente é o da gráfica e se o
  valor bate com o pedido; extrai chave, número, série e data. Guarda o XML em storage privado
  (bucket por organização, sem URL pública).
- Envia por `upload_invoice_doc` (`file_type` 4) e atualiza a situação lendo `invoice_data`.
- Lista "Pedidos aguardando nota" alimentada por `get_pending_buyer_invoice_order_list`, com aviso
  no painel.
- Permissão nova `fiscal.anexar` (entrar em `permissions.ts` e `private.valid_permissions()`).
- Auditoria do anexo e do envio. Limite de 1 MB checado antes do envio.

### Etapa D: emissão própria (Fase 6 completa)

- Configuração fiscal por gráfica: razão social, CNPJ, IE, regime tributário, endereço fiscal,
  série e próxima numeração, ambiente (homologação/produção).
- Certificado A1 **só no provedor**: o GraphicX guarda titular e validade, avisa antes de vencer,
  nunca guarda o arquivo nem a senha.
- Emissão automática quando o pedido entra em expedição (configurável), com nova tentativa e log
  sem segredos; cancelamento (prazo da SEFAZ) e carta de correção.
- XML e DANFE em storage privado; envio automático à Shopee pelo fluxo da Etapa C.
- Reforma tributária: prever IBS/CBS no perfil tributário (campos opcionais, conforme o cronograma
  vigente).
- Testes no ambiente de homologação da SEFAZ via provedor antes de produção.

## Decidir com o usuário

1. **Provedor de emissão** (Etapa D): Focus NFe (recomendado), Nuvem Fiscal ou PlugNotas. Custo por
   nota e quem paga (a gráfica direto ou embutido no plano do GraphicX).
2. **NF-e ou NFS-e:** produto gráfico personalizado sob encomenda pode ser serviço (ISS). Para a
   Shopee a exigência é NF-e de mercadoria. Cada gráfica confirma com o contador.
3. **Começar só pela Etapa C** (anexar nota de fora) e deixar a D para quando houver volume.
4. **Tipo do app na Shopee**: se não for um dos tipos liberados para as chamadas de nota, pedir a
   alteração no console antes da Etapa C.

## Critérios de aceite

- Pedido Shopee de vendedor CNPJ chega ao envio com a nota anexada e a etiqueta é gerada sem
  `lack_of_invoice_data`.
- Nenhum certificado, senha ou chave em banco, log ou repositório.
- XML só em storage privado; acesso apenas da própria organização.
- Telas em português, claro e escuro, celular, acessibilidade (axe) verde.
- `npm run format && npm run lint && npm run typecheck && npm test && npm run build` verdes em cada
  PR.
