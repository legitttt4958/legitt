// Implementação de verdade: Supabase (login, banco com permissões, funções de servidor)
import { createClient, FunctionsHttpError, type SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_CHAVE, SUPABASE_URL } from "../config";
import { ErroPortal, resumoVazio, type Backend } from "./backend";
import type { ConsultaSite, CorrecaoCertificado,
  Aviso, Certificado, Cliente, Estado, Etapa, EventoSolicitacao, FotoSolicitacao, Papel, Perfil, Registro, Regras, Resumo, ResultadoBusca,
  ResultadoImportacao, Solicitacao,
} from "./tipos";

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
  localStorage.setItem(CHAVE_SENHA_PENDENTE, retorno.tipo === "invite" ? "convite" : "recuperacao");
}

function traduzir(e: unknown): Error {
  if (e instanceof ErroPortal) return e;
  const m = (e as { message?: string })?.message ?? String(e);
  const cod = (e as { code?: string })?.code ?? "";
  if (/Invalid login credentials/i.test(m)) return new ErroPortal("E-mail ou senha incorretos.");
  if (/banned|user_banned/i.test(m + cod)) return new ErroPortal("Este acesso foi desativado. Fale com um administrador.");
  if (/weak|Password should/i.test(m + cod)) return new ErroPortal("Senha fraca. Use pelo menos 10 caracteres, misturando letras e números.");
  if (/same_password|should be different/i.test(m + cod)) return new ErroPortal("A senha nova precisa ser diferente da anterior.");
  if (/Failed to fetch|NetworkError|fetch failed|Load failed/i.test(m)) return new ErroPortal("Sem conexão com o servidor. Confira a internet e tente de novo.");
  if (/JWT expired|session.*missing|Auth session missing/i.test(m)) return new ErroPortal("Sua sessão expirou. Entre de novo.");
  if (/rate limit|too many/i.test(m)) return new ErroPortal("Muitas tentativas seguidas. Espere um pouco e tente de novo.");
  // Mensagens que o próprio banco escreve em português (funções do portal)
  if (["22023", "55000", "P0001"].includes(cod) || (cod === "42501" && /^Só /.test(m))) return new ErroPortal(m);
  if (/não pode ser (alterado|apagado)/.test(m)) return new ErroPortal(m);
  if (cod === "PGRST202") return new ErroPortal("Falta aplicar a atualização do banco no Supabase para usar isto.");
  if (/clientes_instagram_unico/.test(m)) return new ErroPortal("Já existe um cadastro com esse @. Junte os dois cadastros.");
  if (/already exists|Duplicate/i.test(m)) return new ErroPortal("A imagem deste certificado já foi guardada.");
  if (/row-level security|Unauthorized|403/i.test(m)) return new ErroPortal("Sem permissão para isso.");
  return new ErroPortal("Algo deu errado. Tente de novo em instantes.");
}

async function chamar<T>(p: PromiseLike<{ data: T | null; error: unknown }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw traduzir(error);
  return data as T;
}

/** O banco devolve no máximo 1000 linhas por vez: busca em partes até o fim. */
async function todas<T>(parte: (de: number, ate: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const r: T[] = [];
  for (;;) {
    const l = (await chamar<T[]>(parte(r.length, r.length + 999) as never)) ?? [];
    r.push(...l);
    if (l.length < 1000) return r;
  }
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
    if (evento === "PASSWORD_RECOVERY") localStorage.setItem(CHAVE_SENHA_PENDENTE, "recuperacao");
  });

  async function chamarFuncao<T>(corpo: Record<string, unknown>, funcao = "equipe"): Promise<T> {
    const { data, error } = await sb.functions.invoke(funcao, { body: { ...corpo, voltar: window.location.origin + window.location.pathname } });
    if (error) {
      if (error instanceof FunctionsHttpError) {
        const j = await error.context.json().catch(() => null);
        throw new ErroPortal(j?.erro ?? "Não foi possível concluir.");
      }
      throw traduzir(error);
    }
    return data as T;
  }

  const CAMPOS_SOL = "*,cliente:clientes!solicitacoes_cliente_id_fkey(nome),loja:clientes!solicitacoes_loja_id_fkey(nome)";
  const normalizar = (x: Solicitacao): Solicitacao => ({ ...x, valor: Number(x.valor), conferencia: x.conferencia ?? {} });

  // Links das fotos valem 1 h; reaproveitar evita baixar as mesmas fotos a cada atualização
  const links = new Map<string, { url: string; ate: number }>();
  async function linksDasFotos(caminhos: string[]) {
    const novos = [...new Set(caminhos)].filter((c) => (links.get(c)?.ate ?? 0) < Date.now());
    for (let i = 0; i < novos.length; i += 200) {
      const { data } = await sb.storage.from("fotos").createSignedUrls(novos.slice(i, i + 200), 3600);
      for (const l of data ?? []) if (l.path && l.signedUrl) links.set(l.path, { url: l.signedUrl, ate: Date.now() + 50 * 60_000 });
    }
    return (c: string) => links.get(c)?.url;
  }

  /** Primeira foto de cada solicitação, com link temporário, para os cartões da fila. */
  async function comCapa(lista: Solicitacao[]) {
    if (!lista.length) return;
    const partes: string[][] = [];
    for (let i = 0; i < lista.length; i += 100) partes.push(lista.slice(i, i + 100).map((s) => s.id));
    const data = (await Promise.all(partes.map((ids) => todas<{ solicitacao_id: string; caminho: string; rotulo: string; ok: boolean }>((a, b) =>
      sb.from("solicitacao_fotos").select("solicitacao_id,caminho,rotulo,ok,criado_em").in("solicitacao_id", ids).order("criado_em").order("id").range(a, b))))).flat();
    const primeira = new Map<string, string>();
    const aprovadas = new Map<string, string[]>();
    for (const f of data) {
      if (!primeira.has(f.solicitacao_id)) primeira.set(f.solicitacao_id, f.caminho);
      if (f.ok && f.rotulo) aprovadas.set(f.solicitacao_id, [...(aprovadas.get(f.solicitacao_id) ?? []), f.rotulo]);
    }
    for (const s of lista) s.fotos_ok = aprovadas.get(s.id) ?? [];
    if (!primeira.size) return;
    const url = await linksDasFotos([...primeira.values()]);
    for (const s of lista) { const c = primeira.get(s.id); s.capa = c ? url(c) ?? null : null; }
  }

  /** Nome da imagem: "<número>.jpg", ou o nome antigo quando o número foi corrigido. */
  const arquivoDe = async (id: string) => {
    const c = await chamar<{ arquivo?: string | null } | null>(sb.from("certificados").select("*").eq("id", id).maybeSingle());
    return c?.arquivo || `${id}.jpg`;
  };

  const api: Backend = {
    demo: false,

    async etapa(): Promise<Etapa> {
      if (retorno && "erro" in retorno && !enderecoLimpo) {
        await sessao();
        return { tipo: "entrar", aviso: retorno.erro };
      }
      const s = await sessao();
      if (!s) return { tipo: "entrar" };
      const pendente = localStorage.getItem(CHAVE_SENHA_PENDENTE);
      if (pendente === "convite" || pendente === "recuperacao") return { tipo: "definir_senha", motivo: pendente };

      const { data: perfil, error } = await sb.from("perfis").select("*").eq("id", s.user.id).maybeSingle();
      if (error) throw traduzir(error);
      if (!perfil || !perfil.ativo || !perfil.papel) {
        return { tipo: "sem_funcao", perfil: perfil ?? { id: s.user.id, nome: "", email: s.user.email ?? "", papel: null, loja_id: null, ativo: false, criado_em: "" } };
      }
      return { tipo: "portal", perfil: perfil as Perfil };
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
      localStorage.removeItem(CHAVE_SENHA_PENDENTE);
    },

    async sair() {
      localStorage.removeItem(CHAVE_SENHA_PENDENTE);
      await sb.auth.signOut({ scope: "local" }); // só neste aparelho; funciona sem internet
    },

    async definirSenha(senha) {
      const { error } = await sb.auth.updateUser({ password: senha });
      if (error) throw traduzir(error);
      localStorage.removeItem(CHAVE_SENHA_PENDENTE);
    },

    async resumo(): Promise<Resumo> {
      const linhas = await chamar<{ estado: Estado; quantidade: number }[]>(sb.rpc("resumo_solicitacoes"));
      const r = resumoVazio();
      for (const l of linhas ?? []) r[l.estado] = Number(l.quantidade);
      return r;
    },

    async solicitacoes(filtro) {
      const consulta = () => {
        let q = sb.from("solicitacoes").select(CAMPOS_SOL).order("criado_em", { ascending: false }).order("id");
        if (filtro?.estado) q = q.eq("estado", filtro.estado);
        if (filtro?.abertas) q = q.in("estado", ["recebida", "na_fila", "em_analise", "aguardando_cliente", "emitida"]);
        return q;
      };
      // abertas: todas (as mais antigas são as mais urgentes); histórico: as 300 mais recentes
      const lista = (filtro?.abertas ? await todas<Solicitacao>((a, b) => consulta().range(a, b) as never)
        : (await chamar<Solicitacao[]>(consulta().limit(300) as never)) ?? []).map(normalizar);
      await comCapa(lista);
      return lista;
    },

    // ------------------------------------------------------------ Operação
    async agora() {
      const antes = Date.now();
      const t = await chamar<string>(sb.rpc("agora"));
      // metade da ida e volta: a hora do servidor no instante em que a resposta chegou
      return new Date(t).getTime() + (Date.now() - antes) / 2;
    },
    async regras() {
      const r = await chamar<Regras>(sb.from("regras").select("prazo_minutos,aviso_minutos,precos,fotos,foto_lado_minimo,foto_nitidez_min,email_assunto,email_mensagem").eq("id", 1).single());
      return { ...r, foto_nitidez_min: Number(r.foto_nitidez_min) };
    },
    async solicitacao(id) {
      const s = await chamar<Solicitacao | null>(sb.from("solicitacoes").select(CAMPOS_SOL).eq("id", id).maybeSingle() as never);
      return s ? normalizar(s) : null;
    },
    async fotosSolicitacao(id) {
      const fotos = (await chamar<Omit<FotoSolicitacao, "url">[]>(sb.from("solicitacao_fotos").select("*").eq("solicitacao_id", id).order("criado_em"))) ?? [];
      if (!fotos.length) return [];
      const url = await linksDasFotos(fotos.map((f) => f.caminho));
      return fotos.map((f) => ({ ...f, url: url(f.caminho) ?? "" }));
    },
    async eventosSolicitacao(id) {
      return (await chamar<EventoSolicitacao[]>(sb.from("solicitacao_eventos").select("id,quando,quem_nome,tipo,texto").eq("solicitacao_id", id).order("quando"))) ?? [];
    },
    async fotosFaltando(id) {
      return (await chamar<string[]>(sb.rpc("fotos_faltando", { p_sol: id }))) ?? [];
    },
    async criarSolicitacao(p) {
      return normalizar(await chamar<Solicitacao>(sb.rpc("criar_solicitacao", { p })));
    },
    async enviarFoto(sol, jpeg, info) {
      const caminho = `${sol}/${crypto.randomUUID()}.jpg`;
      const up = await sb.storage.from("fotos").upload(caminho, jpeg, { contentType: "image/jpeg", upsert: false });
      if (up.error) throw traduzir(up.error);
      const f = await chamar<Omit<FotoSolicitacao, "url">>(sb.rpc("adicionar_foto", {
        p_sol: sol, p_caminho: caminho, p_rotulo: info.rotulo, p_largura: info.largura, p_altura: info.altura, p_nitidez: info.nitidez, p_ok: info.ok,
      }));
      const { data } = await sb.storage.from("fotos").createSignedUrl(caminho, 3600);
      return { ...f, url: data?.signedUrl ?? "" };
    },
    async removerFoto(f) {
      await chamar(sb.rpc("remover_foto", { p_foto: f.id }));
      await sb.storage.from("fotos").remove([f.caminho]);
    },
    async confirmarPagamento(id) { return normalizar(await chamar<Solicitacao>(sb.rpc("confirmar_pagamento", { p_sol: id }))); },
    async assumir(id) { return normalizar(await chamar<Solicitacao>(sb.rpc("assumir", { p_sol: id }))); },
    async devolver(id, motivo) { return normalizar(await chamar<Solicitacao>(sb.rpc("devolver", { p_sol: id, p_motivo: motivo ?? "" }))); },
    async pedirFotos(id, texto) { return normalizar(await chamar<Solicitacao>(sb.rpc("pedir_fotos", { p_sol: id, p_texto: texto }))); },
    async retomar(id) { return normalizar(await chamar<Solicitacao>(sb.rpc("retomar", { p_sol: id }))); },
    async priorizar(id, prioridade, motivo) { return normalizar(await chamar<Solicitacao>(sb.rpc("priorizar", { p_sol: id, p_prioridade: prioridade, p_motivo: motivo }))); },
    async cancelarSolicitacao(id, motivo) { return normalizar(await chamar<Solicitacao>(sb.rpc("cancelar_solicitacao", { p_sol: id, p_motivo: motivo }))); },
    async anotar(id, texto) { await chamar(sb.rpc("anotar", { p_sol: id, p_texto: texto })); },
    async salvarConferencia(id, c) { await chamar(sb.rpc("salvar_conferencia", { p_sol: id, p: c })); },
    async mudarMensagemEntrega(assunto, mensagem) {
      await chamar(sb.rpc("mudar_mensagem_entrega", { p_assunto: assunto, p_mensagem: mensagem }));
    },
    aoMudarOperacao(cb) {
      let t: ReturnType<typeof setTimeout> | null = null;
      const avisar = () => { if (t) clearTimeout(t); t = setTimeout(cb, 250); };
      const canal = sb.channel(`operacao-${Math.random().toString(36).slice(2)}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "solicitacoes" }, avisar)
        .on("postgres_changes", { event: "*", schema: "public", table: "solicitacao_fotos" }, avisar)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "solicitacao_eventos" }, avisar)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "avisos" }, avisar)
        .subscribe();
      // ao voltar para o aplicativo (tela desligada, outra aba), confere de novo
      const visivel = () => { if (document.visibilityState === "visible") avisar(); };
      document.addEventListener("visibilitychange", visivel);
      return () => { if (t) clearTimeout(t); document.removeEventListener("visibilitychange", visivel); void sb.removeChannel(canal); };
    },

    async clientes() {
      return todas<Cliente>((a, b) => sb.from("clientes").select("id,tipo,nome,instagram,email,observacoes,criado_em").order("nome").order("id").range(a, b));
    },
    async salvarCliente(id, d) {
      const r = await chamar<{ id: string }[]>(sb.from("clientes").update(d).eq("id", id).select("id"));
      if (!r?.length) throw new ErroPortal("Sem permissão para isso.");
    },
    async juntarClientes(de, para) { await chamar(sb.rpc("juntar_clientes", { p_de: de, p_para: para })); },
    async consultas() {
      const { data, error } = await sb.from("consultas").select("id,quando,numero,certificado_id,resultado").order("quando", { ascending: false }).limit(500);
      if (error && ["42P01", "PGRST205"].includes(error.code)) throw new ErroPortal("Falta rodar a atualização do banco no Supabase (site público).");
      if (error) throw traduzir(error);
      return data as ConsultaSite[];
    },
    async historico() {
      const ler = (campos: string) => todas<Certificado>((a, b) => sb.from("certificados").select(campos).order("emissao", { ascending: false }).order("id").range(a, b));
      // sem o conteúdo do desenho, que é pesado; banco ainda sem a atualização: lê tudo
      return ler("id,codigo,veredito,marca,modelo,categoria,titular,autenticador,emissao,origem,loja_id,cliente_id,valor,email_cliente,enviado_em,enviado_para,emitido_por,criado_em")
        .catch((e) => { if (e instanceof ErroPortal && /internet|sessão/.test(e.message)) throw e; return ler("*"); });
    },
    async definirValor(cert, valor) { await chamar(sb.rpc("definir_valor", { p_cert: cert, p_valor: valor })); },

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
      const t = limparTermo(termo).replace(/^[@#]+/, "");
      if (t.length < 2) return [];
      const numero = /^\d+$/.test(t) ? Number(t) : null;
      const [cli, sol, pes, cer] = await Promise.all([
        sb.from("clientes").select("id,tipo,nome,instagram").or(`nome.ilike.*${t}*,instagram.ilike.*${t}*`).limit(8),
        numero !== null
          ? sb.from("solicitacoes").select("id,numero,marca,categoria,estado").eq("numero", numero).limit(8)
          : sb.from("solicitacoes").select("id,numero,marca,categoria,estado").or(`marca.ilike.*${t}*,categoria.ilike.*${t}*`).limit(8),
        sb.from("perfis").select("id,nome,email,papel").or(`nome.ilike.*${t}*,email.ilike.*${t}*`).limit(5),
        sb.from("certificados").select("id,marca,modelo,titular,veredito").or(`id.ilike.*${t}*,marca.ilike.*${t}*,titular.ilike.*${t}*,codigo.ilike.*${t}*`).order("criado_em", { ascending: false }).limit(8),
      ]);
      const falha = [cli, sol, pes, cer].find((x) => x.error);
      if (falha) throw traduzir(falha.error);
      const r: ResultadoBusca[] = [];
      for (const c of cli.data ?? []) {
        r.push({ tipo: c.tipo === "loja" ? "loja" : "cliente", id: c.id, titulo: c.nome, detalhe: c.tipo === "loja" ? "Loja parceira" : (c.instagram ? `@${String(c.instagram).replace(/^@/, "")}` : "Cliente"), link: `#/crm?id=${c.id}` });
      }
      for (const s of sol.data ?? []) {
        r.push({ tipo: "solicitacao", id: s.id, titulo: `Solicitação ${s.numero}`, detalhe: [s.marca, s.categoria].filter(Boolean).join(" · ") || "Sem marca", link: `#/fila?id=${s.id}` });
      }
      for (const c of cer.data ?? []) {
        r.push({ tipo: "certificado", id: c.id, titulo: c.id, detalhe: [c.marca, c.modelo, c.titular].filter(Boolean).join(" · "), link: `#/autenticacoes?id=${encodeURIComponent(c.id)}` });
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

    // ------------------------------------------------------------ Certificados
    async certificados(filtro) {
      let q = sb.from("certificados").select("*").order("criado_em", { ascending: false }).limit(300);
      const t = limparTermo(filtro?.termo ?? "");
      if (t.length >= 2) q = q.or(`id.ilike.*${t}*,marca.ilike.*${t}*,modelo.ilike.*${t}*,titular.ilike.*${t}*,codigo.ilike.*${t}*,autenticador.ilike.*${t}*`);
      if (filtro?.veredito) q = q.eq("veredito", filtro.veredito);
      return (await chamar<Certificado[]>(q)) ?? [];
    },
    async certificado(id) {
      return chamar<Certificado | null>(sb.from("certificados").select("*").eq("id", id).maybeSingle());
    },
    async imagemCertificado(id) {
      const { data, error } = await sb.storage.from("certificados").download(await arquivoDe(id));
      if (error || !data) {
        // não existe: null; falha de internet: erro, para poder tentar de novo
        const st = Number((error as { status?: number; statusCode?: string } | null)?.status ?? (error as { statusCode?: string } | null)?.statusCode);
        if (st === 400 || st === 404) return null;
        throw traduzir(error);
      }
      return URL.createObjectURL(data);
    },
    async emitir(p) {
      return chamar<Certificado>(sb.rpc("emitir_certificado", { p }));
    },
    async enviarImagem(id, jpeg) {
      const { error } = await sb.storage.from("certificados").upload(await arquivoDe(id), jpeg, { contentType: "image/jpeg", upsert: false });
      if (error) throw traduzir(error);
    },
    async corrigirCertificado(id, p: CorrecaoCertificado) {
      return chamar<Certificado>(sb.rpc("corrigir_certificado", { p_id: id, p }));
    },
    async apagarCertificado(id) {
      const arquivo = await chamar<string>(sb.rpc("apagar_certificado", { p_id: id }));
      // o certificado já saiu; se a imagem não sair agora, ela fica sem dono e sem link
      await sb.storage.from("certificados").remove([arquivo]).catch(() => undefined);
    },
    async marcarEnviado(id, para) { await chamar(sb.rpc("marcar_enviado", { p_cert: id, p_para: para })); },
    async chaveGuardada() {
      return Boolean(await chamar<boolean>(sb.rpc("chave_guardada")));
    },
    async guardarChave(chave, numero, codigo) {
      await chamar(sb.rpc("guardar_chave", { p_chave: chave, p_numero: numero ?? null, p_codigo: codigo ?? null }));
    },
    async importarCertificados(lista, simular) {
      return chamar<ResultadoImportacao>(sb.rpc("importar_certificados", { p_lista: lista, p_simular: simular }));
    },
  };
  return api;
}

export type { Papel };
