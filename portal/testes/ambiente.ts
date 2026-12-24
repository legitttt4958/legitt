// Liga os testes ao Supabase local (supabase start). Nada aqui vai para produção.
import { execSync } from "node:child_process";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

type Status = { API_URL: string; ANON_KEY: string; SERVICE_ROLE_KEY: string; DB_URL: string };
let cache: Status | null = null;
export function status(): Status {
  if (!cache) cache = JSON.parse(execSync("npx supabase status -o json", { stdio: ["ignore", "pipe", "ignore"] }).toString());
  return cache!;
}
export const semSessao = { auth: { persistSession: false, autoRefreshToken: false } } as const;
export const servidor = (): SupabaseClient => createClient(status().API_URL, status().SERVICE_ROLE_KEY, semSessao);
export const visitante = (): SupabaseClient => createClient(status().API_URL, status().ANON_KEY, semSessao);

/** Cria uma conta já confirmada e devolve um cliente logado com ela. */
export async function conta(email: string, senha = "senha-de-teste-123"): Promise<{ id: string; cli: SupabaseClient }> {
  const adm = servidor();
  const { data, error } = await adm.auth.admin.createUser({ email, password: senha, email_confirm: true });
  if (error) throw error;
  const cli = visitante();
  const r = await cli.auth.signInWithPassword({ email, password: senha });
  if (r.error) throw r.error;
  return { id: data.user!.id, cli };
}

export async function zerarBanco(): Promise<void> {
  execSync("npx supabase db reset", { stdio: "ignore" });
}
