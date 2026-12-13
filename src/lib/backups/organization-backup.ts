import "server-only";
import { gzipSync } from "node:zlib";
import { createAdminClient } from "@/lib/supabase/admin";
import { BACKUP_KEY_ENV, type BackupKey, encryptBackup, parseBackupKey } from "./crypto";
import { offsiteFromEnv, removeOffsite, uploadOffsite } from "./offsite";

/**
 * Backup por gráfica: todas as linhas das tabelas com organization_id daquela
 * gráfica, num JSON compactado (gzip) e criptografado (AES-256-GCM) no bucket
 * privado "backups". Sem BACKUP_ENCRYPTION_KEY o backup é recusado (nada é gravado)
 * e a Plataforma avisa.
 * Só o servidor chama (rotina com segredo ou SuperAdmin já autorizado).
 */

export const BACKUP_BUCKET = "backups";
/** Backups automáticos guardados por gráfica (os manuais ficam até alguém apagar). */
export const KEEP_AUTOMATIC = 14;
/** Fora do backup: filas e registros técnicos que se refazem sozinhos. */
export const SKIPPED_TABLES = new Set(["marketplace_jobs", "marketplace_logs", "platform_backups"]);
const PAGE = 1000;

export type BackupFile = {
  format: "graphicx-backup";
  version: 1;
  generated_at: string;
  organization: Record<string, unknown>;
  members: { user_id: string; username: string | null; full_name: string | null }[];
  tables: Record<string, Record<string, unknown>[]>;
  notes: string[];
};

type Db = ReturnType<typeof createAdminClient>;

/** Mensagem exibida quando o servidor não tem a chave de criptografia dos backups. */
export const BACKUP_KEY_MISSING_MESSAGE =
  "Backup desligado: a chave de criptografia não está configurada no servidor.";

/**
 * Chave de criptografia obrigatória: sem ela nenhum backup é gerado nem gravado.
 * Chave malformada também propaga erro (parseBackupKey).
 */
export function requireBackupKey(raw: string | undefined = process.env[BACKUP_KEY_ENV]): BackupKey {
  const key = parseBackupKey(raw);
  if (!key) throw new Error(BACKUP_KEY_MISSING_MESSAGE);
  return key;
}

async function readAll(db: Db, table: string, org: string) {
  // Paginação precisa de ordem fixa; nem toda tabela tem "id" (algumas usam chave composta).
  const { data: probe, error: probeError } = await db
    .from(table as never)
    .select("*")
    .eq("organization_id", org)
    .limit(1);
  if (probeError) throw new Error(`${table}: ${probeError.message}`);
  const first = (probe ?? [])[0] as Record<string, unknown> | undefined;
  if (!first) return [];
  const ordered = "id" in first;

  const rows: Record<string, unknown>[] = [];
  for (let from = 0; ; from += PAGE) {
    const base = db
      .from(table as never)
      .select("*")
      .eq("organization_id", org);
    const { data, error } = await (ordered ? base.order("id" as never) : base).range(
      from,
      from + PAGE - 1,
    );
    if (error) throw new Error(`${table}: ${error.message}`);
    rows.push(...((data ?? []) as Record<string, unknown>[]));
    if (!data || data.length < PAGE) return rows;
  }
}

/** Monta o conteúdo do backup (sem gravar). */
export async function buildBackup(db: Db, org: string): Promise<BackupFile> {
  const [{ data: organization, error }, { data: tableNames }] = await Promise.all([
    db.from("organizations").select("*").eq("id", org).single(),
    db.rpc("backup_tables"),
  ]);
  if (error || !organization) throw new Error("Gráfica não encontrada.");
  const names = ((tableNames ?? []) as string[]).filter((t) => !SKIPPED_TABLES.has(t));

  const tables: BackupFile["tables"] = {};
  for (const name of names) tables[name] = await readAll(db, name, org);

  const userIds = [...new Set((tables.organization_members ?? []).map((m) => String(m.user_id)))];
  const { data: profiles } = userIds.length
    ? await db.from("profiles").select("id, username, full_name").in("id", userIds)
    : { data: [] };

  return {
    format: "graphicx-backup",
    version: 1,
    generated_at: new Date().toISOString(),
    organization: organization as Record<string, unknown>,
    members: (profiles ?? []).map((p) => ({
      user_id: p.id,
      username: p.username,
      full_name: p.full_name,
    })),
    tables,
    notes: [
      "Arquivos (fotos, artes, etiquetas) continuam no armazenamento, na pasta da gráfica; aqui vão só os caminhos.",
      "Senhas e chaves das lojas (Vault) não entram: após restaurar, as lojas precisam ser conectadas de novo.",
    ],
  };
}

/** Gera, guarda e registra o backup de uma gráfica; aplica a retenção dos automáticos. */
export async function backupOrganization(
  org: string,
  kind: "automatico" | "manual",
  createdBy: string | null = null,
) {
  let key: BackupKey;
  try {
    key = requireBackupKey();
  } catch (e) {
    console.error(`[backup] recusado (${kind}, gráfica ${org}):`, (e as Error).message);
    throw e;
  }
  const db = createAdminClient();
  const { data: orgRow } = await db.from("organizations").select("name").eq("id", org).single();
  const { data: record, error: insertError } = await db
    .from("platform_backups")
    .insert({
      organization_id: org,
      organization_name: orgRow?.name ?? org,
      kind,
      created_by: createdBy,
    })
    .select("id")
    .single();
  if (insertError || !record) throw new Error("Não foi possível registrar o backup.");

  try {
    const file = await buildBackup(db, org);
    const packed = gzipSync(Buffer.from(JSON.stringify(file)));
    const bytes = encryptBackup(packed, org, key);
    const stamp = file.generated_at.replace(/[:.]/g, "-");
    const path = `${org}/${stamp}-${kind}.json.gz.enc`;
    const { error: uploadError } = await db.storage.from(BACKUP_BUCKET).upload(path, bytes, {
      contentType: "application/octet-stream",
      upsert: false,
    });
    if (uploadError) throw new Error(`Armazenamento: ${uploadError.message}`);

    const counts = Object.fromEntries(
      Object.entries(file.tables).map(([t, rows]) => [t, rows.length]),
    );
    const offsite = await copyOffsite(path, bytes);
    await db
      .from("platform_backups")
      .update({
        status: "pronto",
        storage_path: path,
        size_bytes: bytes.length,
        row_counts: counts,
        encrypted: true,
        key_fingerprint: key.fingerprint,
        offsite_status: offsite?.status ?? null,
        offsite_error: offsite?.error ?? null,
        finished_at: new Date().toISOString(),
      })
      .eq("id", record.id);
    await applyRetention(db, org);
    return { id: record.id, size: bytes.length };
  } catch (e) {
    await db
      .from("platform_backups")
      .update({
        status: "erro",
        error: (e instanceof Error ? e.message : "Erro desconhecido.").slice(0, 1000),
        finished_at: new Date().toISOString(),
      })
      .eq("id", record.id);
    throw e;
  }
}

/**
 * Cópia no Cloudflare R2. Só sai arquivo criptografado; falha aqui não derruba o backup
 * (a cópia do Supabase já está gravada) e fica registrada para a Plataforma mostrar.
 */
async function copyOffsite(path: string, bytes: Buffer) {
  try {
    const config = offsiteFromEnv();
    if (!config) return null;
    await uploadOffsite(config, path, bytes);
    return { status: "copiado", error: null };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Erro desconhecido.";
    return { status: "erro", error: message.slice(0, 500) };
  }
}

/** Mantém só os últimos backups automáticos de cada gráfica (no Supabase e no R2). */
async function applyRetention(db: Db, org: string) {
  const { data: old, error: oldError } = await db
    .from("platform_backups")
    .select("id, storage_path")
    .eq("organization_id", org)
    .eq("kind", "automatico")
    .eq("status", "pronto")
    .order("created_at", { ascending: false })
    .range(KEEP_AUTOMATIC, KEEP_AUTOMATIC + 100);
  if (oldError) {
    console.error("[backup] faxina: falha ao listar backups antigos:", oldError.message);
    return;
  }
  if (!old?.length) return;
  const paths = old.map((b) => b.storage_path).filter((p): p is string => Boolean(p));
  if (paths.length) {
    const { error: removeError } = await db.storage.from(BACKUP_BUCKET).remove(paths);
    if (removeError) {
      // Mantém os registros: a próxima faxina tenta de novo.
      console.error("[backup] faxina: falha ao remover arquivos antigos:", removeError.message);
      return;
    }
    try {
      const offsite = offsiteFromEnv();
      if (offsite) {
        const failed = await removeOffsite(offsite, paths);
        if (failed > 0) {
          console.error(`[backup] faxina: ${failed} cópia(s) externa(s) não foram removidas.`);
        }
      }
    } catch (e) {
      // R2 mal configurado: o aviso já aparece no backup; a expiração do bucket limpa depois.
      console.error("[backup] faxina: cópia externa indisponível:", (e as Error).message);
    }
  }
  const { error: deleteError } = await db
    .from("platform_backups")
    .delete()
    .in(
      "id",
      old.map((b) => b.id),
    );
  if (deleteError) {
    console.error("[backup] faxina: falha ao apagar registros antigos:", deleteError.message);
  }
}

/**
 * Rotina diária: backup automático de cada gráfica ativa que ainda não tem um
 * nas últimas 20 h. Para antes do limite de tempo; o resto sai na próxima.
 */
export async function runDailyBackups(budgetMs = 45_000) {
  const started = Date.now();
  const result: { feitos: number; erros: number; pendentes: number; recusado?: string } = {
    feitos: 0,
    erros: 0,
    pendentes: 0,
  };
  try {
    requireBackupKey();
  } catch (e) {
    const message = e instanceof Error ? e.message : "Chave de criptografia inválida.";
    console.error("[backup] rotina diária recusada:", message);
    result.recusado = message;
    return result;
  }
  const db = createAdminClient();
  const since = new Date(Date.now() - 20 * 3_600_000).toISOString();
  const [{ data: orgs }, { data: recent }] = await Promise.all([
    db.from("organizations").select("id").eq("active", true).order("created_at"),
    db
      .from("platform_backups")
      .select("organization_id")
      .eq("kind", "automatico")
      .eq("status", "pronto")
      .gte("created_at", since),
  ]);
  const done = new Set((recent ?? []).map((r) => r.organization_id));
  for (const o of orgs ?? []) {
    if (done.has(o.id)) continue;
    if (Date.now() - started > budgetMs) {
      result.pendentes++;
      continue;
    }
    try {
      await backupOrganization(o.id, "automatico");
      result.feitos++;
    } catch (e) {
      console.error(`[backup] falha na gráfica ${o.id}:`, e instanceof Error ? e.message : e);
      result.erros++;
    }
  }
  return result;
}
