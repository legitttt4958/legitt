// Preencher pela mensagem do cliente e exportar a planilha.
import { expect, it } from "vitest";
import { lerMensagem } from "../src/certificado/colar";
import { planilha } from "../src/certificado/planilha";
import type { Certificado } from "../src/dados/tipos";

it("lê a mensagem com rótulos", () => {
  expect(lerMensagem("Nome: Ana Lima\nE-mail: Ana.Lima@Exemplo.com\nMarca: nike\nModelo: Dunk Low Panda"))
    .toEqual({ nome: "Ana Lima", email: "ana.lima@exemplo.com", marca: "Nike", modelo: "Dunk Low Panda" });
});
it("lê a mensagem solta", () => {
  expect(lerMensagem("Oi, boa noite! Quero autenticar um tênis Nike dunk low\nJoão Pedro da Silva\njoao@exemplo.com.br"))
    .toEqual({ nome: "João Pedro da Silva", email: "joao@exemplo.com.br", marca: "Nike", modelo: "Dunk Low" });
});
it("não inventa: palavra comum não vira marca e texto sem dados fica vazio", () => {
  expect(lerMensagem("Veja as fotos que mandei, por favor")).toEqual({});
  expect(lerMensagem("ok, obrigado!")).toEqual({});
  expect(lerMensagem("New Balance\nBolsa Louis Vuitton").nome).toBeUndefined();
});
it("planilha: acentos, aspas e texto que parece fórmula", () => {
  const c = { id: "LGT-1", codigo: "AAAA", veredito: "autentico", marca: 'A "B"', modelo: "", categoria: "", titular: "=1+1", email_cliente: null, autenticador: "", emissao: "2026-12-25", valor: 16, enviado_em: null } as unknown as Certificado;
  const t = new TextDecoder("utf-8", { ignoreBOM: true }).decode(planilha([c]));
  expect(t.startsWith("\uFEFF\"Número\"")).toBe(true);
  expect(t).toContain('"A ""B"""'); expect(t).toContain(`"'=1+1"`); expect(t).toContain('"16,00"');
});
