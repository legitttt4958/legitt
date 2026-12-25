// Site público: o visitante confere e não enxerga mais nada.
import { beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { conta, visitante, zerarBanco } from "./ambiente";

let admin: { id: string; cli: SupabaseClient };
const v = visitante();
const certo = async (q: PromiseLike<{ data: any; error: any }>) => { const r = await q; if (r.error) throw r.error; return r.data; };
const jpeg = () => new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 0xff, 0xd9])], { type: "image/jpeg" });
const emitir = (e = {}) => certo(admin.cli.rpc("emitir_certificado", { p: { marca: "Nike", modelo: "Dunk Low", categoria: "Tênis", titular: "Maria da Silva", email_cliente: "maria@exemplo.com", autenticador: "Teste", veredito: "autentico", ...e } }));
const ver = (n: string, c = "") => certo(v.rpc("verificar_certificado", { p_numero: n, p_codigo: c }));

beforeAll(async () => {
  await zerarBanco();
  admin = await conta("admin@teste.legitt");
  await certo(admin.cli.rpc("guardar_chave", { p_chave: "0f".repeat(32) }));
}, 240_000);

describe("verificar", () => {
  it("certo confirma sem expor o cliente; errado e inexistente respondem igual", async () => {
    const c = await emitir();
    const r = await ver(` ${c.id.toLowerCase()} `, c.codigo.replace(/-/g, "").toLowerCase());
    expect(r).toMatchObject({ resultado: "verdadeiro", numero: c.id, marca: "Nike", titular: "M**** D**** S****", transferido: false });
    expect(JSON.stringify(r)).not.toMatch(/Maria|exemplo\.com|Silva/);
    const errado = await ver(c.id, "AAAA-AAAA-AAAA");
    expect(errado).toEqual({ resultado: "nao_confere" });
    expect(await ver("LGT-2026-NAOTEM", c.codigo)).toEqual(errado);
    expect(await ver(c.id, "")).toEqual(errado);
    expect((await certo(admin.cli.from("consultas").select("resultado").order("id"))).map((x: any) => x.resultado))
      .toEqual(["verdadeiro", "codigo_errado", "nao_encontrado", "codigo_errado"]);
  });
  it("não autêntico é desmentido só pelo número; transferido avisa", async () => {
    const n = await emitir({ veredito: "inautentico" });
    expect((await ver(n.id)).resultado).toBe("nao_autentico");
    const a = await emitir();
    await emitir({ anterior: a.id, titular: "Outro Dono" });
    expect((await ver(a.id, a.codigo)).transferido).toBe(true);
  });
});

it("o visitante não lê tabelas, não envia arquivos e não chama mais nada", async () => {
  for (const t of ["certificados", "solicitacoes", "clientes", "consultas", "solicitacao_fotos", "regras", "perfis"]) {
    const r = await v.from(t).select("*").limit(1);
    expect(r.error ?? (r.data ?? []).length === 0, t).toBeTruthy();
    if (!r.error) expect(r.data).toEqual([]);
  }
  expect((await v.storage.from("fotos").upload(`${crypto.randomUUID()}/${crypto.randomUUID()}.jpg`, jpeg(), { contentType: "image/jpeg" })).error).not.toBeNull();
  for (const f of ["pedir_autenticacao", "pedido_publico", "regras_do_site", "nome_escondido", "assumir"]) expect((await v.rpc(f, {})).error, f).not.toBeNull();
});
