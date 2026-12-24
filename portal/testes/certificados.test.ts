// Certificados: chave no cofre, emissão no banco, importação sem duplicar e
// imagens no armazenamento — testados como cada pessoa usaria, direto no banco.
import { beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { conta, servidor, visitante, zerarBanco } from "./ambiente";

type Pessoa = { id: string; cli: SupabaseClient };
let admin: Pessoa, aut: Pessoa, aut2: Pessoa, atend: Pessoa, lojaA: Pessoa, lojaB: Pessoa;
let suez = "";

const CHAVE = "0f".repeat(32);
const B32 = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const hx = (h: string) => new Uint8Array(h.match(/../g)!.map((x) => parseInt(x, 16)));

/** A conta do aplicativo atual, feita em JavaScript, para comparar com o banco. */
async function doApp(chave: string, id: string) {
  const k = await crypto.subtle.importKey("raw", hx(chave), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(`LEGITT-COD|${id}`)));
  const cifra = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(`LEGITT-CIFRA|${id}`)));
  let s = "";
  for (let i = 0; i < 12; i++) s += B32[sig[i] % 32];
  const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return { sig: hex(sig), cifra: hex(cifra), codigo: `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}` };
}

async function definir(id: string, papel: string, loja: string | null = null) {
  const { error } = await servidor().rpc("equipe_alterar", {
    p_quem: admin.id, p_alvo: id, p_nome: "", p_papel: papel, p_loja: loja, p_ativo: true, p_motivo: "teste",
  });
  if (error) throw error;
}

const pedido = (extra: Record<string, unknown> = {}) => ({
  marca: "Osklen", modelo: "Clássico", categoria: "Camiseta", titular: "Cliente Fictício",
  autenticador: "Davi Lacerda", veredito: "autentico", metodo: "Análise digital por fotografias",
  pontos: ["costura", "etiqueta interna"], emissao: "2026-12-24", validade: "2027-06-24", ...extra,
});

const jpeg = () => new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 0xff, 0xd9])], { type: "image/jpeg" });

beforeAll(async () => {
  await zerarBanco();
  admin = await conta("admin@teste.legitt");
  aut = await conta("aut@teste.legitt");
  aut2 = await conta("aut2@teste.legitt");
  atend = await conta("atend@teste.legitt");
  lojaA = await conta("suez@teste.legitt");
  lojaB = await conta("fr@teste.legitt");
  const { data: lojas } = await servidor().from("clientes").select("id,nome").eq("tipo", "loja");
  suez = lojas!.find((l) => l.nome === "Suez Marine Club")!.id;
  const fr = lojas!.find((l) => l.nome === "FR Club")!.id;
  await definir(aut.id, "autenticador");
  await definir(aut2.id, "autenticador");
  await definir(atend.id, "atendimento");
  await definir(lojaA.id, "loja", suez);
  await definir(lojaB.id, "loja", fr);
  for (const p of [aut, aut2, atend, lojaA, lojaB]) await p.cli.auth.refreshSession();
}, 240_000);

describe("chave de assinatura", () => {
  it("sem chave guardada, ninguém emite", async () => {
    const { error } = await aut.cli.rpc("emitir_certificado", { p: pedido() });
    expect(error?.message).toMatch(/chave de assinatura ainda não foi guardada/);
  });

  it("só administrador guarda a chave", async () => {
    const { error } = await aut.cli.rpc("guardar_chave", { p_chave: CHAVE });
    expect(error?.message).toMatch(/Só administradores/);
  });

  it("chave com prova errada é recusada; com a prova certa, guardada", async () => {
    const certo = await doApp(CHAVE, "LGT-2026-PROVA1");
    const errado = await admin.cli.rpc("guardar_chave", { p_chave: CHAVE, p_numero: "LGT-2026-PROVA1", p_codigo: "AAAA-BBBB-CCCC" });
    expect(errado.error?.message).toMatch(/não gera o código/);
    const ok = await admin.cli.rpc("guardar_chave", { p_chave: CHAVE.toUpperCase(), p_numero: "LGT-2026-PROVA1", p_codigo: certo.codigo.toLowerCase() });
    expect(ok.error).toBeNull();
    const { data } = await admin.cli.rpc("chave_guardada");
    expect(data).toBe(true);
  });

  it("trocar a chave guardada exige a prova", async () => {
    const { error } = await admin.cli.rpc("guardar_chave", { p_chave: "1a".repeat(32) });
    expect(error?.message).toMatch(/Para trocar a chave/);
  });

  it("ninguém lê a chave pelo navegador, nem administrador", async () => {
    for (const p of [admin, aut]) {
      const { data, error } = await p.cli.rpc("segredo_ler", { p_nome: "legitt_chave_assinatura" });
      expect(data).toBeNull();
      expect(error).not.toBeNull();
    }
    const v = await visitante().rpc("chave_guardada");
    expect(v.data).not.toBe(true);
  });
});

let emitido = "";
describe("emitir", () => {
  it("autenticador emite: número, código e Cifra idênticos ao aplicativo atual", async () => {
    const { data, error } = await aut.cli.rpc("emitir_certificado", { p: pedido({ loja_id: suez }) });
    expect(error).toBeNull();
    expect(data.id).toMatch(/^LGT-\d{4}-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/);
    const app = await doApp(CHAVE, data.id);
    expect(data.sig).toBe(app.sig);
    expect(data.cifra).toBe(app.cifra);
    expect(data.codigo).toBe(app.codigo);
    expect(data.emitido_por).toBe(aut.id);
    expect(data.dados).toMatchObject({ marca: "Osklen", veredito: "autentico", pontos: ["costura", "etiqueta interna"], versao: 2 });
    emitido = data.id;
  });

  it("não autêntico não leva código de validação, mas leva a Cifra", async () => {
    const { data, error } = await aut.cli.rpc("emitir_certificado", { p: pedido({ veredito: "inautentico", pontos: ["costura irregular"] }) });
    expect(error).toBeNull();
    expect(data.codigo).toBeNull();
    expect(data.cifra).toBe((await doApp(CHAVE, data.id)).cifra);
  });

  it("atendimento, loja e visitante não emitem", async () => {
    for (const p of [atend.cli, lojaA.cli, visitante()]) {
      const { error } = await p.rpc("emitir_certificado", { p: pedido() });
      expect(error).not.toBeNull();
    }
  });

  it("pedido incompleto é recusado com mensagem clara", async () => {
    expect((await aut.cli.rpc("emitir_certificado", { p: pedido({ marca: " " }) })).error?.message).toMatch(/Informe a marca/);
    expect((await aut.cli.rpc("emitir_certificado", { p: pedido({ veredito: "talvez" }) })).error?.message).toMatch(/parecer/);
    expect((await aut.cli.rpc("emitir_certificado", { p: pedido({ email_cliente: "sem-arroba" }) })).error?.message).toMatch(/e-mail/);
  });

  it("ninguém grava, muda ou apaga certificado direto, nem o servidor", async () => {
    const ins = await aut.cli.from("certificados").insert({ id: "LGT-2026-FALSO1", veredito: "autentico", emissao: "2026-12-24" });
    expect(ins.error).not.toBeNull();
    const upd = await servidor().from("certificados").update({ marca: "Outra" }).eq("id", emitido);
    expect(upd.error?.message).toMatch(/não pode ser alterado/);
    const del = await servidor().from("certificados").delete().eq("id", emitido);
    expect(del.error?.message).toMatch(/não pode ser apagado/);
  });

  it("emitir fica no registro de ações", async () => {
    const { data } = await admin.cli.from("registro").select("acao,alvo").eq("acao", "certificado.emitir").eq("alvo", emitido);
    expect(data!.length).toBe(1);
  });
});

describe("quem vê o quê", () => {
  it("equipe vê todos; loja vê só os da própria loja; visitante, nenhum", async () => {
    expect((await atend.cli.from("certificados").select("id")).data!.length).toBe(2);
    expect((await lojaA.cli.from("certificados").select("id")).data!.map((c) => c.id)).toEqual([emitido]);
    expect((await lojaB.cli.from("certificados").select("id")).data).toEqual([]);
    expect((await visitante().from("certificados").select("id")).error).not.toBeNull();
  });
});

describe("imagem do certificado", () => {
  it("quem emitiu envia a imagem uma vez; ninguém troca", async () => {
    const outro = await aut2.cli.storage.from("certificados").upload(`${emitido}.jpg`, jpeg(), { contentType: "image/jpeg" });
    expect(outro.error).not.toBeNull();
    const ok = await aut.cli.storage.from("certificados").upload(`${emitido}.jpg`, jpeg(), { contentType: "image/jpeg" });
    expect(ok.error).toBeNull();
    const de_novo = await aut.cli.storage.from("certificados").upload(`${emitido}.jpg`, jpeg(), { contentType: "image/jpeg", upsert: true });
    expect(de_novo.error).not.toBeNull();
    const solta = await aut.cli.storage.from("certificados").upload("qualquer.jpg", jpeg(), { contentType: "image/jpeg" });
    expect(solta.error).not.toBeNull();
  });

  it("a loja do certificado e a equipe abrem a imagem; outra loja não", async () => {
    expect((await lojaA.cli.storage.from("certificados").download(`${emitido}.jpg`)).error).toBeNull();
    expect((await atend.cli.storage.from("certificados").download(`${emitido}.jpg`)).error).toBeNull();
    expect((await lojaB.cli.storage.from("certificados").download(`${emitido}.jpg`)).error).not.toBeNull();
  });
});

describe("importar do aplicativo atual", () => {
  const lista = async () => {
    const a = await doApp(CHAVE, "LGT-2025-ANTIG1");
    return [
      { id: "LGT-2025-ANTIG1", versao: 2, veredito: "autentico", marca: "Nike", titular: "Fulano", autenticador: "João Vitor Morais",
        emissao: "2025-11-02", validade: "", sig: a.sig, cifra: a.cifra, sigOrigem: "LGT-2025-ANTIG1", fotos: [{ src: "data:image/jpeg;base64,AAAA", legenda: "" }] },
      { id: "GTKPVU", versao: 1, veredito: "autentico", marca: "Osklen", origem: "importado", codigo: "EC3S-6296-8QJB",
        emissao: "2024-05-10", imagemOriginal: "data:image/jpeg;base64,BBBB" },
      { id: "!!", veredito: "autentico" },
    ];
  };

  it("só administrador importa", async () => {
    expect((await aut.cli.rpc("importar_certificados", { p_lista: await lista(), p_simular: true })).error?.message).toMatch(/Só administradores/);
  });

  it("a simulação conta e não grava nada", async () => {
    const { data, error } = await admin.cli.rpc("importar_certificados", { p_lista: await lista(), p_simular: true });
    expect(error).toBeNull();
    expect(data.novos).toEqual(["LGT-2025-ANTIG1", "GTKPVU"]);
    expect(data.invalidos.length).toBe(1);
    expect((await admin.cli.from("certificados").select("id").in("id", ["LGT-2025-ANTIG1", "GTKPVU"])).data).toEqual([]);
  });

  it("importa mantendo os códigos impressos; rodar de novo não duplica", async () => {
    const r1 = await admin.cli.rpc("importar_certificados", { p_lista: await lista(), p_simular: false });
    expect(r1.data.novos).toEqual(["LGT-2025-ANTIG1", "GTKPVU"]);
    const r2 = await admin.cli.rpc("importar_certificados", { p_lista: await lista(), p_simular: false });
    expect(r2.data.novos).toEqual([]);
    expect(r2.data.existentes).toEqual(["LGT-2025-ANTIG1", "GTKPVU"]);
    const { data } = await admin.cli.from("certificados").select("id,codigo,origem,dados").in("id", ["LGT-2025-ANTIG1", "GTKPVU"]).order("id");
    expect(data!.find((c) => c.id === "GTKPVU")!.codigo).toBe("EC3S-6296-8QJB");
    expect(data!.find((c) => c.id === "LGT-2025-ANTIG1")!.codigo).toBe((await doApp(CHAVE, "LGT-2025-ANTIG1")).codigo);
    expect(data!.every((c) => c.origem === "importado" && !("fotos" in c.dados) && !("imagemOriginal" in c.dados))).toBe(true);
  });

  it("administrador envia a imagem de um certificado importado", async () => {
    const r = await admin.cli.storage.from("certificados").upload("GTKPVU.jpg", jpeg(), { contentType: "image/jpeg" });
    expect(r.error).toBeNull();
  });
});

describe("envio por e-mail", () => {
  it("só administrador configura o Gmail; endereço precisa ser do Apps Script", async () => {
    const url = "https://script.google.com/macros/s/AKfyc_teste-123/exec";
    expect((await aut.cli.rpc("configurar_gmail", { p_url: url, p_segredo: "x".repeat(32) })).error).not.toBeNull();
    expect((await admin.cli.rpc("configurar_gmail", { p_url: "https://exemplo.com/exec", p_segredo: "x".repeat(32) })).error?.message).toMatch(/script\.google\.com/);
    expect((await admin.cli.rpc("configurar_gmail", { p_url: url, p_segredo: "x".repeat(32) })).error).toBeNull();
    expect((await atend.cli.rpc("gmail_configurado")).data).toBe(true);
    expect((await lojaA.cli.rpc("gmail_configurado")).data).toBe(false);
    expect((await admin.cli.rpc("segredo_ler", { p_nome: "legitt_gmail_segredo" })).error).not.toBeNull();
  });
});
