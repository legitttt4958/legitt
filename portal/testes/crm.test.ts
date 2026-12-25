// CRM formado pelos certificados, valores e validade permanente.
import { beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { conta, servidor, zerarBanco } from "./ambiente";

type Pessoa = { id: string; cli: SupabaseClient };
let admin: Pessoa, aut: Pessoa, atend: Pessoa;
const emitir = async (extra: Record<string, unknown> = {}) => {
  const { data, error } = await aut.cli.rpc("emitir_certificado", { p: { marca: "Nike", categoria: "Tênis", titular: "Ana Lima", autenticador: "Davi Lacerda", veredito: "autentico", ...extra } });
  if (error) throw error;
  return data;
};

beforeAll(async () => {
  await zerarBanco();
  admin = await conta("admin@teste.legitt");
  aut = await conta("aut@teste.legitt");
  atend = await conta("atend@teste.legitt");
  for (const [p, papel] of [[aut, "autenticador"], [atend, "atendimento"]] as const) {
    const { error } = await servidor().rpc("equipe_alterar", { p_quem: admin.id, p_alvo: p.id, p_nome: "", p_papel: papel, p_loja: null, p_ativo: true, p_motivo: "teste" });
    if (error) throw error;
    await p.cli.auth.refreshSession();
  }
  const g = await admin.cli.rpc("guardar_chave", { p_chave: "0f".repeat(32) });
  if (g.error) throw g.error;
}, 240_000);

describe("CRM a partir dos certificados", () => {
  it("importados viram clientes; o mesmo nome escrito de outro jeito não se repete", async () => {
    const base = { marca: "Nike", veredito: "autentico", emissao: "2026-01-10", validade: "2026-07-10" };
    const { error } = await admin.cli.rpc("importar_certificados", { p_simular: false, p_lista: [
      { ...base, id: "LGT-2026-CRM001", titular: "João  da Silva" }, { ...base, id: "LGT-2026-CRM002", titular: "JOAO DA SILVA " },
      { ...base, id: "LGT-2026-CRM003", titular: "Bia" }, { ...base, id: "LGT-2026-CRM004", titular: "" }] });
    expect(error).toBeNull();
    const { data } = await admin.cli.from("certificados").select("id,cliente_id,valor,validade").like("id", "%CRM%").order("id");
    expect(data![0].cliente_id).toBeTruthy();
    expect(data![1].cliente_id).toBe(data![0].cliente_id);
    expect(data![2].cliente_id).not.toBe(data![0].cliente_id);
    expect(data![3].cliente_id).toBeNull();
    expect(data![0].valor).toBeNull();
    expect(data!.every((c) => c.validade === null)).toBe(true); // permanente também nos trazidos
  });

  it("emissão nova: validade sempre permanente, valor da tabela e cliente ligado", async () => {
    const a = await emitir({ email_cliente: "ana@x.com", validade: "2027-01-01" });
    expect(a.validade).toBeNull();
    expect(a.dados.validade).toBe("");
    expect(Number(a.valor)).toBe(16);
    const b = await emitir({ email_cliente: "ANA@x.com", titular: "Ana L.", categoria: "Perfume" });
    expect(Number(b.valor)).toBe(20);
    expect(b.cliente_id).toBe(a.cliente_id);
    const outra = await emitir({ email_cliente: "outra@x.com" });
    expect(outra.cliente_id).not.toBe(a.cliente_id);
  });

  it("corrigir o nome no CRM não desliga nem repete o cadastro, e o certificado não muda", async () => {
    const a = await emitir({ titular: "Mraia Souza" });
    const e = await atend.cli.from("clientes").update({ nome: "Maria Souza" }).eq("id", a.cliente_id).select("id");
    expect(e.data).toHaveLength(1);
    expect((await emitir({ titular: "Mraia Souza" })).cliente_id).toBe(a.cliente_id);
    expect((await emitir({ titular: "maria souza" })).cliente_id).toBe(a.cliente_id);
    const { data } = await admin.cli.from("certificados").select("titular").eq("id", a.id).single();
    expect(data!.titular).toBe("Mraia Souza");
  });

  it("juntar cadastros e corrigir valor: só administrador", async () => {
    const a = await emitir({ titular: "Carlos" }), b = await emitir({ titular: "Carlos Melo" });
    expect((await atend.cli.rpc("juntar_clientes", { p_de: a.cliente_id, p_para: b.cliente_id })).error).toBeTruthy();
    expect((await aut.cli.rpc("definir_valor", { p_cert: a.id, p_valor: 1 })).error?.message).toMatch(/Só administradores/);
    expect((await admin.cli.rpc("juntar_clientes", { p_de: a.cliente_id, p_para: b.cliente_id })).error).toBeNull();
    expect((await admin.cli.rpc("definir_valor", { p_cert: a.id, p_valor: 30.5 })).error).toBeNull();
    const { data } = await admin.cli.from("certificados").select("cliente_id,valor").eq("id", a.id).single();
    expect(data!.cliente_id).toBe(b.cliente_id);
    expect(Number(data!.valor)).toBe(30.5);
    expect((await admin.cli.from("clientes").select("id").eq("id", a.cliente_id)).data).toHaveLength(0);
  });
});
