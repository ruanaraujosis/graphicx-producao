#!/usr/bin/env node
/**
 * Hook PostToolUse: depois que o Claude grava uma migration, confere as regras do
 * banco (scripts/checar-migrations.mjs) e devolve os problemas na hora.
 *
 * Só olha arquivos em supabase/migrations/*.sql. Não roda nada no banco, não lê
 * arquivos de ambiente e não usa rede. Erros voltam como bloqueio (o Claude precisa
 * corrigir); avisos voltam como contexto.
 */

import { readFileSync } from "node:fs";
import { basename } from "node:path";

import { checkMigration, readTests } from "../../scripts/checar-migrations.mjs";

let raw = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (raw += chunk));
process.stdin.on("end", () => {
  let payload;
  try {
    payload = JSON.parse(raw || "{}");
  } catch {
    process.exit(0);
  }
  const file = String(payload.tool_input?.file_path ?? "");
  if (!/[\\/]supabase[\\/]migrations[\\/][^\\/]+\.sql$/i.test(file)) process.exit(0);

  let sql;
  try {
    sql = readFileSync(file, "utf8");
  } catch {
    process.exit(0);
  }

  const findings = checkMigration(sql, file, { testsSql: readTests() });
  if (!findings.length) process.exit(0);

  const lines = findings.map((f) => `${f.level === "erro" ? "✖" : "⚠"} [${f.rule}] ${f.message}`);
  const errors = findings.some((f) => f.level === "erro");
  const text =
    `Checagem da migration ${basename(file)}:\n${lines.join("\n")}\n` +
    "Regras: AGENTS.md e scripts/checar-migrations.mjs. Para dispensar uma regra de propósito, " +
    "explique na migration: -- checar: sem-<regra> <tabela>: <motivo>.";

  process.stdout.write(
    JSON.stringify(
      errors
        ? { decision: "block", reason: text }
        : { hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: text } },
    ),
  );
  process.exit(0);
});
