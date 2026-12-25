// Abas do portal (fase 1: estrutura com dados reais do banco)
import { useMemo, useState, type ReactNode } from "react";
import { Carregando, ErroTela, Etiqueta, Resumo, Tabela, Vazio, type Tom } from "../ui/componentes";
import { usePortal, useCarregar } from "../app/contexto";
import { link, type Rota } from "../app/rota";
import { ESTADOS, NOME_ESTADO, NOME_PAPEL, type Cliente, type Estado } from "../dados/tipos";
import { NovaSolicitacao } from "./NovaSolicitacao";
import { SolicitacaoDaLoja, SolicitacoesDaLoja } from "./Operacao";

export function CabecaPagina({ titulo, texto, acoes }: { titulo: string; texto?: ReactNode; acoes?: ReactNode }) {
  return (
    <div className="cabeca-pagina">
      <div>
        <h1 className="titulo-pagina">{titulo}</h1>
        {texto && <p className="subtitulo">{texto}</p>}
      </div>
      {acoes && <div className="linha">{acoes}</div>}
    </div>
  );
}

const TOM_ESTADO: Record<Estado, Tom> = {
  recebida: "neutra", na_fila: "padrao", em_analise: "padrao", aguardando_cliente: "neutra",
  emitida: "ok", entregue: "ok", cancelada: "erro",
};
const ICONE_ESTADO = { aguardando_cliente: "pausa", na_fila: "relogio", em_analise: "relogio", recebida: null } as const;

export function EtiquetaEstado({ estado }: { estado: Estado }) {
  const icone = (ICONE_ESTADO as Record<string, "pausa" | "relogio" | null>)[estado];
  return <Etiqueta tom={TOM_ESTADO[estado]} icone={icone === undefined ? undefined : icone}>{NOME_ESTADO[estado]}</Etiqueta>;
}


// ------------------------------------------------------------------ Dashboard
export function Dashboard({ rota }: { rota: Rota }) {
  const { perfil } = usePortal();
  const loja = perfil.papel === "loja";
  if (loja && rota.params.has("nova")) return <NovaSolicitacao key={rota.params.get("nova") ?? ""} />;
  const sol = rota.params.get("solicitacao");
  if (loja && sol) return <SolicitacaoDaLoja key={sol} id={sol} />;
  return <Inicio />;
}

function Inicio() {
  const { api, perfil } = usePortal();
  const { dados: r, erro, carregando, recarregar } = useCarregar(() => api.resumo(), [api]);
  const primeiroNome = (perfil.nome || "").split(" ")[0];
  const loja = perfil.papel === "loja";
  return (
    <>
      <CabecaPagina titulo={primeiroNome ? `Olá, ${primeiroNome}` : "Dashboard"} texto={loja ? "Resumo das solicitações da sua loja." : "Visão do dia."} />
      {carregando && !r ? <Carregando linhas={2} /> : erro ? <ErroTela texto={erro} tentar={recarregar} /> : r && (
        <section aria-label="Resumo">
          <div className="resumos">
            <Resumo rotulo="Recebidas" valor={r.recebida} href={loja ? undefined : link("fila", { estado: "recebida" })} rodape="Aguardando conferência" />
            <Resumo rotulo="Na fila" valor={r.na_fila} href={loja ? undefined : link("fila", { estado: "na_fila" })} rodape="Prontas para análise" icone="relogio" />
            <Resumo rotulo="Em análise" valor={r.em_analise} href={loja ? undefined : link("fila", { estado: "em_analise" })} rodape="Com autenticador" />
            <Resumo rotulo="Prazo pausado" valor={r.aguardando_cliente} href={loja ? undefined : link("fila", { estado: "aguardando_cliente" })} rodape="Aguardando cliente" icone="pausa" />
          </div>
        </section>
      )}
      {loja && <SolicitacoesDaLoja />}
    </>
  );
}

// ------------------------------------------------------------------ Painel Operacional
export function PainelOperacional() {
  const { api } = usePortal();
  const resumo = useCarregar(() => api.resumo(), [api]);
  const equipe = useCarregar(() => api.equipe(), [api]);
  const ativos = (equipe.dados ?? []).filter((p) => p.ativo && p.papel && p.papel !== "loja");
  return (
    <>
      <CabecaPagina titulo="Painel Operacional" texto="A operação ao vivo, etapa por etapa." />
      <section className="coluna" aria-labelledby="t-etapas">
        <h2 id="t-etapas" className="rotulo">Quadro por etapa</h2>
        {resumo.erro ? <ErroTela texto={resumo.erro} tentar={resumo.recarregar} /> : !resumo.dados ? <Carregando linhas={1} /> : (
          <div className="quadro">
            {ESTADOS.map((e) => <Resumo key={e.id} rotulo={e.nome} valor={resumo.dados![e.id]} href={["recebida", "na_fila", "em_analise", "aguardando_cliente"].includes(e.id) ? link("fila", { estado: e.id }) : undefined} />)}
          </div>
        )}
      </section>
      <section className="coluna" aria-labelledby="t-equipe">
        <h2 id="t-equipe" className="rotulo">Equipe ativa</h2>
        {equipe.erro ? <ErroTela texto={equipe.erro} tentar={equipe.recarregar} /> : !equipe.dados ? <Carregando linhas={2} />
          : ativos.length === 0 ? <Vazio icone="pessoas" titulo="Ninguém ativo na equipe" />
          : <Tabela rotulo="Equipe ativa" linhas={ativos} chave={(p) => p.id} colunas={[
              { titulo: "Pessoa", principal: true, celula: (p) => p.nome || p.email },
              { titulo: "Função", celula: (p) => NOME_PAPEL[p.papel!] },
            ]} />}
      </section>
    </>
  );
}

// ------------------------------------------------------------------ Autenticações
// ------------------------------------------------------------------ CRM
export function Crm({ rota }: { rota: Rota }) {
  const { api } = usePortal();
  const { dados, erro, carregando, recarregar } = useCarregar(() => api.clientes(), [api]);
  const [tipo, setTipo] = useState<"" | "cliente" | "loja">("");
  const destaque = rota.params.get("id");
  const linhas = useMemo(() => (dados ?? []).filter((c) => !tipo || c.tipo === tipo), [dados, tipo]);
  return (
    <>
      <CabecaPagina titulo="CRM" texto="Clientes e lojas parceiras." />
      <div className="chips" role="group" aria-label="Filtrar por tipo">
        {([["", "Todos"], ["cliente", "Clientes"], ["loja", "Lojas parceiras"]] as const).map(([id, nome]) => (
          <button key={id} className="chip" aria-pressed={tipo === id} onClick={() => setTipo(id)}>{nome}</button>
        ))}
      </div>
      {carregando && !dados ? <Carregando linhas={3} /> : erro ? <ErroTela texto={erro} tentar={recarregar} />
        : linhas.length === 0 ? <Vazio icone="pessoas" titulo={tipo === "loja" ? "Nenhuma loja parceira" : "Nenhum cliente cadastrado"} />
        : <Tabela<Cliente> rotulo="Clientes e lojas" linhas={linhas} chave={(c) => c.id} colunas={[
            { titulo: "Nome", principal: true, celula: (c) => <span style={c.id === destaque ? { textDecoration: "underline", textUnderlineOffset: 4 } : undefined}>{c.nome}</span> },
            { titulo: "Tipo", celula: (c) => <Etiqueta tom={c.tipo === "loja" ? "forte" : "neutra"} icone={c.tipo === "loja" ? "loja" : null}>{c.tipo === "loja" ? "Loja parceira" : "Cliente"}</Etiqueta> },
            { titulo: "Instagram", celula: (c) => c.instagram ? <a href={`https://ig.me/m/${c.instagram.replace(/^@/, "")}`} target="_blank" rel="noreferrer">@{c.instagram.replace(/^@/, "")}</a> : <span className="secundario">—</span> },
            { titulo: "E-mail de entrega", celula: (c) => c.email ?? <span className="secundario">—</span> },
          ]} />}
    </>
  );
}

// ------------------------------------------------------------------ Demais abas
export function SiteVerificacao() {
  return (
    <>
      <CabecaPagina titulo="Site de Verificação" texto="Consultas feitas na página pública de verificação." />
      <Vazio icone="escudo" titulo="Nenhuma consulta registrada" />
    </>
  );
}

export function Desempenho() {
  const { perfil } = usePortal();
  return (
    <>
      <CabecaPagina titulo="Desempenho" texto={perfil.papel === "admin" ? "Volume, tempo e qualidade, por período e por autenticador." : "Os seus números, por período."} />
      <Vazio icone="grafico" titulo="Sem autenticações concluídas no período" />
    </>
  );
}

export function Financeiro() {
  return (
    <>
      <CabecaPagina titulo="Financeiro" texto="Entradas, saídas e pagamentos." />
      <Vazio icone="moeda" titulo="Nenhum lançamento" />
    </>
  );
}
