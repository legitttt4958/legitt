// O site só chama a função de conferir; não lê tabela nenhuma.
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_CHAVE, SUPABASE_URL } from "../config";

export type Consulta =
  | { resultado: "nao_confere" | "sem_codigo" }
  | { resultado: "verdadeiro" | "nao_autentico"; numero: string; marca: string; modelo: string; categoria: string; emissao: string; validade: string | null; titular: string; transferido: boolean };
const sb = createClient(SUPABASE_URL, SUPABASE_CHAVE, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "legitt-site" } });

const CODIGOS_COM_TEXTO = ["22023", "55000"]; // mensagens que o banco já escreve prontas para a pessoa
async function chamar<T>(f: string, a: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await sb.rpc(f, a);
  if (error) {
    if (CODIGOS_COM_TEXTO.includes(error.code)) throw new Error(error.message);
    throw new Error(/fetch|network|load failed/i.test(error.message) ? "Sem internet. Confira a conexão e tente de novo." : "Não deu certo agora. Tente de novo em instantes.");
  }
  return data as T;
}

export const verificar = (numero: string, codigo: string) => chamar<Consulta>("verificar_certificado", { p_numero: numero, p_codigo: codigo });
