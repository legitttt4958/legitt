// Administração: equipe, certificados (chave, e-mail de entrega, importação) e histórico de ações
import { useEffect, useMemo, useRef, useState } from "react";
import { Botao, Campo, Carregando, ErroTela, Etiqueta, Faixa, Janela, Selecao, Tabela, Vazio, useTorrada } from "../ui/componentes";
import { usePortal, useCarregar } from "../app/contexto";
import { irPara, type Rota } from "../app/rota";
import { NOME_PAPEL, type Cliente, type Papel, type Perfil, type Registro } from "../dados/tipos";
import { CabecaPagina } from "./Abas";
import { ChaveAssinatura, Integracoes, TrazerDoApp } from "./AdminCertificados";

const PAPEIS: Papel[] = ["admin", "autenticador", "atendimento", "loja"];
const DESCRICAO_PAPEL: Record<Papel, string> = {
  admin: "Tudo, inclusive financeiro e equipe.",
  autenticador: "Fila, análise, emissão, autenticações e o próprio desempenho.",
  atendimento: "Solicitações, CRM, reenvio de certificado e confirmação de pagamento.",
  loja: "Envia peças e vê só as próprias solicitações e certificados.",
};

async function copiar(texto: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(texto); return true; } catch {
    const t = document.createElement("textarea");
    t.value = texto; t.style.position = "fixed"; t.style.opacity = "0";
    document.body.appendChild(t); t.select();
    const ok = document.execCommand("copy"); t.remove(); return ok;
  }
}

function CaixaLink({ link, texto }: { link: string; texto: string }) {
  const avisar = useTorrada();
  return (
    <div className="coluna">
      <Faixa tom="ok">{texto}</Faixa>
      <Campo rotulo="Link" value={link} readOnly onFocus={(e) => e.currentTarget.select()} />
      <Botao variante="principal" icone="copiar" onClick={() => void copiar(link).then((ok) => avisar(ok ? "Link copiado." : "Não deu para copiar. Selecione o link e copie.", !ok))}>Copiar link</Botao>
    </div>
  );
}

function SeletorLoja({ lojas, valor, mudar }: { lojas: Cliente[]; valor: string; mudar: (v: string) => void }) {
  return (
    <Selecao rotulo="Loja parceira" value={valor} onChange={(e) => mudar(e.target.value)} required>
      <option value="">Escolha a loja</option>
      {lojas.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}
    </Selecao>
  );
}

function JanelaConvite({ aberta, fechar, lojas, aoConvidar }: { aberta: boolean; fechar: () => void; lojas: Cliente[]; aoConvidar: () => void }) {
  const { api } = usePortal();
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [papel, setPapel] = useState<Papel>("autenticador");
  const [loja, setLoja] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [linkPronto, setLinkPronto] = useState<string | null>(null);
  useEffect(() => { if (aberta) { setNome(""); setEmail(""); setPapel("autenticador"); setLoja(""); setErro(null); setLinkPronto(null); } }, [aberta]);
  const emailOk = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim());
  const pronto = nome.trim() && emailOk && (papel !== "loja" || loja);
  const enviar = async () => {
    setErro(null); setOcupado(true);
    try {
      const r = await api.convidar({ nome: nome.trim(), email: email.trim(), papel, loja_id: papel === "loja" ? loja : null });
      setLinkPronto(r.link);
      aoConvidar();
    } catch (e) { setErro((e as Error).message); } finally { setOcupado(false); }
  };
  return (
    <Janela titulo={linkPronto ? "Convite pronto" : "Convidar pessoa"} aberta={aberta} fechar={fechar}
      pe={linkPronto ? <Botao onClick={fechar}>Concluir</Botao> : <><Botao onClick={fechar}>Cancelar</Botao><Botao variante="principal" onClick={() => void enviar()} carregando={ocupado} disabled={!pronto}>Gerar convite</Botao></>}>
      {linkPronto ? (
        <CaixaLink link={linkPronto} texto={`Envie este link para ${nome.trim()} pelo direct do Instagram. Ele funciona uma vez e vale por 24 horas. Ao abrir, a pessoa cria a própria senha.`} />
      ) : (
        <form className="formulario" onSubmit={(e) => { e.preventDefault(); if (pronto) void enviar(); }} noValidate>
          <Campo rotulo="Nome" value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="off" data-foco-inicial />
          <Campo rotulo="E-mail" type="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off"
            erro={email && !emailOk ? "Confira o e-mail." : null} ajuda="A pessoa entra no aplicativo com este e-mail." />
          <Selecao rotulo="Função" value={papel} onChange={(e) => setPapel(e.target.value as Papel)} ajuda={DESCRICAO_PAPEL[papel]}>
            {PAPEIS.map((p) => <option key={p} value={p}>{NOME_PAPEL[p]}</option>)}
          </Selecao>
          {papel === "loja" && <SeletorLoja lojas={lojas} valor={loja} mudar={setLoja} />}
          {erro && <Faixa tom="erro">{erro}</Faixa>}
        </form>
      )}
    </Janela>
  );
}

function JanelaPessoa({ pessoa, fechar, lojas, aoMudar }: { pessoa: Perfil | null; fechar: () => void; lojas: Cliente[]; aoMudar: () => void }) {
  const { api, perfil: eu } = usePortal();
  const avisar = useTorrada();
  const [papel, setPapel] = useState<Papel>("autenticador");
  const [loja, setLoja] = useState("");
  const [ativo, setAtivo] = useState(true);
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<"" | "salvar" | "link">("");
  const [linkSenha, setLinkSenha] = useState<string | null>(null);
  useEffect(() => {
    if (pessoa) {
      setPapel(pessoa.papel ?? "autenticador"); setLoja(pessoa.loja_id ?? ""); setAtivo(pessoa.ativo || !pessoa.papel);
      setMotivo(""); setErro(null); setLinkSenha(null);
    }
  }, [pessoa]);
  if (!pessoa) return null;
  const souEu = pessoa.id === eu.id;
  const mudou = papel !== pessoa.papel || ativo !== pessoa.ativo || (papel === "loja" && loja !== (pessoa.loja_id ?? ""));
  const executar = async (qual: "salvar" | "link") => {
    setErro(null); setOcupado(qual);
    try {
      if (qual === "salvar") {
        await api.alterarPessoa({ id: pessoa.id, papel, loja_id: papel === "loja" ? loja : null, ativo, motivo: motivo.trim() });
        avisar("Alteração salva.");
        aoMudar(); fechar();
      } else {
        setLinkSenha(await api.linkSenha(pessoa.id));
      }
    } catch (e) { setErro((e as Error).message); } finally { setOcupado(""); }
  };
  return (
    <Janela titulo={pessoa.nome || pessoa.email} aberta={Boolean(pessoa)} fechar={fechar}
      pe={<><Botao onClick={fechar}>Fechar</Botao><Botao variante="principal" onClick={() => void executar("salvar")} carregando={ocupado === "salvar"} disabled={!mudou || (papel === "loja" && !loja)}>Salvar</Botao></>}>
      <p className="secundario pequeno">{pessoa.email}</p>
      <Selecao rotulo="Função" value={papel} onChange={(e) => setPapel(e.target.value as Papel)} ajuda={DESCRICAO_PAPEL[papel]} disabled={souEu}>
        {PAPEIS.map((p) => <option key={p} value={p}>{NOME_PAPEL[p]}</option>)}
      </Selecao>
      {papel === "loja" && <SeletorLoja lojas={lojas} valor={loja} mudar={setLoja} />}
      <label className="linha" style={{ minHeight: 44, cursor: souEu ? "not-allowed" : "pointer" }}>
        <input type="checkbox" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} disabled={souEu} style={{ width: 20, height: 20, accentColor: "#F5F5F2" }} />
        <span>Acesso ativo</span>
      </label>
      {!ativo && pessoa.ativo && <Faixa tom="atencao">Ao salvar, a pessoa perde o acesso na hora, mesmo com o aplicativo aberto.</Faixa>}
      {souEu && <p className="pequeno secundario">Você não pode mudar a sua própria função nem desativar a própria conta.</p>}
      <Campo rotulo="Motivo (fica no histórico)" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Opcional" />
      {erro && <Faixa tom="erro">{erro}</Faixa>}
      <hr className="separador" />
      {linkSenha ? (
        <CaixaLink link={linkSenha} texto="Envie este link para a pessoa pelo direct do Instagram. Ele funciona uma vez e vale por 24 horas." />
      ) : (
        <div className="coluna" style={{ gap: 8 }}>
          <span className="rotulo">Acesso</span>
          <Botao icone="chave" onClick={() => void executar("link")} carregando={ocupado === "link"}>Gerar link de senha nova</Botao>
        </div>
      )}
    </Janela>
  );
}

function Equipe({ destaque }: { destaque: string | null }) {
  const { api } = usePortal();
  const equipe = useCarregar(() => api.equipe(), [api]);
  const clientes = useCarregar(() => api.clientes(), [api]);
  const lojas = useMemo(() => (clientes.dados ?? []).filter((c) => c.tipo === "loja"), [clientes.dados]);
  const [convite, setConvite] = useState(false);
  const [editando, setEditando] = useState<Perfil | null>(null);
  const visto = useRef<string | null>(null);
  const nomeLoja = (id: string | null) => lojas.find((l) => l.id === id)?.nome ?? "";
  useEffect(() => {
    if (!destaque) { visto.current = null; return; }
    if (!equipe.dados || visto.current === destaque) return;
    visto.current = destaque; // abre uma vez só, mesmo quando a lista recarrega
    setEditando(equipe.dados.find((p) => p.id === destaque) ?? null);
  }, [destaque, equipe.dados]);
  return (
    <section className="coluna" aria-labelledby="t-equipe">
      <div className="cabeca-pagina">
        <div>
          <h2 id="t-equipe" style={{ fontSize: 18, fontWeight: 600 }}>Equipe</h2>
          <p className="subtitulo">O acesso é só por convite. Cada pessoa vê apenas o que a função permite.</p>
        </div>
        <Botao variante="principal" icone="nova" onClick={() => setConvite(true)}>Convidar pessoa</Botao>
      </div>
      {equipe.carregando && !equipe.dados ? <Carregando linhas={3} /> : equipe.erro ? <ErroTela texto={equipe.erro} tentar={equipe.recarregar} />
        : equipe.dados!.length === 0 ? <Vazio icone="pessoas" titulo="Ninguém na equipe ainda" />
        : <Tabela<Perfil> rotulo="Equipe" linhas={equipe.dados!} chave={(p) => p.id} colunas={[
            { titulo: "Pessoa", principal: true, celula: (p) => (
              <span className="coluna" style={{ gap: 0, alignItems: "flex-start" }}>
                <span>{p.nome || "Sem nome"}</span>
                <span className="pequeno secundario">{p.email}</span>
              </span>) },
            { titulo: "Função", celula: (p) => p.papel ? <span>{NOME_PAPEL[p.papel]}{p.papel === "loja" && nomeLoja(p.loja_id) ? <span className="secundario"> · {nomeLoja(p.loja_id)}</span> : null}</span> : <span className="secundario">Sem função</span> },
            { titulo: "Situação", celula: (p) => p.ativo ? <Etiqueta tom="ok">Ativo</Etiqueta> : <Etiqueta tom="neutra" icone={null}>Sem acesso</Etiqueta> },
            { titulo: "Ações", acoes: true, celula: (p) => <Botao tamanho="pequeno" onClick={() => setEditando(p)} aria-label={`Editar ${p.nome || p.email}`}>Editar</Botao> },
          ]} />}
      <JanelaConvite aberta={convite} fechar={() => setConvite(false)} lojas={lojas} aoConvidar={() => void equipe.recarregar()} />
      <JanelaPessoa pessoa={editando} fechar={() => { setEditando(null); if (destaque) irPara("administracao"); }} lojas={lojas} aoMudar={() => void equipe.recarregar()} />
    </section>
  );
}

function descrever(r: Registro): string {
  const nomePapel = (p: unknown) => (typeof p === "string" && p in NOME_PAPEL ? NOME_PAPEL[p as Papel] : "sem função");
  switch (r.acao) {
    case "equipe.primeiro_admin": return "Primeira conta do aplicativo: administrador";
    case "equipe.link_senha": return "Gerou link de senha nova";
    case "equipe.alteracao": {
      const a = r.antes ?? {}, d = r.depois ?? {};
      const partes: string[] = [];
      if (a.papel !== d.papel) partes.push(`Função: ${nomePapel(a.papel)} → ${nomePapel(d.papel)}`);
      if (a.ativo !== d.ativo) partes.push(d.ativo ? "Acesso ativado" : "Acesso desativado");
      if (a.loja_id !== d.loja_id && d.papel === "loja") partes.push("Loja alterada");
      if (a.nome !== d.nome && d.nome) partes.push(`Nome: ${String(d.nome)}`);
      return partes.join(" · ") || "Perfil alterado";
    }
    case "certificado.emitir": return "Emitiu um certificado";
    case "certificado.importar": return `Trouxe ${r.alvo ?? "certificados"} do aplicativo antigo`;
    case "certificado.corrigir": return `Corrigiu os dados do certificado ${r.alvo ?? ""}`;
    case "certificado.apagar": return `Apagou o certificado ${r.alvo ?? ""}`;
    case "certificado.enviar": return "Marcou o certificado como enviado";
    case "certificado.arquivar": return "Guardou o certificado no Google Drive";
    case "chave.guardar": return "Guardou a chave de assinatura";
    case "chave.trocar": return "Trocou a chave de assinatura";
    case "gmail.configurar": return "Ligou o envio pelo Gmail e Drive";
    case "gmail.testar": return "Mandou um e-mail de teste";
    case "financeiro.valor": return "Corrigiu o valor de um certificado";
    case "clientes.juntar": return "Juntou dois cadastros de cliente";
    case "regras.mensagem_entrega": return "Mudou a mensagem do e-mail de entrega";
    case "solicitacao.prioridade": return `Mudou a prioridade da solicitação ${r.alvo ?? ""}`;
    case "solicitacao.pagamento": return `Confirmou o pagamento da solicitação ${r.alvo ?? ""}`;
    case "solicitacao.cancelar": return `Cancelou a solicitação ${r.alvo ?? ""}`;
    default: return r.acao;
  }
}

function Historico() {
  const { api } = usePortal();
  const { dados, erro, carregando, recarregar } = useCarregar(() => api.registro(), [api]);
  return (
    <section className="coluna" aria-labelledby="t-historico">
      <div>
        <h2 id="t-historico" style={{ fontSize: 18, fontWeight: 600 }}>Histórico de ações</h2>
        <p className="subtitulo">Registro permanente: quem fez, quando, o que mudou e o motivo. Não pode ser apagado.</p>
      </div>
      {carregando && !dados ? <Carregando linhas={3} /> : erro ? <ErroTela texto={erro} tentar={recarregar} />
        : dados!.length === 0 ? <Vazio icone="historico" titulo="Nenhuma ação registrada" />
        : <Tabela<Registro> rotulo="Histórico de ações" linhas={dados!} chave={(r) => String(r.id)} colunas={[
            { titulo: "Quando", celula: (r) => <span className="secundario">{new Date(r.quando).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</span>, largura: "150px" },
            { titulo: "O que mudou", principal: true, celula: (r) => descrever(r) },
            { titulo: "Pessoa afetada", celula: (r) => r.alvo || "—" },
            { titulo: "Feito por", celula: (r) => r.quem_nome },
            { titulo: "Motivo", celula: (r) => r.motivo || <span className="secundario">—</span> },
          ]} />}
    </section>
  );
}

const SECOES = [
  { id: "equipe", nome: "Equipe" },
  { id: "chave", nome: "Chave de assinatura" },
  { id: "integracoes", nome: "E-mail de entrega" },
  { id: "trazer", nome: "Trazer do aplicativo antigo" },
  { id: "historico", nome: "Histórico de ações" },
] as const;
type Secao = (typeof SECOES)[number]["id"];

export function Administracao({ rota }: { rota: Rota }) {
  const pedida = rota.params.get("secao");
  const sub: Secao = SECOES.some((x) => x.id === pedida) ? (pedida as Secao) : "equipe";
  return (
    <>
      <CabecaPagina titulo="Administração" texto="Equipe, certificados, e-mail de entrega e histórico." />
      <div className="sub-abas" role="tablist" aria-label="Seções da administração">
        {SECOES.map((x) => <button key={x.id} role="tab" className="sub-aba" aria-selected={sub === x.id} onClick={() => irPara("administracao", x.id === "equipe" ? {} : { secao: x.id })}>{x.nome}</button>)}
      </div>
      {sub === "equipe" ? <Equipe destaque={rota.params.get("id")} />
        : sub === "chave" ? <ChaveAssinatura />
          : sub === "integracoes" ? <Integracoes />
            : sub === "trazer" ? <TrazerDoApp />
              : <Historico />}
    </>
  );
}
