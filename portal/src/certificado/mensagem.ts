// E-mail de entrega: o portal prepara tudo e a pessoa envia pelo próprio e-mail.
import type { Certificado, Regras } from "../dados/tipos";

export function mensagemEntrega(c: Certificado, r: Regras, cliente = "") {
  const nome = (cliente || c.titular || "cliente").trim();
  const trocar = (t: string) => t.replaceAll("{nome do cliente}", nome).replaceAll("{número}", c.id).replaceAll("{numero}", c.id);
  const peca = [c.marca, c.modelo].filter(Boolean).join(" ");
  const corpo = c.veredito === "autentico"
    ? `Segue em anexo o certificado de autenticidade ${c.id}${peca ? ` da sua peça ${peca}` : ""}. Guarde este arquivo: ele acompanha a peça.`
    : `Segue em anexo o resultado da análise ${c.id}${peca ? ` da peça ${peca}` : ""}, com as irregularidades encontradas.`;
  return {
    assunto: trocar(r.email_assunto),
    texto: `${trocar(r.email_mensagem)}\n\n${corpo}\n\nDúvidas? Responda este e-mail ou fale com a gente pelo Instagram @legitt.br.\n\nLegitt`,
  };
}

const CONTA = "legitt-portal:conta-gmail";
export const contaGmail = () => localStorage.getItem(CONTA) ?? "";
export const guardarContaGmail = (v: string) => (v ? localStorage.setItem(CONTA, v) : localStorage.removeItem(CONTA));

/** Janela de escrever do Gmail, já preenchida. O navegador não deixa anexar por link. */
export function linkGmail(para: string, assunto: string, texto: string) {
  const conta = contaGmail();
  const p = [["view", "cm"], ["fs", "1"], ...(conta ? [["authuser", conta]] : []), ["to", para], ["su", assunto], ["body", texto]];
  return "https://mail.google.com/mail/?" + p.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
}
export const linkMailto = (para: string, assunto: string, texto: string) =>
  `mailto:${encodeURIComponent(para)}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(texto.replace(/\n/g, "\r\n"))}`;
