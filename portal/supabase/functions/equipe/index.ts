// ============================================================================
// Função de servidor "equipe"
// Convida pessoas, muda função e loja, ativa e desativa, gera link para
// criar senha nova e zera a verificação em duas etapas.
// Só um administrador com a verificação em duas etapas concluída pode usar:
// quem decide isso é o próprio banco (papel_efetivo).
// ============================================================================
import { createClient } from "npm:@supabase/supabase-js@2";
import { CORS, Recusa, chave, resposta } from "../_comum/http.ts";

const URL_SB = Deno.env.get("SUPABASE_URL")!;
const PUBLICA = chave(["SUPABASE_ANON_KEY", "SUPABASE_PUBLISHABLE_KEYS"]);
const SECRETA = chave(["SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEYS"]);

const PAPEIS = ["admin", "autenticador", "atendimento", "loja"] as const;
type Papel = typeof PAPEIS[number];
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

const servidor = createClient(URL_SB, SECRETA, {
  auth: { persistSession: false, autoRefreshToken: false },
});

function papelValido(p: unknown): Papel {
  if (typeof p === "string" && (PAPEIS as readonly string[]).includes(p)) return p as Papel;
  throw new Recusa("Escolha uma função válida.");
}

function voltarPara(v: unknown): string | undefined {
  if (typeof v !== "string") return undefined;
  try {
    const u = new URL(v);
    return u.protocol === "https:" || u.hostname === "127.0.0.1" || u.hostname === "localhost"
      ? u.toString() : undefined;
  } catch {
    return undefined;
  }
}

async function alterar(quem: string, alvo: string, d: {
  nome?: string; papel: Papel | null; loja_id?: string | null; ativo: boolean; motivo?: string;
}) {
  const { data, error } = await servidor.rpc("equipe_alterar", {
    p_quem: quem, p_alvo: alvo, p_nome: d.nome ?? "", p_papel: d.papel,
    p_loja: d.papel === "loja" ? (d.loja_id ?? null) : null, p_ativo: d.ativo,
    p_motivo: d.motivo ?? "",
  });
  if (error) {
    const m = error.message || "";
    if (m.includes("administrador ativo")) throw new Recusa("O portal precisa de pelo menos um administrador ativo.");
    if (m.includes("loja_so_para_loja")) throw new Recusa("Escolha a loja parceira dessa pessoa.");
    if (m.includes("Loja parceira")) throw new Recusa("Loja parceira não encontrada.");
    if (m.includes("Pessoa não encontrada")) throw new Recusa("Pessoa não encontrada.", 404);
    throw error;
  }
  // Conta desativada não consegue nem renovar o login
  await servidor.auth.admin.updateUserById(alvo, { ban_duration: d.ativo ? "none" : "876000h" });
  return data;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return resposta({ erro: "Use POST." }, 405);
  try {
    const autorizacao = req.headers.get("Authorization") ?? "";
    if (!autorizacao.startsWith("Bearer ")) throw new Recusa("Entre no portal para continuar.", 401);

    // Quem está pedindo, visto pelo próprio banco (com as regras de permissão)
    const pessoa = createClient(URL_SB, PUBLICA, {
      global: { headers: { Authorization: autorizacao } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: usuario, error: erroUsuario } = await pessoa.auth.getUser(autorizacao.slice(7));
    if (erroUsuario || !usuario?.user) throw new Recusa("Sua sessão expirou. Entre de novo.", 401);
    const { data: papel } = await pessoa.rpc("papel_efetivo");
    if (papel !== "admin") {
      throw new Recusa("Só um administrador, com a verificação em duas etapas concluída, pode mudar a equipe.", 403);
    }
    const quem = usuario.user.id;

    const corpo = await req.json().catch(() => ({}));
    switch (corpo.acao) {
      case "convidar": {
        const email = String(corpo.email ?? "").trim().toLowerCase();
        const nome = String(corpo.nome ?? "").trim();
        if (!EMAIL.test(email)) throw new Recusa("Confira o e-mail.");
        if (!nome) throw new Recusa("Informe o nome da pessoa.");
        const papelNovo = papelValido(corpo.papel);
        if (papelNovo === "loja" && !corpo.loja_id) throw new Recusa("Escolha a loja parceira dessa pessoa.");

        const { data: existente } = await servidor.from("perfis").select("id").eq("email", email).maybeSingle();
        if (existente) {
          throw new Recusa("Já existe uma conta com esse e-mail. Use \"Link de senha\" na lista da equipe.");
        }
        const { data: link, error } = await servidor.auth.admin.generateLink({
          type: "invite", email,
          options: { data: { nome }, redirectTo: voltarPara(corpo.voltar) },
        });
        if (error) {
          if (/already|registered|exists/i.test(error.message)) {
            throw new Recusa("Já existe uma conta com esse e-mail. Use \"Link de senha\" na lista da equipe.");
          }
          throw error;
        }
        const perfil = await alterar(quem, link.user.id, {
          nome, papel: papelNovo, loja_id: corpo.loja_id ?? null, ativo: true,
          motivo: "Convite",
        });
        return resposta({ perfil, link: link.properties.action_link });
      }
      case "alterar": {
        const alvo = String(corpo.id ?? "");
        if (!alvo) throw new Recusa("Pessoa não encontrada.", 404);
        const papelNovo = corpo.papel === null ? null : papelValido(corpo.papel);
        const ativo = Boolean(corpo.ativo) && papelNovo !== null;
        if (alvo === quem && !ativo) throw new Recusa("Você não pode desativar a própria conta.");
        const perfil = await alterar(quem, alvo, {
          nome: corpo.nome, papel: papelNovo, loja_id: corpo.loja_id ?? null, ativo,
          motivo: String(corpo.motivo ?? ""),
        });
        return resposta({ perfil });
      }
      case "link_senha": {
        const alvo = String(corpo.id ?? "");
        const { data: u, error: e1 } = await servidor.auth.admin.getUserById(alvo);
        if (e1 || !u?.user?.email) throw new Recusa("Pessoa não encontrada.", 404);
        const { data: link, error } = await servidor.auth.admin.generateLink({
          type: "recovery", email: u.user.email,
          options: { redirectTo: voltarPara(corpo.voltar) },
        });
        if (error) throw error;
        await servidor.rpc("registrar", {
          p_acao: "equipe.link_senha", p_alvo: u.user.email, p_antes: null, p_depois: null,
          p_motivo: "", p_quem: quem,
        });
        return resposta({ link: link.properties.action_link });
      }
      case "zerar_2fa": {
        const alvo = String(corpo.id ?? "");
        if (alvo === quem) throw new Recusa("Para trocar o seu próprio celular, peça a outro administrador.");
        const { data: u, error: e1 } = await servidor.auth.admin.getUserById(alvo);
        if (e1 || !u?.user) throw new Recusa("Pessoa não encontrada.", 404);
        const fatores = u.user.factors ?? [];
        for (const f of fatores) {
          const { error } = await servidor.auth.admin.mfa.deleteFactor({ userId: alvo, id: f.id });
          if (error) throw error;
        }
        await servidor.rpc("registrar", {
          p_acao: "equipe.zerar_2fa", p_alvo: u.user.email ?? alvo, p_antes: { fatores: fatores.length },
          p_depois: { fatores: 0 }, p_motivo: String(corpo.motivo ?? ""), p_quem: quem,
        });
        return resposta({ removidos: fatores.length });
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
