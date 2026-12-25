// Corrigir dados e apagar certificados: só administradores, com registro.
import { beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { conta, servidor, visitante, zerarBanco } from "./ambiente";

type Pessoa = { id: string; cli: SupabaseClient };
let admin: Pessoa, aut: Pessoa;
const jpeg = () => new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 0xff, 0xd9])], { type: "image/jpeg" });
const emitir = async (extra: Record<string, unknown> = {}) => {
  const { data, error } = await admin.cli.rpc("emitir_certificado", { p: { marca: "Nike", categoria: "Tênis", titular: "Ana Lima", autenticador: "Davi Lacerda", veredito: "autentico", pedido_id: crypto.randomUUID(), ...extra } });
  if (error) throw error;
  return data;
};
const importar = async (id: string, extra: Record<string, unknown> = {}) => {
  const { data, error } = await admin.cli.rpc("importar_certificados", { p_simular: false, p_lista: [
    { id, marca: "Nkie", titular: "Joao Slva", veredito: "autentico", codigo: "ABCD-EFGH-JKLM", emissao: "2025-05-01", validade: "2025-11-01", fonte: "galeria", ...extra }] });
  if (error) throw error;
  expect(data.novos).toEqual([id]);
};
const corrigir = (id: string, p: Record<string, unknown>, quem = admin) => quem.cli.rpc("corrigir_certificado", { p_id: id, p });
const ler = async (id: string) => (await admin.cli.from("certificados").select("*").eq("id", id).maybeSingle()).data;
const noSite = async (numero: string, codigo: string) => (await visitante().rpc("verificar_certificado", { p_numero: numero, p_codigo: codigo })).data;

beforeAll(async () => {
  await zerarBanco();
  admin = await conta("admin@teste.legitt");
  aut = await conta("aut@teste.legitt");
  const { error } = await servidor().rpc("equipe_alterar", { p_quem: admin.id, p_alvo: aut.id, p_nome: "", p_papel: "autenticador", p_loja: null, p_ativo: true, p_motivo: "teste" });
  if (error) throw error;
  await aut.cli.auth.refreshSession();
  const g = await admin.cli.rpc("guardar_chave", { p_chave: "0f".repeat(32) });
  if (g.error) throw g.error;
}, 240_000);

describe("corrigir", () => {
  it("lido errado da imagem: tudo se corrige, inclusive o número; imagem, cliente e site acompanham", async () => {
    await importar("LGT-2025-ERRAD0");
    const up = await admin.cli.storage.from("certificados").upload("LGT-2025-ERRAD0.jpg", jpeg(), { contentType: "image/jpeg" });
    expect(up.error).toBeNull();
    const antes = await ler("LGT-2025-ERRAD0");
    expect(antes.validade).toBeNull();
    expect(antes.dados.validade_impressa).toBe("2025-11-01");
    const { data, error } = await corrigir("LGT-2025-ERRAD0", { id: "lgt-2025-certo1", marca: "Nike", titular: "João Silva", codigo: "ABCD-EFGH-JKLN", emissao: "2025-05-02", materiais: "Couro", pontos: ["costura"] });
    expect(error).toBeNull();
    expect(data).toMatchObject({ id: "LGT-2025-CERTO1", marca: "Nike", titular: "João Silva", emissao: "2025-05-02", arquivo: "LGT-2025-ERRAD0.jpg", cliente_id: antes.cliente_id });
    expect(data.dados).toMatchObject({ id: "LGT-2025-CERTO1", marca: "Nike", materiais: "Couro", pontos: ["costura"], emissao: "2025-05-02" });
    expect(await ler("LGT-2025-ERRAD0")).toBeNull();
    expect((await admin.cli.from("clientes").select("nome").eq("id", antes.cliente_id).single()).data!.nome).toBe("João Silva");
    expect((await aut.cli.storage.from("certificados").download("LGT-2025-ERRAD0.jpg")).error).toBeNull();
    expect((await noSite("LGT-2025-CERTO1", "ABCD-EFGH-JKLN")).resultado).toBe("verdadeiro");
    expect((await noSite("LGT-2025-ERRAD0", "ABCD-EFGH-JKLM")).resultado).toBe("nao_confere");
    const r = await admin.cli.from("registro").select("antes,depois").eq("acao", "certificado.corrigir").eq("alvo", "LGT-2025-CERTO1");
    expect(r.data![0].antes.marca).toBe("Nkie");
    expect(r.data![0].depois.marca).toBe("Nike");
  });

  it("o número antigo pode ser usado por outro, sem misturar as imagens", async () => {
    await importar("LGT-2025-ERRAD0", { titular: "Outra Pessoa" });
    const c = await ler("LGT-2025-ERRAD0");
    expect(c.arquivo).toMatch(/^LGT-2025-ERRAD0-[0-9a-f]{8}\.jpg$/);
    expect((await admin.cli.storage.from("certificados").upload(c.arquivo, jpeg(), { contentType: "image/jpeg" })).error).toBeNull();
  });

  it("nome corrigido para um cliente que já existe junta no cadastro dele", async () => {
    const certo = await ler("LGT-2025-CERTO1");
    await importar("LGT-2025-JOAO02", { titular: "Joao Siva" });
    const velho = (await ler("LGT-2025-JOAO02")).cliente_id;
    expect(velho).not.toBe(certo.cliente_id);
    const { data, error } = await corrigir("LGT-2025-JOAO02", { titular: "João Silva" });
    expect(error).toBeNull();
    expect(data.cliente_id).toBe(certo.cliente_id);
    expect((await admin.cli.from("clientes").select("id").eq("id", velho)).data).toHaveLength(0);
  });

  it("cliente com outros certificados não é renomeado", async () => {
    const a = await emitir({ titular: "Carla Reis" }), b = await emitir({ titular: "Carla Reis" });
    const { data } = await corrigir(b.id, { titular: "Bruno Dias" });
    expect(data.cliente_id).not.toBe(a.cliente_id);
    expect((await admin.cli.from("clientes").select("nome").eq("id", a.cliente_id).single()).data!.nome).toBe("Carla Reis");
  });

  it("emitido no aplicativo: dados mudam; número, código e parecer não", async () => {
    const c = await emitir();
    expect((await corrigir(c.id, { modelo: "Dunk Low" })).data.modelo).toBe("Dunk Low");
    for (const p of [{ id: "LGT-2026-OUTRO1" }, { codigo: "AAAA-BBBB-CCCC" }, { veredito: "inautentico" }]) {
      expect((await corrigir(c.id, p)).error?.message).toMatch(/vêm da assinatura/);
    }
    expect((await ler(c.id)).codigo).toBe(c.codigo);
  });

  it("recusa número repetido, dados vazios e e-mail errado", async () => {
    await importar("LGT-2025-VALID1");
    expect((await corrigir("LGT-2025-VALID1", { id: "LGT-2025-CERTO1" })).error?.message).toMatch(/Já existe um certificado/);
    expect((await corrigir("LGT-2025-VALID1", { id: "a b" })).error?.message).toMatch(/Número inválido/);
    expect((await corrigir("LGT-2025-VALID1", { codigo: "123" })).error?.message).toMatch(/3 grupos/);
    expect((await corrigir("LGT-2025-VALID1", { marca: " " })).error?.message).toMatch(/marca/);
    expect((await corrigir("LGT-2025-VALID1", { emissao: "xx" })).error?.message).toMatch(/emissão/);
    expect((await corrigir("LGT-2025-VALID1", { email_cliente: "xx" })).error?.message).toMatch(/e-mail/);
  });
});

describe("apagar", () => {
  it("some do aplicativo e do site, a imagem sai e o registro guarda os dados", async () => {
    const c = await emitir({ titular: "Rita Melo" });
    await admin.cli.storage.from("certificados").upload(`${c.id}.jpg`, jpeg(), { contentType: "image/jpeg" });
    // enquanto o certificado existe, a imagem não sai
    await admin.cli.storage.from("certificados").remove([`${c.id}.jpg`]);
    expect((await admin.cli.storage.from("certificados").download(`${c.id}.jpg`)).error).toBeNull();
    await noSite(c.id, c.codigo);
    const { data, error } = await admin.cli.rpc("apagar_certificado", { p_id: c.id });
    expect(error).toBeNull();
    expect(data).toBe(`${c.id}.jpg`);
    expect((await admin.cli.storage.from("certificados").remove([data])).data).toHaveLength(1);
    expect(await ler(c.id)).toBeNull();
    expect((await noSite(c.id, c.codigo)).resultado).toBe("nao_confere");
    const r = await admin.cli.from("registro").select("antes").eq("acao", "certificado.apagar").eq("alvo", c.id);
    expect(r.data![0].antes.titular).toBe("Rita Melo");
    // as consultas feitas no site continuam no histórico
    expect((await admin.cli.from("consultas").select("id").eq("numero", c.id)).data!.length).toBeGreaterThanOrEqual(2);
  });

  it("o número corrigido apaga a imagem certa", async () => {
    expect((await admin.cli.rpc("apagar_certificado", { p_id: "LGT-2025-CERTO1" })).data).toBe("LGT-2025-ERRAD0.jpg");
  });

  it("quem não é administrador não corrige nem apaga, e direto na tabela continua travado", async () => {
    const c = await emitir();
    expect((await corrigir(c.id, { marca: "X" }, aut)).error?.message).toMatch(/Só administradores/);
    expect((await aut.cli.rpc("apagar_certificado", { p_id: c.id })).error?.message).toMatch(/Só administradores/);
    expect((await visitante().rpc("apagar_certificado", { p_id: c.id })).error).not.toBeNull();
    expect((await servidor().from("certificados").delete().eq("id", c.id)).error?.message).toMatch(/não pode ser apagado/);
    expect((await ler(c.id)).marca).toBe("Nike");
  });
});
