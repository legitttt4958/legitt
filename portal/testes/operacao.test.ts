// Operação (fase 3): solicitações, fotos, prazo de 30 minutos, assumir sem
// disputa, pausa, emissão ligada à solicitação, avisos e lojas isoladas.
import { beforeAll, describe, expect, it } from "vitest";
import { execSync } from "node:child_process";
import type { SupabaseClient } from "@supabase/supabase-js";
import { conta, servidor, zerarBanco } from "./ambiente";

type Pessoa = { id: string; cli: SupabaseClient };
let admin: Pessoa, aut: Pessoa, aut2: Pessoa, atend: Pessoa, lojaA: Pessoa, lojaB: Pessoa;
let suez = "", fr = "";

const sql = (q: string) => execSync("docker exec -i supabase_db_portal-legitt psql -U postgres -d postgres -tA", { input: q }).toString().trim();
const jpeg = () => new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 0xff, 0xd9])], { type: "image/jpeg" });
const TENIS = ["Lateral de fora", "Lateral de dentro", "Solado", "Etiqueta interna", "Palmilha"];

async function definir(id: string, papel: string, loja: string | null = null) {
  const { error } = await servidor().rpc("equipe_alterar", { p_quem: admin.id, p_alvo: id, p_nome: "", p_papel: papel, p_loja: loja, p_ativo: true, p_motivo: "teste" });
  if (error) throw error;
}

async function nova(p: Pessoa, extra: Record<string, unknown> = {}) {
  const { data, error } = await p.cli.rpc("criar_solicitacao", { p: {
    cliente_nome: "Cliente Fictício", instagram: "cliente.ficticio", email: "cliente@exemplo.com",
    marca: "Nike", modelo: "Dunk Low", categoria: "Tênis", pagamento: "pix", ...extra,
  } });
  if (error) throw error;
  return data as { id: string; numero: number; estado: string; loja_id: string | null; cliente_id: string | null; valor: number };
}

async function foto(p: Pessoa, sol: string, rotulo: string, ok = true) {
  const caminho = `${sol}/${crypto.randomUUID()}.jpg`;
  const up = await p.cli.storage.from("fotos").upload(caminho, jpeg(), { contentType: "image/jpeg" });
  if (up.error) return { error: up.error };
  return p.cli.rpc("adicionar_foto", { p_sol: sol, p_caminho: caminho, p_rotulo: rotulo, p_largura: 1200, p_altura: 1600, p_nitidez: 40, p_ok: ok });
}

async function prontaNaFila() {
  const s = await nova(atend);
  for (const r of TENIS) { const x = await foto(atend, s.id, r); if (x.error) throw x.error; }
  const { error } = await atend.cli.rpc("confirmar_pagamento", { p_sol: s.id });
  if (error) throw error;
  return s;
}
const ler = async (id: string) => (await servidor().from("solicitacoes").select("*").eq("id", id).single()).data!;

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
  fr = lojas!.find((l) => l.nome === "FR Club")!.id;
  await definir(aut.id, "autenticador");
  await definir(aut2.id, "autenticador");
  await definir(atend.id, "atendimento");
  await definir(lojaA.id, "loja", suez);
  await definir(lojaB.id, "loja", fr);
  for (const p of [aut, aut2, atend, lojaA, lojaB]) await p.cli.auth.refreshSession();
  const g = await admin.cli.rpc("guardar_chave", { p_chave: "0f".repeat(32) });
  if (g.error) throw g.error;
}, 240_000);

describe("entrada", () => {
  it("equipe precisa de nome e e-mail válido, sem @; o preço vem da tabela", async () => {
    const semArroba = await atend.cli.rpc("criar_solicitacao", { p: { cliente_nome: "X", email: "x@y.com", marca: "Nike" } });
    expect(semArroba.error).toBeNull();
    const repetido = await atend.cli.rpc("criar_solicitacao", { p: { cliente_nome: "X", email: "X@y.com", marca: "Dior" } });
    expect(repetido.data.cliente_id).toBe(semArroba.data.cliente_id);
    const emailRuim = await atend.cli.rpc("criar_solicitacao", { p: { cliente_nome: "X", instagram: "x", email: "x@y", marca: "Nike" } });
    expect(emailRuim.error?.message).toMatch(/e-mail válido/);
    const s = await nova(atend);
    expect(s.estado).toBe("recebida");
    expect(Number(s.valor)).toBe(16);
    const p = await nova(atend, { servico: "perfume", categoria: "Perfume", marca: "Dior" });
    expect(Number(p.valor)).toBe(20);
  });

  it("junta o mesmo cliente pelo @, ignorando maiúsculas e o @", async () => {
    const a = await nova(atend, { instagram: "@Mesmo.Cliente" });
    const b = await nova(aut, { instagram: "mesmo.cliente" });
    expect(a.cliente_id).toBe(b.cliente_id);
  });

  it("ninguém grava direto na tabela", async () => {
    const r = await admin.cli.from("solicitacoes").insert({ marca: "Direto", criado_por: admin.id });
    expect(r.error).not.toBeNull();
    const u = await admin.cli.from("solicitacoes").update({ estado: "emitida" }).neq("estado", "x").select();
    expect(u.error).not.toBeNull();
  });
});

describe("conferência das fotos e liberação", () => {
  it("lista as fotos obrigatórias da categoria que ainda faltam", async () => {
    const s = await nova(atend);
    expect((await atend.cli.rpc("fotos_faltando", { p_sol: s.id })).data).toEqual(TENIS);
    await foto(atend, s.id, "Solado");
    await foto(atend, s.id, "Palmilha", false); // não passou na conferência: continua faltando
    expect((await atend.cli.rpc("fotos_faltando", { p_sol: s.id })).data).toEqual(["Lateral de fora", "Lateral de dentro", "Etiqueta interna", "Palmilha"]);
  });

  it("foto que não subiu, ou de outra solicitação, é recusada", async () => {
    const s = await nova(atend);
    const t = await nova(atend);
    const fantasma = await atend.cli.rpc("adicionar_foto", { p_sol: s.id, p_caminho: `${s.id}/${crypto.randomUUID()}.jpg`, p_rotulo: "Solado", p_largura: 1, p_altura: 1, p_nitidez: 1, p_ok: true });
    expect(fantasma.error?.message).toMatch(/não chegou/);
    const caminho = `${t.id}/${crypto.randomUUID()}.jpg`;
    await atend.cli.storage.from("fotos").upload(caminho, jpeg(), { contentType: "image/jpeg" });
    const trocada = await atend.cli.rpc("adicionar_foto", { p_sol: s.id, p_caminho: caminho, p_rotulo: "Solado", p_largura: 1, p_altura: 1, p_nitidez: 1, p_ok: true });
    expect(trocada.error?.message).toMatch(/não chegou/);
  });

  it("com fotos completas e pagamento confirmado, entra na fila com prazo de 30 minutos do servidor", async () => {
    const s = await nova(atend);
    for (const r of TENIS) await foto(atend, s.id, r);
    expect((await ler(s.id)).estado).toBe("recebida"); // falta o pagamento
    const { data } = await atend.cli.rpc("confirmar_pagamento", { p_sol: s.id });
    expect(data.estado).toBe("na_fila");
    const minutos = (new Date(data.vence_em).getTime() - new Date(data.liberada_em).getTime()) / 60000;
    expect(minutos).toBe(30);
    const avisos = sql(`select count(*) from avisos a join perfis p on p.id = a.usuario_id where a.titulo = 'Novo item na fila' and a.link like '%${s.id}' and p.papel in ('admin','autenticador')`);
    expect(Number(avisos)).toBe(3); // admin + 2 autenticadores
  });

  it("autenticador não confirma pagamento", async () => {
    const s = await nova(atend);
    expect((await aut.cli.rpc("confirmar_pagamento", { p_sol: s.id })).error?.message).toMatch(/Só administrador e atendimento/);
  });
});

describe("assumir", () => {
  it("dois autenticadores ao mesmo tempo: só um consegue", async () => {
    for (let i = 0; i < 5; i++) {
      const s = await prontaNaFila();
      const [a, b] = await Promise.all([aut.cli.rpc("assumir", { p_sol: s.id }), aut2.cli.rpc("assumir", { p_sol: s.id })]);
      const ganharam = [a, b].filter((r) => !r.error);
      expect(ganharam.length).toBe(1);
      const perdeu = [a, b].find((r) => r.error)!;
      expect(perdeu.error!.message).toMatch(/já assumiu este item/);
      const dono = (await ler(s.id)).autenticador_id;
      expect([aut.id, aut2.id]).toContain(dono);
    }
  });

  it("atendimento e loja não assumem; devolver só quem assumiu ou administrador", async () => {
    const s = await prontaNaFila();
    expect((await atend.cli.rpc("assumir", { p_sol: s.id })).error).not.toBeNull();
    expect((await aut.cli.rpc("assumir", { p_sol: s.id })).error).toBeNull();
    expect((await aut2.cli.rpc("devolver", { p_sol: s.id })).error?.message).toMatch(/Só quem assumiu/);
    const d = await admin.cli.rpc("devolver", { p_sol: s.id, p_motivo: "redistribuir" });
    expect(d.error).toBeNull();
    expect(d.data.estado).toBe("na_fila");
    expect(d.data.autenticador_id).toBeNull();
  });
});

describe("pausa por pedido de foto", () => {
  it("o prazo para e volta de onde parou", async () => {
    const s = await prontaNaFila();
    await aut.cli.rpc("assumir", { p_sol: s.id });
    const antes = await ler(s.id);
    const p = await aut.cli.rpc("pedir_fotos", { p_sol: s.id, p_texto: "Foto mais nítida da etiqueta interna" });
    expect(p.error).toBeNull();
    expect(p.data.estado).toBe("aguardando_cliente");
    // finge que a pausa durou 12 minutos
    sql(`update solicitacoes set pausada_em = now() - interval '12 minutes' where id = '${s.id}'`);
    const r = await atend.cli.rpc("retomar", { p_sol: s.id });
    expect(r.error).toBeNull();
    expect(r.data.estado).toBe("em_analise");
    expect(r.data.autenticador_id).toBe(aut.id);
    const ganho = (new Date(r.data.vence_em).getTime() - new Date(antes.vence_em).getTime()) / 60000;
    expect(ganho).toBeGreaterThan(11.9);
    expect(ganho).toBeLessThan(12.1);
    expect(Number(sql(`select count(*) from avisos where usuario_id = '${aut.id}' and titulo = 'Fotos recebidas'`))).toBe(1);
  });

  it("pedido antes de começar o prazo não mexe no prazo", async () => {
    const s = await nova(atend);
    const p = await atend.cli.rpc("pedir_fotos", { p_sol: s.id, p_texto: "Foto do solado" });
    expect(p.data.pausada_em).toBeNull();
    const r = await atend.cli.rpc("retomar", { p_sol: s.id });
    expect(r.data.estado).toBe("recebida");
    expect(r.data.vence_em).toBeNull();
  });
});

describe("loja parceira", () => {
  it("só vê e só manda fotos para as próprias solicitações, e só quando a Legitt pedir", async () => {
    const a = await nova(lojaA, { instagram: "" });
    const b = await nova(lojaB, { instagram: "" });
    expect(a.loja_id).toBe(suez);
    expect((await foto(lojaA, a.id, "Solado")).error).toBeFalsy();
    const naOutra = await foto(lojaA, b.id, "Solado");
    expect(naOutra.error).toBeTruthy();
    const vistas = await lojaA.cli.from("solicitacoes").select("id");
    expect(vistas.data!.map((x) => x.id)).toEqual([a.id]);
    const fotosB = await lojaA.cli.from("solicitacao_fotos").select("id").eq("solicitacao_id", b.id);
    expect(fotosB.data).toEqual([]);
    const lista = await lojaA.cli.storage.from("fotos").list(b.id);
    expect(lista.data ?? []).toEqual([]);
    // na fila, a loja não manda mais fotos
    for (const r of TENIS) await foto(atend, a.id, r);
    await atend.cli.rpc("confirmar_pagamento", { p_sol: a.id });
    expect((await ler(a.id)).estado).toBe("na_fila");
    expect((await foto(lojaA, a.id, "Extra")).error).toBeTruthy();
  });

  it("não vê as observações internas da equipe", async () => {
    const a = await nova(lojaA, { instagram: "" });
    await atend.cli.rpc("anotar", { p_sol: a.id, p_texto: "Cliente pediu urgência" });
    const daLoja = await lojaA.cli.from("solicitacao_eventos").select("tipo").eq("solicitacao_id", a.id);
    expect(daLoja.data!.map((e) => e.tipo)).not.toContain("nota");
    const daEquipe = await aut.cli.from("solicitacao_eventos").select("tipo").eq("solicitacao_id", a.id);
    expect(daEquipe.data!.map((e) => e.tipo)).toContain("nota");
  });
});

describe("emissão a partir da solicitação", () => {
  const pedido = (sol: string) => ({ solicitacao_id: sol, marca: "Nike", modelo: "Dunk Low", categoria: "Tênis", titular: "Cliente Fictício",
    autenticador: "Davi Lacerda", veredito: "autentico", pontos: ["costura"], emissao: "2026-12-25", validade: "2027-06-25" });

  it("só quem assumiu emite; certificado e solicitação mudam juntos; não emite duas vezes", async () => {
    const s = await prontaNaFila();
    expect((await aut.cli.rpc("emitir_certificado", { p: pedido(s.id) })).error?.message).toMatch(/não está em análise/);
    await aut.cli.rpc("assumir", { p_sol: s.id });
    expect((await aut2.cli.rpc("emitir_certificado", { p: pedido(s.id) })).error?.message).toMatch(/outra pessoa/);
    const ok = await aut.cli.rpc("emitir_certificado", { p: pedido(s.id) });
    expect(ok.error).toBeNull();
    expect(ok.data.email_cliente).toBe("cliente@exemplo.com"); // vem da solicitação
    const depois = await ler(s.id);
    expect(depois.estado).toBe("emitida");
    expect(depois.certificado_id).toBe(ok.data.id);
    const de_novo = await aut.cli.rpc("emitir_certificado", { p: pedido(s.id) });
    expect(de_novo.error).not.toBeNull();
    expect(Number(sql("select count(*) from certificados"))).toBe(1);
  });

  it("só a equipe marca o envio à mão, com e-mail válido", async () => {
    const c = sql("select id from certificados limit 1");
    expect((await lojaA.cli.rpc("marcar_enviado", { p_cert: c, p_para: "x@y.com" })).error?.message).toMatch(/Só a equipe/);
    expect((await atend.cli.rpc("marcar_enviado", { p_cert: c, p_para: "errado" })).error).not.toBeNull();
    expect((await atend.cli.rpc("marcar_enviado", { p_cert: "NAO-EXISTE", p_para: "x@y.com" })).error?.message).toMatch(/não encontrado/);
  });

  it("vira entregue só quando o servidor confirma o envio do Gmail", async () => {
    const c = sql("select certificado_id from solicitacoes where estado = 'emitida' limit 1");
    expect((await aut.cli.rpc("marcar_entregue", { p_cert: c, p_para: "x@y.com" })).error).not.toBeNull();
    const r = await servidor().rpc("marcar_entregue", { p_cert: c, p_para: "cliente@exemplo.com" });
    expect(r.error).toBeNull();
    expect(sql(`select estado from solicitacoes where certificado_id = '${c}'`)).toBe("entregue");
  });

  it("emissão sem solicitação continua funcionando", async () => {
    const { solicitacao_id: _s, ...semSol } = pedido("");
    const r = await aut.cli.rpc("emitir_certificado", { p: semSol });
    expect(r.error).toBeNull();
  });
});

describe("entrega por e-mail sem repetir", () => {
  it("duas tentativas ao mesmo tempo: só uma reserva o envio; já enviado não manda de novo sem pedir", async () => {
    const s = await prontaNaFila();
    await aut.cli.rpc("assumir", { p_sol: s.id });
    const cert = (await aut.cli.rpc("emitir_certificado", { p: {
      solicitacao_id: s.id, marca: "Nike", titular: "Cliente Fictício", autenticador: "Davi Lacerda", veredito: "autentico", emissao: "2026-12-25", validade: "2027-06-25",
    } })).data.id as string;
    // ninguém de fora reserva
    expect((await aut.cli.rpc("reservar_envio", { p_cert: cert, p_reenviar: false })).error).not.toBeNull();
    const juntas = await Promise.all(Array.from({ length: 4 }, () => servidor().rpc("reservar_envio", { p_cert: cert, p_reenviar: false })));
    expect(juntas.map((r) => r.data).sort()).toEqual(["em_andamento", "em_andamento", "em_andamento", "ok"]);
    // falhou: fica em "precisa de você", com aviso, e libera para tentar de novo
    await servidor().rpc("concluir_envio", { p_cert: cert, p_ok: false, p_erro: "O Google não respondeu." });
    expect((await ler(s.id)).envio_erro).toMatch(/Google/);
    expect(Number(sql(`select count(*) from avisos where titulo = 'E-mail não enviado'`))).toBeGreaterThan(0);
    expect((await servidor().rpc("reservar_envio", { p_cert: cert, p_reenviar: false })).data).toBe("ok");
    // o Gmail aceitou
    sql(`update certificados set enviado_em = now(), enviado_para = 'cliente@exemplo.com' where id = '${cert}'`);
    await servidor().rpc("concluir_envio", { p_cert: cert, p_ok: true, p_erro: null });
    expect((await ler(s.id)).envio_erro).toBeNull();
    expect((await servidor().rpc("reservar_envio", { p_cert: cert, p_reenviar: false })).data).toBe("ja_enviado");
    expect((await servidor().rpc("reservar_envio", { p_cert: cert, p_reenviar: true })).data).toBe("ok");
  });

  it("apagar o certificado de um pedido já entregue: o pedido volta para a fila e pode sair outro", async () => {
    const s = await prontaNaFila();
    await aut.cli.rpc("assumir", { p_sol: s.id });
    const p = { solicitacao_id: s.id, marca: "Nike", titular: "Cliente Fictício", autenticador: "Davi Lacerda", veredito: "autentico", emissao: "2026-12-25" };
    const cert = (await aut.cli.rpc("emitir_certificado", { p: { ...p, pedido_id: crypto.randomUUID() } })).data.id as string;
    await servidor().rpc("reservar_envio", { p_cert: cert, p_reenviar: false });
    await aut.cli.rpc("marcar_enviado", { p_cert: cert, p_para: "x@y.com" });
    expect((await ler(s.id)).estado).toBe("entregue");
    expect((await admin.cli.rpc("apagar_certificado", { p_id: cert })).error).toBeNull();
    const d = await ler(s.id);
    expect(d).toMatchObject({ estado: "na_fila", certificado_id: null, entregue_em: null, autenticador_id: null });
    expect(new Date(d.vence_em).getTime()).toBeGreaterThan(Date.now());
    expect(sql(`select count(*) from envios where certificado_id = '${cert}'`)).toBe("0");
    expect((await aut.cli.rpc("assumir", { p_sol: s.id })).error).toBeNull();
    expect((await aut.cli.rpc("emitir_certificado", { p })).error).toBeNull();
  });

  it("mensagem padrão, editável só pelo administrador, com o nome do cliente", async () => {
    const c = sql("select certificado_id from solicitacoes where certificado_id is not null order by emitida_em desc limit 1");
    const d = (await servidor().rpc("dados_entrega", { p_cert: c })).data;
    expect(d.assunto).toBe("Seu certificado Legitt está pronto · {número}");
    expect(d.mensagem).toBe("Olá, {nome do cliente}, seu certificado/LC está pronto!");
    expect(d.cliente).toBe("Cliente Fictício");
    expect((await atend.cli.rpc("mudar_mensagem_entrega", { p_assunto: "Oi", p_mensagem: "Oi oi" })).error?.message).toMatch(/administradores/);
    expect((await admin.cli.rpc("mudar_mensagem_entrega", { p_assunto: "Pronto · {número}", p_mensagem: "Oi, {nome do cliente}!" })).error).toBeNull();
    expect((await servidor().rpc("dados_entrega", { p_cert: c })).data.mensagem).toBe("Oi, {nome do cliente}!");
    expect(sql("select count(*) from registro where acao = 'regras.mensagem_entrega'")).toBe("1");
    expect((await aut.cli.from("envios").select("*")).data ?? []).toEqual([]);
  });
});

describe("avisos de prazo", () => {
  it("avisa uma vez quando faltam 10 minutos e uma vez quando atrasa", async () => {
    const s = await prontaNaFila();
    await aut.cli.rpc("assumir", { p_sol: s.id });
    const contar = (titulo: string) => Number(sql(`select count(*) from avisos where link like '%${s.id}' and titulo like '${titulo}%'`));
    sql(`update solicitacoes set vence_em = now() + interval '8 minutes' where id = '${s.id}'`);
    sql("select verificar_prazos()");
    sql("select verificar_prazos()");
    expect(contar("Faltam 10")).toBe(1);
    sql(`update solicitacoes set vence_em = now() - interval '1 minute' where id = '${s.id}'`);
    sql("select verificar_prazos()");
    sql("select verificar_prazos()");
    expect(contar("Prazo vencido")).toBe(2); // quem está com o item + o administrador
  });

  it("o servidor confere os prazos sozinho, a cada minuto", () => {
    expect(sql("select schedule from cron.job where jobname = 'legitt-prazos'")).toBe("* * * * *");
  });
});

describe("prioridade e cancelamento", () => {
  it("só administrador muda a prioridade, com motivo registrado", async () => {
    const s = await prontaNaFila();
    expect((await aut.cli.rpc("priorizar", { p_sol: s.id, p_prioridade: 5, p_motivo: "urgente" })).error).not.toBeNull();
    expect((await admin.cli.rpc("priorizar", { p_sol: s.id, p_prioridade: 5, p_motivo: "" })).error?.message).toMatch(/motivo/);
    expect((await admin.cli.rpc("priorizar", { p_sol: s.id, p_prioridade: 5, p_motivo: "Cliente aguardando na loja" })).error).toBeNull();
    expect(sql(`select motivo from registro where acao = 'solicitacao.prioridade' order by id desc limit 1`)).toBe("Cliente aguardando na loja");
  });

  it("cancelar pede motivo e não vale depois de emitida", async () => {
    const s = await nova(atend);
    expect((await atend.cli.rpc("cancelar_solicitacao", { p_sol: s.id, p_motivo: "" })).error).not.toBeNull();
    expect((await atend.cli.rpc("cancelar_solicitacao", { p_sol: s.id, p_motivo: "Cliente desistiu" })).data.estado).toBe("cancelada");
    const emitida = sql("select id from solicitacoes where estado in ('emitida','entregue') limit 1");
    expect((await admin.cli.rpc("cancelar_solicitacao", { p_sol: emitida, p_motivo: "teste" })).error).not.toBeNull();
  });
});
