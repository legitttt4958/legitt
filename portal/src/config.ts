// Configuração pública do portal. Só valores que podem ficar no navegador.
export const MODO_DEMO = import.meta.env.VITE_MODO === "demo";
export const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? "";
/** Chave pública (publishable/anon) do Supabase: feita para ficar no navegador. */
export const SUPABASE_CHAVE = (import.meta.env.VITE_SUPABASE_CHAVE as string | undefined) ?? "";
export const CONFIGURADO = MODO_DEMO || Boolean(SUPABASE_URL && SUPABASE_CHAVE);
export const SLOGAN = "O que não é legítimo, não passa.";
export const INSTAGRAM = "legitt.br";
