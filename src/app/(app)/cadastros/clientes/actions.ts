"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOrg } from "@/lib/auth/dal";
import { dbErrorMessage, saveOrgRecord, type ActionResult } from "@/lib/crud";
import { FILES_BUCKET, isFilePathOf } from "@/lib/files/rules";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { customerSchema } from "./schema";

export async function saveCustomer(
  id: string | null,
  raw: Record<string, unknown>,
): Promise<ActionResult<{ id: string }>> {
  const parsed = customerSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const validId = id ? z.uuid().safeParse(id) : null;
  if (validId && !validId.success) return { ok: false, error: "Cliente inválido." };

  if (validId) {
    const supabase = await createClient();
    const { data } = await supabase
      .from("customers")
      .select("anonymized_at")
      .eq("id", validId.data)
      .maybeSingle();
    if (data?.anonymized_at) {
      return { ok: false, error: "Cliente anonimizado não pode ser editado. Cadastre de novo." };
    }
  }

  return saveOrgRecord({
    table: "customers",
    permission: "cadastros.gerenciar",
    id: validId?.data,
    values: parsed.data,
    revalidate: "/cadastros/clientes",
    messages: {
      created: `Cliente ${parsed.data.name} cadastrado.`,
      updated: "Cliente atualizado.",
      unique: "Já existe um cliente com esse CPF/CNPJ.",
      fallback: "Não foi possível salvar o cliente.",
    },
  });
}

/** LGPD: remove os dados pessoais do cliente (cadastro, pedidos, propostas, contas, arquivos e auditoria). */
export async function anonymizeCustomer(id: string): Promise<ActionResult> {
  const { membership } = await requireOrg("lgpd.gerenciar");
  const valid = z.uuid().safeParse(id);
  if (!valid.success) return { ok: false, error: "Cliente inválido." };

  const supabase = await createClient();
  const { data: removed, error } = await supabase.rpc("anonymize_customer", {
    p_customer: valid.data,
  });
  if (error) {
    return {
      ok: false,
      error: dbErrorMessage(error, { fallback: "Não foi possível anonimizar o cliente." }),
    };
  }
  revalidatePath("/cadastros/clientes");
  revalidatePath("/arquivos");

  // O banco já autorizou e apagou os registros; os arquivos só do cliente saem do Storage.
  const paths = (removed ?? []).filter((p) => isFilePathOf(p, membership.organizationId));
  if (paths.length > 0) {
    const { error: storageError } = await createAdminClient()
      .storage.from(FILES_BUCKET)
      .remove(paths);
    if (storageError) {
      console.error("LGPD: falha ao remover arquivos do Storage", storageError.message);
      return {
        ok: true,
        message:
          "Dados pessoais removidos, mas alguns arquivos não saíram do armazenamento. Avise o suporte.",
      };
    }
  }
  return { ok: true, message: "Dados pessoais removidos. Os pedidos e valores foram mantidos." };
}
