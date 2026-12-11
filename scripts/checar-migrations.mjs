#!/usr/bin/env node
/**
 * Verificador estático das migrations do Supabase (regras do AGENTS.md).
 *
 * Pega antes do push o que o CI só acusaria depois: delimitador `$$` quebrado,
 * tabela nova sem RLS, políticas, auditoria ou `revoke ... from anon`, função
 * `security definer` sem `search_path` fixo ou executável por qualquer um, valor
 * de enum misturado com outras mudanças e tabela nova sem teste pgTAP.
 *
 * Uso:
 *   npm run db:checar                 migrations novas em relação à develop
 *   npm run db:checar -- <arquivo...> arquivos escolhidos
 *   npm run db:checar -- --todas      todas (as antigas seguem a regra da época: ver BASELINE)
 *
 * Também roda como hook do Claude Code ao editar uma migration
 * (.claude/hooks/checar-migration.mjs). Não substitui o `supabase test db` do CI.
 *
 * Uma regra pode ser dispensada com um comentário que explique o motivo, na
 * própria migration:  -- checar: sem-<regra> <tabela ou função>: <motivo>
 * Ex.: -- checar: sem-organization public.rate_limits: chave técnica, sem gráfica.
 */

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Migrations até esta versão são anteriores ao verificador: só as regras de sintaxe valem. */
export const BASELINE = "20261217000100";

const NAME = /^(\d{14})_[a-z0-9_]+\.sql$/;

/** Tira comentários de linha e o conteúdo de strings simples (mantém os `$$`). */
function stripComments(sql) {
  return sql.replace(/--[^\n]*/g, "");
}

/** Corpos `$tag$ ... $tag$` viram espaço: o que sobra é o "esqueleto" do arquivo. */
function stripBodies(sql) {
  return sql.replace(/\$([A-Za-z_]*)\$[\s\S]*?\$\1\$/g, " ");
}

function waived(sql, rule, target) {
  const re = new RegExp(
    String.raw`--\s*checar:\s*sem-${rule}\s+(?:public\.)?${target.replace(/^public\./, "")}\b\s*:\s*\S`,
    "i",
  );
  return re.test(sql);
}

/**
 * Confere uma migration.
 * @param {string} sql conteúdo do arquivo
 * @param {string} fileName nome do arquivo (ex.: 20261217000100_orcamentos.sql)
 * @param {{ testsSql?: string }} [ctx] conteúdo dos testes pgTAP, para a regra de cobertura
 * @returns {{ level: "erro" | "aviso", rule: string, message: string }[]}
 */
export function checkMigration(sql, fileName, ctx = {}) {
  /** @type {{ level: "erro" | "aviso", rule: string, message: string }[]} */
  const out = [];
  const add = (level, rule, message) => out.push({ level, rule, message });
  const name = basename(fileName);
  const version = name.match(NAME)?.[1];
  if (!version) {
    add("erro", "nome", `Nome fora do padrão AAAAMMDDHHMMSS_nome.sql (use npm run db:new <nome>).`);
  }
  const strict = !version || version > BASELINE;

  const code = stripComments(sql);

  // --- Sintaxe: delimitadores $$ (o String.replace do JS troca "$$" por "$"). -------------
  const tags = new Map();
  for (const m of code.matchAll(/\$([A-Za-z_]*)\$/g)) tags.set(m[1], (tags.get(m[1]) ?? 0) + 1);
  for (const [tag, n] of tags) {
    if (n % 2)
      add("erro", "delimitador", `Delimitador $${tag}$ aparece ${n} vezes (número ímpar).`);
  }
  const lone = code.match(/(?:^|\s)as\s+\$(?![A-Za-z_]*\$)|^\s*\$;\s*$/im);
  if (lone) {
    add(
      "erro",
      "delimitador",
      `Corpo de função com "$" sozinho ("${lone[0].trim()}"); o certo é "$$".`,
    );
  }

  const skeleton = stripBodies(code);

  // --- Enum: valor novo não pode ser usado na mesma transação. ---------------------------
  const addValue =
    /alter\s+type\s+[\w.]+\s+add\s+value\s+(?:if\s+not\s+exists\s+)?'([^']+)'[^;]*;/gi;
  const added = [...code.matchAll(addValue)].map((m) => m[1]);
  if (added.length) {
    // Dentro de corpo de função plpgsql o valor só é lido ao executar: permitido.
    const rest = stripBodies(code.replace(addValue, " "));
    for (const value of added) {
      if (rest.includes(`'${value}'`)) {
        add(
          "erro",
          "enum",
          `Valor de enum '${value}' é criado e usado na mesma migration; o Postgres recusa. Crie o valor numa migration só para ele.`,
        );
      }
    }
  }

  // --- Privilégios largos. ---------------------------------------------------------------
  if (/grant\s+all\b[^;]*\bto\s+[^;]*\b(anon|authenticated|public)\b/i.test(skeleton)) {
    add("erro", "grant", "GRANT ALL para anon/authenticated/public: conceda só o necessário.");
  }

  if (!strict) return out;

  // --- Tabelas novas em public. ----------------------------------------------------------
  const tables = [
    ...skeleton.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?public\.(\w+)\s*\(/gi),
  ].map((m) => m[1]);
  for (const t of tables) {
    const q = String.raw`public\.${t}\b`;
    const def =
      skeleton.match(
        new RegExp(
          String.raw`create\s+table\s+(?:if\s+not\s+exists\s+)?${q}\s*\(([\s\S]*?)\n\);`,
          "i",
        ),
      )?.[1] ?? "";

    if (
      !new RegExp(String.raw`alter\s+table\s+${q}\s+enable\s+row\s+level\s+security`, "i").test(
        skeleton,
      )
    ) {
      add(
        "erro",
        "rls",
        `public.${t}: falta "alter table ... enable row level security" nesta migration.`,
      );
    }
    const revokeAnon = [
      ...skeleton.matchAll(/revoke\s+[^;]*?\bon\s+(?:table\s+)?([^;]*?)\s+from\s+([^;]*)/gi),
    ].some((m) => new RegExp(q, "i").test(m[1]) && /\banon\b/i.test(m[2]));
    if (!revokeAnon && !waived(sql, "revoke-anon", t)) {
      add(
        "erro",
        "anon",
        `public.${t}: falta "revoke all on public.${t} from anon" (teste rls_cobertura).`,
      );
    }
    if (
      !new RegExp(String.raw`create\s+policy\s+"[^"]+"\s+on\s+${q}`, "i").test(skeleton) &&
      !waived(sql, "politicas", t)
    ) {
      add("erro", "politicas", `public.${t}: nenhuma política; sem elas ninguém lê nem grava.`);
    }
    if (!/\borganization_id\b/i.test(def) && !waived(sql, "organization", t)) {
      add(
        "aviso",
        "organization",
        `public.${t}: sem organization_id (toda tabela de negócio tem um).`,
      );
    }
    const audited =
      new RegExp(String.raw`on\s+${q}[^;]*audit_row_change`, "i").test(skeleton) ||
      (/audit_row_change/i.test(code) && new RegExp(String.raw`'${t}'`).test(code));
    if (!audited && !waived(sql, "auditoria", t)) {
      add("aviso", "auditoria", `public.${t}: sem o gatilho private.audit_row_change().`);
    }
    if (
      ctx.testsSql !== undefined &&
      !new RegExp(String.raw`\b${t}\b`).test(ctx.testsSql) &&
      !waived(sql, "teste", t)
    ) {
      add(
        "aviso",
        "teste",
        `public.${t}: nenhum teste em supabase/tests/database menciona a tabela.`,
      );
    }
  }

  // --- Políticas: auth.uid() direto roda por linha; o padrão é (select auth.uid()). -------
  for (const m of skeleton.matchAll(/create\s+policy\s+"([^"]+)"[^;]*/gi)) {
    if (/(?<!select\s)auth\.uid\(\)/i.test(m[0])) {
      add(
        "aviso",
        "politica-uid",
        `Política "${m[1]}": use (select auth.uid()) em vez de auth.uid().`,
      );
    }
  }

  // --- Funções security definer. ---------------------------------------------------------
  for (const m of code.matchAll(
    /create\s+(?:or\s+replace\s+)?function\s+([\w.]+)\s*\(([^)]*)\)([\s\S]*?)\bas\s+\$([A-Za-z_]*)\$/gi,
  )) {
    const [, fn, , header] = m;
    if (!/security\s+definer/i.test(header)) continue;
    if (!/set\s+search_path\s*(=|to)\s*''/i.test(header)) {
      add("erro", "search_path", `${fn}: security definer sem "set search_path = ''".`);
    }
    const isTrigger = /returns\s+trigger/i.test(header);
    if (/^public\./i.test(fn) && !isTrigger) {
      const short = fn.replace(/^public\./i, "");
      const revoked = new RegExp(
        String.raw`revoke\s+[^;]*on\s+function\s+public\.${short}\s*\([^;]*from\s+[^;]*\bpublic\b`,
        "i",
      ).test(skeleton);
      if (!revoked && !waived(sql, "revoke-funcao", fn)) {
        add(
          "erro",
          "execute",
          `${fn}: security definer em public sem "revoke all on function ... from public, anon" (qualquer um executaria).`,
        );
      }
    }
  }

  return out;
}

// ---------------------------------------------------------------------------------------
// Linha de comando
// ---------------------------------------------------------------------------------------
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const migrationsDir = join(root, "supabase", "migrations");
const testsDir = join(root, "supabase", "tests", "database");

export function readTests() {
  if (!existsSync(testsDir)) return "";
  return readdirSync(testsDir)
    .filter((f) => f.endsWith(".sql"))
    .map((f) => readFileSync(join(testsDir, f), "utf8"))
    .join("\n");
}

function changedMigrations() {
  try {
    const base = execFileSync("git", ["merge-base", "HEAD", "origin/develop"], { cwd: root })
      .toString()
      .trim();
    const listed = execFileSync(
      "git",
      ["diff", "--name-only", "--diff-filter=AM", base, "--", "supabase/migrations"],
      { cwd: root },
    ).toString();
    const untracked = execFileSync(
      "git",
      ["ls-files", "--others", "--exclude-standard", "--", "supabase/migrations"],
      { cwd: root },
    ).toString();
    return [...new Set((listed + untracked).split("\n").filter((f) => f.endsWith(".sql")))].map(
      (f) => join(root, f),
    );
  } catch {
    return [];
  }
}

export function format(file, findings) {
  return findings
    .map((f) => `${f.level === "erro" ? "✖" : "⚠"} ${basename(file)} [${f.rule}] ${f.message}`)
    .join("\n");
}

function main(args) {
  const files = args.includes("--todas")
    ? readdirSync(migrationsDir)
        .filter((f) => f.endsWith(".sql"))
        .map((f) => join(migrationsDir, f))
    : args.length
      ? args.map((f) => resolve(f))
      : changedMigrations();
  if (!files.length) {
    console.log("Nenhuma migration nova em relação à develop.");
    return 0;
  }
  const testsSql = readTests();
  let errors = 0;
  let warnings = 0;
  for (const file of files) {
    const findings = checkMigration(readFileSync(file, "utf8"), file, { testsSql });
    errors += findings.filter((f) => f.level === "erro").length;
    warnings += findings.length - findings.filter((f) => f.level === "erro").length;
    if (findings.length) console.log(format(file, findings));
  }
  console.log(
    `${files.length} migration(s) conferida(s): ${errors} erro(s), ${warnings} aviso(s).` +
      (errors ? " Corrija os erros antes do push." : ""),
  );
  return errors ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main(process.argv.slice(2)));
}
