// Operação (fase 3): fila em cartões com prazo ao vivo, tela de análise,
// emissão ligada à solicitação e a visão da loja parceira.
// O parecer é sempre de uma pessoa: nada aqui decide ou sugere autenticidade.
import { emiteDireto, linkNova, nomeNova } from "../acesso/abas";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useAoVivo, usePortal, useCarregar } from "../app/contexto";
import { link, irPara, type Rota } from "../app/rota";
import { Botao, Carregando, Cartao, ErroTela, Etiqueta, Faixa, Janela, Resumo, Selecao, Vazio, useTorrada } from "../ui/componentes";
import { Icone } from "../ui/Icone";
import { IRREGULARIDADES, PRESETS } from "../certificado/desenho";
import {
  NOME_PAGAMENTO, type Conferencia, type EventoSolicitacao, type FotoSolicitacao, type Perfil, type Regras, type Solicitacao,
} from "../dados/tipos";
import { fotosObrigatorias, mensagemPedindoFotos, prepararFoto } from "../operacao/fotos";
import { Prazo, calcularPrazo, horaCurta, useRelogio } from "../operacao/prazo";
import { CabecaPagina, EtiquetaEstado } from "./Abas";
import { linkDoPedido } from "../site/endereco";
import { Emissao, type OrigemEmissao } from "./Autenticacoes";
import { MensagemPronta, NovaSolicitacao } from "./NovaSolicitacao";

const MAX_NO_CERTIFICADO = 6;
const DESTAQUES = ["costura", "tipografia", "acabamento", "material"];
const real = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 0 });
const pecaDe = (s: Solicitacao) => [s.marca, s.modelo].filter(Boolean).join(" ") || "Sem marca";
const quemDe = (s: Solicitacao) => s.loja?.nome ?? (s.cliente_nome || s.cliente?.nome || "—");

function useEstreito(limite = 767) {
  const [e, setE] = useState(() => typeof window !== "undefined" && window.matchMedia(`(max-width: ${limite}px)`).matches);
  useEffect(() => {
    const m = window.matchMedia(`(max-width: ${limite}px)`);
    const f = () => setE(m.matches);
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, [limite]);
  return e;
}

const faltandoDe = (s: Solicitacao, r: Regras) => fotosObrigatorias(r, s.categoria, s.servico).filter((x) => !(s.fotos_ok ?? []).includes(x));

// ============================================================================
// Fila
// ============================================================================
export function Fila({ rota }: { rota: Rota }) {
  const { perfil } = usePortal();
  const id = rota.params.get("id");
  if (rota.params.has("nova") && emiteDireto(perfil.papel)) return <Emissao key={rota.params.get("nova")} />;
  if (rota.params.has("nova")) return <NovaSolicitacao key={rota.params.get("nova") ?? ""} />;
  if (id && rota.params.has("emitir")) return <EmitirDaSolicitacao id={id} />;
  if (id) return <Analise key={id} id={id} />;
  return <ListaFila key={rota.params.get("estado") ?? ""} estado={rota.params.get("estado")} />;
}

type Filtro = "todas" | "minhas" | "livres" | "analise" | "pausadas";

const FILTRO_DO_ESTADO: Record<string, Filtro> = { na_fila: "livres", em_analise: "analise", aguardando_cliente: "pausadas" };

function ListaFila({ estado }: { estado: string | null }) {
  const { api, perfil } = usePortal();
  const lista = useCarregar(() => api.solicitacoes({ abertas: true }), [api], "fila");
  const regras = useCarregar(() => api.regras(), [api]);
  const equipe = useCarregar(() => api.equipe().catch(() => [] as Perfil[]), [api]);
  const { agora } = useRelogio(api);
  useAoVivo(api, lista.recarregar);
  const [filtro, setFiltro] = useState<Filtro>(FILTRO_DO_ESTADO[estado ?? ""] ?? "todas");
  const [marca, setMarca] = useState("");
  const [loja, setLoja] = useState("");
  const nomes = useMemo(() => new Map((equipe.dados ?? []).map((p) => [p.id, p.nome || p.email])), [equipe.dados]);
  const r = regras.dados;
  const podeAutenticar = perfil.papel === "admin" || perfil.papel === "autenticador";
  const podeAtender = perfil.papel === "admin" || perfil.papel === "atendimento";

  const todas = lista.dados ?? [];
  const resta = (s: Solicitacao) => calcularPrazo(s, agora, r?.prazo_minutos, r?.aviso_minutos);
  const ordenar = (a: Solicitacao, b: Solicitacao) =>
    b.prioridade - a.prioridade || resta(a).resta - resta(b).resta || a.numero - b.numero;

  const filtrar = (s: Solicitacao) =>
    (!marca || s.marca === marca) && (!loja || s.loja_id === loja)
    && (filtro === "todas" || (filtro === "minhas" && s.autenticador_id === perfil.id)
      || (filtro === "livres" && s.estado === "na_fila" && !s.autenticador_id)
      || (filtro === "analise" && s.estado === "em_analise")
      || (filtro === "pausadas" && s.estado === "aguardando_cliente"));

  const naFila = todas.filter((s) => ["na_fila", "em_analise", "aguardando_cliente"].includes(s.estado)).sort(ordenar);
  const posicao = new Map(naFila.map((s, i) => [s.id, i + 1]));
  const atrasadas = naFila.filter((s) => resta(s).situacao === "atrasado");
  const falhou = todas.filter((s) => s.estado === "emitida" && s.envio_erro);
  const urgentes = [...atrasadas, ...falhou];
  const entrada = todas.filter((s) => s.estado === "recebida").sort((a, b) => a.numero - b.numero);
  const entrega = todas.filter((s) => s.estado === "emitida" && !s.envio_erro);
  const marcas = [...new Set(todas.map((s) => s.marca).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const lojas = [...new Map(todas.filter((s) => s.loja_id).map((s) => [s.loja_id!, s.loja?.nome ?? ""])).entries()];
  const visiveis = naFila.filter(filtrar);

  // veio do quadro "Recebidas": leva direto ao bloco da entrada
  const pronta = Boolean(lista.dados && r);
  useEffect(() => { if (estado === "recebida" && pronta) document.querySelector('[aria-label="Na entrada"]')?.scrollIntoView({ block: "center" }); }, [estado, pronta]);

  const cartao = (s: Solicitacao) => (
    <CartaoFila key={s.id} s={s} agora={agora} regras={r} posicao={posicao.get(s.id)} meu={s.autenticador_id === perfil.id}
      autenticador={s.autenticador_id ? nomes.get(s.autenticador_id) : undefined} />
  );

  return (
    <>
      <CabecaPagina titulo="Fila" texto={`Quem vence primeiro fica no topo. Prazo de ${r?.prazo_minutos ?? 30} minutos.`}
        acoes={<a className="botao botao--principal" href={linkNova(perfil.papel)}><Icone nome="nova" tamanho={18} />{nomeNova(perfil.papel)}</a>} />
      {lista.erro && !lista.dados ? <ErroTela texto={lista.erro} tentar={lista.recarregar} /> : regras.erro && !r ? <ErroTela texto={regras.erro} tentar={regras.recarregar} /> : !lista.dados || !r ? <Carregando linhas={3} /> : (
        <>
          <div className="resumos">
            <Resumo rotulo="Aguardando" valor={naFila.filter((s) => s.estado === "na_fila").length} rodape="Na fila, livres para assumir" icone="relogio" />
            <Resumo rotulo="Com autenticador" valor={naFila.filter((s) => s.estado === "em_analise").length} rodape="Em análise agora" />
            <Resumo rotulo="Prazo pausado" valor={naFila.filter((s) => s.estado === "aguardando_cliente").length} rodape="Aguardando cliente" icone="pausa" />
            {atrasadas.length
              ? <Resumo rotulo="Atrasadas" valor={atrasadas.length} rodape="Passaram do prazo" icone="alerta" tom="erro" />
              : <Resumo rotulo="Atrasadas" valor="Tudo em dia" rodape="Nenhuma passou do prazo" icone="certo" tom="ok" />}
          </div>

          {urgentes.length > 0 && (
            <Bloco titulo="Precisa de você agora" contagem={urgentes.length} tom="erro">
              <ul className="cartoes-fila">{urgentes.map(cartao)}</ul>
            </Bloco>
          )}

          <Bloco titulo="Na fila" contagem={naFila.length}>
            <div className="filtros-fila">
              <div className="chips" role="group" aria-label="Filtrar a fila">
                {([["todas", "Todas"], ["minhas", "Minhas"], ["livres", "Livres"], ["analise", "Em análise"], ["pausadas", "Pausadas"]] as const)
                  .filter(([f]) => f !== "minhas" || podeAutenticar)
                  .map(([f, nome]) => <button key={f} className="chip" aria-pressed={filtro === f} onClick={() => setFiltro(f)}>{nome}</button>)}
              </div>
              <div className="linha filtros-fila__selecoes">
                <Selecao rotulo="Marca" ocultarRotulo value={marca} onChange={(e) => setMarca(e.target.value)}>
                  <option value="">Todas as marcas</option>
                  {marcas.map((m) => <option key={m} value={m}>{m}</option>)}
                </Selecao>
                <Selecao rotulo="Loja" ocultarRotulo value={loja} onChange={(e) => setLoja(e.target.value)}>
                  <option value="">Todas as lojas</option>
                  {lojas.map(([lid, nome]) => <option key={lid} value={lid}>{nome}</option>)}
                </Selecao>
              </div>
            </div>
            {visiveis.length
              ? <ul className="cartoes-fila">{visiveis.map(cartao)}</ul>
              : <Vazio icone="fila" titulo={naFila.length ? "Nada com este filtro" : "Fila vazia"}
                  texto={naFila.length ? "Troque o filtro para ver as outras." : "Quando as fotos estiverem completas e o pagamento confirmado, a peça entra aqui."} />}
          </Bloco>

          {entrada.length > 0 && (
            <Bloco titulo="Na entrada" contagem={entrada.length} texto="Ainda não entraram na fila: falta foto ou confirmar o pagamento.">
              <ul className="cartoes-fila">
                {entrada.map((s) => {
                  const falta = faltandoDe(s, r);
                  return (
                    <CartaoFila key={s.id} s={s} agora={agora} regras={r} meu={false}
                      detalhe={[falta.length ? `Faltam ${falta.length} foto(s)` : "Fotos completas", !s.pago_em ? (podeAtender ? "Confirmar pagamento" : "Pagamento a confirmar") : ""].filter(Boolean).join(" · ")} />
                  );
                })}
              </ul>
            </Bloco>
          )}

          {entrega.length > 0 && (
            <Bloco titulo="Entrega pendente" contagem={entrega.length} texto="Certificado emitido, ainda não marcado como enviado.">
              <ul className="cartoes-fila">{entrega.map(cartao)}</ul>
            </Bloco>
          )}
        </>
      )}
    </>
  );
}

function Bloco({ titulo, contagem, texto, tom, children }: { titulo: string; contagem: number; texto?: string; tom?: "erro"; children: ReactNode }) {
  return (
    <section className={`bloco-fila${tom ? ` bloco-fila--${tom}` : ""}`} aria-label={titulo}>
      <h2 className="bloco-fila__titulo">{tom === "erro" && <Icone nome="alerta" tamanho={18} />}{titulo}<span className="contador">{contagem}</span></h2>
      {texto && <p className="pequeno secundario">{texto}</p>}
      {children}
    </section>
  );
}

function CartaoFila({ s, agora, regras, posicao, meu, autenticador, detalhe }: {
  s: Solicitacao; agora: number; regras: Regras | null; posicao?: number; meu: boolean; autenticador?: string; detalhe?: string;
}) {
  const p = calcularPrazo(s, agora, regras?.prazo_minutos, regras?.aviso_minutos);
  return (
    <li>
      <a className={`cartao-fila cartao-fila--${p.situacao}${s.envio_erro ? " cartao-fila--falhou" : ""}`} href={link("fila", { id: s.id })}
        aria-label={`Solicitação ${s.numero}: ${pecaDe(s)}, ${quemDe(s)}`}>
        <span className="cartao-fila__pos" aria-hidden={!posicao}>{posicao ? `${posicao}º` : `#${s.numero}`}</span>
        <span className="cartao-fila__foto">{s.capa ? <img src={s.capa} alt="" loading="lazy" /> : <Icone nome="foto" tamanho={22} />}</span>
        <span className="cartao-fila__corpo">
          <span className="cartao-fila__linha">
            <strong className="cartao-fila__titulo">{[s.marca, s.categoria].filter(Boolean).join(" · ") || "Sem marca"}</strong>
            {meu && <Etiqueta tom="forte">seu</Etiqueta>}
            {s.prioridade > 0 && <Etiqueta tom="atencao">Prioridade {s.prioridade}</Etiqueta>}
          </span>
          <span className="pequeno secundario">
            #{s.numero} · {quemDe(s)}{s.loja ? " (loja)" : ""}{s.modelo ? ` · ${s.modelo}` : ""}
          </span>
          <span className="cartao-fila__linha">
            <EtiquetaEstado estado={s.estado} />
            <Etiqueta tom="neutra" icone={s.pagamento === "coins" ? "moeda" : null}>{s.pagamento === "coins" ? "Legitt Coins" : "Avulso"}{s.pago_em ? "" : " · a confirmar"}</Etiqueta>
            {autenticador && !meu && <span className="pequeno secundario">com {autenticador.split(" ")[0]}</span>}
          </span>
          {s.envio_erro && <span className="pequeno cartao-fila__erro"><Icone nome="alerta" tamanho={14} /> E-mail não enviado. Abra para enviar.</span>}
          {detalhe && <span className="pequeno secundario">{detalhe}</span>}
          <Prazo s={s} agora={agora} prazoMin={regras?.prazo_minutos} avisoMin={regras?.aviso_minutos} compacto />
        </span>
        <Icone nome="seta" tamanho={18} />
      </a>
    </li>
  );
}

// ============================================================================
// Análise
// ============================================================================
function Analise({ id }: { id: string }) {
  const { api } = usePortal();
  const sol = useCarregar(() => api.solicitacao(id), [api, id]);
  const fotos = useCarregar(() => api.fotosSolicitacao(id), [api, id]);
  const eventos = useCarregar(() => api.eventosSolicitacao(id), [api, id]);
  const regras = useCarregar(() => api.regras(), [api]);
  const recarregar = useCallback(() => { void sol.recarregar(); void fotos.recarregar(); void eventos.recarregar(); }, [sol.recarregar, fotos.recarregar, eventos.recarregar]); // eslint-disable-line react-hooks/exhaustive-deps
  useAoVivo(api, recarregar);
  if (sol.erro && !sol.dados) return <ErroTela texto={sol.erro} tentar={sol.recarregar} />;
  if (sol.carregando && !sol.dados) return <Carregando texto="Abrindo a solicitação…" />;
  if (!sol.dados) return <Vazio icone="busca" titulo="Solicitação não encontrada" texto="Ela pode ter sido cancelada ou não estar disponível para você." acao={<a className="botao" href={link("fila")}>Voltar para a fila</a>} />;
  if (regras.erro && !regras.dados) return <ErroTela texto={regras.erro} tentar={regras.recarregar} />;
  if (fotos.erro && !fotos.dados) return <ErroTela texto={`As fotos não abriram: ${fotos.erro}`} tentar={fotos.recarregar} />;
  if (!regras.dados || !fotos.dados) return <Carregando />;
  return <TelaAnalise s={sol.dados} fotos={fotos.dados} eventos={eventos.dados ?? []} regras={regras.dados} recarregar={recarregar} />;
}

function TelaAnalise({ s, fotos, eventos, regras, recarregar }: {
  s: Solicitacao; fotos: FotoSolicitacao[]; eventos: EventoSolicitacao[]; regras: Regras; recarregar: () => void;
}) {
  const { api, perfil } = usePortal();
  const avisar = useTorrada();
  const { agora } = useRelogio(api);
  const estreito = useEstreito();
  const papel = perfil.papel;
  const admin = papel === "admin";
  const autentica = admin || papel === "autenticador";
  const atende = admin || papel === "atendimento";
  const meu = s.autenticador_id === perfil.id;
  const comigo = s.estado === "em_analise" && (meu || admin);
  const aberta = ["recebida", "na_fila", "em_analise", "aguardando_cliente"].includes(s.estado);
  const obrigatorias = fotosObrigatorias(regras, s.categoria, s.servico);
  const faltam = obrigatorias.filter((r) => !fotos.some((f) => f.rotulo === r && f.ok));

  const [fazendo, setFazendo] = useState<string | null>(null);
  const [janela, setJanela] = useState<null | "pedir" | "cancelar" | "prioridade" | "devolver">(null);
  const [conf, setConf] = useState<Conferencia>(s.conferencia ?? {});
  useEffect(() => { if (!comigo) setConf(s.conferencia ?? {}); }, [s.conferencia, comigo]);

  const agir = async (nome: string, f: () => Promise<unknown>, ok?: string) => {
    setFazendo(nome);
    try { await f(); if (ok) avisar(ok); recarregar(); return true; }
    catch (e) { avisar((e as Error).message, true); recarregar(); return false; }
    finally { setFazendo(null); }
  };

  // guarda a conferência enquanto a pessoa marca (só de quem está com o item)
  const primeira = useRef(true);
  const mudou = useRef(false);
  useEffect(() => {
    if (primeira.current) { primeira.current = false; return; }
    if (!comigo) return;
    mudou.current = true;
    const t = setTimeout(() => void api.salvarConferencia(s.id, conf).then(() => { mudou.current = false; }).catch((e) => avisar((e as Error).message, true)), 600);
    return () => clearTimeout(t);
  }, [conf]); // eslint-disable-line react-hooks/exhaustive-deps

  const usar = conf.usar ?? fotos.filter((f) => f.ok).slice(0, MAX_NO_CERTIFICADO).map((f) => f.id);
  const alternarUso = (fid: string) => setConf((c) => {
    const atual = c.usar ?? usar;
    if (atual.includes(fid)) return { ...c, usar: atual.filter((x) => x !== fid) };
    if (atual.length >= MAX_NO_CERTIFICADO) { avisar(`No máximo ${MAX_NO_CERTIFICADO} fotos no certificado.`, true); return c; }
    return { ...c, usar: [...atual, fid] };
  });

  const assumir = () => agir("assumir", () => api.assumir(s.id), "Item assumido. Agora ele é seu.");
  const emitir = async () => {
    // guarda as últimas marcações antes de sair da tela
    setFazendo("emitir");
    try { if (mudou.current) await api.salvarConferencia(s.id, conf); irPara("fila", { id: s.id, emitir: "1" }); }
    catch (e) { avisar((e as Error).message, true); setFazendo(null); }
  };

  // Atalhos no computador
  useEffect(() => {
    if (estreito) return;
    const f = (e: KeyboardEvent) => {
      const alvo = e.target as HTMLElement;
      if (e.ctrlKey || e.metaKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(alvo.tagName) || document.querySelector(".janela")) return;
      if (e.key === "a" && s.estado === "na_fila" && autentica) { e.preventDefault(); void assumir(); }
      if (e.key === "e" && comigo) { e.preventDefault(); void emitir(); }
      if (e.key === "p" && aberta && s.estado !== "aguardando_cliente" && (s.estado !== "em_analise" || comigo)) { e.preventDefault(); setJanela("pedir"); }
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  });

  const principal: ReactNode = s.estado === "na_fila" && autentica
    ? <Botao variante="principal" largo icone="certo" carregando={fazendo === "assumir"} onClick={() => void assumir()}>Assumir</Botao>
    : comigo
      ? <Botao variante="principal" largo icone="selo" onClick={emitir}>Parecer e certificado</Botao>
      : s.estado === "aguardando_cliente" && (atende || meu || admin)
        ? <Botao variante="principal" largo icone="recarregar" carregando={fazendo === "retomar"} onClick={() => void agir("retomar", () => api.retomar(s.id), "Prazo retomado de onde parou.")}>Fotos recebidas: retomar</Botao>
        : s.estado === "recebida" && atende && !s.pago_em
          ? <Botao variante="principal" largo icone="moeda" carregando={fazendo === "pagar"} onClick={() => void agir("pagar", () => api.confirmarPagamento(s.id), "Pagamento confirmado.")}>Confirmar pagamento</Botao>
          : null;

  return (
    <>
      <div className="cabeca-pagina">
        <div>
          <a className="pequeno secundario link-voltar" href={link("fila")}><Icone nome="voltar" tamanho={16} />Fila</a>
          <h1 className="titulo-pagina">#{s.numero} · {pecaDe(s)}</h1>
          <p className="subtitulo linha" style={{ gap: 8 }}>
            <EtiquetaEstado estado={s.estado} />
            {meu && <Etiqueta tom="forte">seu</Etiqueta>}
            {s.categoria && <span>{s.categoria}</span>}
          </p>
        </div>
        <div className="analise-prazo"><Prazo s={s} agora={agora} prazoMin={regras.prazo_minutos} avisoMin={regras.aviso_minutos} /></div>
      </div>

      {s.estado === "em_analise" && !meu && <Faixa>{admin ? "Este item está com outra pessoa. Como administrador, você pode agir nele." : "Este item está com outra pessoa."}</Faixa>}
      {s.estado === "aguardando_cliente" && <Faixa tom="atencao">Prazo pausado: aguardando {s.loja ? "a loja" : "o cliente"} mandar {s.pedido_fotos ? `"${s.pedido_fotos}"` : "fotos"}.</Faixa>}
      {s.envio_erro && <Faixa tom="erro">O e-mail não foi enviado: {s.envio_erro}</Faixa>}
      {s.estado === "cancelada" && <Faixa tom="erro">Cancelada: {s.motivo_cancelamento}</Faixa>}

      <div className={`grade-analise${principal ? " com-barra-fixa" : ""}`}>
        <div className="coluna">
          <Visor fotos={fotos} usar={usar} podeEscolher={comigo} alternarUso={alternarUso} />
          {aberta && (
            <FotosDaSolicitacao s={s} fotos={fotos} faltam={faltam} obrigatorias={obrigatorias} regras={regras} recarregar={recarregar} />
          )}
        </div>

        <div className="coluna">
          {comigo && <Checklist s={s} conf={conf} setConf={setConf} estreito={estreito} />}
          {!comigo && (conf.pontos?.length || conf.irregularidades?.length) ? (
            <Cartao>
              <h2 className="secao-titulo">Conferência</h2>
              {conf.pontos?.length ? <p className="pequeno">Pontos conferidos: {conf.pontos.join(", ")}</p> : null}
              {conf.irregularidades?.length ? <p className="pequeno">Irregularidades marcadas: {conf.irregularidades.join(", ")}</p> : null}
            </Cartao>
          ) : null}

          <Cartao>
            <h2 className="secao-titulo">Solicitação</h2>
            <dl className="dados">
              <Dado rotulo="Cliente">{s.cliente_nome || "—"}</Dado>
              {s.instagram && <Dado rotulo="Instagram"><a href={`https://instagram.com/${s.instagram}`} target="_blank" rel="noreferrer">@{s.instagram}</a></Dado>}
              <Dado rotulo="E-mail">{s.email || "—"}</Dado>
              {s.loja && <Dado rotulo="Loja parceira">{s.loja.nome}</Dado>}
              <Dado rotulo="Serviço">{s.servico === "perfume" ? "Perfume" : "Peça"} · {real(s.valor)}</Dado>
              <Dado rotulo="Pagamento">{NOME_PAGAMENTO[s.pagamento]} · {s.pago_em ? `confirmado às ${horaCurta(s.pago_em)}` : "a confirmar"}</Dado>
              <Dado rotulo="Entrada">{new Date(s.criado_em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</Dado>
              {s.certificado_id && <Dado rotulo="Certificado"><a href={link("autenticacoes", { id: s.certificado_id })} className="mono">{s.certificado_id}</a></Dado>}
            </dl>
            {s.observacoes && <p className="pequeno observacao-cliente"><strong>Observações:</strong> {s.observacoes}</p>}
          </Cartao>

          <Cartao>
            <h2 className="secao-titulo">Ações</h2>
            <div className="acoes-analise">
              {!estreito && principal}
              {comigo && <Botao icone="voltar" onClick={() => setJanela("devolver")}>Devolver para a fila</Botao>}
              {aberta && s.estado !== "aguardando_cliente" && (s.estado !== "em_analise" || comigo) && (
                <Botao icone="foto" onClick={() => setJanela("pedir")}>Pedir foto ao cliente</Botao>
              )}
              {atende && !s.pago_em && aberta && s.estado !== "recebida" && (
                <Botao icone="moeda" carregando={fazendo === "pagar"} onClick={() => void agir("pagar", () => api.confirmarPagamento(s.id), "Pagamento confirmado.")}>Confirmar pagamento</Botao>
              )}
              {s.estado === "emitida" && s.certificado_id && (atende || autentica) && <a className="botao botao--principal" href={link("autenticacoes", { id: s.certificado_id })}><Icone nome="email" tamanho={18} />Enviar ao cliente</a>}
              {admin && aberta && <Botao icone="fila" onClick={() => setJanela("prioridade")}>Mudar prioridade</Botao>}
              {atende && aberta && <Botao variante="fantasma" icone="fechar" onClick={() => setJanela("cancelar")}>Cancelar solicitação</Botao>}
            </div>
            {!estreito && (s.estado === "na_fila" || comigo) && (
              <p className="pequeno secundario atalhos">Atalhos: {s.estado === "na_fila" ? <><kbd>A</kbd> assumir · </> : null}{comigo ? <><kbd>E</kbd> parecer e certificado · </> : null}<kbd>P</kbd> pedir foto · <kbd>←</kbd><kbd>→</kbd> fotos · <kbd>+</kbd><kbd>−</kbd> zoom · <kbd>R</kbd> girar</p>
            )}
          </Cartao>

          <Historico s={s} eventos={eventos} recarregar={recarregar} />
        </div>
      </div>

      {estreito && principal && <div className="barra-fixa">{principal}</div>}

      <PedirFotos aberta={janela === "pedir"} fechar={() => setJanela(null)} s={s} faltam={faltam}
        confirmar={(t) => agir("pedir", () => api.pedirFotos(s.id, t), "Pedido registrado. O prazo está pausado.").then((ok) => ok && setJanela(null))} />
      <ComMotivo aberta={janela === "cancelar"} fechar={() => setJanela(null)} titulo={`Cancelar a solicitação #${s.numero}?`} botao="Cancelar solicitação" perigo
        texto="A solicitação sai da fila. O motivo fica no histórico."
        confirmar={(m) => agir("cancelar", () => api.cancelarSolicitacao(s.id, m), "Solicitação cancelada.").then((ok) => ok && setJanela(null))} />
      <ComMotivo aberta={janela === "devolver"} fechar={() => setJanela(null)} titulo="Devolver para a fila?" botao="Devolver" opcional
        texto="O item volta livre para outra pessoa assumir. O prazo continua correndo."
        confirmar={(m) => agir("devolver", () => api.devolver(s.id, m), "Item devolvido para a fila.").then((ok) => ok && setJanela(null))} />
      <Prioridade aberta={janela === "prioridade"} fechar={() => setJanela(null)} atual={s.prioridade}
        confirmar={(p, m) => agir("prioridade", () => api.priorizar(s.id, p, m), "Prioridade mudada.").then((ok) => ok && setJanela(null))} />
    </>
  );
}

function Dado({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return <div className="dado"><dt className="rotulo">{rotulo}</dt><dd>{children}</dd></div>;
}

// ---------------------------------------------------------------- Fotos grandes
function Visor({ fotos, usar, podeEscolher, alternarUso }: { fotos: FotoSolicitacao[]; usar: string[]; podeEscolher: boolean; alternarUso: (id: string) => void }) {
  const [atual, setAtual] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [giro, setGiro] = useState(0);
  const [comparar, setComparar] = useState<number | null>(null);
  const i = Math.min(atual, Math.max(0, fotos.length - 1));
  const f = fotos[i];
  const ir = (n: number) => { setAtual((n + fotos.length) % fotos.length); setZoom(1); setGiro(0); };

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const alvo = e.target as HTMLElement;
      if (e.ctrlKey || e.metaKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(alvo.tagName) || document.querySelector(".janela") || !fotos.length) return;
      if (e.key === "ArrowRight") ir(i + 1);
      else if (e.key === "ArrowLeft") ir(i - 1);
      else if (e.key === "+" || e.key === "=") setZoom((z) => Math.min(4, z + 0.5));
      else if (e.key === "-") setZoom((z) => Math.max(1, z - 0.5));
      else if (e.key === "r") setGiro((g) => (g + 90) % 360);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });

  if (!fotos.length) return <Cartao><Vazio icone="foto" titulo="Nenhuma foto ainda" texto="As fotos enviadas aparecem aqui, grandes, para a análise." /></Cartao>;

  const imagem = (foto: FotoSolicitacao, z: number, g: number) => (
    <div className="visor__quadro" tabIndex={0} role="group" aria-label={`Foto ampliada: ${foto.rotulo || "foto extra"}. Use as setas do teclado para rolar.`}
      onDoubleClick={() => setZoom((v) => (v > 1 ? 1 : 2))}>
      <img src={foto.url} alt={foto.rotulo || "Foto extra"} style={{ width: `${z * 100}%`, transform: g ? `rotate(${g}deg)` : undefined }} draggable={false} />
    </div>
  );

  return (
    <Cartao className="visor">
      <div className={comparar !== null ? "visor__duplo" : undefined}>
        <figure className="visor__figura">
          {imagem(f, zoom, giro)}
          <figcaption className="pequeno">
            {f.rotulo || "Foto extra"} · {f.largura}×{f.altura}
            {!f.ok && <> · <span className="texto-atencao">não passou na conferência</span></>}
          </figcaption>
        </figure>
        {comparar !== null && fotos[comparar] && (
          <figure className="visor__figura">
            {imagem(fotos[comparar], 1, 0)}
            <figcaption className="pequeno">
              <Selecao rotulo="Comparar com" ocultarRotulo value={String(comparar)} onChange={(e) => setComparar(Number(e.target.value))}>
                {fotos.map((x, j) => <option key={x.id} value={j}>{x.rotulo || `Foto extra ${j + 1}`}</option>)}
              </Selecao>
            </figcaption>
          </figure>
        )}
      </div>
      <div className="visor__controles linha">
        <Botao tamanho="pequeno" soIcone icone="voltar" aria-label="Foto anterior" onClick={() => ir(i - 1)} />
        <span className="pequeno secundario">{i + 1} de {fotos.length}</span>
        <Botao tamanho="pequeno" soIcone icone="seta" aria-label="Próxima foto" onClick={() => ir(i + 1)} />
        <span className="visor__separador" aria-hidden="true" />
        <Botao tamanho="pequeno" onClick={() => setZoom((z) => Math.max(1, z - 0.5))} disabled={zoom <= 1} aria-label="Diminuir zoom">−</Botao>
        <span className="pequeno" aria-live="polite">{Math.round(zoom * 100)}%</span>
        <Botao tamanho="pequeno" onClick={() => setZoom((z) => Math.min(4, z + 0.5))} disabled={zoom >= 4} aria-label="Aumentar zoom">+</Botao>
        <Botao tamanho="pequeno" icone="recarregar" onClick={() => setGiro((g) => (g + 90) % 360)}>Girar</Botao>
        {fotos.length > 1 && (
          <Botao tamanho="pequeno" aria-pressed={comparar !== null} onClick={() => setComparar((c) => (c === null ? (i + 1) % fotos.length : null))}>
            {comparar === null ? "Comparar lado a lado" : "Fechar comparação"}
          </Botao>
        )}
        {podeEscolher && (
          <label className="linha pequeno" style={{ gap: 6, minHeight: 36, cursor: "pointer" }}>
            <input type="checkbox" checked={usar.includes(f.id)} onChange={() => alternarUso(f.id)} style={{ width: 18, height: 18, accentColor: "#F5F5F2" }} />
            Usar no certificado
          </label>
        )}
      </div>
      <ul className="visor__miniaturas" aria-label="Fotos da peça">
        {fotos.map((x, j) => (
          <li key={x.id}>
            <button className={`miniatura${j === i ? " miniatura--atual" : ""}${!x.ok ? " miniatura--problema" : ""}`} aria-current={j === i || undefined}
              aria-label={`${x.rotulo || "Foto extra"}${usar.includes(x.id) ? ", vai no certificado" : ""}`} onClick={() => ir(j)}>
              <img src={x.url} alt="" loading="lazy" />
              {usar.includes(x.id) && <span className="miniatura__selo" aria-hidden="true"><Icone nome="certo" tamanho={12} /></span>}
            </button>
          </li>
        ))}
      </ul>
    </Cartao>
  );
}

// ---------------------------------------------------------------- Fotos que faltam / adicionar
function FotosDaSolicitacao({ s, fotos, faltam, obrigatorias, regras, recarregar }: {
  s: Solicitacao; fotos: FotoSolicitacao[]; faltam: string[]; obrigatorias: string[]; regras: Regras; recarregar: () => void;
}) {
  const { api, perfil } = usePortal();
  const avisar = useTorrada();
  const [enviando, setEnviando] = useState<string | null>(null);
  const equipe = perfil.papel !== "loja";
  const enviar = async (arquivo: File, rotulo: string) => {
    setEnviando(rotulo || "extra");
    try {
      const f = await prepararFoto(arquivo, regras);
      URL.revokeObjectURL(f.url);
      await api.enviarFoto(s.id, f.blob, { rotulo, largura: f.largura, altura: f.altura, nitidez: f.nitidez, ok: f.ok });
      avisar(f.ok ? "Foto enviada e conferida." : `Foto enviada, mas ${f.problema?.toLowerCase()}`, !f.ok);
      recarregar();
    } catch (e) { avisar((e as Error).message, true); } finally { setEnviando(null); }
  };
  const remover = async (f: FotoSolicitacao) => {
    try { await api.removerFoto(f); recarregar(); } catch (e) { avisar((e as Error).message, true); }
  };
  // a pessoa viu a foto e achou suficiente: vale como aprovada
  const aceitar = async (f: FotoSolicitacao) => {
    setEnviando(f.rotulo);
    try {
      const b = await (await fetch(f.url)).blob();
      await api.enviarFoto(s.id, b, { rotulo: f.rotulo, largura: f.largura, altura: f.altura, nitidez: f.nitidez, ok: true });
      await api.removerFoto(f);
      avisar("Foto aceita.");
    } catch (e) { avisar((e as Error).message, true); } finally { setEnviando(null); recarregar(); }
  };
  const ruins = fotos.filter((f) => !f.ok);
  return (
    <Cartao>
      <div className="cartao__cabeca">
        <h2 className="secao-titulo">Conferência das fotos</h2>
        <span className="pequeno secundario">{obrigatorias.length - faltam.length} de {obrigatorias.length} obrigatórias</span>
      </div>
      <ul className="lista-conferencia">
        {obrigatorias.map((r) => {
          const ok = fotos.some((f) => f.rotulo === r && f.ok);
          const tem = fotos.find((f) => f.rotulo === r);
          return (
            <li key={r} className={ok ? "ok" : "falta"}>
              <Icone nome={ok ? "certo" : "alerta"} tamanho={16} />
              <span>{r}{!ok && tem ? " (enviada, não passou)" : ""}</span>
              {!ok && tem && equipe && <Botao tamanho="pequeno" disabled={Boolean(enviando)} onClick={() => void aceitar(tem)} aria-label={`Aceitar a foto: ${r}`}>Aceitar assim</Botao>}
              {!ok && (
                <label className="botao botao--pequeno">
                  {enviando === r ? "Enviando…" : "Enviar"}
                  <input type="file" accept="image/*" className="so-leitor" aria-label={`Enviar foto: ${r}`} disabled={Boolean(enviando)}
                    onChange={(e) => { const a = e.target.files?.[0]; e.target.value = ""; if (a) void enviar(a, r); }} />
                </label>
              )}
            </li>
          );
        })}
      </ul>
      <div className="linha">
        <label className="botao botao--pequeno">
          <Icone nome="foto" tamanho={16} />{enviando === "extra" ? "Enviando…" : "Outra foto"}
          <input type="file" accept="image/*" className="so-leitor" disabled={Boolean(enviando)}
            onChange={(e) => { const a = e.target.files?.[0]; e.target.value = ""; if (a) void enviar(a, ""); }} />
        </label>
        {equipe && ruins.map((f) => (
          <Botao key={f.id} tamanho="pequeno" variante="fantasma" icone="fechar" onClick={() => void remover(f)}>Tirar "{f.rotulo || "extra"}"</Botao>
        ))}
      </div>
      {faltam.length > 0 && equipe && !s.loja && (
        <MensagemPronta texto={mensagemPedindoFotos(s.cliente_nome, faltam.map((r) => (fotos.some((f) => f.rotulo === r) ? `${r} (a enviada não ficou boa)` : r)), porOnde(s))} instagram={s.instagram} email={s.email} />
      )}
    </Cartao>
  );
}

// ---------------------------------------------------------------- Checklist da marca
function Checklist({ s, conf, setConf, estreito }: { s: Solicitacao; conf: Conferencia; setConf: (f: (c: Conferencia) => Conferencia) => void; estreito: boolean }) {
  const itens = useMemo(() => {
    const base = PRESETS[s.marca]?.pontos ?? [];
    return [...new Set([...DESTAQUES, ...base])];
  }, [s.marca]);
  const [passo, setPasso] = useState(0);
  const pontos = conf.pontos ?? [];
  const irr = conf.irregularidades ?? [];
  const alternar = (campo: "pontos" | "irregularidades", v: string) =>
    setConf((c) => { const l = c[campo] ?? []; return { ...c, [campo]: l.includes(v) ? l.filter((x) => x !== v) : [...l, v] }; });

  const item = (p: string) => (
    <label key={p} className={`item-checklist${DESTAQUES.includes(p) ? " item-checklist--destaque" : ""}`}>
      <input type="checkbox" checked={pontos.includes(p)} onChange={() => alternar("pontos", p)} />
      <span>{p[0].toUpperCase() + p.slice(1)}</span>
    </label>
  );
  const daMarca = itens.filter((p) => !DESTAQUES.includes(p));

  return (
    <Cartao>
      <div className="cartao__cabeca">
        <h2 className="secao-titulo">Checklist {s.marca && PRESETS[s.marca] ? `· ${s.marca}` : ""}</h2>
        <span className="pequeno secundario">{pontos.length} de {itens.length} conferidos</span>
      </div>
      <p className="pequeno secundario">Marque o que você já conferiu nas fotos. O parecer é seu: o aplicativo não sugere resultado.</p>
      {estreito ? (
        <div className="checklist-passos">
          <span className="pequeno secundario">Passo {Math.min(passo, itens.length) + 1} de {itens.length + 1}{passo < itens.length && DESTAQUES.includes(itens[passo]) ? " · essencial" : ""}</span>
          {passo < itens.length ? item(itens[passo]) : (
            <div className="coluna" style={{ gap: 8 }}>
              <span className="rotulo">Irregularidades encontradas (se houver)</span>
              <div className="chips">{IRREGULARIDADES.map((p) => <button key={p} type="button" className="chip" aria-pressed={irr.includes(p)} onClick={() => alternar("irregularidades", p)}>{p}</button>)}</div>
            </div>
          )}
          <div className="linha">
            <Botao tamanho="pequeno" disabled={passo === 0} onClick={() => setPasso((x) => x - 1)}>Anterior</Botao>
            <Botao tamanho="pequeno" disabled={passo >= itens.length} onClick={() => setPasso((x) => x + 1)}>Próximo</Botao>
          </div>
        </div>
      ) : (
        <>
          <span className="rotulo" style={{ marginTop: 10, display: "block" }}>Essenciais</span>
          <div className="checklist">{DESTAQUES.map(item)}</div>
          {daMarca.length > 0 && <>
            <span className="rotulo" style={{ marginTop: 14, display: "block" }}>{PRESETS[s.marca] ? `De praxe em ${s.marca}` : "Outros pontos"}</span>
            <div className="checklist">{daMarca.map(item)}</div>
          </>}
          <details className="irregularidades">
            <summary>Irregularidades encontradas (se houver){irr.length ? ` · ${irr.length}` : ""}</summary>
            <div className="chips">{IRREGULARIDADES.map((p) => <button key={p} type="button" className="chip" aria-pressed={irr.includes(p)} onClick={() => alternar("irregularidades", p)}>{p}</button>)}</div>
          </details>
        </>
      )}
    </Cartao>
  );
}

// ---------------------------------------------------------------- Histórico e observação interna
/** Pedido do site: o cliente manda as fotos pelo próprio link, sem passar por aqui. */
const porOnde = (s: Solicitacao) => (s.origem === "publico" ? `Envie por aqui, sem precisar de senha: ${linkDoPedido(s.id)}` : "");

const NOME_EVENTO: Record<string, string> = {
  criada: "Solicitação criada", foto: "Foto enviada", foto_removida: "Foto retirada", pagamento: "Pagamento confirmado",
  liberada: "Entrou na fila", assumida: "Assumida", devolvida: "Devolvida para a fila", pedido_fotos: "Fotos pedidas (prazo pausado)",
  retomada: "Prazo retomado", prioridade: "Prioridade mudada", cancelada: "Cancelada", nota: "Observação interna",
  emitida: "Certificado emitido", entregue: "Entregue por e-mail", envio_falhou: "E-mail não enviado",
};

function Historico({ s, eventos, recarregar }: { s: Solicitacao; eventos: EventoSolicitacao[]; recarregar: () => void }) {
  const { api, perfil } = usePortal();
  const avisar = useTorrada();
  const [nota, setNota] = useState("");
  const [salvando, setSalvando] = useState(false);
  const equipe = perfil.papel !== "loja";
  const anotar = async () => {
    if (!nota.trim()) return;
    setSalvando(true);
    try { await api.anotar(s.id, nota); setNota(""); recarregar(); } catch (e) { avisar((e as Error).message, true); } finally { setSalvando(false); }
  };
  return (
    <Cartao>
      <h2 className="secao-titulo">Histórico</h2>
      {equipe && (
        <form className="coluna" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); void anotar(); }}>
          <label className="rotulo" htmlFor={`nota-${s.id}`}>Observação interna</label>
          <textarea id={`nota-${s.id}`} className="entrada area" rows={2} maxLength={1000} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Só a equipe vê. A loja e o cliente não." />
          <Botao type="submit" tamanho="pequeno" carregando={salvando} disabled={!nota.trim()} style={{ alignSelf: "flex-start" }}>Anotar</Botao>
        </form>
      )}
      <ol className="historico">
        {[...eventos].reverse().map((e) => (
          <li key={e.id} className={e.tipo === "nota" ? "historico__nota" : undefined}>
            <span className="pequeno secundario">{new Date(e.quando).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })} · {e.quem_nome}</span>
            <span><strong>{NOME_EVENTO[e.tipo] ?? e.tipo}</strong>{e.texto ? `: ${e.texto}` : ""}</span>
          </li>
        ))}
      </ol>
    </Cartao>
  );
}

// ---------------------------------------------------------------- Janelas
function PedirFotos({ aberta, fechar, s, faltam, confirmar }: { aberta: boolean; fechar: () => void; s: Solicitacao; faltam: string[]; confirmar: (t: string) => Promise<unknown> }) {
  const [texto, setTexto] = useState("");
  const [indo, setIndo] = useState(false);
  useEffect(() => { if (aberta) setTexto(faltam.join(", ")); }, [aberta]); // eslint-disable-line react-hooks/exhaustive-deps
  const itens = texto.split(/[,\n]+/).map((x) => x.trim()).filter(Boolean);
  return (
    <Janela titulo="Pedir foto" aberta={aberta} fechar={fechar}
      pe={<><Botao onClick={fechar}>Voltar</Botao><Botao variante="principal" carregando={indo} disabled={!texto.trim()} onClick={async () => { setIndo(true); await confirmar(texto); setIndo(false); }}>Pedir e pausar o prazo</Botao></>}>
      <p className="pequeno secundario">{s.vence_em ? "O prazo para enquanto as fotos não chegam e volta de onde parou." : "O prazo ainda não começou: ele começa quando as fotos estiverem completas."}</p>
      <label className="rotulo" htmlFor="pedir-texto">O que falta</label>
      <textarea id="pedir-texto" className="entrada area" rows={3} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Ex.: foto do zíper de perto, com boa luz" data-foco-inicial />
      {s.loja
        ? <p className="pequeno secundario">A loja vê o pedido na conta dela.</p>
        : itens.length > 0 && <MensagemPronta texto={mensagemPedindoFotos(s.cliente_nome, itens, porOnde(s))} instagram={s.instagram} email={s.email} />}
    </Janela>
  );
}

function ComMotivo({ aberta, fechar, titulo, texto, botao, perigo, opcional, confirmar }: {
  aberta: boolean; fechar: () => void; titulo: string; texto: string; botao: string; perigo?: boolean; opcional?: boolean; confirmar: (m: string) => Promise<unknown>;
}) {
  const [motivo, setMotivo] = useState("");
  const [indo, setIndo] = useState(false);
  useEffect(() => { if (aberta) setMotivo(""); }, [aberta]);
  return (
    <Janela titulo={titulo} aberta={aberta} fechar={fechar}
      pe={<><Botao onClick={fechar}>Voltar</Botao><Botao variante={perigo ? "perigo" : "principal"} carregando={indo} disabled={!opcional && motivo.trim().length < 3}
        onClick={async () => { setIndo(true); await confirmar(motivo); setIndo(false); }}>{botao}</Botao></>}>
      <p className="pequeno secundario">{texto}</p>
      <label className="rotulo" htmlFor="motivo">{opcional ? "Motivo (opcional)" : "Motivo"}</label>
      <textarea id="motivo" className="entrada area" rows={2} maxLength={300} value={motivo} onChange={(e) => setMotivo(e.target.value)} data-foco-inicial />
    </Janela>
  );
}

function Prioridade({ aberta, fechar, atual, confirmar }: { aberta: boolean; fechar: () => void; atual: number; confirmar: (p: number, m: string) => Promise<unknown> }) {
  const [p, setP] = useState(atual);
  const [motivo, setMotivo] = useState("");
  const [indo, setIndo] = useState(false);
  useEffect(() => { if (aberta) { setP(atual); setMotivo(""); } }, [aberta, atual]);
  return (
    <Janela titulo="Mudar prioridade" aberta={aberta} fechar={fechar}
      pe={<><Botao onClick={fechar}>Voltar</Botao><Botao variante="principal" carregando={indo} disabled={motivo.trim().length < 3 || p === atual}
        onClick={async () => { setIndo(true); await confirmar(p, motivo); setIndo(false); }}>Salvar</Botao></>}>
      <p className="pequeno secundario">Maior prioridade sobe na fila, antes de quem vence primeiro. Fica registrado com o motivo.</p>
      <Selecao rotulo="Prioridade" value={String(p)} onChange={(e) => setP(Number(e.target.value))}>
        {Array.from({ length: 19 }, (_, i) => 9 - i).map((n) => <option key={n} value={n}>{n === 0 ? "0 (normal)" : n > 0 ? `+${n}` : n}</option>)}
      </Selecao>
      <label className="rotulo" htmlFor="motivo-prio">Motivo</label>
      <textarea id="motivo-prio" className="entrada area" rows={2} maxLength={300} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
    </Janela>
  );
}

// ============================================================================
// Emitir a partir da solicitação
// ============================================================================
async function paraDataUrl(url: string): Promise<string> {
  if (url.startsWith("data:")) return url;
  const b = await (await fetch(url)).blob();
  return new Promise((ok, falha) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = falha; r.readAsDataURL(b); });
}

function EmitirDaSolicitacao({ id }: { id: string }) {
  const { api, perfil } = usePortal();
  const dados = useCarregar(async (): Promise<OrigemEmissao | null> => {
    const s = await api.solicitacao(id);
    if (!s) return null;
    const fotos = await api.fotosSolicitacao(id);
    const escolhidas = s.conferencia.usar
      ? s.conferencia.usar.map((u) => fotos.find((f) => f.id === u)).filter((f): f is FotoSolicitacao => Boolean(f))
      : fotos.filter((f) => f.ok);
    const lista = await Promise.all(escolhidas.slice(0, MAX_NO_CERTIFICADO).map(async (f) => ({ src: await paraDataUrl(f.url), legenda: "" })));
    return { sol: s, fotos: lista };
  }, [api, id]);
  if (dados.erro) return <ErroTela texto={dados.erro} tentar={dados.recarregar} />;
  if (!dados.dados) return dados.carregando ? <Carregando texto="Trazendo os dados e as fotos da solicitação…" /> : <Vazio icone="busca" titulo="Solicitação não encontrada" />;
  const s = dados.dados.sol;
  if (s.estado !== "em_analise" || (s.autenticador_id !== perfil.id && perfil.papel !== "admin")) {
    return <Vazio icone="info" titulo="Este item não está em análise com você" texto="Assuma o item na fila antes de dar o parecer." acao={<a className="botao" href={link("fila", { id })}>Abrir solicitação</a>} />;
  }
  return <Emissao origem={dados.dados} />;
}

// ============================================================================
// Loja parceira: as próprias solicitações
// ============================================================================
export function SolicitacoesDaLoja() {
  const { api } = usePortal();
  const lista = useCarregar(() => api.solicitacoes(), [api]);
  const regras = useCarregar(() => api.regras(), [api]);
  const { agora } = useRelogio(api);
  useAoVivo(api, lista.recarregar);
  const todas = lista.dados ?? [];
  const pedidas = todas.filter((s) => s.estado === "aguardando_cliente" || (s.estado === "recebida" && regras.dados && faltandoDe(s, regras.dados).length));
  return (
    <section className="coluna" aria-label="Suas solicitações">
      <div className="cabeca-pagina" style={{ marginTop: 8 }}>
        <h2 className="secao-titulo">Suas solicitações</h2>
        <a className="botao botao--principal" href={link("dashboard", { nova: "1" })}><Icone nome="nova" tamanho={18} />Enviar peça</a>
      </div>
      {pedidas.length > 0 && <Faixa tom="atencao">A Legitt precisa de fotos em {pedidas.length} solicitação(ões). Abra para enviar.</Faixa>}
      {lista.erro ? <ErroTela texto={lista.erro} tentar={lista.recarregar} /> : !lista.dados ? <Carregando linhas={2} />
        : todas.length === 0 ? <Vazio icone="loja" titulo="Nenhuma solicitação ainda" texto="Envie a primeira peça para a Legitt autenticar." />
        : (
          <ul className="cartoes-fila">
            {todas.map((s) => (
              <li key={s.id}>
                <a className="cartao-fila" href={link("dashboard", { solicitacao: s.id })}>
                  <span className="cartao-fila__pos">#{s.numero}</span>
                  <span className="cartao-fila__foto">{s.capa ? <img src={s.capa} alt="" loading="lazy" /> : <Icone nome="foto" tamanho={22} />}</span>
                  <span className="cartao-fila__corpo">
                    <strong className="cartao-fila__titulo">{[s.marca, s.categoria].filter(Boolean).join(" · ")}</strong>
                    <span className="pequeno secundario">{s.cliente_nome}{s.modelo ? ` · ${s.modelo}` : ""}</span>
                    <span className="cartao-fila__linha"><EtiquetaEstado estado={s.estado} />{s.certificado_id && <span className="pequeno mono">{s.certificado_id}</span>}</span>
                    <Prazo s={s} agora={agora} prazoMin={regras.dados?.prazo_minutos} avisoMin={regras.dados?.aviso_minutos} compacto />
                  </span>
                  <Icone nome="seta" tamanho={18} />
                </a>
              </li>
            ))}
          </ul>
        )}
    </section>
  );
}

export function SolicitacaoDaLoja({ id }: { id: string }) {
  const { api } = usePortal();
  const avisar = useTorrada();
  const sol = useCarregar(() => api.solicitacao(id), [api, id]);
  const fotos = useCarregar(() => api.fotosSolicitacao(id), [api, id]);
  const eventos = useCarregar(() => api.eventosSolicitacao(id), [api, id]);
  const regras = useCarregar(() => api.regras(), [api]);
  const { agora } = useRelogio(api);
  const recarregar = useCallback(() => { void sol.recarregar(); void fotos.recarregar(); void eventos.recarregar(); }, [sol.recarregar, fotos.recarregar, eventos.recarregar]); // eslint-disable-line react-hooks/exhaustive-deps
  useAoVivo(api, recarregar);
  const [indo, setIndo] = useState(false);
  const s = sol.dados;
  if (sol.erro && !s) return <ErroTela texto={sol.erro} tentar={sol.recarregar} />;
  if (regras.erro && !regras.dados) return <ErroTela texto={regras.erro} tentar={regras.recarregar} />;
  if (!s || !regras.dados) return sol.carregando || !regras.dados ? <Carregando /> : <Vazio icone="busca" titulo="Solicitação não encontrada" acao={<a className="botao" href={link("dashboard")}>Voltar</a>} />;
  const obrigatorias = fotosObrigatorias(regras.dados, s.categoria, s.servico);
  const lista = fotos.dados ?? [];
  const faltam = obrigatorias.filter((r) => !lista.some((f) => f.rotulo === r && f.ok));
  const podeFotos = s.estado === "recebida" || s.estado === "aguardando_cliente";
  const pedidaEm = (eventos.dados ?? []).filter((e) => e.tipo === "pedido_fotos").map((e) => e.quando).sort().pop() ?? "";
  const mandou = lista.some((f) => f.criado_em > pedidaEm);
  return (
    <>
      <div className="cabeca-pagina">
        <div>
          <a className="pequeno secundario link-voltar" href={link("dashboard")}><Icone nome="voltar" tamanho={16} />Início</a>
          <h1 className="titulo-pagina">#{s.numero} · {pecaDe(s)}</h1>
          <p className="subtitulo linha" style={{ gap: 8 }}><EtiquetaEstado estado={s.estado} />{s.cliente_nome}</p>
        </div>
        <div className="analise-prazo"><Prazo s={s} agora={agora} prazoMin={regras.dados.prazo_minutos} avisoMin={regras.dados.aviso_minutos} /></div>
      </div>
      {s.estado === "aguardando_cliente" && <Faixa tom="atencao">A Legitt pediu: {s.pedido_fotos || "mais fotos"}. Envie abaixo e toque em "Enviei as fotos".</Faixa>}
      {s.estado === "recebida" && !s.pago_em && <Faixa>A Legitt ainda vai confirmar o pagamento.</Faixa>}
      {s.certificado_id && <Faixa tom="ok">Certificado emitido: <a href={link("autenticacoes", { id: s.certificado_id })} className="mono">{s.certificado_id}</a></Faixa>}
      <div className="grade-analise">
        <div className="coluna">
          <Visor fotos={lista} usar={[]} podeEscolher={false} alternarUso={() => undefined} />
          {podeFotos && <FotosDaSolicitacao s={s} fotos={lista} faltam={faltam} obrigatorias={obrigatorias} regras={regras.dados} recarregar={recarregar} />}
          {s.estado === "aguardando_cliente" && (
            <Botao variante="principal" largo icone="certo" carregando={indo} disabled={!mandou}
              onClick={async () => { setIndo(true); try { await api.retomar(s.id); avisar("Avisamos a Legitt. A análise continua."); recarregar(); } catch (e) { avisar((e as Error).message, true); } finally { setIndo(false); } }}>
              Enviei as fotos
            </Botao>
          )}
        </div>
        <div className="coluna"><Historico s={s} eventos={eventos.dados ?? []} recarregar={recarregar} /></div>
      </div>
    </>
  );
}
