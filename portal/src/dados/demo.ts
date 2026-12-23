// Demonstração: dados fictícios em memória, só para prévia e testes de tela.
// Nada aqui chega ao banco. A faixa "Demonstração" fica sempre visível.
import { ErroPortal, resumoVazio, type Backend } from "./backend";
import type { Aviso, Cliente, Estado, Etapa, Papel, Perfil, Registro, ResultadoBusca, Solicitacao } from "./tipos";

const agora = () => new Date().toISOString();
const id = () => Math.random().toString(36).slice(2, 10);
const espera = (ms = 120) => new Promise((r) => setTimeout(r, ms));

const LOJA_SUEZ = "loja-suez";
const LOJA_FR = "loja-fr";

const pessoas: Perfil[] = [
  { id: "p-admin", nome: "Administrador Exemplo", email: "admin@exemplo.legitt", papel: "admin", loja_id: null, ativo: true, criado_em: agora() },
  { id: "p-aut1", nome: "Autenticador Exemplo", email: "autenticador@exemplo.legitt", papel: "autenticador", loja_id: null, ativo: true, criado_em: agora() },
  { id: "p-atend", nome: "Atendimento Exemplo", email: "atendimento@exemplo.legitt", papel: "atendimento", loja_id: null, ativo: true, criado_em: agora() },
  { id: "p-loja", nome: "Loja Exemplo", email: "loja@exemplo.legitt", papel: "loja", loja_id: LOJA_SUEZ, ativo: true, criado_em: agora() },
];

const clientes: Cliente[] = [
  { id: LOJA_SUEZ, tipo: "loja", nome: "Suez Marine Club", instagram: null, email: null, criado_em: agora() },
  { id: LOJA_FR, tipo: "loja", nome: "FR Club", instagram: null, email: null, criado_em: agora() },
  { id: "c-1", tipo: "cliente", nome: "Cliente Exemplo Um", instagram: "cliente.exemplo1", email: "cliente1@exemplo.com", criado_em: agora() },
  { id: "c-2", tipo: "cliente", nome: "Cliente Exemplo Dois", instagram: "cliente.exemplo2", email: "cliente2@exemplo.com", criado_em: agora() },
];

const solicitacoes: (Solicitacao & { loja_id: string | null })[] = [
  { id: "s-1", numero: 101, marca: "Louis Vuitton", categoria: "Bolsa", estado: "na_fila", criado_em: agora(), cliente: { nome: "Cliente Exemplo Um" }, loja: null, loja_id: null },
  { id: "s-2", numero: 102, marca: "Nike", categoria: "Tênis", estado: "em_analise", criado_em: agora(), cliente: null, loja: { nome: "Suez Marine Club" }, loja_id: LOJA_SUEZ },
  { id: "s-3", numero: 103, marca: "Prada", categoria: "Bolsa", estado: "aguardando_cliente", criado_em: agora(), cliente: { nome: "Cliente Exemplo Dois" }, loja: null, loja_id: null },
  { id: "s-4", numero: 104, marca: "Gucci", categoria: "Cinto", estado: "recebida", criado_em: agora(), cliente: null, loja: { nome: "FR Club" }, loja_id: LOJA_FR },
];

const avisos: Aviso[] = [
  { id: "a-1", titulo: "Bem-vindo à demonstração", texto: "Os dados desta prévia são fictícios.", link: "", lido_em: null, criado_em: agora() },
];

const registro: Registro[] = [
  { id: 1, quando: agora(), quem_nome: "sistema", acao: "equipe.primeiro_admin", alvo: "admin@exemplo.legitt", antes: null, depois: { papel: "admin" }, motivo: "Primeira conta do portal" },
];

export function criarBackendDemo(): Backend {
  let papelAtual: Papel = "admin";
  let logado = false;
  let verificado = false;
  const ouvintes = new Set<() => void>();
  const avisar = () => ouvintes.forEach((f) => setTimeout(f, 0));
  const eu = () => pessoas.find((p) => p.papel === papelAtual)!;
  const visiveis = () => papelAtual === "loja" ? solicitacoes.filter((s) => s.loja_id === eu().loja_id) : solicitacoes;

  return {
    demo: true,
    async etapa(): Promise<Etapa> {
      await espera(60);
      if (!logado) return { tipo: "entrar" };
      if (papelAtual === "admin" && !verificado) return { tipo: "verificar_2fa", fatorId: "demo" };
      return { tipo: "portal", perfil: eu(), doisFatores: papelAtual === "admin" };
    },
    aoMudarSessao(cb) { ouvintes.add(cb); return () => { ouvintes.delete(cb); }; },
    async entrar(email, senha) {
      await espera();
      if (!email.includes("@") || senha.length < 1) throw new ErroPortal("E-mail ou senha incorretos.");
      logado = true; avisar();
    },
    async sair() { logado = false; verificado = false; papelAtual = "admin"; avisar(); },
    async definirSenha() { await espera(); },
    async cadastrarTotp() { throw new ErroPortal("Na demonstração não há cadastro de celular."); },
    async confirmarTotp(_f, codigo) {
      await espera();
      if (!/^\d{6}$/.test(codigo.replace(/\D/g, ""))) throw new ErroPortal("Digite os 6 números do código.");
      verificado = true; avisar();
    },
    async removerTotpPendente() {},
    async resumo() {
      const r = resumoVazio();
      for (const s of visiveis()) r[s.estado as Estado]++;
      return r;
    },
    async solicitacoes(f) { await espera(); return visiveis().filter((s) => !f?.estado || s.estado === f.estado); },
    async clientes() { await espera(); return papelAtual === "loja" ? clientes.filter((c) => c.id === eu().loja_id) : [...clientes]; },
    async equipe() { await espera(); return papelAtual === "admin" ? [...pessoas] : pessoas.filter((p) => p.papel !== "loja"); },
    async avisos() { return [...avisos]; },
    async marcarAvisosLidos(ids) { for (const a of avisos) if (ids.includes(a.id)) a.lido_em = agora(); },
    async registro() { return [...registro].reverse(); },
    async buscar(termo) {
      const t = termo.trim().toLowerCase();
      if (t.length < 2) return [];
      const r: ResultadoBusca[] = [];
      for (const c of clientes) if (c.nome.toLowerCase().includes(t) || (c.instagram ?? "").includes(t)) r.push({ tipo: c.tipo === "loja" ? "loja" : "cliente", id: c.id, titulo: c.nome, detalhe: c.tipo === "loja" ? "Loja parceira" : `@${c.instagram}`, link: `#/crm?id=${c.id}` });
      for (const s of visiveis()) if (s.marca.toLowerCase().includes(t) || String(s.numero) === t) r.push({ tipo: "solicitacao", id: s.id, titulo: `Solicitação ${s.numero}`, detalhe: `${s.marca} · ${s.categoria}`, link: `#/fila?id=${s.id}` });
      return r;
    },
    async convidar(d) {
      await espera();
      if (pessoas.some((p) => p.email === d.email.toLowerCase())) throw new ErroPortal("Já existe uma conta com esse e-mail. Use \"Link de senha\" na lista da equipe.");
      const p: Perfil = { id: id(), nome: d.nome, email: d.email.toLowerCase(), papel: d.papel, loja_id: d.loja_id ?? null, ativo: true, criado_em: agora() };
      pessoas.push(p);
      registro.push({ id: registro.length + 1, quando: agora(), quem_nome: eu().nome, acao: "equipe.alteracao", alvo: p.email, antes: { papel: null, ativo: false }, depois: { papel: p.papel, ativo: true }, motivo: "Convite" });
      return { perfil: p, link: "https://exemplo.invalid/convite-de-demonstracao" };
    },
    async alterarPessoa(d) {
      await espera();
      const p = pessoas.find((x) => x.id === d.id);
      if (!p) throw new ErroPortal("Pessoa não encontrada.");
      if (p.papel === "admin" && p.ativo && !(d.papel === "admin" && d.ativo) && pessoas.filter((x) => x.papel === "admin" && x.ativo).length < 2) {
        throw new ErroPortal("O portal precisa de pelo menos um administrador ativo.");
      }
      const antes = { papel: p.papel, ativo: p.ativo };
      Object.assign(p, { papel: d.papel, ativo: d.ativo, loja_id: d.papel === "loja" ? d.loja_id ?? null : null, nome: d.nome || p.nome });
      registro.push({ id: registro.length + 1, quando: agora(), quem_nome: eu().nome, acao: "equipe.alteracao", alvo: p.email, antes, depois: { papel: p.papel, ativo: p.ativo }, motivo: d.motivo ?? "" });
      return { ...p };
    },
    async linkSenha() { await espera(); return "https://exemplo.invalid/senha-de-demonstracao"; },
    async zerarDoisFatores() { await espera(); return 1; },
    async trocarPessoaDemo(papel) { papelAtual = papel; verificado = true; avisar(); },
  };
}
