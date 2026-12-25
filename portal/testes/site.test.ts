// Site público: o visitante confere e pede, e não enxerga mais nada.
import { beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { conta, servidor, visitante, zerarBanco } from "./ambiente";

let admin: { id: string; cli: SupabaseClient };
const v = visitante();
const certo = async (q: PromiseLike<{ data: any; error: any }>) => { const r = await q; if (r.error) throw r.error; return r.data; };
const jpeg = () => new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 0xff, 0xd9])], { type: "image/jpeg" });
const emitir = (e = {}) => certo(admin.cli.rpc("emitir_certificado", { p: { marca: "Nike", modelo: "Dunk Low", categoria: "Tênis", titular: "Maria da Silva", email_cliente: "maria@exemplo.com", autenticador: "Teste", veredito: "autentico", ...e } }));
const ver = (n: string, c = "") => certo(v.rpc("verificar_certificado", { p_numero: n, p_codigo: c }));
const pedir = (e = {}) => v.rpc("pedir_autenticacao", { p: { id: crypto.randomUUID(), nome: "João Teste", email: "joao@exemplo.com", marca: "Nike", categoria: "Tênis", ...e } });
const foto = async (id: string, rotulo: string, ok = true) => {
  const c = `${id}/${crypto.randomUUID()}.jpg`;
  const up = await v.storage.from("fotos").upload(c, jpeg(), { contentType: "image/jpeg" });
  if (up.error) return up;
  return v.rpc("foto_do_pedido", { p_id: id, p_caminho: c, p_rotulo: rotulo, p_largura: 1200, p_altura: 1600, p_nitidez: 40, p_ok: ok });
};
const TENIS = ["Lateral de fora", "Lateral de dentro", "Solado", "Etiqueta interna", "Palmilha"];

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

describe("pedido pelo site", () => {
  it("cria uma vez só, recebe fotos, entra na fila depois do pagamento", async () => {
    const id = crypto.randomUUID();
    const p = await certo(pedir({ id })); expect((await certo(pedir({ id }))).numero).toBe(p.numero);
    expect(p.faltam).toEqual(TENIS);
    for (const t of TENIS) expect((await foto(id, t)).error).toBeNull();
    expect(await certo(v.rpc("pedido_publico", { p_id: id }))).toMatchObject({ estado: "recebida", faltam: [], pago: false });
    await certo(admin.cli.rpc("confirmar_pagamento", { p_sol: id }));
    expect((await certo(v.rpc("pedido_publico", { p_id: id }))).estado).toBe("na_fila");
    expect((await foto(id, "Solado")).error).not.toBeNull();
    // a Legitt pede mais uma foto: o cliente manda e o prazo volta
    await certo(admin.cli.rpc("pedir_fotos", { p_sol: id, p_texto: "Zíper de perto" }));
    expect((await v.rpc("fotos_enviadas", { p_id: id })).error?.message).toMatch(/Envie as fotos/);
    expect((await foto(id, "")).error).toBeNull();
    expect((await certo(v.rpc("fotos_enviadas", { p_id: id }))).estado).toBe("na_fila");
    const avisos = (await certo(admin.cli.from("avisos").select("titulo"))).map((a: any) => a.titulo);
    expect(avisos).toContain("Novo pedido pelo site"); expect(avisos).toContain("Fotos recebidas");
    // emitido: o cadastro do cliente nasce no CRM
    await certo(admin.cli.rpc("assumir", { p_sol: id }));
    const c = await emitir({ solicitacao_id: id, titular: "João Teste", email_cliente: "" });
    expect(c.email_cliente).toBe("joao@exemplo.com"); expect(c.cliente_id).toBeTruthy();
  });
  it("recusa dados ruins e freia abuso", async () => {
    expect((await pedir({ email: "x@y" })).error?.message).toMatch(/e-mail/);
    expect((await pedir({ marca: "" })).error?.message).toMatch(/marca/);
    expect((await pedir({ id: "abc" })).error?.message).toMatch(/inválido/);
    for (let i = 0; i < 10; i++) await certo(pedir({ email: "muito@exemplo.com" }));
    expect((await pedir({ email: "muito@exemplo.com" })).error?.message).toMatch(/muitos pedidos/);
  });
});

it("o visitante não lê tabelas, não abre fotos e não mexe em solicitação da equipe", async () => {
  for (const t of ["certificados", "solicitacoes", "clientes", "consultas", "solicitacao_fotos", "regras", "perfis"]) {
    const r = await v.from(t).select("*").limit(1);
    expect(r.error ?? (r.data ?? []).length === 0, t).toBeTruthy();
    if (!r.error) expect(r.data).toEqual([]);
  }
  const s = await certo(admin.cli.rpc("criar_solicitacao", { p: { cliente_nome: "Interno", email: "i@exemplo.com", marca: "Nike", categoria: "Tênis" } }));
  expect(await certo(v.rpc("pedido_publico", { p_id: s.id }))).toBeNull();
  expect((await foto(s.id, "Solado")).error).not.toBeNull();
  expect((await pedir({ id: s.id })).error?.message).toMatch(/inválido/);
  expect((await v.storage.from("fotos").upload("solta.jpg", jpeg(), { contentType: "image/jpeg" })).error).not.toBeNull();
  const f = (await certo(servidor().from("solicitacao_fotos").select("caminho").limit(1)))[0].caminho;
  expect((await v.storage.from("fotos").download(f)).error).not.toBeNull();
  for (const [fn, a] of [["assumir", { p_sol: s.id }], ["confirmar_pagamento", { p_sol: s.id }], ["nome_escondido", { p: "a" }]] as const) expect((await v.rpc(fn, a)).error).not.toBeNull();
});
