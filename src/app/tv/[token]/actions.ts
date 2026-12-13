"use server";

import { createAdminClient } from "@/lib/supabase/admin";
import { isTvToken, loadTvSnapshot, type TvSnapshot } from "./data";

/** Atualização periódica do painel (a TV não tem login: o token autoriza). Null = token revogado. */
export async function refreshTv(token: string): Promise<TvSnapshot | null> {
  return loadTvSnapshot(token);
}

export type TvCommand = {
  active: boolean;
  screen: string | null;
  at: string | null;
  by: string | null;
};

/** "Reproduzir na TV": qual tela alguém mandou para esta TV (consulta leve, a cada poucos segundos). */
export async function tvCommand(token: string): Promise<TvCommand> {
  if (!isTvToken(token)) return { active: false, screen: null, at: null, by: null };
  const { data, error } = await createAdminClient().rpc("tv_command", { p_token: token });
  if (error) {
    // Lança: a TV trata como falta de conexão e não como "desligada".
    console.error("[tv] tv_command falhou", error.code ?? "", error.message);
    throw new Error("Comando da TV indisponível no momento.");
  }
  const c = (data ?? {}) as Partial<TvCommand>;
  return {
    active: Boolean(c.active),
    screen: c.screen ?? null,
    at: c.at ?? null,
    by: c.by ?? null,
  };
}
