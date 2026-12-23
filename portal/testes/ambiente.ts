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

// ---- TOTP (RFC 6238), para concluir a verificação em duas etapas nos testes
function base32(s: string): Uint8Array {
  const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const c of s.replace(/=+$/, "").toUpperCase()) bits += A.indexOf(c).toString(2).padStart(5, "0");
  const out = new Uint8Array(Math.floor(bits.length / 8));
  for (let i = 0; i < out.length; i++) out[i] = parseInt(bits.slice(i * 8, i * 8 + 8), 2);
  return out;
}
export async function totp(segredo: string, quando = Date.now()): Promise<string> {
  const contador = Math.floor(quando / 1000 / 30);
  const msg = new Uint8Array(8);
  new DataView(msg.buffer).setUint32(4, contador);
  const k = await crypto.subtle.importKey("raw", base32(segredo), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const h = new Uint8Array(await crypto.subtle.sign("HMAC", k, msg));
  const o = h[19] & 15;
  const n = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1_000_000).padStart(6, "0");
}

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

/** Cadastra o app autenticador e conclui a segunda etapa (sessão aal2). */
export async function duasEtapas(cli: SupabaseClient): Promise<string> {
  const { data: f, error } = await cli.auth.mfa.enroll({ factorType: "totp", friendlyName: "teste" + Math.random() });
  if (error) throw error;
  const segredo = f.totp.secret;
  const v = await cli.auth.mfa.challengeAndVerify({ factorId: f.id, code: await totp(segredo) });
  if (v.error) throw v.error;
  return segredo;
}

export async function zerarBanco(): Promise<void> {
  execSync("npx supabase db reset", { stdio: "ignore" });
}
