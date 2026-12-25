// Revisão do painel: cada falha corrigida ganha um teste que a impede de voltar.
import { beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { conta, servidor, zerarBanco } from "./ambiente";
import { hojeSP } from "../src/certificado/cabe";
import { lerValor } from "../src/telas/Gestao";

type Pessoa = { id: string; cli: SupabaseClient };
let admin: Pessoa, aut: Pessoa, atend: Pessoa, loja: Pessoa, saiu: Pessoa;
let suez = "";
const jpeg = () => new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 0xff, 0xd9])], { type: "image/jpeg" });
const TENIS = ["Lateral de fora", "Lateral de dentro", "Solado", "Etiqueta interna", "Palmilha"];

const definir = async (p: Pessoa, papel: string, ativo = true, l: string | null = null) => {
  const { error } = await servidor().rpc("equipe_alterar", { p_quem: admin.id, p_alvo: p.id, p_nome: "", p_papel: papel, p_loja: l, p_ativo: ativo, p_motivo: "teste" });
  if (error) throw error;
};
const certo = async <T = any>(q: PromiseLike<{ data: T; error: any }>) => { const r = await q; if (r.error) throw r.error; return r.data as any; };
const nova = (p: Pessoa, extra = {}) => certo(p.cli.rpc("criar_solicitacao", { p: { cliente_nome: "Cliente Fictício", email: "cliente@exemplo.com", marca: "Nike", categoria: "Tênis", pagamento: "pix", ...extra } }));
const foto = async (p: Pessoa, sol: string, rotulo: string) => {
  const caminho = `${sol}/${crypto.randomUUID()}.jpg`;
  await certo(p.cli.storage.from("fotos").upload(caminho, jpeg(), { contentType: "image/jpeg" }));
  await certo(p.cli.rpc("adicionar_foto", { p_sol: sol, p_caminho: caminho, p_rotulo: rotulo, p_largura: 1200, p_altura: 1600, p_nitidez: 40, p_ok: true }));
};
const emitir = (extra = {}, quem = aut) => certo(quem.cli.rpc("emitir_certificado", { p: { marca: "Nike", categoria: "Tênis", titular: "Ana Lima", autenticador: "Autenticador Teste", veredito: "autentico", ...extra } }));
const emAnalise = async (extra = {}) => {
  const s = await nova(atend, extra);
  for (const r of TENIS) await foto(atend, s.id, r);
  await certo(atend.cli.rpc("confirmar_pagamento", { p_sol: s.id }));
  await certo(aut.cli.rpc("assumir", { p_sol: s.id }));
  return s;
};

beforeAll(async () => {
  await zerarBanco();
  admin = await conta("admin@teste.legitt"); aut = await conta("aut@teste.legitt"); atend = await conta("atend@teste.legitt");
  loja = await conta("suez@teste.legitt"); saiu = await conta("saiu@teste.legitt");
  suez = (await certo(servidor().from("clientes").select("id").eq("nome", "Suez Marine Club").single())).id;
  await definir(aut, "autenticador"); await definir(atend, "atendimento"); await definir(loja, "loja", true, suez);
  for (const p of [aut, atend, loja]) await p.cli.auth.refreshSession();
  await certo(admin.cli.rpc("guardar_chave", { p_chave: "0f".repeat(32) }));
}, 240_000);

describe("permissões", () => {
  it("conta sem função não confirma pagamento, não assume e não cancela", async () => {
    const s = await nova(atend);
    for (const [f, a] of [["confirmar_pagamento", {}], ["assumir", {}], ["cancelar_solicitacao", { p_motivo: "teste" }]] as const) {
      expect((await saiu.cli.rpc(f, { p_sol: s.id, ...a })).error?.code, f).toBe("42501");
    }
    const { data } = await servidor().from("solicitacoes").select("estado,pago_em").eq("id", s.id).single();
    expect(data).toEqual({ estado: "recebida", pago_em: null });
  });

  it("a loja é avisada do pedido de fotos e não vê o que é interno", async () => {
    const s = await nova(loja);
    await certo(servidor().from("solicitacao_eventos").insert([{ solicitacao_id: s.id, tipo: "nota", texto: "interno" }, { solicitacao_id: s.id, tipo: "prioridade", texto: "interno" }]));
    await certo(atend.cli.rpc("pedir_fotos", { p_sol: s.id, p_texto: "Solado" }));
    const ev = await certo(loja.cli.from("solicitacao_eventos").select("tipo").eq("solicitacao_id", s.id));
    expect(ev.map((e: any) => e.tipo).sort()).toEqual(["criada", "pedido_fotos"]);
    const av = await certo(loja.cli.from("avisos").select("titulo,link"));
    expect(av).toContainEqual({ titulo: "Faltam fotos", link: `#/dashboard?solicitacao=${s.id}` });
    // sem foto nova não dá para dizer que enviou; com foto, dá
    expect((await loja.cli.rpc("retomar", { p_sol: s.id })).error?.message).toMatch(/Envie as fotos/);
    await foto(loja, s.id, "Solado");
    expect((await certo(loja.cli.rpc("retomar", { p_sol: s.id }))).estado).toBe("recebida");
  });
});

describe("emissão", () => {
  it("repetir o mesmo pedido devolve o mesmo certificado, mesmo ao mesmo tempo", async () => {
    const pedido_id = crypto.randomUUID();
    const [a, b] = await Promise.all([emitir({ pedido_id }), emitir({ pedido_id })]);
    expect(b.id).toBe(a.id);
    expect((await emitir({ pedido_id })).id).toBe(a.id);
    expect((await emitir({ pedido_id: crypto.randomUUID() })).id).not.toBe(a.id);
  });

  it("vindo da solicitação: cliente e valor são os dela, e repetir não falha", async () => {
    const s = await emAnalise({ cliente_nome: "Bruno Teste", email: "bruno@exemplo.com" });
    await servidor().from("solicitacoes").update({ valor: 33 }).eq("id", s.id);
    const p = { solicitacao_id: s.id, pedido_id: crypto.randomUUID(), titular: "Nome Diferente" };
    const c = await emitir(p);
    expect(c.cliente_id).toBe(s.cliente_id);
    expect(Number(c.valor)).toBe(33);
    expect((await emitir(p)).id).toBe(c.id);
    // o próximo, sem solicitação, volta ao valor da tabela
    expect(Number((await emitir()).valor)).toBe(16);
  });

  it("e-mail corrigido no envio fica guardado", async () => {
    const c = await emitir({ titular: "Carla Teste", email_cliente: "errado@exemplo.com" });
    await certo(atend.cli.rpc("marcar_enviado", { p_cert: c.id, p_para: "Certo@exemplo.com" }));
    const d = await certo(atend.cli.from("certificados").select("email_cliente,enviado_para").eq("id", c.id).single());
    expect(d).toEqual({ email_cliente: "certo@exemplo.com", enviado_para: "certo@exemplo.com" });
  });
});

describe("cadastro do cliente", () => {
  it("clientes diferentes de uma loja com o mesmo e-mail não viram um só", async () => {
    const a = await emitir({ titular: "Pessoa Um", email_cliente: "loja@exemplo.com", loja_id: suez });
    const b = await emitir({ titular: "Pessoa Dois", email_cliente: "loja@exemplo.com", loja_id: suez });
    const c = await emitir({ titular: "PESSOA UM", email_cliente: "loja@exemplo.com", loja_id: suez });
    expect(b.cliente_id).not.toBe(a.cliente_id);
    expect(c.cliente_id).toBe(a.cliente_id);
  });

  it("depois de juntar dois cadastros, o e-mail antigo leva à pessoa certa", async () => {
    const a = await emitir({ titular: "Dora Teste", email_cliente: "dora@exemplo.com" });
    const b = await emitir({ titular: "Dora T.", email_cliente: "dora2@exemplo.com" });
    await certo(admin.cli.rpc("juntar_clientes", { p_de: b.cliente_id, p_para: a.cliente_id }));
    expect((await emitir({ titular: "Dorinha", email_cliente: "dora2@exemplo.com" })).cliente_id).toBe(a.cliente_id);
  });
});

it("importação: um registro com data errada não derruba os outros", async () => {
  const r = await certo(admin.cli.rpc("importar_certificados", { p_simular: false, p_lista: [
    { id: "LGT-REV-1", marca: "Nike", emissao: "31/02/2026" }, { id: "LGT-REV-2", marca: "Nike", emissao: "2026-02-10" }] }));
  expect(r.novos).toEqual(["LGT-REV-2"]);
  expect(r.invalidos.map((x: any) => x.id)).toEqual(["LGT-REV-1"]);
});

it("datas de São Paulo e valores em reais", () => {
  const agora = Date;
  // 31/12 às 21h30 em São Paulo já é 1/1 em Londres
  globalThis.Date = class extends agora { constructor() { super("2027-01-01T00:30:00Z"); } } as DateConstructor;
  try { expect(hojeSP()).toBe("2026-12-31"); } finally { globalThis.Date = agora; }
  expect(["1.234,56", "R$ 16,00", "16.50", "1.234", "16", "abc", "-5", ""].map(lerValor)).toEqual([1234.56, 16, 16.5, 1234, 16, null, null, null]);
});
