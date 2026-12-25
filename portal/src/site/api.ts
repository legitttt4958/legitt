// O site fala com o banco só por funções públicas; não lê tabela nenhuma.
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_CHAVE, SUPABASE_URL } from "../config";
import type { Regras, Servico } from "../dados/tipos";

export type Consulta =
  | { resultado: "nao_confere" | "sem_codigo" }
  | { resultado: "verdadeiro" | "nao_autentico"; numero: string; marca: string; modelo: string; categoria: string; emissao: string; validade: string | null; titular: string; transferido: boolean };
export type RegrasSite = Pick<Regras, "precos" | "fotos" | "foto_lado_minimo" | "foto_nitidez_min" | "prazo_minutos">;
export type Pedido = {
  id: string; numero: number; estado: string; marca: string; modelo: string; categoria: string; servico: Servico; valor: number;
  pago: boolean; criado_em: string; pedido_fotos: string; faltam: string[]; fotos_novas: number;
};
export type FotoEnvio = { blob: Blob; largura: number; altura: number; nitidez: number; ok: boolean };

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

export const api = {
  verificar: (numero: string, codigo: string) => chamar<Consulta>("verificar_certificado", { p_numero: numero, p_codigo: codigo }),
  regras: () => chamar<RegrasSite>("regras_do_site"),
  pedir: (p: Record<string, string>) => chamar<Pedido>("pedir_autenticacao", { p }),
  pedido: (id: string) => chamar<Pedido | null>("pedido_publico", { p_id: id }),
  terminar: (id: string) => chamar<Pedido>("fotos_enviadas", { p_id: id }),
  async foto(id: string, rotulo: string, f: FotoEnvio) {
    const caminho = `${id}/${crypto.randomUUID()}.jpg`;
    const { error } = await sb.storage.from("fotos").upload(caminho, f.blob, { contentType: "image/jpeg" });
    if (error) throw new Error("A foto não foi enviada. Confira a internet e tente de novo.");
    await chamar("foto_do_pedido", { p_id: id, p_caminho: caminho, p_rotulo: rotulo, p_largura: f.largura, p_altura: f.altura, p_nitidez: f.nitidez, p_ok: f.ok });
  },
};
