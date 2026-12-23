// Respostas padrão das funções de servidor do Portal Legitt
export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export function resposta(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" },
  });
}

/** Erro com mensagem que pode ser mostrada à pessoa, em português. */
export class Recusa extends Error {
  constructor(mensagem: string, public status = 400) {
    super(mensagem);
  }
}

export function chave(nomes: string[]): string {
  for (const n of nomes) {
    const v = Deno.env.get(n);
    if (v) {
      // SUPABASE_SECRET_KEYS / SUPABASE_PUBLISHABLE_KEYS chegam como JSON {"default": "..."}
      if (v.trim().startsWith("{")) {
        try {
          const o = JSON.parse(v);
          const primeira = o.default ?? Object.values(o)[0];
          if (typeof primeira === "string") return primeira;
        } catch { /* segue */ }
      }
      return v;
    }
  }
  throw new Error(`Variável de ambiente ausente: ${nomes.join(" ou ")}`);
}
