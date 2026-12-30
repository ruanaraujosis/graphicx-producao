import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { chromium, type FullConfig } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { ALL_PERMISSIONS, SENSITIVE_PERMISSIONS } from "../src/lib/auth/permissions";
import { usernameToEmail } from "../src/lib/auth/username";
import type { Database } from "../src/lib/supabase/database.types";
import { freshTotp } from "./support/totp";
import {
  E2E_ORG,
  PERSONAS,
  passwordEnv,
  storageStatePath,
  type PersonaKey,
} from "./support/personas";

/**
 * Prepara os E2E logados: gráfica de teste, pessoas e dados de demonstração no Supabase
 * **local** (o do job de E2E no CI), e guarda a sessão de cada pessoa.
 *
 * Só roda com a chave secreta e um Supabase em localhost: nunca escreve no banco de
 * homologação nem no de produção, mesmo que o arquivo de ambiente aponte para eles.
 */
export default async function globalSetup(config: FullConfig) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  const local = url ? ["localhost", "127.0.0.1"].includes(new URL(url).hostname) : false;
  if (!url || !secretKey || !local) {
    console.log("• E2E logados desligados: precisam do Supabase local (CI) e da chave secreta.");
    process.env.E2E_LOGADO = "0";
    return;
  }

  const db = createClient<Database>(url, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // 1. Gráfica (os perfis padrão vêm do gatilho) e o perfil Gerente, sem permissões sensíveis.
  let { data: org } = await db
    .from("organizations")
    .select("id")
    .eq("slug", E2E_ORG.slug)
    .maybeSingle();
  if (!org) {
    const created = await db
      .from("organizations")
      .insert({ slug: E2E_ORG.slug, name: E2E_ORG.name, is_demo: true })
      .select("id")
      .single();
    if (created.error) throw created.error;
    org = created.data;
  }
  const sensitive = new Set<string>(SENSITIVE_PERMISSIONS);
  const managerPermissions = ALL_PERMISSIONS.filter((p) => !sensitive.has(p));
  const { data: roles, error: rolesError } = await db
    .from("organization_roles")
    .select("id, name")
    .eq("organization_id", org.id);
  if (rolesError) throw rolesError;
  let managerRole = roles.find((r) => r.name === "Gerente E2E");
  if (!managerRole) {
    const created = await db
      .from("organization_roles")
      .insert({
        organization_id: org.id,
        name: "Gerente E2E",
        description: "Perfil dos testes: tudo, menos as permissões que exigem MFA.",
        permissions: managerPermissions,
        is_admin: false,
        require_mfa: false,
      })
      .select("id, name")
      .single();
    if (created.error) throw created.error;
    managerRole = created.data;
  }
  const roleId = (role: (typeof PERSONAS)[PersonaKey]["role"]) => {
    const found = role === "gerente" ? managerRole : roles.find((r) => r.name === role);
    if (!found) throw new Error(`Perfil "${role}" não encontrado na gráfica de teste.`);
    return found.id;
  };

  // 2. Pessoas, com senha sorteada nesta execução.
  const passwords = {} as Record<PersonaKey, string>;
  const mfa: Partial<Record<PersonaKey, { secret: string; usedWindow: number }>> = {};
  for (const [key, persona] of Object.entries(PERSONAS) as [
    PersonaKey,
    (typeof PERSONAS)[PersonaKey],
  ][]) {
    const password = `E2e-${randomBytes(12).toString("base64url")}`;
    passwords[key] = password;
    // Só na memória desta execução: os testes pedem a senha para confirmar ações (cancelar venda).
    process.env[passwordEnv(key)] = password;
    const { data: existing } = await db
      .from("profiles")
      .select("id")
      .eq("username", persona.username)
      .maybeSingle();
    let userId = existing?.id;
    if (userId) {
      const { error } = await db.auth.admin.updateUserById(userId, { password });
      if (error) throw error;
    } else {
      const { data, error } = await db.auth.admin.createUser({
        email: usernameToEmail(persona.username),
        password,
        email_confirm: true,
      });
      if (error || !data.user) throw error ?? new Error("Falha ao criar a pessoa de teste.");
      userId = data.user.id;
      const profile = await db.from("profiles").insert({
        id: userId,
        username: persona.username,
        full_name: persona.fullName,
        must_change_password: false,
      });
      if (profile.error) throw profile.error;
    }
    const member = await db.from("organization_members").upsert({
      organization_id: org.id,
      user_id: userId,
      role_id: roleId(persona.role),
      active: true,
    });
    if (member.error) throw member.error;

    // MFA: cadastra um fator novo e guarda o segredo só na memória desta execução.
    if (persona.mfa) {
      const { data: factors } = await db.auth.admin.mfa.listFactors({ userId });
      for (const factor of factors?.factors ?? []) {
        const { error } = await db.auth.admin.mfa.deleteFactor({ id: factor.id, userId });
        if (error) throw error;
      }
      const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
      if (!publishableKey) throw new Error("Chave publishable ausente para cadastrar o MFA.");
      const client = createClient<Database>(url, publishableKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const signIn = await client.auth.signInWithPassword({
        email: usernameToEmail(persona.username),
        password,
      });
      if (signIn.error) throw signIn.error;
      const enrolled = await client.auth.mfa.enroll({ factorType: "totp" });
      if (enrolled.error) throw enrolled.error;
      const secret = enrolled.data.totp.secret;
      const first = await freshTotp(secret, null);
      const verified = await client.auth.mfa.challengeAndVerify({
        factorId: enrolled.data.id,
        code: first.code,
      });
      if (verified.error) throw verified.error;
      await client.auth.signOut({ scope: "local" });
      mfa[key] = { secret, usedWindow: first.window };
    }
  }

  // 3. Produtos, insumos, fichas técnicas e estoque inicial (o mesmo script do banco de testes).
  execFileSync(
    process.execPath,
    [
      path.join("node_modules", "tsx", "dist", "cli.mjs"),
      "scripts/dados-demonstracao.ts",
      E2E_ORG.slug,
      "--marcar-demo",
    ],
    { stdio: "inherit", env: process.env },
  );

  // TV da produção (criar pela tela exige MFA): o token fica só na memória desta execução.
  const tv = await db
    .from("tv_devices")
    .insert({ organization_id: org.id, name: "TV E2E" })
    .select("token")
    .single();
  if (tv.error) throw tv.error;
  process.env.E2E_TV_TOKEN = tv.data.token;

  // Conferência direta no Auth: separa problema da conta de problema da tela de login.
  const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (publishable) {
    for (const key of Object.keys(PERSONAS) as PersonaKey[]) {
      const client = createClient<Database>(url, publishable, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { error } = await client.auth.signInWithPassword({
        email: usernameToEmail(PERSONAS[key].username),
        password: passwords[key],
      });
      if (error) {
        throw new Error(
          `O Auth recusou ${PERSONAS[key].username}: ${error.status ?? "?"} ${error.code ?? ""} ${error.message}`,
        );
      }
    }
  }

  // 4. Login de cada pessoa pela tela, como a equipe faz; a sessão fica para os testes.
  const baseURL = config.projects[0]?.use.baseURL;
  if (!baseURL) throw new Error("baseURL não configurada no Playwright.");
  mkdirSync(path.dirname(storageStatePath("gerente")), { recursive: true });
  const browser = await chromium.launch();
  try {
    for (const key of Object.keys(PERSONAS) as PersonaKey[]) {
      const context = await browser.newContext({ baseURL, locale: "pt-BR" });
      const page = await context.newPage();
      await page.goto("/login");
      await page.getByLabel("E-mail ou usuário").fill(PERSONAS[key].username);
      await page.getByLabel("Senha", { exact: true }).fill(passwords[key]);
      await page.getByRole("button", { name: "Entrar" }).click();
      const factor = mfa[key];
      if (factor) {
        await page.waitForURL(/\/mfa/, { timeout: 60_000 });
        const { code } = await freshTotp(factor.secret, factor.usedWindow);
        await page.getByLabel("Código de 6 dígitos").fill(code);
        await page.getByRole("button", { name: "Verificar" }).click();
      }
      try {
        await page.waitForURL(/\/inicio/, { timeout: 60_000 });
      } catch (error) {
        // Mostra onde o login parou (tela e aviso), sem a senha.
        const alerts = await page.getByRole("alert").allInnerTexts();
        const heading = await page
          .getByRole("heading", { level: 1 })
          .first()
          .innerText()
          .catch(() => "");
        throw new Error(
          `Login de ${PERSONAS[key].username} não chegou ao Início: ${page.url()} · título "${heading}" · avisos ${JSON.stringify(alerts)}`,
          { cause: error },
        );
      }
      await context.storageState({ path: storageStatePath(key) });
      await context.close();
    }
  } finally {
    await browser.close();
  }
  process.env.E2E_LOGADO = "1";
}
