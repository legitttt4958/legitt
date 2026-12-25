// Certificados da demonstração: fictícios, em memória, com uma chave de
// demonstração (não é a chave da Legitt). Servem só para a prévia e os testes de tela.
import { ErroPortal } from "./backend";
import type { Certificado, PedidoCertificado, ResultadoImportacao, Veredito } from "./tipos";
import { bytesParaHex, codigoDaAssinatura, gerarImagem, hexParaBytes, msgCifra, msgCodigo, novoId } from "../certificado/desenho";

const CHAVE_DEMO = "de".repeat(32);

async function assinar(mensagem: string) {
  const k = await crypto.subtle.importKey("raw", hexParaBytes(CHAVE_DEMO), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(mensagem)));
}

const hojeISO = () => new Date().toISOString().slice(0, 10);

async function montar(id: string, p: Partial<PedidoCertificado> & { veredito: Veredito }, extra: Partial<Certificado> = {}): Promise<Certificado> {
  const sig = await assinar(msgCodigo(id));
  const cifra = await assinar(msgCifra(id));
  const dados = {
    marca: p.marca ?? "", modelo: p.modelo ?? "", categoria: p.categoria ?? "", materiais: p.materiais ?? "",
    condicao: p.condicao ?? "", titular: p.titular ?? "", metodo: p.metodo ?? "Análise digital por fotografias",
    pontos: p.pontos ?? [], observacoes: p.observacoes ?? "", autenticador: p.autenticador ?? "",
    colaborador: p.colaborador ?? "", veredito: p.veredito, anterior: p.anterior ?? "",
    emissao: p.emissao || hojeISO(), validade: p.validade ?? "", marcaDagua: p.marcaDagua ?? true,
    legendas: p.legendas ?? [], link: "", versao: 2,
  };
  return {
    id, versao: 2, veredito: p.veredito, marca: dados.marca, modelo: dados.modelo, categoria: dados.categoria,
    titular: dados.titular, autenticador: dados.autenticador, emissao: dados.emissao, validade: dados.validade || null,
    codigo: p.veredito === "autentico" ? codigoDaAssinatura(sig) : null,
    sig: bytesParaHex(sig), cifra: bytesParaHex(cifra), dados, origem: "portal",
    loja_id: p.loja_id ?? null, email_cliente: p.email_cliente || null, enviado_em: null, enviado_para: null,
    drive_url: null, emitido_por: null, criado_em: new Date().toISOString(), ...extra,
  };
}

export function criarCertificadosDemo(lojaDe: () => string | null, podeEmitir: () => boolean, ehAdmin: () => boolean,
  clienteDe: (nome: string, email: string | null) => string | null,
  ganchos: { emitida?: (sol: string, cert: string) => void; entregue?: (cert: string, para: string) => void } = {}) {
  const lista: Certificado[] = [];
  const imagens = new Map<string, string>();
  let gmail = false;
  let chave = true;
  const pronto = (async () => {
    lista.push(
      await montar("LGT-2026-DEMO01", { veredito: "autentico", marca: "Marca Exemplo", modelo: "Clássico", categoria: "Tênis", titular: "Cliente Exemplo Um", autenticador: "Autenticador Exemplo", pontos: ["costura", "etiqueta interna"], validade: "" }, { email_cliente: "cliente1@exemplo.com", enviado_em: new Date().toISOString(), enviado_para: "cliente1@exemplo.com" }),
      await montar("LGT-2026-DEMO02", { veredito: "autentico", marca: "Grife Exemplo", modelo: "Premium", categoria: "Bolsa", titular: "Cliente Exemplo Dois", autenticador: "Autenticador Exemplo", loja_id: "loja-suez" }),
      await montar("LGT-2026-DEMO03", { veredito: "inautentico", marca: "Marca Exemplo", categoria: "Camiseta", titular: "Cliente Exemplo Três", autenticador: "Autenticador Exemplo", pontos: ["costura irregular", "etiqueta divergente"] }),
    );
  })();
  void pronto.then(() => { for (const c of lista) { c.cliente_id = clienteDe(c.titular, c.email_cliente); c.valor = null; } });
  const visiveis = () => {
    const loja = lojaDe();
    return loja ? lista.filter((c) => c.loja_id === loja) : lista;
  };
  const espera = (ms = 150) => new Promise((r) => setTimeout(r, ms));

  return {
    async certificados(filtro?: { termo?: string; veredito?: Veredito | "" }) {
      await pronto; await espera(80);
      const t = (filtro?.termo ?? "").trim().toLowerCase();
      return visiveis().filter((c) => (!filtro?.veredito || c.veredito === filtro.veredito)
        && (t.length < 2 || [c.id, c.marca, c.modelo, c.titular, c.codigo ?? "", c.autenticador].join(" ").toLowerCase().includes(t)));
    },
    async historico() { await pronto; return visiveis().map((c) => ({ ...c })); },
    async definirValor(id: string, valor: number) { await espera(); lista.find((c) => c.id === id)!.valor = valor; },
    trocarCliente(de: string, para: string) { for (const c of lista) if (c.cliente_id === de) c.cliente_id = para; },
    async certificado(id: string) { await pronto; return visiveis().find((c) => c.id === id) ?? null; },
    async imagemCertificado(id: string) {
      await pronto;
      const c = visiveis().find((x) => x.id === id);
      if (!c) return null;
      if (!imagens.has(id)) imagens.set(id, await gerarImagem({ ...c.dados, id: c.id, sig: c.sig, cifra: c.cifra, fotos: [] }, new Map()));
      return imagens.get(id)!;
    },
    async emitir(p: PedidoCertificado) {
      await pronto; await espera();
      if (!podeEmitir()) throw new ErroPortal("Só autenticadores e administradores emitem certificados.");
      if (!chave) throw new ErroPortal("A chave de assinatura ainda não foi guardada no portal. Peça a um administrador.");
      if (!p.marca.trim()) throw new ErroPortal("Informe a marca.");
      if (!p.autenticador.trim()) throw new ErroPortal("Informe o autenticador.");
      const c = await montar(novoId(), p);
      c.cliente_id = clienteDe(c.titular, c.email_cliente);
      c.valor = c.categoria === "Perfume" ? 20 : 16;
      if (p.solicitacao_id) ganchos.emitida?.(p.solicitacao_id, c.id);
      lista.unshift(c);
      return c;
    },
    async enviarImagem(id: string, jpeg: Blob) {
      await espera();
      if (imagens.has(id) && !imagens.get(id)!.startsWith("data:")) throw new ErroPortal("A imagem deste certificado já foi guardada.");
      imagens.set(id, URL.createObjectURL(jpeg));
    },
    async enviarEmail(id: string, email: string, _pdf?: string, _fotos?: string[], reenviar?: boolean) {
      await espera(400);
      if (!gmail) throw new ErroPortal("O envio por e-mail ainda não foi configurado. Peça a um administrador (Administração › Gmail e Drive).");
      const c = lista.find((x) => x.id === id);
      if (c?.enviado_em && !reenviar) { ganchos.entregue?.(id, c.enviado_para ?? email); return { para: c.enviado_para ?? email, drive_url: c.drive_url, ja_enviado: true }; }
      if (c) Object.assign(c, { enviado_em: new Date().toISOString(), enviado_para: email, email_cliente: c.email_cliente ?? email, drive_url: c.drive_url ?? "https://drive.google.com/demonstracao" });
      ganchos.entregue?.(id, email);
      return { para: email, drive_url: c?.drive_url ?? null };
    },
    async arquivarNoDrive(id: string) {
      await espera(300);
      if (!gmail) throw new ErroPortal("O envio por e-mail ainda não foi configurado. Peça a um administrador (Administração › Gmail e Drive).");
      const c = lista.find((x) => x.id === id);
      if (c) c.drive_url = "https://drive.google.com/demonstracao";
      return c?.drive_url ?? null;
    },
    async chaveGuardada() { return ehAdmin() && chave; },
    async guardarChave(k: string) {
      await espera();
      if (!/^[0-9a-f]{64}$/i.test(k.replace(/[^0-9a-f]/gi, ""))) throw new ErroPortal("A chave tem 64 caracteres (números de 0 a 9 e letras de a até f).");
      chave = true;
    },
    async gmailConfigurado() { return gmail; },
    async configurarGmail(url: string) {
      await espera();
      if (!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url.trim())) throw new ErroPortal("O endereço do Apps Script começa com https://script.google.com/macros/s/ e termina com /exec.");
      gmail = true;
    },
    async testarGmail() {
      await espera(400);
      if (!gmail) throw new ErroPortal("O envio por e-mail ainda não foi configurado.");
      return { para: "admin@exemplo.legitt" };
    },
    async importarCertificados(itens: unknown[], simular: boolean): Promise<ResultadoImportacao> {
      await pronto; await espera();
      const r: ResultadoImportacao = { novos: [], existentes: [], invalidos: [] };
      for (const x of itens as Record<string, unknown>[]) {
        const id = String(x.id ?? "");
        if (!/^[A-Za-z0-9._-]{3,40}$/.test(id)) { r.invalidos.push({ id, motivo: "número inválido" }); continue; }
        if (lista.some((c) => c.id === id) || r.novos.includes(id)) { r.existentes.push(id); continue; }
        r.novos.push(id);
        if (!simular) lista.push({ ...(await montar(id, { veredito: (x.veredito as Veredito) ?? "autentico", marca: String(x.marca ?? ""), titular: String(x.titular ?? "") })), origem: "importado", codigo: (x.codigo as string) ?? null });
      }
      return r;
    },
  };
}
