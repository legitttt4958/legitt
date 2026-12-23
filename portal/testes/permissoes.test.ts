// Permissões do banco, testadas como cada pessoa as usaria — inclusive
// consultando o banco direto, sem passar pelas telas.
import { beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { conta, duasEtapas, servidor, status, visitante, zerarBanco } from "./ambiente";

let admin: { id: string; cli: SupabaseClient };
let autenticador: { id: string; cli: SupabaseClient };
let atendimento: { id: string; cli: SupabaseClient };
let lojaA: { id: string; cli: SupabaseClient };
let lojaB: { id: string; cli: SupabaseClient };
let semFuncao: { id: string; cli: SupabaseClient };
let suez = "", fr = "";

async function equipe(cli: SupabaseClient, corpo: Record<string, unknown>) {
  const { data: s } = await cli.auth.getSession();
  const r = await fetch(`${status().API_URL}/functions/v1/equipe`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${s.session!.access_token}`, apikey: status().ANON_KEY },
    body: JSON.stringify(corpo),
  });
  return { status: r.status, corpo: await r.json() };
}

async function definir(id: string, papel: string | null, loja: string | null = null) {
  const { error } = await servidor().rpc("equipe_alterar", {
    p_quem: admin.id, p_alvo: id, p_nome: "", p_papel: papel, p_loja: loja, p_ativo: papel !== null, p_motivo: "teste",
  });
  if (error) throw error;
}

beforeAll(async () => {
  await zerarBanco();
  admin = await conta("admin@teste.legitt");          // primeira conta: vira administrador
  autenticador = await conta("aut@teste.legitt");
  atendimento = await conta("atend@teste.legitt");
  lojaA = await conta("suez@teste.legitt");
  lojaB = await conta("fr@teste.legitt");
  semFuncao = await conta("ninguem@teste.legitt");
  const { data: lojas } = await servidor().from("clientes").select("id,nome").eq("tipo", "loja");
  suez = lojas!.find((l) => l.nome === "Suez Marine Club")!.id;
  fr = lojas!.find((l) => l.nome === "FR Club")!.id;
  await definir(autenticador.id, "autenticador");
  await definir(atendimento.id, "atendimento");
  await definir(lojaA.id, "loja", suez);
  await definir(lojaB.id, "loja", fr);
  // sessões renovadas para não carregar nada antigo
  for (const p of [autenticador, atendimento, lojaA, lojaB]) await p.cli.auth.refreshSession();
}, 180_000);

describe("primeira conta e verificação em duas etapas", () => {
  it("a primeira conta do portal vira administrador; as outras nascem sem função", async () => {
    const { data } = await servidor().from("perfis").select("email,papel,ativo").order("criado_em");
    expect(data![0]).toMatchObject({ email: "admin@teste.legitt", papel: "admin", ativo: true });
    expect(data!.find((p) => p.email === "ninguem@teste.legitt")).toMatchObject({ papel: null, ativo: false });
  });

  it("administrador sem a segunda etapa só vê o próprio perfil", async () => {
    const { data: perfis } = await admin.cli.from("perfis").select("email");
    expect(perfis!.map((p) => p.email)).toEqual(["admin@teste.legitt"]);
    const { data: clientes } = await admin.cli.from("clientes").select("id");
    expect(clientes).toEqual([]);
    const r = await equipe(admin.cli, { acao: "alterar", id: autenticador.id, papel: "admin", ativo: true });
    expect(r.status).toBe(403);
  });

  it("depois da segunda etapa, o administrador vê tudo", async () => {
    await duasEtapas(admin.cli);
    const { data: perfis } = await admin.cli.from("perfis").select("email");
    expect(perfis!.length).toBe(6);
    const { data: clientes } = await admin.cli.from("clientes").select("nome");
    expect(clientes!.map((c) => c.nome).sort()).toEqual(["FR Club", "Suez Marine Club"]);
  });
});

describe("loja parceira não acessa dados de outra, nem pelo banco", () => {
  it("cada loja só enxerga o próprio cadastro", async () => {
    const a = await lojaA.cli.from("clientes").select("nome");
    expect(a.data!.map((c) => c.nome)).toEqual(["Suez Marine Club"]);
    const b = await lojaB.cli.from("clientes").select("nome");
    expect(b.data!.map((c) => c.nome)).toEqual(["FR Club"]);
  });

  it("cria solicitação só em nome da própria loja", async () => {
    const ok = await lojaA.cli.from("solicitacoes").insert({ loja_id: suez, marca: "Prada", categoria: "Bolsa", criado_por: lojaA.id });
    expect(ok.error).toBeNull();
    const outra = await lojaA.cli.from("solicitacoes").insert({ loja_id: fr, marca: "Gucci", categoria: "Bolsa", criado_por: lojaA.id });
    expect(outra.error).not.toBeNull();
    const pulandoEtapa = await lojaA.cli.from("solicitacoes").insert({ loja_id: suez, marca: "Dior", estado: "emitida", criado_por: lojaA.id });
    expect(pulandoEtapa.error).not.toBeNull();
    const b = await lojaB.cli.from("solicitacoes").insert({ loja_id: fr, marca: "Nike", categoria: "Tênis", criado_por: lojaB.id });
    expect(b.error).toBeNull();
  });

  it("não lê, não altera e não apaga solicitação de outra loja", async () => {
    const lista = await lojaA.cli.from("solicitacoes").select("marca,loja_id");
    expect(lista.data!.map((s) => s.marca)).toEqual(["Prada"]);
    const direto = await lojaA.cli.from("solicitacoes").select("*").eq("loja_id", fr);
    expect(direto.data).toEqual([]);
    const muda = await lojaA.cli.from("solicitacoes").update({ marca: "Trocada" }).eq("loja_id", fr).select();
    expect(muda.data ?? []).toEqual([]);
    const apaga = await lojaA.cli.from("solicitacoes").delete().eq("loja_id", fr).select();
    expect(apaga.data ?? []).toEqual([]);
    const { data: conferir } = await servidor().from("solicitacoes").select("marca").eq("loja_id", fr);
    expect(conferir!.map((s) => s.marca)).toEqual(["Nike"]);
  });

  it("o resumo de contagens da loja só conta as próprias solicitações", async () => {
    const { data } = await lojaA.cli.rpc("resumo_solicitacoes");
    expect(data).toEqual([{ estado: "recebida", quantidade: 1 }]);
  });

  it("loja não vê a equipe nem o registro de ações", async () => {
    const { data: perfis } = await lojaA.cli.from("perfis").select("email");
    expect(perfis!.map((p) => p.email)).toEqual(["suez@teste.legitt"]);
    const { data: reg } = await lojaA.cli.from("registro").select("id");
    expect(reg).toEqual([]);
  });

  it("loja não muda a própria função nem troca de loja", async () => {
    const r = await lojaA.cli.from("perfis").update({ loja_id: fr, papel: "admin" }).eq("id", lojaA.id).select();
    expect(r.error).not.toBeNull();
    const { data } = await servidor().from("perfis").select("papel,loja_id").eq("id", lojaA.id).single();
    expect(data).toEqual({ papel: "loja", loja_id: suez });
  });
});

describe("funções da equipe", () => {
  it("autenticador e atendimento veem todas as solicitações", async () => {
    for (const p of [autenticador, atendimento]) {
      const { data } = await p.cli.from("solicitacoes").select("marca");
      expect(data!.map((s) => s.marca).sort()).toEqual(["Nike", "Prada"]);
    }
  });

  it("atendimento cadastra cliente; autenticador não", async () => {
    const ok = await atendimento.cli.from("clientes").insert({ nome: "Cliente Teste", instagram: "@Cliente.Teste " }).select("instagram_norm").single();
    expect(ok.error).toBeNull();
    expect(ok.data!.instagram_norm).toBe("cliente.teste");
    const nao = await autenticador.cli.from("clientes").insert({ nome: "Outro" });
    expect(nao.error).not.toBeNull();
  });

  it("o mesmo @ do Instagram, escrito de outro jeito, não vira cadastro repetido", async () => {
    const r = await atendimento.cli.from("clientes").insert({ nome: "Repetido", instagram: "CLIENTE.TESTE" });
    expect(r.error).not.toBeNull();
  });

  it("só administrador apaga cliente", async () => {
    const { data: c } = await atendimento.cli.from("clientes").insert({ nome: "Apagar" }).select("id").single();
    const nao = await atendimento.cli.from("clientes").delete().eq("id", c!.id).select();
    expect(nao.data ?? []).toEqual([]);
    const sim = await admin.cli.from("clientes").delete().eq("id", c!.id).select();
    expect(sim.data!.length).toBe(1);
  });

  it("conta sem função não vê nada além do próprio perfil", async () => {
    for (const t of ["clientes", "solicitacoes", "registro", "avisos"]) {
      const { data } = await semFuncao.cli.from(t).select("id");
      expect(data, t).toEqual([]);
    }
  });

  it("visitante sem login não lê nenhuma tabela", async () => {
    for (const t of ["clientes", "perfis", "solicitacoes", "registro", "avisos"]) {
      const { data, error } = await visitante().from(t).select("*");
      expect(error ?? data!.length === 0, t).toBeTruthy();
      expect(data ?? [], t).toEqual([]);
    }
  });

  it("ninguém se dá função de administrador pelo navegador", async () => {
    const r = await autenticador.cli.from("perfis").update({ papel: "admin" }).eq("id", autenticador.id).select();
    expect(r.error).not.toBeNull();
    const f = await equipe(autenticador.cli, { acao: "alterar", id: autenticador.id, papel: "admin", ativo: true });
    expect(f.status).toBe(403);
    const rpc = await autenticador.cli.rpc("equipe_alterar", {
      p_quem: autenticador.id, p_alvo: autenticador.id, p_nome: "", p_papel: "admin", p_loja: null, p_ativo: true, p_motivo: "",
    });
    expect(rpc.error).not.toBeNull();
  });
});

describe("administração da equipe", () => {
  it("convite cria a pessoa com a função escolhida e devolve o link", async () => {
    const r = await equipe(admin.cli, { acao: "convidar", email: "Novo@Teste.Legitt", nome: "Pessoa Nova", papel: "atendimento", voltar: "http://127.0.0.1:5173/legitt/portal/" });
    expect(r.status).toBe(200);
    expect(r.corpo.link).toMatch(/^http.*type=invite/);
    expect(r.corpo.perfil).toMatchObject({ email: "novo@teste.legitt", nome: "Pessoa Nova", papel: "atendimento", ativo: true });
    const de_novo = await equipe(admin.cli, { acao: "convidar", email: "novo@teste.legitt", nome: "X", papel: "atendimento" });
    expect(de_novo.status).toBe(400);
    expect(de_novo.corpo.erro).toMatch(/Já existe/);
  });

  it("convite de loja exige a loja; de e-mail inválido é recusado", async () => {
    expect((await equipe(admin.cli, { acao: "convidar", email: "x@y.z", nome: "X", papel: "loja" })).status).toBe(400);
    expect((await equipe(admin.cli, { acao: "convidar", email: "semarroba", nome: "X", papel: "atendimento" })).status).toBe(400);
  });

  it("desativar corta o acesso na hora, até com a sessão aberta", async () => {
    const antes = await atendimento.cli.from("solicitacoes").select("id");
    expect(antes.data!.length).toBe(2);
    const r = await equipe(admin.cli, { acao: "alterar", id: atendimento.id, papel: "atendimento", ativo: false, motivo: "Saiu da equipe" });
    expect(r.status).toBe(200);
    const depois = await atendimento.cli.from("solicitacoes").select("id");
    expect(depois.data ?? []).toEqual([]);
    await equipe(admin.cli, { acao: "alterar", id: atendimento.id, papel: "atendimento", ativo: true });
  });

  it("o portal nunca fica sem administrador ativo", async () => {
    const r = await equipe(admin.cli, { acao: "alterar", id: admin.id, papel: "autenticador", ativo: true });
    expect(r.status).toBe(400);
    expect(r.corpo.erro).toMatch(/pelo menos um administrador/);
  });

  it("toda mudança de função fica no registro, com quem fez, antes, depois e motivo", async () => {
    const { data } = await admin.cli.from("registro").select("*").eq("acao", "equipe.alteracao").eq("alvo", "atend@teste.legitt").order("id");
    const desativou = data!.find((r) => r.depois.ativo === false)!;
    expect(desativou).toMatchObject({ quem: admin.id, motivo: "Saiu da equipe" });
    expect(desativou.antes).toMatchObject({ papel: "atendimento", ativo: true });
  });

  it("o registro não pode ser alterado nem apagado, nem pelo servidor", async () => {
    const adm = servidor();
    const { data } = await adm.from("registro").select("id").limit(1).single();
    const u = await adm.from("registro").update({ acao: "x" }).eq("id", data!.id);
    expect(u.error).not.toBeNull();
    const d = await adm.from("registro").delete().eq("id", data!.id);
    expect(d.error).not.toBeNull();
  });

  it("link de senha nova e zerar verificação em duas etapas", async () => {
    const l = await equipe(admin.cli, { acao: "link_senha", id: autenticador.id });
    expect(l.corpo.link).toMatch(/type=recovery/);
    await duasEtapas(autenticador.cli);
    const z = await equipe(admin.cli, { acao: "zerar_2fa", id: autenticador.id, motivo: "Trocou de celular" });
    expect(z.corpo).toEqual({ removidos: 1 });
  });
});

describe("avisos", () => {
  it("cada pessoa só vê e só marca como lido os próprios avisos", async () => {
    const adm = servidor();
    await adm.from("avisos").insert([
      { usuario_id: autenticador.id, titulo: "Para o autenticador" },
      { usuario_id: atendimento.id, titulo: "Para o atendimento" },
    ]);
    const { data } = await autenticador.cli.from("avisos").select("titulo");
    expect(data!.map((a) => a.titulo)).toEqual(["Para o autenticador"]);
    const outro = await autenticador.cli.from("avisos").update({ lido_em: new Date().toISOString() }).eq("titulo", "Para o atendimento").select();
    expect(outro.data ?? []).toEqual([]);
    const titulo = await autenticador.cli.from("avisos").update({ titulo: "mudado" }).eq("titulo", "Para o autenticador");
    expect(titulo.error).not.toBeNull();
  });
});
