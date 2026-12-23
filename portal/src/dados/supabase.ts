// Implementação de verdade: Supabase (login, banco com permissões, funções de servidor)
import { createClient, FunctionsHttpError, type SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_CHAVE, SUPABASE_URL } from "../config";
import { ErroPortal, resumoVazio, type Backend } from "./backend";
import type { Aviso, CadastroTotp, Cliente, Estado, Etapa, Papel, Perfil, Registro, Resumo, ResultadoBusca, Solicitacao } from "./tipos";

// ---------------------------------------------------------------------------
// Volta de um link de convite ou de senha nova.
// O link chega com #access_token=...&type=invite (ou recovery, ou error=...).
// Guardamos o tipo antes de o Supabase ler e limpar o endereço.
// ---------------------------------------------------------------------------
type Retorno = { tipo: "invite" | "recovery" | "outro" } | { erro: string } | null;
function lerRetorno(): Retorno {
  const h = window.location.hash.replace(/^#\/?/, "");
  if (!/(^|&)(access_token|error)=/.test(h)) return null;
  const p = new URLSearchParams(h);
  if (p.get("error")) {
    const cod = p.get("error_code") ?? "";
    return { erro: cod === "otp_expired" ? "Este link expirou ou já foi usado. Peça um novo ao administrador." : "Não foi possível abrir este link. Peça um novo ao administrador." };
  }
  const t = p.get("type");
  return { tipo: t === "invite" ? "invite" : t === "recovery" ? "recovery" : "outro" };
}
const retorno = lerRetorno();
const CHAVE_SENHA_PENDENTE = "legitt-portal:senha-pendente";
if (retorno && "tipo" in retorno && retorno.tipo !== "outro") {
  sessionStorage.setItem(CHAVE_SENHA_PENDENTE, retorno.tipo === "invite" ? "convite" : "recuperacao");
}

function traduzir(e: unknown): Error {
  if (e instanceof ErroPortal) return e;
  const m = (e as { message?: string })?.message ?? String(e);
  const cod = (e as { code?: string })?.code ?? "";
  if (/Invalid login credentials/i.test(m)) return new ErroPortal("E-mail ou senha incorretos.");
  if (/banned|user_banned/i.test(m + cod)) return new ErroPortal("Este acesso foi desativado. Fale com um administrador.");
  if (/Invalid TOTP|invalid.*code|mfa_verification_failed/i.test(m + cod)) return new ErroPortal("Código incorreto ou vencido. Confira o app autenticador e digite o código atual.");
  if (/weak|Password should/i.test(m + cod)) return new ErroPortal("Senha fraca. Use pelo menos 10 caracteres, misturando letras e números.");
  if (/same_password|should be different/i.test(m + cod)) return new ErroPortal("A senha nova precisa ser diferente da anterior.");
  if (/Failed to fetch|NetworkError|fetch failed|Load failed/i.test(m)) return new ErroPortal("Sem conexão com o servidor. Confira a internet e tente de novo.");
  if (/JWT expired|session.*missing|Auth session missing/i.test(m)) return new ErroPortal("Sua sessão expirou. Entre de novo.");
  if (/rate limit|too many/i.test(m)) return new ErroPortal("Muitas tentativas seguidas. Espere um pouco e tente de novo.");
  return new ErroPortal("Algo deu errado. Tente de novo em instantes.");
}

async function chamar<T>(p: PromiseLike<{ data: T | null; error: unknown }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw traduzir(error);
  return data as T;
}

const limparTermo = (t: string) => t.replace(/[,()*%\\:"']/g, " ").trim().slice(0, 60);

export function criarBackendSupabase(): Backend {
  const sb: SupabaseClient = createClient(SUPABASE_URL, SUPABASE_CHAVE, {
    auth: { flowType: "implicit", detectSessionInUrl: true, persistSession: true, autoRefreshToken: true, storageKey: "legitt-portal" },
  });

  let enderecoLimpo = false;
  async function sessao() {
    const { data, error } = await sb.auth.getSession();
    if (!enderecoLimpo) {
      enderecoLimpo = true;
      if (retorno) history.replaceState(null, "", window.location.pathname + window.location.search + "#/");
    }
    if (error) throw traduzir(error);
    return data.session;
  }

  sb.auth.onAuthStateChange((evento) => {
    if (evento === "PASSWORD_RECOVERY") sessionStorage.setItem(CHAVE_SENHA_PENDENTE, "recuperacao");
  });

  async function chamarFuncao<T>(corpo: Record<string, unknown>): Promise<T> {
    const { data, error } = await sb.functions.invoke("equipe", { body: { ...corpo, voltar: window.location.origin + window.location.pathname } });
    if (error) {
      if (error instanceof FunctionsHttpError) {
        const j = await error.context.json().catch(() => null);
        throw new ErroPortal(j?.erro ?? "Não foi possível concluir.");
      }
      throw traduzir(error);
    }
    return data as T;
  }

  const api: Backend = {
    demo: false,

    async etapa(): Promise<Etapa> {
      if (retorno && "erro" in retorno && !enderecoLimpo) {
        await sessao();
        return { tipo: "entrar", aviso: retorno.erro };
      }
      const s = await sessao();
      if (!s) return { tipo: "entrar" };
      const pendente = sessionStorage.getItem(CHAVE_SENHA_PENDENTE);
      if (pendente === "convite" || pendente === "recuperacao") return { tipo: "definir_senha", motivo: pendente };

      const { data: perfil, error } = await sb.from("perfis").select("*").eq("id", s.user.id).maybeSingle();
      if (error) throw traduzir(error);
      const fatores = await sb.auth.mfa.listFactors();
      const verificado = (fatores.data?.totp ?? []).find((f) => f.status === "verified");
      const aal = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
      if (verificado && aal.data?.currentLevel !== "aal2") return { tipo: "verificar_2fa", fatorId: verificado.id };
      if (!perfil || !perfil.ativo || !perfil.papel) {
        return { tipo: "sem_funcao", perfil: perfil ?? { id: s.user.id, nome: "", email: s.user.email ?? "", papel: null, loja_id: null, ativo: false, criado_em: "" } };
      }
      if (perfil.papel === "admin" && !verificado) return { tipo: "cadastrar_2fa", obrigatorio: true };
      return { tipo: "portal", perfil: perfil as Perfil, doisFatores: Boolean(verificado) };
    },

    aoMudarSessao(cb) {
      const { data } = sb.auth.onAuthStateChange((evento) => {
        if (evento === "SIGNED_IN" || evento === "SIGNED_OUT" || evento === "PASSWORD_RECOVERY" || evento === "MFA_CHALLENGE_VERIFIED") setTimeout(cb, 0);
      });
      return () => data.subscription.unsubscribe();
    },

    async entrar(email, senha) {
      const { error } = await sb.auth.signInWithPassword({ email: email.trim().toLowerCase(), password: senha });
      if (error) throw traduzir(error);
    },

    async sair() {
      sessionStorage.removeItem(CHAVE_SENHA_PENDENTE);
      await sb.auth.signOut();
    },

    async definirSenha(senha) {
      const { error } = await sb.auth.updateUser({ password: senha });
      if (error) throw traduzir(error);
      sessionStorage.removeItem(CHAVE_SENHA_PENDENTE);
    },

    async cadastrarTotp(): Promise<CadastroTotp> {
      // Cadastros que ficaram pela metade atrapalham um novo: removidos antes
      const atuais = await sb.auth.mfa.listFactors();
      for (const f of atuais.data?.all ?? []) {
        if (f.factor_type === "totp" && f.status !== "verified") await sb.auth.mfa.unenroll({ factorId: f.id });
      }
      const { data, error } = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: `Celular ${new Date().toLocaleDateString("pt-BR")} ${Date.now() % 10000}`, issuer: "Portal Legitt" });
      if (error) throw traduzir(error);
      return { fatorId: data.id, qr: data.totp.qr_code, segredo: data.totp.secret };
    },

    async confirmarTotp(fatorId, codigo) {
      const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: fatorId, code: codigo.replace(/\D/g, "") });
      if (error) throw traduzir(error);
    },

    async removerTotpPendente(fatorId) {
      await sb.auth.mfa.unenroll({ factorId: fatorId }).catch(() => undefined);
    },

    async resumo(): Promise<Resumo> {
      const linhas = await chamar<{ estado: Estado; quantidade: number }[]>(sb.rpc("resumo_solicitacoes"));
      const r = resumoVazio();
      for (const l of linhas ?? []) r[l.estado] = Number(l.quantidade);
      return r;
    },

    async solicitacoes(filtro) {
      let q = sb.from("solicitacoes")
        .select("id,numero,marca,categoria,estado,criado_em,cliente:clientes!solicitacoes_cliente_id_fkey(nome),loja:clientes!solicitacoes_loja_id_fkey(nome)")
        .order("criado_em", { ascending: false }).limit(200);
      if (filtro?.estado) q = q.eq("estado", filtro.estado);
      return (await chamar<Solicitacao[]>(q as never)) ?? [];
    },

    async clientes() {
      return (await chamar<Cliente[]>(sb.from("clientes").select("id,tipo,nome,instagram,email,criado_em").order("nome").limit(500))) ?? [];
    },

    async equipe() {
      return (await chamar<Perfil[]>(sb.from("perfis").select("*").order("nome"))) ?? [];
    },

    async avisos() {
      return (await chamar<Aviso[]>(sb.from("avisos").select("*").order("criado_em", { ascending: false }).limit(30))) ?? [];
    },

    async marcarAvisosLidos(ids) {
      if (!ids.length) return;
      await chamar(sb.from("avisos").update({ lido_em: new Date().toISOString() }).in("id", ids));
    },

    async registro() {
      return (await chamar<Registro[]>(sb.from("registro").select("*").order("id", { ascending: false }).limit(200))) ?? [];
    },

    async buscar(termo) {
      const t = limparTermo(termo);
      if (t.length < 2) return [];
      const numero = /^\d+$/.test(t) ? Number(t) : null;
      const [cli, sol, pes] = await Promise.all([
        sb.from("clientes").select("id,tipo,nome,instagram").or(`nome.ilike.*${t}*,instagram.ilike.*${t}*`).limit(8),
        numero !== null
          ? sb.from("solicitacoes").select("id,numero,marca,categoria,estado").eq("numero", numero).limit(8)
          : sb.from("solicitacoes").select("id,numero,marca,categoria,estado").or(`marca.ilike.*${t}*,categoria.ilike.*${t}*`).limit(8),
        sb.from("perfis").select("id,nome,email,papel").or(`nome.ilike.*${t}*,email.ilike.*${t}*`).limit(5),
      ]);
      const r: ResultadoBusca[] = [];
      for (const c of cli.data ?? []) {
        r.push({ tipo: c.tipo === "loja" ? "loja" : "cliente", id: c.id, titulo: c.nome, detalhe: c.tipo === "loja" ? "Loja parceira" : (c.instagram ? `@${String(c.instagram).replace(/^@/, "")}` : "Cliente"), link: `#/crm?id=${c.id}` });
      }
      for (const s of sol.data ?? []) {
        r.push({ tipo: "solicitacao", id: s.id, titulo: `Solicitação ${s.numero}`, detalhe: [s.marca, s.categoria].filter(Boolean).join(" · ") || "Sem marca", link: `#/fila?id=${s.id}` });
      }
      for (const p of pes.data ?? []) {
        r.push({ tipo: "pessoa", id: p.id, titulo: p.nome || p.email, detalhe: "Equipe", link: `#/administracao?id=${p.id}` });
      }
      return r;
    },

    async convidar(d) {
      return chamarFuncao({ acao: "convidar", ...d });
    },
    async alterarPessoa(d) {
      const r = await chamarFuncao<{ perfil: Perfil }>({ acao: "alterar", ...d });
      return r.perfil;
    },
    async linkSenha(id) {
      const r = await chamarFuncao<{ link: string }>({ acao: "link_senha", id });
      return r.link;
    },
    async zerarDoisFatores(id, motivo) {
      const r = await chamarFuncao<{ removidos: number }>({ acao: "zerar_2fa", id, motivo });
      return r.removidos;
    },
  };
  return api;
}

export type { Papel };
