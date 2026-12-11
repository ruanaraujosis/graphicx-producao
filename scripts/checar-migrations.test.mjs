import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { checkMigration } from "./checar-migrations.mjs";

const NOVA = "20990101000000_teste.sql";
const rules = (sql, name = NOVA, ctx) => checkMigration(sql, name, ctx).map((f) => f.rule);

const TABELA_OK = `
create table public.coisas (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id)
);
alter table public.coisas enable row level security;
create policy "coisas: membros leem" on public.coisas for select to authenticated
  using (private.is_member(organization_id));
create trigger coisas_audit after insert or update or delete on public.coisas
  for each row execute function private.audit_row_change();
revoke all on public.coisas from anon;
`;

const FUNCAO_OK = `
create or replace function public.fazer(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1;
end;
$$;
revoke all on function public.fazer(uuid) from public, anon;
grant execute on function public.fazer(uuid) to authenticated;
`;

describe("checkMigration", () => {
  it("aceita tabela e função no padrão do projeto", () => {
    expect(checkMigration(TABELA_OK + FUNCAO_OK, NOVA, { testsSql: "coisas" })).toEqual([]);
  });

  it("aceita a migration real dos orçamentos", () => {
    const file = "20261217000100_orcamentos.sql";
    const sql = readFileSync(join(import.meta.dirname, "../supabase/migrations", file), "utf8");
    expect(
      checkMigration(sql, "20991231000000_orcamentos.sql").filter((f) => f.level === "erro"),
    ).toEqual([]);
  });

  it("pega o delimitador $$ que virou $ (erro real do PR #94)", () => {
    const quebrado = FUNCAO_OK.replace("as $$", "as $").replace("end;\n$$;", "end;\n$;");
    expect(rules(quebrado)).toContain("delimitador");
  });

  it("pega tabela nova sem revoke do anon (erro real do PR #94)", () => {
    expect(rules(TABELA_OK.replace("revoke all on public.coisas from anon;", ""))).toContain(
      "anon",
    );
  });

  it("aceita revoke em lista de tabelas", () => {
    const sql = TABELA_OK.replace(
      "revoke all on public.coisas from anon;",
      "revoke all on public.outras, public.coisas from anon;",
    );
    expect(rules(sql)).not.toContain("anon");
  });

  it("pega tabela sem RLS, sem políticas e sem organization_id", () => {
    const sql =
      "create table public.soltas (\n  id uuid primary key\n);\nrevoke all on public.soltas from anon;";
    expect(rules(sql)).toEqual(
      expect.arrayContaining(["rls", "politicas", "organization", "auditoria"]),
    );
  });

  it("aceita dispensa explicada", () => {
    const sql =
      TABELA_OK.replace(
        "organization_id uuid not null references public.organizations(id)",
        "chave text",
      ) + "\n-- checar: sem-organization public.coisas: chave técnica, sem gráfica.";
    expect(rules(sql)).not.toContain("organization");
  });

  it("pega security definer sem search_path e sem revoke", () => {
    const sql = FUNCAO_OK.replace("set search_path = ''\n", "").replace(/revoke[^\n]*\n/, "");
    expect(rules(sql)).toEqual(expect.arrayContaining(["search_path", "execute"]));
  });

  it("pega valor de enum criado e usado na mesma migration", () => {
    const sql =
      "alter type public.order_status add value 'novo_valor';\nupdate public.orders set status = 'novo_valor';";
    expect(rules(sql)).toContain("enum");
  });

  it("aceita valor de enum usado só dentro de corpo de função", () => {
    const sql =
      "alter type public.order_status add value 'novo_valor';\n" +
      FUNCAO_OK.replace("perform 1;", "update public.orders set status = 'novo_valor';");
    expect(rules(sql)).not.toContain("enum");
  });

  it("pega grant all para anon", () => {
    expect(rules(TABELA_OK + "grant all on public.coisas to anon;")).toContain("grant");
  });

  it("avisa quando nenhum teste menciona a tabela", () => {
    expect(rules(TABELA_OK, NOVA, { testsSql: "" })).toContain("teste");
  });

  it("nas migrations antigas só vale a sintaxe", () => {
    expect(rules("create table public.velha (id int);", "20250101000000_velha.sql")).toEqual([]);
  });

  it("recusa nome fora do padrão", () => {
    expect(rules(TABELA_OK, "minha_migration.sql")).toContain("nome");
  });

  it("todas as migrations do repositório passam (roda no CI pelo npm test)", () => {
    const dir = join(import.meta.dirname, "../supabase/migrations");
    const erros = readdirSync(dir)
      .filter((f) => f.endsWith(".sql"))
      .flatMap((f) =>
        checkMigration(readFileSync(join(dir, f), "utf8"), f)
          .filter((x) => x.level === "erro")
          .map((x) => `${f} [${x.rule}] ${x.message}`),
      );
    expect(erros).toEqual([]);
  });
});
