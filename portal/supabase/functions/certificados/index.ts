// ============================================================================
// Função de servidor "certificados"
// Envia o certificado pelo Gmail da Legitt e guarda o PDF e as fotos no Google
// Drive, por um Google Apps Script (gratuito e oficial). O endereço do script e
// o segredo combinado com ele ficam no cofre do Supabase; nunca no navegador,
// nunca no repositório. Nenhuma senha do Gmail é usada.
//
// Ações: enviar (equipe), arquivar (quem emitiu ou administrador), testar (administrador)
// ============================================================================
import { createClient } from "npm:@supabase/supabase-js@2";
import { CORS, Recusa, chave, resposta } from "../_comum/http.ts";

const URL_SB = Deno.env.get("SUPABASE_URL")!;
const PUBLICA = chave(["SUPABASE_ANON_KEY", "SUPABASE_PUBLISHABLE_KEYS"]);
const SECRETA = chave(["SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEYS"]);
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const LIMITE_DIA = 95;               // o Gmail comum aceita 100 por dia; folga de 5
const MAX_PDF = 12 * 1024 * 1024;    // em base64
const MAX_FOTOS = 6;

const servidor = createClient(URL_SB, SECRETA, { auth: { persistSession: false, autoRefreshToken: false } });

type Cert = {
  id: string; veredito: string; marca: string; modelo: string; titular: string;
  emitido_por: string | null; origem: string; email_cliente: string | null; drive_url: string | null;
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

type Entrega = { assunto: string; mensagem: string; cliente: string };

const trocar = (t: string, c: Cert, e: Entrega) =>
  t.replaceAll("{nome do cliente}", e.cliente || c.titular || "cliente").replaceAll("{número}", c.id).replaceAll("{numero}", c.id);

function mensagem(c: Cert, e: Entrega) {
  const peca = [c.marca, c.modelo].filter(Boolean).join(" ");
  const positivo = c.veredito === "autentico";
  const assunto = trocar(e.assunto || "Seu certificado Legitt está pronto · {número}", c, e);
  const ola = trocar(e.mensagem || "Olá, {nome do cliente}, seu certificado/LC está pronto!", c, e);
  const corpo = positivo
    ? `Segue em anexo o certificado de autenticidade ${c.id}${peca ? ` da sua peça ${peca}` : ""}. Guarde este arquivo: ele acompanha a peça.`
    : `Segue em anexo o resultado da análise ${c.id}${peca ? ` da peça ${peca}` : ""}, com as irregularidades encontradas.`;
  const texto = `${ola}\n\n${corpo}\n\nDúvidas? Fale com a gente pelo Instagram @legitt.br.\n\nLegitt`;
  const paragrafos = ola.split(/\n+/).map((l) => `<p>${esc(l)}</p>`).join("");
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#0D0D0C">
${paragrafos}<p>${esc(corpo)}</p>
<p>Dúvidas? Fale com a gente pelo Instagram <a href="https://instagram.com/legitt.br" style="color:#0D0D0C">@legitt.br</a>.</p>
<p style="color:#7A7A73">Legitt</p></div>`;
  return { assunto, texto, html };
}

async function chamarScript(corpo: Record<string, unknown>) {
  const [{ data: url }, { data: segredo }] = await Promise.all([
    servidor.rpc("segredo_ler", { p_nome: "legitt_gmail_url" }),
    servidor.rpc("segredo_ler", { p_nome: "legitt_gmail_segredo" }),
  ]);
  if (!url || !segredo) throw new Recusa("O envio por e-mail ainda não foi configurado. Peça a um administrador (Administração › Gmail e Drive).", 409);
  let r: Response;
  try {
    r = await fetch(url, {
      method: "POST", redirect: "follow",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ ...corpo, segredo }),
    });
  } catch {
    throw new Recusa("O Google não respondeu. Tente de novo em instantes.", 502);
  }
  const txt = await r.text();
  let d: { ok?: boolean; erro?: string; drive_url?: string; restantes?: number };
  try { d = JSON.parse(txt); } catch {
    throw new Recusa("O Apps Script respondeu algo inesperado. Confira se ele foi implantado como app da Web com acesso \"Qualquer pessoa\".", 502);
  }
  if (!d.ok) {
    if (d.erro === "segredo") throw new Recusa("O segredo do Apps Script não confere. Configure de novo em Administração › Gmail e Drive.", 502);
    throw new Recusa(`O Google recusou: ${String(d.erro ?? "erro desconhecido").slice(0, 200)}`, 502);
  }
  return d;
}

function pdfValido(v: unknown): string {
  const s = typeof v === "string" ? v.replace(/^data:application\/pdf;base64,/, "") : "";
  if (!s || s.length > MAX_PDF || !/^[A-Za-z0-9+/=]+$/.test(s) || !s.startsWith("JVBER")) throw new Recusa("O PDF do certificado não chegou inteiro. Tente de novo.");
  return s;
}

function fotosValidas(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, MAX_FOTOS).map((f) => String(f).replace(/^data:image\/jpeg;base64,/, ""))
    .filter((f) => f.length < 4 * 1024 * 1024 && /^[A-Za-z0-9+/=]+$/.test(f));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return resposta({ erro: "Use POST." }, 405);
  try {
    const autorizacao = req.headers.get("Authorization") ?? "";
    if (!autorizacao.startsWith("Bearer ")) throw new Recusa("Entre no portal para continuar.", 401);
    const pessoa = createClient(URL_SB, PUBLICA, {
      global: { headers: { Authorization: autorizacao } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: usuario, error: erroUsuario } = await pessoa.auth.getUser(autorizacao.slice(7));
    if (erroUsuario || !usuario?.user) throw new Recusa("Sua sessão expirou. Entre de novo.", 401);
    const { data: papel } = await pessoa.rpc("papel_efetivo");
    if (!papel || !["admin", "autenticador", "atendimento"].includes(papel)) throw new Recusa("Sem permissão para isso.", 403);
    const quem = usuario.user.id;
    const corpo = await req.json().catch(() => ({}));

    if (corpo.acao === "testar") {
      if (papel !== "admin") throw new Recusa("Só administradores testam o envio.", 403);
      const { data: n } = await servidor.rpc("envios_hoje");
      if ((n ?? 0) >= LIMITE_DIA) throw new Recusa("O limite de e-mails de hoje já foi atingido. Tente amanhã.", 429);
      const para = usuario.user.email!;
      const d = await chamarScript({
        acao: "testar", para, assunto: "Teste do Portal Legitt",
        texto: "Este é um teste do envio de certificados do Portal Legitt. Se chegou, está tudo certo.",
        html: "<p style=\"font-family:Arial,sans-serif\">Este é um teste do envio de certificados do Portal Legitt. Se chegou, está tudo certo.</p>",
      });
      await servidor.rpc("registrar", { p_acao: "gmail.testar", p_alvo: para, p_antes: null, p_depois: null, p_motivo: "", p_quem: quem });
      return resposta({ ok: true, para, restantes: d.restantes ?? null });
    }

    // As outras ações tratam de um certificado que a pessoa consegue ver
    const id = String(corpo.id ?? "");
    const { data: cert } = await pessoa.from("certificados")
      .select("id,veredito,marca,modelo,titular,emitido_por,origem,email_cliente,drive_url").eq("id", id).maybeSingle<Cert>();
    if (!cert) throw new Recusa("Certificado não encontrado.", 404);

    switch (corpo.acao) {
      case "enviar": {
        const para = String(corpo.email ?? "").trim().toLowerCase();
        if (!EMAIL.test(para)) throw new Recusa("Confira o e-mail do cliente.");
        const pdf = pdfValido(corpo.pdf);
        const reenviar = corpo.reenviar === true;
        const { data: entrega } = await servidor.rpc("dados_entrega", { p_cert: cert.id });
        // Reserva o envio: duas chamadas ao mesmo tempo, ou um clique repetido, não mandam dois e-mails.
        const { data: reserva, error: erroReserva } = await servidor.rpc("reservar_envio", { p_cert: cert.id, p_reenviar: reenviar });
        if (erroReserva) throw erroReserva;
        if (reserva === "ja_enviado") {
          await servidor.rpc("marcar_entregue", { p_cert: cert.id, p_para: entrega?.enviado_para ?? para });
          return resposta({ ok: true, ja_enviado: true, para: entrega?.enviado_para ?? para, drive_url: cert.drive_url });
        }
        if (reserva === "em_andamento") throw new Recusa("Este e-mail já está sendo enviado. Aguarde um instante.", 409);
        try {
          const { data: n } = await servidor.rpc("envios_hoje");
          if ((n ?? 0) >= LIMITE_DIA) throw new Recusa("O limite de e-mails de hoje já foi atingido (100 por dia no Gmail). Baixe o PDF e envie depois.", 429);
          const m = mensagem(cert, entrega ?? { assunto: "", mensagem: "", cliente: "" });
          const d = await chamarScript({
            acao: "enviar", id: cert.id, para, assunto: m.assunto, texto: m.texto, html: m.html,
            anexo: { nome: `${cert.id}.pdf`, tipo: "application/pdf", base64: pdf },
            arquivar: !cert.drive_url, fotos: fotosValidas(corpo.fotos),
          });
          // O Gmail aceitou: a partir daqui o envio conta como feito
          const mudar: Record<string, unknown> = { enviado_em: new Date().toISOString(), enviado_para: para };
          if (!cert.email_cliente) mudar.email_cliente = para;
          if (d.drive_url) mudar.drive_url = d.drive_url;
          const { error } = await servidor.from("certificados").update(mudar).eq("id", cert.id);
          if (error) console.error(error);
          await servidor.rpc("concluir_envio", { p_cert: cert.id, p_ok: true, p_erro: null });
          await servidor.rpc("marcar_entregue", { p_cert: cert.id, p_para: para });
          await servidor.rpc("registrar", { p_acao: "certificado.enviar", p_alvo: cert.id, p_antes: null, p_depois: { para, reenvio: reenviar }, p_motivo: "", p_quem: quem });
          return resposta({ ok: true, para, drive_url: d.drive_url ?? cert.drive_url, restantes: d.restantes ?? null });
        } catch (e) {
          const texto = e instanceof Recusa ? e.message : "O Google não aceitou o envio.";
          await servidor.rpc("concluir_envio", { p_cert: cert.id, p_ok: false, p_erro: texto });
          throw e;
        }
      }
      case "arquivar": {
        const podeArquivar = papel === "admin" || (papel === "autenticador" && cert.emitido_por === quem);
        if (!podeArquivar) throw new Recusa("Só quem emitiu ou um administrador guarda no Drive.", 403);
        if (cert.drive_url) return resposta({ ok: true, drive_url: cert.drive_url });
        const pdf = pdfValido(corpo.pdf);
        const d = await chamarScript({
          acao: "arquivar", id: cert.id, arquivar: true, fotos: fotosValidas(corpo.fotos),
          anexo: { nome: `${cert.id}.pdf`, tipo: "application/pdf", base64: pdf },
        });
        if (d.drive_url) {
          const { error } = await servidor.from("certificados").update({ drive_url: d.drive_url }).eq("id", cert.id);
          if (error) throw error;
          await servidor.rpc("registrar", { p_acao: "certificado.arquivar", p_alvo: cert.id, p_antes: null, p_depois: null, p_motivo: "", p_quem: quem });
        }
        return resposta({ ok: true, drive_url: d.drive_url ?? null });
      }
      default:
        throw new Recusa("Ação desconhecida.");
    }
  } catch (e) {
    if (e instanceof Recusa) return resposta({ erro: e.message }, e.status);
    console.error(e);
    return resposta({ erro: "Não foi possível concluir. Tente de novo em instantes." }, 500);
  }
});
