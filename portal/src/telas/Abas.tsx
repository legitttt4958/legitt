// Abas do aplicativo (fase 1: estrutura com dados reais do banco)
import { useState, type ReactNode } from "react";
import { Botao, Carregando, ErroTela, Etiqueta, Faixa, Resumo, Tabela, Vazio, type Tom } from "../ui/componentes";
import { useAoVivo, usePortal, useCarregar } from "../app/contexto";
import { link, type Rota } from "../app/rota";
import { ESTADOS, NOME_ESTADO, NOME_PAPEL, type Estado } from "../dados/tipos";
import { emiteDireto, podeVer } from "../acesso/abas";
import { hojeSP } from "../certificado/cabe";
import { fmtData } from "../certificado/desenho";
import { ProximaDaFila } from "./Autenticacoes";
import { somaDe } from "./Gestao";
import { SITE } from "../site/endereco";
import { useTorrada } from "../ui/componentes";
import type { ConsultaSite } from "../dados/tipos";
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
  const { dados: r, erro, recarregar } = useCarregar(() => api.resumo(), [api], "resumo");
  useAoVivo(api, recarregar);
  const primeiroNome = (perfil.nome || "").split(" ")[0];
  const loja = perfil.papel === "loja";
  const para = (estado: string) => (loja ? undefined : link("fila", { estado }));
  return (
    <>
      <CabecaPagina titulo={primeiroNome ? `Olá, ${primeiroNome}` : "Dashboard"} texto={loja ? "Resumo das solicitações da sua loja." : "Visão do dia."}
        acoes={r && r.na_fila > 0 && emiteDireto(perfil.papel) ? <ProximaDaFila variante="secundario" /> : undefined} />
      {r ? (
        <section aria-label="Resumo">
          <div className="resumos">
            <Resumo rotulo="Recebidas" valor={r.recebida} href={para("recebida")} rodape="Aguardando conferência" />
            <Resumo rotulo="Na fila" valor={r.na_fila} href={para("na_fila")} rodape="Prontas para análise" icone="relogio" />
            <Resumo rotulo="Em análise" valor={r.em_analise} href={para("em_analise")} rodape="Com autenticador" />
            <Resumo rotulo="Prazo pausado" valor={r.aguardando_cliente} href={para("aguardando_cliente")} rodape="Aguardando cliente" icone="pausa" />
          </div>
        </section>
      ) : erro ? <ErroTela texto={erro} tentar={recarregar} /> : <Carregando linhas={2} />}
      {loja ? <SolicitacoesDaLoja /> : <MesEEnvios />}
    </>
  );
}

/** O mês até agora e os certificados que ainda não foram enviados ao cliente. */
function MesEEnvios() {
  const { api, perfil } = usePortal();
  const admin = perfil.papel === "admin";
  const { dados, erro, recarregar } = useCarregar(() => Promise.all([api.historico(), api.regras()]), [api], "financeiro");
  const [todos, setTodos] = useState(false);
  if (!dados) return erro ? <ErroTela texto={erro} tentar={recarregar} /> : <Carregando linhas={2} />;
  const [certs, regras] = dados;
  const hoje = hojeSP();
  const mes = certs.filter((c) => c.emissao.startsWith(hoje.slice(0, 7)));
  const desde = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const enviar = certs.filter((c) => c.origem === "portal" && !c.enviado_em && c.criado_em >= desde && (c.email_cliente || !c.loja_id));
  return (
    <>
      <section className="coluna" aria-labelledby="t-mes">
        <h2 id="t-mes" className="rotulo">Este mês</h2>
        <div className="resumos">
          <Resumo rotulo="Emitidos hoje" valor={mes.filter((c) => c.emissao === hoje).length} href={link("autenticacoes")} rodape="Certificados" />
          <Resumo rotulo="Emitidos no mês" valor={mes.length} href={podeVer(perfil.papel!, "desempenho") ? link("desempenho") : undefined} rodape={`${mes.filter((c) => c.veredito === "autentico").length} autênticos`} />
          {admin && <Resumo rotulo="Entradas do mês" valor={somaDe(mes, regras)} href={link("financeiro")} rodape={mes.some((c) => c.valor == null) ? "Com valores estimados" : "Valores conferidos"} />}
        </div>
      </section>
      <section className="coluna" aria-labelledby="t-enviar">
        <h2 id="t-enviar" className="rotulo">Falta enviar ao cliente ({enviar.length})</h2>
        {enviar.length === 0 ? <Faixa tom="ok">Todos os certificados dos últimos 30 dias foram enviados.</Faixa> : (
          <Tabela rotulo="Falta enviar ao cliente" linhas={todos ? enviar : enviar.slice(0, 5)} chave={(c) => c.id} colunas={[
            { titulo: "Certificado", principal: true, celula: (c) => <span className="coluna" style={{ gap: 2 }}><span>{c.titular || "Sem nome"}</span><span className="pequeno secundario">{[c.marca, c.modelo].filter(Boolean).join(" ")}</span></span> },
            { titulo: "Número", celula: (c) => <span className="mono">{c.id}</span> },
            { titulo: "Emissão", celula: (c) => fmtData(c.emissao) },
            { titulo: "Enviar", acoes: true, celula: (c) => <a className="botao botao--pequeno" href={link("autenticacoes", { id: c.id })} aria-label={`Enviar ${c.id}`}>Enviar</a> },
          ]} />
        )}
        {!todos && enviar.length > 5 && <Botao onClick={() => setTodos(true)}>Mostrar todos ({enviar.length})</Botao>}
      </section>
    </>
  );
}

// ------------------------------------------------------------------ Painel Operacional
export function PainelOperacional() {
  const { api } = usePortal();
  const resumo = useCarregar(() => api.resumo(), [api], "resumo");
  useAoVivo(api, resumo.recarregar);
  const equipe = useCarregar(() => api.equipe(), [api]);
  const ativos = (equipe.dados ?? []).filter((p) => p.ativo && p.papel && p.papel !== "loja");
  return (
    <>
      <CabecaPagina titulo="Painel Operacional" texto="A operação ao vivo, etapa por etapa." />
      <section className="coluna" aria-labelledby="t-etapas">
        <h2 id="t-etapas" className="rotulo">Quadro por etapa</h2>
        {!resumo.dados ? (resumo.erro ? <ErroTela texto={resumo.erro} tentar={resumo.recarregar} /> : <Carregando linhas={1} />) : (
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
// ------------------------------------------------------------------ Demais abas
const RESULTADO: Record<ConsultaSite["resultado"], [string, "ok" | "atencao" | "erro"]> = {
  verdadeiro: ["Verdadeiro", "ok"], nao_autentico: ["Peça não autêntica", "erro"], codigo_errado: ["Código não bate", "erro"],
  nao_encontrado: ["Número não existe", "erro"], sem_codigo: ["Antigo, sem código", "atencao"],
};
export function SiteVerificacao() {
  const { api } = usePortal();
  const avisar = useTorrada();
  const { dados, erro, recarregar } = useCarregar(() => api.consultas(), [api], "consultas");
  const [mostrar, setMostrar] = useState(50);
  const copiarLink = () => navigator.clipboard.writeText(SITE).then(() => avisar("Link copiado."), () => avisar("Não deu para copiar.", true));
  const semana = (dados ?? []).filter((c) => c.quando > new Date(Date.now() - 7 * 86_400_000).toISOString());
  const suspeitas = semana.filter((c) => c.resultado !== "verdadeiro" && c.resultado !== "sem_codigo");
  return (
    <>
      <CabecaPagina titulo="Site de Verificação" texto="Onde qualquer pessoa confere um certificado ou pede uma autenticação."
        acoes={<><Botao icone="copiar" onClick={() => void copiarLink()}>Copiar link</Botao><a className="botao botao--principal" href={SITE} target="_blank" rel="noreferrer">Abrir o site</a></>} />
      {!dados ? (erro ? <ErroTela texto={erro} tentar={recarregar} /> : <Carregando linhas={2} />) : (
        <>
          <div className="resumos">
            <Resumo rotulo="Consultas em 7 dias" valor={semana.length} rodape="No site público" />
            <Resumo rotulo="Verdadeiros" valor={semana.filter((c) => c.resultado === "verdadeiro").length} rodape="Número e código certos" />
            <Resumo rotulo="Não confirmados" valor={suspeitas.length} rodape="Erro de digitação ou certificado falso" tom={suspeitas.length ? "atencao" : undefined} />
          </div>
          {dados.length === 0 ? <Vazio icone="escudo" titulo="Nenhuma consulta ainda" texto="Quando alguém conferir um certificado no site, aparece aqui." /> : (
            <Tabela rotulo="Consultas" linhas={dados.slice(0, mostrar)} chave={(c) => String(c.id)} colunas={[
              { titulo: "Número", principal: true, celula: (c) => c.certificado_id ? <a className="mono" href={link("autenticacoes", { id: c.certificado_id })}>{c.numero}</a> : <span className="mono">{c.numero}</span> },
              { titulo: "Resultado", celula: (c) => <Etiqueta tom={RESULTADO[c.resultado][1]}>{RESULTADO[c.resultado][0]}</Etiqueta> },
              { titulo: "Quando", celula: (c) => new Date(c.quando).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) },
            ]} />
          )}
          {dados.length > mostrar && <Botao onClick={() => setMostrar((n) => n + 100)}>Mostrar mais ({dados.length - mostrar})</Botao>}
        </>
      )}
    </>
  );
}
