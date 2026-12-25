// Planilha com todos os certificados (abre no Excel e no Google Planilhas).
import type { Certificado } from "../dados/tipos";
import { fmtData } from "./desenho";

const celula = (v: string) => {
  const t = /^[=+\-@\t]/.test(v) ? `'${v}` : v; // texto nunca vira fórmula
  return `"${t.replace(/"/g, '""')}"`;
};

export function planilha(certs: Certificado[]): Uint8Array {
  const linhas = [
    ["Número", "Código", "Parecer", "Marca", "Modelo", "Categoria", "Titular", "E-mail", "Autenticador", "Emissão", "Valor", "Enviado em"],
    ...certs.map((c) => [c.id, c.codigo ?? "", c.veredito === "autentico" ? "Autêntico" : "Não autêntico", c.marca, c.modelo, c.categoria, c.titular,
      c.email_cliente ?? "", c.autenticador, fmtData(c.emissao), c.valor == null ? "" : Number(c.valor).toFixed(2).replace(".", ","),
      c.enviado_em ? new Date(c.enviado_em).toLocaleDateString("pt-BR") : ""]),
  ];
  return new TextEncoder().encode("\uFEFF" + linhas.map((l) => l.map(celula).join(";")).join("\r\n"));
}
