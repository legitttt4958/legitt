// Operação na demonstração: solicitações fictícias em memória, com as mesmas
// regras do banco (prazo de 30 minutos, pausa, assumir). Nada chega ao banco.
import { ErroPortal } from "./backend";
import { fotosObrigatorias } from "../operacao/fotos";
import type {
  Conferencia, Estado, EventoSolicitacao, FotoSolicitacao, InfoFoto, NovaSolicitacao, Papel, Perfil, Regras, Solicitacao,
} from "./tipos";

export const REGRAS_PADRAO: Regras = {
  prazo_minutos: 30, aviso_minutos: 10, precos: { certificado: 16, perfume: 20 }, foto_lado_minimo: 600, foto_nitidez_min: 20,
  email_assunto: "Seu certificado Legitt está pronto · {número}", email_mensagem: "Olá, {nome do cliente}, seu certificado/LC está pronto!",
  fotos: {
    grupos: [
      { nome: "Calçados", categorias: ["Tênis", "Sandália", "Chinelo", "Babuche", "Sapato", "Sapatênis", "Bota"], fotos: ["Lateral de fora", "Lateral de dentro", "Solado", "Etiqueta interna", "Palmilha"] },
      { nome: "Bolsas e acessórios", categorias: ["Bolsa", "Mochila", "Carteira", "Cinto"], fotos: ["Frente", "Verso", "Logotipo de perto", "Etiqueta ou gravação interna", "Fecho ou zíper", "Costura de perto"] },
      { nome: "Roupas", categorias: ["Camiseta", "Camisa", "Moletom", "Jaqueta", "Calça", "Bermuda", "Shorts", "Polo", "Casaco", "Suéter", "Cardigã", "Colete", "Roupa íntima", "Meia", "Cachecol", "Lenço"], fotos: ["Frente", "Verso", "Etiqueta da gola", "Etiqueta de composição", "Logotipo ou estampa de perto"] },
      { nome: "Bonés e gorros", categorias: ["Boné", "Gorro"], fotos: ["Frente", "Lateral", "Etiqueta interna", "Parte de dentro"] },
      { nome: "Óculos", categorias: ["Óculos"], fotos: ["Frente", "Haste por dentro", "Logotipo de perto", "Estojo"] },
      { nome: "Perfume", categorias: ["Perfume"], fotos: ["Frasco de frente", "Fundo do frasco (lote)", "Caixa de frente", "Fundo da caixa (lote)", "Válvula sem a tampa"] },
    ],
    padrao: ["Frente", "Verso", "Logotipo de perto", "Etiqueta"],
  },
};


type Ctx = { papel: () => Papel; eu: () => Perfil; lojaNome: (id: string | null) => string | null };

const iso = (ms: number) => new Date(ms).toISOString();
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2));
const espera = (ms = 100) => new Promise((r) => setTimeout(r, ms));

/** Foto fictícia: um quadro cinza com o nome da foto, desenhado na hora. */
function fotoFicticia(rotulo: string, tom: number): string {
  if (typeof document === "undefined") return "";
  const c = document.createElement("canvas");
  c.width = 900; c.height = 1200;
  const x = c.getContext("2d")!;
  x.fillStyle = `hsl(${tom}, 8%, ${30 + (tom % 20)}%)`;
  x.fillRect(0, 0, 900, 1200);
  x.fillStyle = "rgba(245,245,242,.85)";
  x.font = "600 44px Poppins, sans-serif";
  x.textAlign = "center";
  x.fillText("Foto de demonstração", 450, 560);
  x.font = "400 36px Poppins, sans-serif";
  x.fillText(rotulo, 450, 630);
  return c.toDataURL("image/jpeg", 0.7);
}

export function criarOperacaoDemo(ctx: Ctx) {
  const regras: Regras = { ...REGRAS_PADRAO };
  const sols: Solicitacao[] = [];
  const fotos: FotoSolicitacao[] = [];
  const eventos: (EventoSolicitacao & { sol: string })[] = [];
  const ouvintes = new Set<() => void>();
  let numero = 100;
  const mudou = () => ouvintes.forEach((f) => setTimeout(f, 0));
  const evento = (sol: string, tipo: string, texto = "", quem = ctx.eu().nome) =>
    eventos.push({ sol, id: eventos.length + 1, quando: iso(Date.now()), quem_nome: quem, tipo, texto });
  const ehEquipe = () => ["admin", "autenticador", "atendimento"].includes(ctx.papel());
  const visiveis = () => (ctx.papel() === "loja" ? sols.filter((s) => s.loja_id === ctx.eu().loja_id) : sols);
  const pegar = (id: string) => {
    const s = visiveis().find((x) => x.id === id);
    if (!s) throw new ErroPortal("Solicitação não encontrada.");
    return s;
  };
  const faltando = (s: Solicitacao) => fotosObrigatorias(regras, s.categoria, s.servico)
    .filter((r) => !fotos.some((f) => f.solicitacao_id === s.id && f.rotulo === r && f.ok));
  const liberar = (s: Solicitacao) => {
    if (s.estado !== "recebida" || !s.pago_em || faltando(s).length) return;
    const agora = Date.now();
    Object.assign(s, { estado: "na_fila", liberada_em: iso(agora), vence_em: iso(agora + regras.prazo_minutos * 60000) });
    evento(s.id, "liberada", `Fotos completas e pagamento confirmado. Prazo de ${regras.prazo_minutos} minutos começou.`);
  };
  const capa = (s: Solicitacao): Solicitacao => ({
    ...s, capa: fotos.find((f) => f.solicitacao_id === s.id)?.url ?? null,
    fotos_ok: fotos.filter((f) => f.solicitacao_id === s.id && f.ok && f.rotulo).map((f) => f.rotulo),
  });

  // Exemplos fictícios em várias etapas
  function semear() {
    if (sols.length) return;
    const base = (n: Partial<Solicitacao>): Solicitacao => ({
      id: uid(), numero: ++numero, marca: "", modelo: "", categoria: "", estado: "recebida", criado_em: iso(Date.now() - 3600000),
      cliente: null, loja: null, cliente_id: null, loja_id: null, cliente_nome: "", instagram: null, email: null, servico: "certificado",
      valor: 16, pagamento: "pix", pago_em: null, observacoes: "", origem: "equipe", liberada_em: null, vence_em: null, pausada_em: null,
      estado_antes_pausa: null, pedido_fotos: "", autenticador_id: null, assumida_em: null, prioridade: 0, conferencia: {},
      motivo_cancelamento: null, certificado_id: null, emitida_em: null, entregue_em: null, envio_erro: null, envio_erro_em: null, atualizado_em: iso(Date.now()), ...n,
    });
    const agora = Date.now();
    const exemplos: Solicitacao[] = [
      base({ marca: "Louis Vuitton", modelo: "Speedy", categoria: "Bolsa", cliente_nome: "Cliente Exemplo Um", instagram: "cliente.exemplo1", email: "cliente1@exemplo.com", estado: "na_fila", pago_em: iso(agora - 600000), liberada_em: iso(agora - 600000), vence_em: iso(agora + 20 * 60000) }),
      base({ marca: "Nike", modelo: "Dunk Low", categoria: "Tênis", cliente_nome: "Cliente da loja", email: "loja.cliente@exemplo.com", loja_id: "loja-suez", loja: { nome: "Suez Marine Club" }, origem: "loja", pagamento: "coins", estado: "em_analise", autenticador_id: "p-aut1", pago_em: iso(agora - 1500000), liberada_em: iso(agora - 1500000), vence_em: iso(agora + 6 * 60000), assumida_em: iso(agora - 900000) }),
      base({ marca: "Prada", modelo: "Re-Nylon", categoria: "Bolsa", cliente_nome: "Cliente Exemplo Dois", instagram: "cliente.exemplo2", email: "cliente2@exemplo.com", estado: "aguardando_cliente", estado_antes_pausa: "na_fila", pago_em: iso(agora - 2000000), liberada_em: iso(agora - 2000000), vence_em: iso(agora + 12 * 60000), pausada_em: iso(agora - 300000), pedido_fotos: "Foto do zíper de perto, com boa luz." }),
      base({ marca: "Gucci", modelo: "Cinto GG", categoria: "Cinto", cliente_nome: "Cliente Exemplo Três", instagram: "cliente.exemplo3", email: "cliente3@exemplo.com", estado: "na_fila", pago_em: iso(agora - 2400000), liberada_em: iso(agora - 2400000), vence_em: iso(agora - 4 * 60000) }),
      base({ marca: "Dior", categoria: "Perfume", servico: "perfume", valor: 20, cliente_nome: "Cliente Exemplo Quatro", instagram: "cliente.exemplo4", email: "cliente4@exemplo.com" }),
    ];
    exemplos.forEach((s, i) => {
      sols.push(s);
      evento(s.id, "criada", s.origem === "loja" ? "Enviada pela loja parceira." : "Cadastrada pela equipe.", "Atendimento Exemplo");
      const lista = fotosObrigatorias(regras, s.categoria, s.servico);
      const quantas = s.estado === "recebida" ? 2 : lista.length;
      lista.slice(0, quantas).forEach((r, j) => fotos.push({
        id: uid(), solicitacao_id: s.id, caminho: `${s.id}/${j}.jpg`, rotulo: r, largura: 900, altura: 1200, nitidez: 40, ok: true,
        criado_em: iso(agora - 3000000 + j), url: fotoFicticia(r, i * 47 + j * 13),
      }));
    });
  }

  return {
    regrasDemo: regras,
    async resumoDemo() { semear(); return visiveis(); },
    async solicitacoes(f?: { estado?: string; abertas?: boolean }) {
      semear(); await espera();
      return visiveis().filter((s) => (!f?.estado || s.estado === f.estado) && (!f?.abertas || !["entregue", "cancelada"].includes(s.estado))).map(capa);
    },
    async agora() { return Date.now(); },
    async regras() { return regras; },
    async solicitacao(id: string) { semear(); const s = visiveis().find((x) => x.id === id); return s ? capa(s) : null; },
    async fotosSolicitacao(id: string) { pegar(id); return fotos.filter((f) => f.solicitacao_id === id); },
    async eventosSolicitacao(id: string) {
      pegar(id);
      return eventos.filter((e) => e.sol === id && (ehEquipe() || e.tipo !== "nota")).map(({ sol: _s, ...e }) => e);
    },
    async fotosFaltando(id: string) { return faltando(pegar(id)); },
    async criarSolicitacao(p: NovaSolicitacao) {
      await espera();
      const loja = ctx.papel() === "loja";
      if (!p.cliente_nome.trim()) throw new ErroPortal("Informe o nome do cliente.");
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(p.email.trim())) throw new ErroPortal("Informe um e-mail válido para receber o certificado.");
      if (!loja && !p.instagram.trim()) throw new ErroPortal("Informe o @ do Instagram do cliente.");
      if (!p.marca.trim()) throw new ErroPortal("Informe a marca.");
      const lojaId = loja ? ctx.eu().loja_id : p.loja_id;
      const s: Solicitacao = {
        id: uid(), numero: ++numero, marca: p.marca.trim(), modelo: p.modelo.trim(), categoria: p.categoria.trim(), estado: "recebida",
        criado_em: iso(Date.now()), cliente: null, loja: lojaId ? { nome: ctx.lojaNome(lojaId) ?? "" } : null, cliente_id: null, loja_id: lojaId,
        cliente_nome: p.cliente_nome.trim(), instagram: p.instagram.replace(/^@+/, "").trim() || null, email: p.email.trim().toLowerCase(),
        servico: p.servico, valor: regras.precos[p.servico], pagamento: p.pagamento,
        pago_em: p.pago && ["admin", "atendimento"].includes(ctx.papel()) ? iso(Date.now()) : null,
        observacoes: p.observacoes.trim(), origem: loja ? "loja" : "equipe", liberada_em: null, vence_em: null, pausada_em: null,
        estado_antes_pausa: null, pedido_fotos: "", autenticador_id: null, assumida_em: null, prioridade: 0, conferencia: {},
        motivo_cancelamento: null, certificado_id: null, emitida_em: null, entregue_em: null, envio_erro: null, envio_erro_em: null, atualizado_em: iso(Date.now()),
      };
      sols.unshift(s);
      evento(s.id, "criada", loja ? "Enviada pela loja parceira." : "Cadastrada pela equipe.");
      mudou();
      return s;
    },
    async enviarFoto(sol: string, jpeg: Blob, info: InfoFoto) {
      const s = pegar(sol);
      if (!["recebida", "na_fila", "em_analise", "aguardando_cliente"].includes(s.estado)) throw new ErroPortal("Esta solicitação não recebe mais fotos.");
      const url = await new Promise<string>((ok) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.readAsDataURL(jpeg); });
      const f: FotoSolicitacao = { id: uid(), solicitacao_id: sol, caminho: `${sol}/${uid()}.jpg`, criado_em: iso(Date.now()), url, ...info };
      fotos.push(f);
      evento(sol, "foto", (info.rotulo || "Foto extra") + (info.ok ? "" : " (não passou na conferência)"));
      liberar(s);
      mudou();
      return f;
    },
    async removerFoto(f: FotoSolicitacao) {
      const i = fotos.findIndex((x) => x.id === f.id);
      if (i >= 0) fotos.splice(i, 1);
      evento(f.solicitacao_id, "foto_removida", f.rotulo || "Foto extra");
      mudou();
    },
    async confirmarPagamento(id: string) {
      if (!["admin", "atendimento"].includes(ctx.papel())) throw new ErroPortal("Só administrador e atendimento confirmam pagamento.");
      const s = pegar(id);
      if (!s.pago_em) { s.pago_em = iso(Date.now()); evento(id, "pagamento", s.pagamento === "coins" ? "Legitt Coins confirmadas." : "Pix confirmado."); liberar(s); }
      mudou();
      return capa(s);
    },
    async assumir(id: string) {
      if (!["admin", "autenticador"].includes(ctx.papel())) throw new ErroPortal("Só autenticadores e administradores assumem itens da fila.");
      const s = pegar(id);
      if (s.autenticador_id && s.autenticador_id !== ctx.eu().id) throw new ErroPortal("Outra pessoa já assumiu este item.");
      if (s.estado !== "na_fila" && s.autenticador_id !== ctx.eu().id) throw new ErroPortal("Este item não está livre na fila.");
      Object.assign(s, { estado: "em_analise", autenticador_id: ctx.eu().id, assumida_em: iso(Date.now()) });
      evento(id, "assumida");
      mudou();
      return capa(s);
    },
    async devolver(id: string, motivo = "") {
      const s = pegar(id);
      Object.assign(s, { estado: "na_fila", autenticador_id: null, assumida_em: null });
      evento(id, "devolvida", motivo);
      mudou();
      return capa(s);
    },
    async pedirFotos(id: string, texto: string) {
      if (!texto.trim()) throw new ErroPortal("Diga quais fotos faltam.");
      const s = pegar(id);
      Object.assign(s, { estado: "aguardando_cliente", estado_antes_pausa: s.estado, pausada_em: s.vence_em ? iso(Date.now()) : null, pedido_fotos: texto.trim() });
      evento(id, "pedido_fotos", texto.trim());
      mudou();
      return capa(s);
    },
    async retomar(id: string) {
      const s = pegar(id);
      if (s.estado !== "aguardando_cliente") return capa(s);
      const vence = s.pausada_em && s.vence_em ? iso(new Date(s.vence_em).getTime() + Date.now() - new Date(s.pausada_em).getTime()) : s.vence_em;
      Object.assign(s, { estado: (s.estado_antes_pausa ?? "recebida") as Estado, vence_em: vence, pausada_em: null, estado_antes_pausa: null });
      evento(id, "retomada", ctx.papel() === "loja" ? "A loja enviou as fotos pedidas." : "Fotos recebidas.");
      liberar(s);
      mudou();
      return capa(s);
    },
    async priorizar(id: string, prioridade: number, motivo: string) {
      if (ctx.papel() !== "admin") throw new ErroPortal("Só administradores mudam a prioridade.");
      if (motivo.trim().length < 3) throw new ErroPortal("Escreva o motivo.");
      const s = pegar(id);
      evento(id, "prioridade", `Prioridade ${s.prioridade} → ${prioridade}: ${motivo.trim()}`);
      s.prioridade = prioridade;
      mudou();
      return capa(s);
    },
    async cancelarSolicitacao(id: string, motivo: string) {
      if (motivo.trim().length < 3) throw new ErroPortal("Escreva o motivo do cancelamento.");
      const s = pegar(id);
      Object.assign(s, { estado: "cancelada", motivo_cancelamento: motivo.trim(), pausada_em: null });
      evento(id, "cancelada", motivo.trim());
      mudou();
      return capa(s);
    },
    async anotar(id: string, texto: string) { pegar(id); evento(id, "nota", texto.trim()); mudou(); },
    async salvarConferencia(id: string, c: Conferencia) { pegar(id).conferencia = c; },
    async mudarMensagemEntrega(assunto: string, mensagem: string) {
      if (ctx.papel() !== "admin") throw new ErroPortal("Só administradores mudam a mensagem.");
      if (assunto.trim().length < 3 || mensagem.trim().length < 3) throw new ErroPortal("Escreva o assunto e a mensagem.");
      regras.email_assunto = assunto.trim(); regras.email_mensagem = mensagem.trim();
    },
    aoMudarOperacao(cb: () => void) { ouvintes.add(cb); return () => { ouvintes.delete(cb); }; },
    /** A emissão da demonstração liga o certificado à solicitação. */
    marcarEmitida(sol: string, cert: string) {
      const s = sols.find((x) => x.id === sol);
      if (!s) return;
      if (s.estado !== "em_analise") throw new ErroPortal(`A solicitação #${s.numero} não está em análise.`);
      Object.assign(s, { estado: "emitida", certificado_id: cert, emitida_em: iso(Date.now()) });
      evento(sol, "emitida", cert);
      mudou();
    },
    marcarEntregue(cert: string, para: string) {
      const s = sols.find((x) => x.certificado_id === cert && x.estado === "emitida");
      if (!s) return;
      Object.assign(s, { estado: "entregue", entregue_em: iso(Date.now()) });
      evento(s.id, "entregue", `E-mail aceito para ${para}`, "sistema");
      mudou();
    },
  };
}
