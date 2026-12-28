<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# graphicX — regras do projeto

- **graphicX** é a plataforma SaaS (marca do produto). As gráficas, como a Smart Gráfica, são clientes (tenants): o nome delas aparece só no selo do header. O repositório continua `smart-producao`.

- Especificação completa em `PROMPT.md`. Interface 100% em português do Brasil; datas em `America/Sao_Paulo` (`src/lib/format.ts`); moeda BRL.
- Repositório **público**: nunca versionar segredos, dados de clientes ou arquivos de arte.
- **Credenciais: siga a skill `segredos` (`.claude/skills/segredos/SKILL.md`).** Nunca leia, imprima ou repita valores de chaves; confira com `npm run env:verificar` (`-- --conexao` testa o Supabase). Um hook bloqueia o acesso a arquivos de ambiente; não tente contorná-lo.
- Paleta da graphicX: tokens em `src/app/globals.css` (cor de ação: roxo `#7c3aed` no tema claro e azul-claro `#42a5f5` no tema escuro; base: azul-marinho `#14287a`, verde-azulado `#0e7c86` e verde-limão `#a3c13a`; laranja `#f47b13` só em alertas e gráficos). Use sempre os tokens (`bg-primary`, `text-brand-teal`...), nunca hex solto. Toda tela precisa funcionar nos temas claro e escuro e no celular (alvos de toque ≥ 44px; tabelas viram cards).
- **Multi-empresa (SaaS)**: toda tabela de negócio tem `organization_id` e políticas RLS com `private.is_member(organization_id)` (ler) e `private.has_permission(organization_id, 'modulo.gerenciar')` (escrever). Perfis são configuráveis por gráfica: **nunca** teste nome de perfil, sempre permissão. Módulo novo = entrada no catálogo `src/lib/auth/permissions.ts` **e** em `private.valid_permissions()` (um teste compara os dois). O SuperAdmin não lê dados operacionais das gráficas. Nunca confie na gráfica ativa (cookie) para autorizar.
- Autorização na aplicação: `requireOrg("modulo.ver")`, `requireUser` ou `requirePlatformAdmin` (`src/lib/auth/dal.ts`) em toda página e Server Action. O RLS é a barreira final; toda tabela nova precisa de RLS e políticas na mesma migration.
- A chave secreta (`createAdminClient`) só depois de autorizar, e só para o que o RLS não cobre (contas no Auth). Contas que participam de mais de uma gráfica não podem ser alteradas pelo admin de uma delas (`exclusiveMembers`).
- Com Cache Components, leitura de sessão/cookies fica dentro de `<Suspense>`; a moldura da página continua estática.
- Banco só muda por migration em `supabase/migrations/` (`npm run db:new <nome>`). Tabelas críticas recebem o trigger `private.audit_row_change()`.
- Migration nova: `npm run db:checar` (também roda como hook ao gravar e no `npm test`). Agentes revisores em `.claude/agents/` (só leitura): `revisor-banco` (migrations e RPCs), `revisor-seguranca` (autorização, rotas públicas, integrações), `caca-falhas-silenciosas` (erros engolidos, fail-open) e `revisor-next` (telas, tema, celular). Antes do PR que mexe em banco, rota pública ou chave secreta, chame o `revisor-banco` e o `revisor-seguranca`. Agentes do ECC (affaan-m/ECC, MIT, com as regras do projeto no topo de cada arquivo): segurança `security-reviewer`, `database-reviewer`, `silent-failure-hunter`, `opensource-sanitizer`; código `code-reviewer`, `typescript-reviewer`, `react-reviewer`, `type-design-analyzer`, `commit-reviewer`; testes `tdd-guide`, `pr-test-analyzer`, `e2e-runner`; outros `build-error-resolver`, `performance-optimizer`, `a11y-architect`. Em mudança de banco, rota pública ou chave secreta, rode também o `security-reviewer` e o `database-reviewer`. Dispensar uma regra exige motivo na migration: `-- checar: sem-<regra> <tabela>: <motivo>`.
- Commits em Conventional Commits, em português. Branches `feat/*`, `fix/*`, `chore/*` saem de `develop`.
- Antes de abrir PR: `npm run format && npm run lint && npm run typecheck && npm test && npm run build`.

## Onde está cada coisa (para não varrer o repositório)

- Estado: fases 1 a 5 e 7 a 10 entregues (ver o topo do `CHANGELOG.md`); NF-e (6) adiada; Magalu/TikTok retirados. Próximas: roadmap de vendas (`docs/fases/roadmap-vendas-e-relacionamento.md`, item 2 em diante), Fase 11 (landing, `docs/fases/fases-8-a-11-evolucao.md`) e fases 12 a 14 (`docs/fases/fases-12-a-14-agenda-chat-atendimento.md`).
- `PROMPT.md` é a especificação original: abra **só a seção** da tarefa (Grep pelo `##`). Onde ela diverge do código, o código e este arquivo valem (ex.: a paleta roxa do `PROMPT.md` foi substituída pela da graphicX).
- Telas: `src/app/(app)/<modulo>/`; link público de arte: `src/app/a/[token]/`; TV: `src/app/tv/[token]/`.
- Regras de negócio: `src/lib/<dominio>/` (`stock`, `orders`, `art`, `finance`, `labels`, `tv`, `auth`). Marketplaces: núcleo em `src/lib/marketplaces/`, Shopee em `src/lib/marketplaces/shopee/`.
- Componentes: `src/components/ui/` (shadcn), `src/components/kit/` (padrões do projeto), `src/components/shell/` (layout).
- Banco: `supabase/migrations/`, testes de RLS em `supabase/tests/database/`, tipos gerados em `src/lib/supabase/database.types.ts` (arquivo grande: use Grep, não leia inteiro; regenere com `npm run db:types`).
- Como rodar, ambientes e Vercel: seções do `README.md` (`Rodando localmente`, `Ambientes`, `Configuração da Vercel`).
