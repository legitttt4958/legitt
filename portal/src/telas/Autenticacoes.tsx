// Autenticações: arquivo de certificados, emissão e envio ao cliente.
// O desenho é o do aplicativo atual (src/certificado/desenho.js), sem mudança.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePortal, useCarregar } from "../app/contexto";
import { irPara, link, type Rota } from "../app/rota";
import {
  Botao, Campo, Carregando, Cartao, ErroTela, Etiqueta, Faixa, Janela, Selecao, Tabela, Vazio, useTorrada, type Coluna,
} from "../ui/componentes";
import { Icone } from "../ui/Icone";
import type { Certificado, PedidoCertificado, Solicitacao, Veredito } from "../dados/tipos";
import {
  CATEGORIAS, CONSERVACAO, IRREGULARIDADES, METODOS, MODELOS, PONTOS, PRESETS, RESPONSAVEIS,
  baixar, comprimirImagem, fmtData, type FotoCert,
} from "../certificado/desenho";
import {
  imagemGuardadaComoDataUrl, imagemParaGuardar, paraDesenho, pdfDaImagem,
} from "../certificado/arquivos";
import { CabecaPagina } from "./Abas";
import { hojeSP } from "../certificado/cabe";
import { ApagarCertificado, EditarCertificado } from "./EditarCertificado";
import { imagemDoCertificado } from "../certificado/modelo";
import { lerMensagem } from "../certificado/colar";
import { planilha } from "../certificado/planilha";
import { EnviarCliente } from "./EnviarCliente";
import { TrazerDaGaleria } from "./Galeria";

const MAX_FOTOS = 6;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const NOME_VEREDITO: Record<Veredito, string> = { autentico: "Autêntico", inautentico: "Não autêntico" };

export function Autenticacoes({ rota }: { rota: Rota }) {
  const { perfil } = usePortal();
  const podeEmitir = perfil.papel === "admin" || perfil.papel === "autenticador";
  if (rota.params.has("novo") && podeEmitir) return <Emissao key={`${rota.params.get("novo")}|${rota.params.get("transferir") ?? ""}`} transferir={rota.params.get("transferir") ?? undefined} />;
  if (rota.params.has("galeria") && perfil.papel === "admin") return <TrazerDaGaleria />;
  return <Arquivo rota={rota} podeEmitir={podeEmitir} />;
}

// ============================================================================
// Arquivo de certificados
// ============================================================================
function Arquivo({ rota, podeEmitir }: { rota: Rota; podeEmitir: boolean }) {
  const { api, perfil } = usePortal();
  const [termo, setTermo] = useState("");
  const [busca, setBusca] = useState("");
  const [veredito, setVeredito] = useState<Veredito | "">("");
  useEffect(() => { const t = setTimeout(() => setBusca(termo), 250); return () => clearTimeout(t); }, [termo]);
  const lista = useCarregar(() => api.certificados({ termo: busca, veredito }), [api, busca, veredito], busca || veredito ? undefined : "arquivo");
  const avisar = useTorrada();
  const [baixando, setBaixando] = useState(false);
  const baixarPlanilha = async () => {
    setBaixando(true);
    try { baixar(planilha(await api.historico()), `legitt-certificados-${hojeSP()}.csv`, "text/csv;charset=utf-8"); }
    catch (e) { avisar((e as Error).message, true); } finally { setBaixando(false); }
  };
  const aberto = rota.params.get("id");
  const fechar = useCallback(() => { window.location.hash = link("autenticacoes").slice(1); }, []);

  const colunas: Coluna<Certificado>[] = [
    { titulo: "Certificado", principal: true, celula: (c) => (
      <span className="coluna" style={{ gap: 2 }}>
        <span className="mono">{c.id}</span>
        <span className="pequeno secundario">{[c.marca, c.modelo || c.categoria].filter(Boolean).join(" · ") || "Sem marca"}</span>
      </span>) },
    { titulo: "Titular", celula: (c) => c.titular || "—" },
    { titulo: "Parecer", celula: (c) => <Etiqueta tom={c.veredito === "autentico" ? "ok" : "erro"}>{NOME_VEREDITO[c.veredito]}</Etiqueta> },
    { titulo: "Emissão", celula: (c) => fmtData(c.emissao) },
    { titulo: "Entrega", celula: (c) => c.enviado_em ? <span className="pequeno">E-mail enviado</span> : <span className="pequeno secundario">{c.origem === "importado" ? "Do aplicativo antigo" : "Não enviado"}</span> },
    { titulo: "Abrir", acoes: true, celula: (c) => <a className="botao botao--pequeno" href={link("autenticacoes", { id: c.id })} aria-label={`Abrir ${c.id}`}>Abrir</a> },
  ];

  return (
    <>
      <CabecaPagina
        titulo="Autenticações"
        texto={perfil.papel === "loja" ? "Certificados das peças da sua loja." : "Arquivo completo de certificados."}
        acoes={podeEmitir ? <>
          {perfil.papel === "admin" && <Botao icone="baixar" carregando={baixando} onClick={() => void baixarPlanilha()}>Baixar planilha</Botao>}
          {perfil.papel === "admin" && <a className="botao" href={link("autenticacoes", { galeria: "1" })}><Icone nome="foto" tamanho={18} />Trazer da galeria</a>}
          <a className="botao botao--principal" href={link("autenticacoes", { novo: "1" })}><Icone nome="nova" tamanho={18} />Emitir certificado</a>
        </> : undefined}
      />
      <div className="coluna">
        <Campo rotulo="Buscar certificado" ocultarRotulo type="search" placeholder="Buscar por número, código, marca ou titular" value={termo} onChange={(e) => setTermo(e.target.value)} />
        <div className="chips" role="group" aria-label="Filtrar por parecer">
          {([["", "Todos"], ["autentico", "Autênticos"], ["inautentico", "Não autênticos"]] as const).map(([id, nome]) => (
            <button key={id} className="chip" aria-pressed={veredito === id} onClick={() => setVeredito(id)}>{nome}</button>
          ))}
        </div>
      </div>
      {lista.carregando && !lista.dados ? <Carregando linhas={4} />
        : lista.erro ? <ErroTela texto={lista.erro} tentar={lista.recarregar} />
          : lista.dados!.length === 0
            ? (busca || veredito
              ? <Vazio icone="busca" titulo="Nenhum certificado encontrado" texto="Confira o que foi digitado ou limpe o filtro." />
              : <Vazio icone="selo" titulo="Nenhum certificado no aplicativo ainda"
                  texto={podeEmitir ? "Emita o primeiro certificado, traga os antigos pelas imagens (Trazer da galeria) ou os do aplicativo antigo (Administração › Trazer do aplicativo antigo)." : "Os certificados aparecem aqui assim que forem emitidos."}
                  acao={podeEmitir ? <a className="botao botao--principal" href={link("autenticacoes", { novo: "1" })}>Emitir certificado</a> : undefined} />)
            : <>
                <p className="pequeno secundario">{lista.dados!.length === 300 ? "Mostrando os 300 mais recentes. Use a busca para achar os mais antigos." : `${lista.dados!.length} certificado(s)`}</p>
                <Tabela rotulo="Certificados" colunas={colunas} linhas={lista.dados!} chave={(c) => c.id} />
              </>}
      {aberto && <DetalheCertificado id={aberto} fechar={fechar} aoMudar={lista.recarregar} />}
    </>
  );
}

function Dado({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div className="dado">
      <dt className="rotulo">{rotulo}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function DetalheCertificado({ id, fechar, aoMudar }: { id: string; fechar: () => void; aoMudar: () => void }) {
  const { api, perfil } = usePortal();
  const cert = useCarregar(() => api.certificado(id), [api, id]);
  const [imagem, setImagem] = useState<string | null | undefined>(undefined);
  const [vez, setVez] = useState(0);
  useEffect(() => {
    let vivo = true;
    setImagem(undefined);
    api.imagemCertificado(id).then((u) => { if (vivo) setImagem(u); }).catch(() => { if (vivo) setImagem("erro"); });
    return () => { vivo = false; };
  }, [api, id, vez]);
  const c = cert.dados;
  const ehEquipe = perfil.papel !== "loja";
  const [modo, setModo] = useState<"ver" | "editar" | "apagar">("ver");
  const podeTransferir = c?.veredito === "autentico" && (perfil.papel === "admin" || perfil.papel === "autenticador");

  // O PDF fica pronto antes do toque: o navegador só deixa abrir o e-mail na hora do clique
  const [pdf, setPdf] = useState<Uint8Array | null>(null);
  const [erroPdf, setErroPdf] = useState(false);
  useEffect(() => {
    setPdf(null); setErroPdf(false);
    if (!imagem || imagem === "erro" || !c) return;
    let vivo = true;
    imagemGuardadaComoDataUrl(imagem).then((d) => { if (vivo) setPdf(pdfDaImagem(d, { id: c.id, marca: c.marca, modelo: c.modelo })); })
      .catch(() => { if (vivo) setErroPdf(true); });
    return () => { vivo = false; };
  }, [imagem, c?.id]);

  return (
    <Janela titulo={c?.id ?? id} aberta fechar={fechar} className="janela--larga">
      {cert.carregando && !c ? <Carregando /> : cert.erro ? <ErroTela texto={cert.erro} tentar={cert.recarregar} />
        : !c ? <Vazio icone="busca" titulo="Certificado não encontrado" texto="Ele pode não existir ou não estar disponível para você." />
          : (
            <div className="detalhe-cert">
              <div className="previa-cert">
                {imagem === undefined ? <Carregando texto="Abrindo a imagem…" />
                  : imagem === "erro" ? <ErroTela texto="A imagem não abriu. Confira a internet." tentar={() => setVez((v) => v + 1)} />
                  : imagem ? <img src={imagem} alt={`Certificado ${c.id}: ${c.marca}, ${NOME_VEREDITO[c.veredito].toLowerCase()}`} />
                    : <Vazio icone="foto" titulo="Imagem não guardada" texto="Os dados do certificado estão guardados, mas a imagem não foi enviada ao aplicativo." />}
              </div>
              {modo === "editar" ? <EditarCertificado cert={c} cancelar={() => setModo("ver")} pronto={(n) => {
                setModo("ver"); aoMudar();
                if (n.id === c.id) cert.recarregar(); else location.hash = link("autenticacoes", { id: n.id });
              }} /> : modo === "apagar" ? <ApagarCertificado cert={c} cancelar={() => setModo("ver")} pronto={() => { aoMudar(); fechar(); }} /> : <div className="coluna">
                <div className="linha">
                  <Etiqueta tom={c.veredito === "autentico" ? "ok" : "erro"}>{NOME_VEREDITO[c.veredito]}</Etiqueta>
                  {c.origem === "importado" && <Etiqueta tom="neutra" icone={null}>{(c.dados as { fonte?: string } | null)?.fonte === "galeria" ? "Veio da galeria" : "Veio do aplicativo antigo"}</Etiqueta>}
                </div>
                <dl className="dados">
                  <Dado rotulo="Peça">{[c.marca, c.modelo, c.categoria].filter(Boolean).join(" · ") || "—"}</Dado>
                  <Dado rotulo="Titular">{c.titular || "—"}</Dado>
                  {c.veredito === "autentico" && <Dado rotulo="Código de validação"><span className="mono">{c.codigo ?? "—"}</span></Dado>}
                  <Dado rotulo="Emissão">{fmtData(c.emissao)}</Dado>
                  <Dado rotulo="Validade">{c.validade ? fmtData(c.validade) : "Permanente"}</Dado>
                  <Dado rotulo="Autenticador">{c.autenticador || "—"}</Dado>
                  {ehEquipe && <Dado rotulo="E-mail">{c.enviado_em ? `Enviado para ${c.enviado_para} em ${new Date(c.enviado_em).toLocaleString("pt-BR")}` : "Ainda não enviado"}</Dado>}
                  {ehEquipe && c.drive_url && <Dado rotulo="Google Drive"><a href={c.drive_url} target="_blank" rel="noreferrer">Abrir o PDF no Drive</a></Dado>}
                </dl>
                <div className="linha">
                  <Botao icone="baixar" disabled={!pdf} onClick={() => pdf && baixar(pdf, `${c.id}.pdf`, "application/pdf")}>Baixar PDF</Botao>
                  {imagem && imagem !== "erro" && <a className="botao" href={imagem} download={`${c.id}.jpg`}><Icone nome="foto" tamanho={18} />Baixar imagem</a>}
                </div>
                {podeTransferir && <a className="botao" style={{ alignSelf: "flex-start" }} href={link("autenticacoes", { novo: "1", transferir: c.id })}>Transferir para outro dono</a>}
                {erroPdf && <Faixa tom="erro">Não foi possível montar o PDF. Feche e abra de novo.</Faixa>}
                {ehEquipe && (pdf || imagem === null) && <EnviarCliente cert={c} pdf={pdf} aoMarcar={() => { cert.recarregar(); aoMudar(); }} />}
                {perfil.papel === "admin" && (
                  <div className="linha">
                    <Botao onClick={() => setModo("editar")}>Editar dados</Botao>
                    <Botao variante="perigo" onClick={() => setModo("apagar")}>Apagar</Botao>
                  </div>
                )}
              </div>}
            </div>
          )}
    </Janela>
  );
}

// ============================================================================
// Emissão
// ============================================================================
type Formulario = Omit<PedidoCertificado, "legendas"> & { fotos: FotoCert[] };

const RASCUNHO = "legitt-portal:rascunho-certificado";

function formVazio(autenticador: string): Formulario {
  return {
    marca: "", modelo: "", categoria: "", materiais: "", condicao: "", titular: "", metodo: METODOS[0], pontos: [],
    observacoes: "", autenticador, colaborador: "", veredito: "autentico", anterior: "", emissao: hojeSP(),
    validade: "", marcaDagua: true, loja_id: null, email_cliente: "", fotos: [],
  };
}

function lerRascunho(autenticador: string): Formulario {
  try {
    const r = JSON.parse(sessionStorage.getItem(RASCUNHO) ?? "null");
    if (r && typeof r === "object") return { ...formVazio(autenticador), ...r, emissao: hojeSP(), fotos: [] };
  } catch { /* rascunho estragado: começa do zero */ }
  return formVazio(autenticador);
}

/** Emitir a partir de uma solicitação da fila: dados e fotos já vêm preenchidos. */
export type OrigemEmissao = { sol: Solicitacao; fotos: FotoCert[] };

function formDaSolicitacao(s: Solicitacao, fotos: FotoCert[], autenticador: string): Formulario {
  const p = PRESETS[s.marca];
  return {
    ...formVazio(autenticador), marca: s.marca, modelo: s.modelo, categoria: s.categoria || p?.categoria || "",
    materiais: p?.materiais ?? "", titular: s.cliente_nome, email_cliente: s.email ?? "", loja_id: s.loja_id, fotos,
    pontos: [], observacoes: "",
  };
}

export function Emissao({ origem, transferir }: { origem?: OrigemEmissao; transferir?: string }) {
  const { api, perfil } = usePortal();
  const avisar = useTorrada();
  // O nome de quem entrou; se não estiver na lista, o último que esta mesma pessoa escolheu.
  const guardaNome = `legitt-portal:autenticador:${perfil.id}`;
  const [nomePadrao] = useState(() => RESPONSAVEIS.find((n) => n.toLowerCase() === (perfil.nome || "").toLowerCase())
    ?? RESPONSAVEIS.find((n) => n === localStorage.getItem(guardaNome)) ?? "");
  const [f, setF] = useState<Formulario>(() => (origem ? formDaSolicitacao(origem.sol, origem.fotos, nomePadrao) : lerRascunho(nomePadrao)));
  // O parecer começa sem escolha: quem decide é sempre a pessoa.
  const [escolhido, setEscolhido] = useState(false);
  const [tocado, setTocado] = useState(false);
  const [previa, setPrevia] = useState<string | null>(null);
  const [previaFalhou, setPreviaFalhou] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const [emitindo, setEmitindo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [resultado, setResultado] = useState<{ cert: Certificado; imagem: string } | null>(null);
  const [lendoFotos, setLendoFotos] = useState(false);
  const cache = useRef(new Map<string, unknown>());
  // Mesmo pedido, mesmo certificado: repetir depois de uma queda de internet não emite outro.
  const pedido = useRef(crypto.randomUUID());
  const emitido = useRef<Certificado | null>(null);
  const clientes = useCarregar(() => api.clientes(), [api]);
  const lojas = { dados: (clientes.dados ?? []).filter((c) => c.tipo === "loja") };
  const conhecidos = (clientes.dados ?? []).filter((c) => c.tipo !== "loja");
  /** Cliente que já tem cadastro: o e-mail vem sozinho (só com um cadastro desse nome). */
  const emailDe = (nome: string) => {
    const l = conhecidos.filter((c) => igual(c.nome, nome));
    return l.length === 1 ? l[0].email ?? "" : "";
  };
  const usados = useCarregar(() => (origem ? Promise.resolve([] as Certificado[]) : api.historico()), [api, origem]);
  const chave = useCarregar(() => (perfil.papel === "admin" ? api.chaveGuardada() : Promise.resolve(true)), [api, perfil.papel]);

  // transferência: mesma peça, outro dono
  useEffect(() => {
    if (!transferir) return;
    let vivo = true;
    api.certificado(transferir).then((c) => {
      if (!vivo || !c) return;
      const d = (c.dados ?? {}) as Partial<PedidoCertificado>;
      setF((x) => ({ ...formVazio(x.autenticador), marca: c.marca, modelo: c.modelo, categoria: c.categoria, materiais: d.materiais ?? "",
        condicao: CONSERVACAO.includes(d.condicao ?? "") ? d.condicao! : "", pontos: (d.pontos ?? []).filter((p) => PONTOS.includes(p)), anterior: c.id }));
    }).catch((e) => avisar((e as Error).message, true));
    return () => { vivo = false; };
  }, [api, transferir, avisar]);

  const [colando, setColando] = useState(false);
  const preencher = (texto: string) => {
    const l = lerMensagem(texto);
    const achou = [l.nome && "nome", l.email && "e-mail", l.marca && "marca", l.modelo && "modelo"].filter(Boolean);
    if (!achou.length) { avisar("Não achei nome, e-mail nem peça nesse texto.", true); return false; }
    const p = PRESETS[l.marca ?? ""];
    const [, categoria, materiais] = (p?.modelos ?? []).map((m) => m.split("|")).find(([n]) => n === l.modelo) ?? [];
    setF((x) => ({
      ...x, titular: l.nome ?? x.titular, email_cliente: l.email ?? (x.email_cliente || emailDe(l.nome ?? "")),
      ...(l.marca ? { marca: l.marca, modelo: l.modelo ?? "" } : {}),
      ...(l.marca && x.categoria !== "Perfume" ? { categoria: categoria || p?.categoria || "", materiais: materiais || p?.materiais || "",
        pontos: x.veredito === "inautentico" ? x.pontos : p?.pontos ?? [] } : {}),
    }));
    avisar(`Preenchido: ${achou.join(", ")}. Confira antes de emitir.`);
    return true;
  };
  const colar = async () => {
    try { if (!preencher(await navigator.clipboard.readText())) setColando(true); } catch { setColando(true); }
  };

  const mudar = <K extends keyof Formulario>(k: K, v: Formulario[K]) => setF((x) => ({ ...x, [k]: v }));

  // guarda o rascunho (sem fotos) enquanto a pessoa preenche
  useEffect(() => {
    if (resultado || origem) return;
    const { fotos: _f, ...resto } = f;
    sessionStorage.setItem(RASCUNHO, JSON.stringify(resto));
  }, [f, resultado, origem]);

  // prévia ao vivo, com o desenho do aplicativo
  useEffect(() => {
    if (resultado) return;
    let vivo = true;
    const t = setTimeout(async () => {
      try {
        const d = await imagemDoCertificado({ ...desenhoDoForm(f), id: "PRÉVIA", sig: null, cifra: null }, cache.current);
        if (vivo) { setPrevia(d); setPreviaFalhou(false); }
      } catch { if (vivo) setPreviaFalhou(true); }
    }, 300);
    return () => { vivo = false; clearTimeout(t); };
  }, [f, resultado]);

  const perfume = f.categoria === "Perfume";
  const doModelo = (modelo: string) => (PRESETS[f.marca]?.modelos ?? []).map((m) => m.split("|")).find(([n]) => n === modelo) ?? [];
  const trocarServico = (paraPerfume: boolean) => {
    if (paraPerfume === perfume) return;
    const p = paraPerfume ? undefined : PRESETS[f.marca];
    const [, categoria, materiais] = doModelo(f.modelo);
    setF((x) => ({ ...x, categoria: paraPerfume ? "Perfume" : categoria || p?.categoria || "", materiais: paraPerfume ? "" : materiais || p?.materiais || "",
      pontos: x.veredito === "inautentico" ? x.pontos : p?.pontos ?? [] }));
  };

  // "PLAY x Converse|Tênis|Lona": o modelo conhecido já traz categoria e materiais
  const escolherModelo = (modelo: string) => {
    const [, categoria, materiais] = doModelo(modelo);
    setF((x) => ({ ...x, modelo, ...(perfume ? {} : { categoria: categoria || x.categoria, materiais: materiais || x.materiais }) }));
  };

  // Opções prontas: o que mais sai nos certificados do painel vem primeiro
  const contar = (campo: "marca" | "modelo" | "categoria", marca?: string) => {
    const n = new Map<string, number>();
    for (const c of usados.dados ?? []) {
      if ((c.categoria === "Perfume") !== perfume || !c[campo] || (marca && !igual(c.marca, marca))) continue;
      n.set(c[campo], (n.get(c[campo]) ?? 0) + 1);
    }
    return [...n].sort((a, b) => b[1] - a[1]).map(([v]) => v);
  };
  const juntas = (...l: string[][]) => l.flat().filter((v, i, t) => t.findIndex((x) => igual(x, v)) === i);
  const buscar = (l: string[], t: string) => (!t.trim() || l.some((x) => igual(x, t)) ? l : l.filter((x) => simples(x).includes(simples(t))));
  const marcas = buscar(juntas(contar("marca"), Object.keys(PRESETS)), f.marca);
  const doCatalogo = perfume ? [] : (PRESETS[f.marca]?.modelos ?? []).map((m) => m.split("|")[0]);
  const daMarca = f.marca.trim() ? juntas(contar("modelo", f.marca), doCatalogo) : [];
  const modelos = buscar(daMarca.length || perfume ? daMarca : MODELOS, f.modelo);
  const categorias = buscar(juntas(contar("categoria").filter((c) => CATEGORIAS.includes(c)), CATEGORIAS), f.categoria);
  const tocarMarca = (marca: string) => {
    if (igual(marca, f.marca)) return;
    // troca de marca: sai o modelo e o material que vieram da marca anterior
    const antes = PRESETS[f.marca];
    const [conhecido, , material] = doModelo(f.modelo);
    setF((x) => ({ ...x, modelo: conhecido ? "" : x.modelo, materiais: [antes?.materiais, material].includes(x.materiais) ? "" : x.materiais }));
    escolherMarca(marca);
  };

  const escolherMarca = (marca: string) => {
    if (perfume) { mudar("marca", marca); return; }
    const p = PRESETS[marca];
    setF((x) => ({
      ...x, marca,
      categoria: p?.categoria || x.categoria,
      materiais: x.materiais || p?.materiais || "",
      pontos: x.veredito === "inautentico" ? x.pontos : (p?.pontos || x.pontos),
    }));
  };

  const conferidos = (v: Veredito) => (v === "autentico" ? origem?.sol.conferencia.pontos : origem?.sol.conferencia.irregularidades) ?? [];
  const trocarParecer = (v: Veredito) => {
    setF((x) => (x.veredito === v && escolhido ? x : { ...x, veredito: v, pontos: origem ? conferidos(v) : x.veredito === v ? x.pontos : v === "autentico" && !perfume ? PRESETS[x.marca]?.pontos ?? [] : [] }));
    setEscolhido(true);
  };
  const alternarPonto = (p: string) => setF((x) => ({ ...x, pontos: x.pontos.includes(p) ? x.pontos.filter((y) => y !== p) : [...x.pontos, p] }));

  const adicionarFotos = async (escolhidos: FileList | File[] | null) => {
    const arquivos = [...(escolhidos ?? [])]; // cópia: o campo é limpo em seguida
    if (!arquivos.length) return;
    setLendoFotos(true);
    try {
      const novas: FotoCert[] = [];
      for (const a of arquivos.slice(0, MAX_FOTOS - f.fotos.length)) {
        if (!a.type.startsWith("image/")) continue;
        novas.push({ src: await comprimirImagem(a), legenda: "" });
      }
      setF((x) => ({ ...x, fotos: [...x.fotos, ...novas].slice(0, MAX_FOTOS) }));
      if (arquivos.length > MAX_FOTOS - f.fotos.length) avisar(`No máximo ${MAX_FOTOS} fotos por certificado.`, true);
    } catch { avisar("Não foi possível ler uma das fotos.", true); } finally { setLendoFotos(false); }
  };

  // foto copiada (Ctrl+V) ou arrastada para a tela entra direto
  const receber = useRef(adicionarFotos);
  receber.current = adicionarFotos;
  useEffect(() => {
    if (resultado) return;
    const imagens = (d: DataTransfer | null) => [...(d?.files ?? [])].filter((a) => a.type.startsWith("image/"));
    const naColagem = (e: ClipboardEvent) => { const l = imagens(e.clipboardData); if (l.length) { e.preventDefault(); void receber.current(l); } };
    const porCima = (e: DragEvent) => { if (e.dataTransfer?.types.includes("Files")) e.preventDefault(); };
    const soltou = (e: DragEvent) => { if (e.dataTransfer?.types.includes("Files")) { e.preventDefault(); void receber.current(imagens(e.dataTransfer)); } };
    document.addEventListener("paste", naColagem);
    document.addEventListener("dragover", porCima);
    document.addEventListener("drop", soltou);
    return () => { document.removeEventListener("paste", naColagem); document.removeEventListener("dragover", porCima); document.removeEventListener("drop", soltou); };
  }, [resultado]);

  const emailRuim = Boolean(f.email_cliente.trim()) && !EMAIL.test(f.email_cliente.trim());
  // Peça de loja parceira pode ficar sem e-mail: a loja baixa o certificado pelo aplicativo.
  const emailFalta = !origem && !f.email_cliente.trim() && !f.loja_id;
  const problemas = [
    !origem && !f.titular.trim() && "Informe o nome do cliente.",
    emailFalta && "Informe o e-mail para receber o certificado.",
    !escolhido && "Escolha o parecer.",
    !f.marca.trim() && "Informe a marca.",
    !f.autenticador.trim() && "Escolha o autenticador.",
    emailRuim && "Confira o e-mail do cliente.",
  ].filter(Boolean) as string[];

  const emitir = async () => {
    setErro(null);
    setEmitindo(true);
    try {
      const dados: PedidoCertificado = {
        pedido_id: pedido.current,
        marca: f.marca.trim(), modelo: f.modelo.trim(), categoria: f.categoria.trim(), materiais: f.materiais.trim(),
        condicao: f.condicao, titular: f.titular.trim(), metodo: f.metodo, pontos: f.pontos, observacoes: f.observacoes.trim(),
        autenticador: f.autenticador, colaborador: f.colaborador, veredito: f.veredito, anterior: f.anterior.trim(),
        emissao: f.emissao, validade: "", marcaDagua: f.marcaDagua,
        legendas: f.fotos.map((x) => x.legenda ?? ""), loja_id: f.loja_id, email_cliente: f.email_cliente.trim(),
        ...(origem ? { solicitacao_id: origem.sol.id } : {}),
      };
      const cert = emitido.current ?? (emitido.current = await api.emitir(dados));
      localStorage.setItem(guardaNome, f.autenticador);
      const imagem = await imagemDoCertificado(paraDesenho(cert, f.fotos), cache.current)
        .catch(() => { throw new Error(`O certificado ${cert.id} foi emitido, mas a imagem não foi desenhada. Toque de novo: só a imagem será refeita.`); });
      setResultado({ cert, imagem });
      setConfirmar(false);
      if (!origem) sessionStorage.removeItem(RASCUNHO);
      window.scrollTo({ top: 0 });
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setEmitindo(false);
    }
  };

  if (resultado) {
    return <Emitido cert={resultado.cert} imagem={resultado.imagem} solicitacao={origem?.sol}
      outro={(mesmo) => { pedido.current = crypto.randomUUID(); emitido.current = null; setResultado(null);
        setF({ ...formVazio(f.autenticador), ...(mesmo ? { titular: f.titular, email_cliente: f.email_cliente, loja_id: f.loja_id } : {}) }); setPrevia(null); setEscolhido(false); setTocado(false); window.scrollTo({ top: 0 }); }} />;
  }

  const lista = f.veredito === "inautentico" ? IRREGULARIDADES : PONTOS;
  const campoAutenticador = (
      <Selecao rotulo="Autenticador" value={f.autenticador} onChange={(e) => mudar("autenticador", e.target.value)}>
        <option value="">Escolha</option>
        {RESPONSAVEIS.map((n) => <option key={n} value={n}>{n}</option>)}
      </Selecao>
  );
  return (
    <>
      <CabecaPagina titulo={origem ? `Emitir · solicitação #${origem.sol.numero}` : "Novo certificado"}
        texto={origem ? "Dados e fotos vieram da solicitação. Escolha o parecer, confira a prévia e emita." : "Cliente, peça, fotos e parecer. O certificado sai na hora, com o e-mail do cliente pronto para enviar."}
        acoes={<a className="botao" href={origem ? link("fila", { id: origem.sol.id }) : link("autenticacoes")}><Icone nome="voltar" tamanho={18} />Voltar</a>} />
      {chave.dados === false && <Faixa tom="atencao">A chave de assinatura ainda não foi guardada no aplicativo. Guarde em Administração › Chave de assinatura antes de emitir.</Faixa>}
      <div className="grade-emissao">
        <form className="coluna" noValidate onSubmit={(e) => { e.preventDefault(); setTocado(true); if (!problemas.length) setConfirmar(true); }}>
          {!origem ? <>
          <Secao numero={1} titulo="Cliente">
            {transferir && <Faixa>Transferência do certificado <span className="mono">{transferir}</span>: os dados da peça já vieram. Informe o novo dono e coloque as fotos.</Faixa>}
            <Botao icone="copiar" onClick={() => void colar()} style={{ alignSelf: "flex-start" }}>Colar mensagem do cliente</Botao>
            {colando && <div className="campo">
              <label className="campo__rotulo" htmlFor="msg-cliente">Cole aqui a mensagem</label>
              <textarea id="msg-cliente" className="entrada area" rows={3} placeholder="Nome, e-mail, marca e modelo, do jeito que o cliente mandou"
                onChange={(e) => { if (preencher(e.target.value)) setColando(false); }} />
            </div>}
            <div className="grade-2">
              <Campo rotulo="Nome do cliente" list="lista-clientes" value={f.titular} onChange={(e) => mudar("titular", e.target.value)} autoComplete="off"
                onBlur={() => { const e = f.email_cliente.trim() ? "" : emailDe(f.titular); if (e) mudar("email_cliente", e); }}
                erro={tocado && !f.titular.trim() ? "Informe o nome." : null} />
              <Campo rotulo="E-mail para receber o certificado" type="email" inputMode="email" autoComplete="off" autoCapitalize="none" placeholder="email@cliente.com"
                value={f.email_cliente} onChange={(e) => mudar("email_cliente", e.target.value)}
                erro={tocado && emailFalta ? "Informe o e-mail." : tocado && emailRuim ? "Este e-mail parece incompleto." : null} />
              <datalist id="lista-clientes">{conhecidos.map((c) => <option key={c.id} value={c.nome} />)}</datalist>
            </div>
          </Secao>

          <Secao numero={2} titulo="Peça">
            <div className="chips" role="radiogroup" aria-label="Serviço">
              {([false, true] as const).map((v) => (
                <button key={String(v)} type="button" role="radio" aria-checked={perfume === v} className="chip chip--escolha" onClick={() => trocarServico(v)}>
                  {v ? "Autenticação de perfume" : "Autenticação de peça"}
                </button>
              ))}
            </div>
            <div className="coluna" style={{ gap: 8 }}>
              <Campo rotulo="Marca" value={f.marca} onChange={(e) => escolherMarca(e.target.value)} placeholder="Buscar ou digitar a marca" autoComplete="off" />
              <Opcoes rotulo="Marcas" lista={marcas} ativo={f.marca} limite={10} escolher={tocarMarca} />
            </div>
            <div className="coluna" style={{ gap: 8 }}>
              <Campo rotulo="Modelo" value={f.modelo} onChange={(e) => escolherModelo(e.target.value)} autoComplete="off" />
              <Opcoes key={f.marca} rotulo="Modelos" lista={modelos} ativo={f.modelo} limite={12} escolher={escolherModelo} />
            </div>
            {!perfume && <div className="coluna" style={{ gap: 8 }}>
              <Campo rotulo="Categoria" value={f.categoria} onChange={(e) => mudar("categoria", e.target.value)} autoComplete="off" />
              <Opcoes rotulo="Categorias" lista={categorias} ativo={f.categoria} limite={10} escolher={(c) => mudar("categoria", c)} />
            </div>}
            <Campo rotulo="Materiais" value={f.materiais} onChange={(e) => mudar("materiais", e.target.value)} autoComplete="off" />
          </Secao>

          <Secao numero={3} titulo="Fotos" detalhe={`${f.fotos.length} de ${MAX_FOTOS}`}>
            {f.fotos.length > 0 && (
              <ul className="fotos-grade">
                {f.fotos.map((foto, i) => (
                  <li key={i} className="foto-item">
                    <img src={foto.src} alt={`Foto ${i + 1}`} />
                    <Campo rotulo={`Legenda da foto ${i + 1}`} ocultarRotulo placeholder="Legenda (opcional)" value={foto.legenda ?? ""}
                      onChange={(e) => setF((x) => ({ ...x, fotos: x.fotos.map((y, j) => (j === i ? { ...y, legenda: e.target.value } : y)) }))} />
                    <Botao tamanho="pequeno" variante="fantasma" icone="fechar" onClick={() => setF((x) => ({ ...x, fotos: x.fotos.filter((_, j) => j !== i) }))}>Tirar foto {i + 1}</Botao>
                  </li>
                ))}
              </ul>
            )}
            {f.fotos.length < MAX_FOTOS && (
              <label className="botao subir-fotos">
                {lendoFotos ? <span className="girando" style={{ display: "inline-flex" }}><Icone nome="recarregar" tamanho={18} /></span> : <Icone nome="foto" tamanho={18} />}
                {f.fotos.length ? "Adicionar mais fotos" : "Escolher fotos"}
                <input type="file" accept="image/*" multiple className="so-leitor" onChange={(e) => { void adicionarFotos(e.target.files); e.target.value = ""; }} />
              </label>
            )}
          </Secao>

          <Secao numero={4} titulo="Parecer">
            <div className="chips" role="radiogroup" aria-label="Parecer">
              {(["autentico", "inautentico"] as const).map((v) => (
                <button key={v} type="button" role="radio" aria-checked={escolhido && f.veredito === v} className={`chip chip--parecer chip--${v}`} onClick={() => trocarParecer(v)}>{NOME_VEREDITO[v]}</button>
              ))}
            </div>
            <Selecao rotulo="Método" value={f.metodo} onChange={(e) => mudar("metodo", e.target.value)}>
              {METODOS.map((m) => <option key={m} value={m}>{m}</option>)}
            </Selecao>
            <div className="campo">
              <span className="campo__rotulo" id="rotulo-pontos">{f.veredito === "inautentico" ? "Irregularidades encontradas" : "Pontos verificados"}</span>
              <div className="chips" role="group" aria-labelledby="rotulo-pontos">
                {lista.map((p) => <button key={p} type="button" className="chip" aria-pressed={f.pontos.includes(p)} onClick={() => alternarPonto(p)}>{p}</button>)}
              </div>
            </div>
            <div className="grade-2">
              {!nomePadrao && campoAutenticador}
              <Selecao rotulo="Colaborador (opcional)" value={f.colaborador} onChange={(e) => mudar("colaborador", e.target.value)}>
                <option value="">Nenhum</option>
                {RESPONSAVEIS.filter((n) => n !== f.autenticador).map((n) => <option key={n} value={n}>{n}</option>)}
              </Selecao>
            </div>
          </Secao>

          <details className="cartao mais-opcoes">
            <summary>Mais opções <span className="pequeno secundario">já preenchidas; abra só se precisar mudar</span></summary>
            <div className="coluna">
              <div className="grade-2">
              <Selecao rotulo="Conservação" value={f.condicao} onChange={(e) => mudar("condicao", e.target.value)}>
                <option value="">Não informar</option>
                {CONSERVACAO.map((c) => <option key={c} value={c}>{c}</option>)}
              </Selecao>
              {nomePadrao && campoAutenticador}
              <Selecao rotulo="Loja parceira (opcional)" value={f.loja_id ?? ""} onChange={(e) => mudar("loja_id", e.target.value || null)} ajuda="A loja passa a ver este certificado no aplicativo.">
                <option value="">Nenhuma</option>
                {(lojas.dados ?? []).map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}
              </Selecao>
              <Campo rotulo="Transferido de (opcional)" placeholder="Número do certificado anterior" value={f.anterior} onChange={(e) => mudar("anterior", e.target.value.toUpperCase())} />
              </div>
            <div className="campo">
              <label className="campo__rotulo" htmlFor="obs">Observações</label>
              <textarea id="obs" className="entrada area" rows={3} value={f.observacoes} onChange={(e) => mudar("observacoes", e.target.value)} />
            </div>
            <div className="grade-2">
              <Campo rotulo="Emissão" type="date" value={f.emissao} onChange={(e) => mudar("emissao", e.target.value)} />
            </div>
            <p className="pequeno secundario">Validade: permanente.</p>
            <label className="linha" style={{ minHeight: 44, cursor: "pointer" }}>
              <input type="checkbox" checked={f.marcaDagua} onChange={(e) => mudar("marcaDagua", e.target.checked)} style={{ width: 20, height: 20, accentColor: "#F5F5F2" }} />
              <span>Marca d'água legitt nas fotos</span>
            </label>
            </div>
          </details>
          </> : <>
          <Secao numero={1} titulo="Peça">
            <Campo rotulo="Marca" list="lista-marcas" value={f.marca} onChange={(e) => escolherMarca(e.target.value)} placeholder="Buscar ou digitar a marca" autoComplete="off" />
            <datalist id="lista-marcas">{Object.keys(PRESETS).sort((a, b) => a.localeCompare(b, "pt-BR")).map((m) => <option key={m} value={m} />)}</datalist>
            <div className="grade-2">
              <Campo rotulo="Modelo" list="lista-modelos" value={f.modelo} onChange={(e) => escolherModelo(e.target.value)} autoComplete="off" />
              <datalist id="lista-modelos">{[...(PRESETS[f.marca]?.modelos ?? []).map((m) => m.split("|")[0]), ...MODELOS].map((m) => <option key={m} value={m} />)}</datalist>
              <Campo rotulo="Categoria" list="lista-categorias" value={f.categoria} onChange={(e) => mudar("categoria", e.target.value)} autoComplete="off" />
              <datalist id="lista-categorias">{CATEGORIAS.map((m) => <option key={m} value={m} />)}</datalist>
              <Campo rotulo="Materiais" value={f.materiais} onChange={(e) => mudar("materiais", e.target.value)} />
              <Selecao rotulo="Conservação" value={f.condicao} onChange={(e) => mudar("condicao", e.target.value)}>
                <option value="">Não informar</option>
                {CONSERVACAO.map((c) => <option key={c} value={c}>{c}</option>)}
              </Selecao>
            </div>
          </Secao>

          <Secao numero={2} titulo="Fotos" detalhe={`${f.fotos.length} de ${MAX_FOTOS}`}>
            {f.fotos.length > 0 && (
              <ul className="fotos-grade">
                {f.fotos.map((foto, i) => (
                  <li key={i} className="foto-item">
                    <img src={foto.src} alt={`Foto ${i + 1}`} />
                    <Campo rotulo={`Legenda da foto ${i + 1}`} ocultarRotulo placeholder="Legenda (opcional)" value={foto.legenda ?? ""}
                      onChange={(e) => setF((x) => ({ ...x, fotos: x.fotos.map((y, j) => (j === i ? { ...y, legenda: e.target.value } : y)) }))} />
                    <Botao tamanho="pequeno" variante="fantasma" icone="fechar" onClick={() => setF((x) => ({ ...x, fotos: x.fotos.filter((_, j) => j !== i) }))}>Tirar foto {i + 1}</Botao>
                  </li>
                ))}
              </ul>
            )}
            {f.fotos.length < MAX_FOTOS && (
              <label className="botao subir-fotos">
                {lendoFotos ? <span className="girando" style={{ display: "inline-flex" }}><Icone nome="recarregar" tamanho={18} /></span> : <Icone nome="foto" tamanho={18} />}
                {f.fotos.length ? "Adicionar mais fotos" : "Escolher fotos"}
                <input type="file" accept="image/*" multiple className="so-leitor" onChange={(e) => { void adicionarFotos(e.target.files); e.target.value = ""; }} />
              </label>
            )}
            <label className="linha" style={{ minHeight: 44, cursor: "pointer" }}>
              <input type="checkbox" checked={f.marcaDagua} onChange={(e) => mudar("marcaDagua", e.target.checked)} style={{ width: 20, height: 20, accentColor: "#F5F5F2" }} />
              <span>Marca d'água legitt nas fotos</span>
            </label>
          </Secao>

          <Secao numero={3} titulo="Análise">
            <div className="chips" role="radiogroup" aria-label="Parecer">
              {(["autentico", "inautentico"] as const).map((v) => (
                <button key={v} type="button" role="radio" aria-checked={escolhido && f.veredito === v} className={`chip chip--parecer chip--${v}`} onClick={() => trocarParecer(v)}>{NOME_VEREDITO[v]}</button>
              ))}
            </div>
            <Selecao rotulo="Método" value={f.metodo} onChange={(e) => mudar("metodo", e.target.value)}>
              {METODOS.map((m) => <option key={m} value={m}>{m}</option>)}
            </Selecao>
            <div className="campo">
              <span className="campo__rotulo" id="rotulo-pontos">{f.veredito === "inautentico" ? "Irregularidades encontradas" : "Pontos verificados"}</span>
              <div className="chips" role="group" aria-labelledby="rotulo-pontos">
                {lista.map((p) => <button key={p} type="button" className="chip" aria-pressed={f.pontos.includes(p)} onClick={() => alternarPonto(p)}>{p}</button>)}
              </div>
            </div>
            <div className="campo">
              <label className="campo__rotulo" htmlFor="obs">Observações</label>
              <textarea id="obs" className="entrada area" rows={3} value={f.observacoes} onChange={(e) => mudar("observacoes", e.target.value)} />
            </div>
          </Secao>

          <Secao numero={4} titulo="Pessoas e entrega">
            <div className="grade-2">
              <Campo rotulo="Titular" value={f.titular} onChange={(e) => mudar("titular", e.target.value)} autoComplete="off" />
              <Campo rotulo={origem ? "E-mail do cliente" : "E-mail do cliente (opcional)"} type="email" inputMode="email" autoComplete="off" value={f.email_cliente} onChange={(e) => mudar("email_cliente", e.target.value)} />
              {campoAutenticador}
              <Selecao rotulo="Colaborador (opcional)" value={f.colaborador} onChange={(e) => mudar("colaborador", e.target.value)}>
                <option value="">Nenhum</option>
                {RESPONSAVEIS.filter((n) => n !== f.autenticador).map((n) => <option key={n} value={n}>{n}</option>)}
              </Selecao>
              <Selecao rotulo="Loja parceira (opcional)" value={f.loja_id ?? ""} onChange={(e) => mudar("loja_id", e.target.value || null)} ajuda="A loja passa a ver este certificado no aplicativo.">
                <option value="">Nenhuma</option>
                {(lojas.dados ?? []).map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}
              </Selecao>
              <Campo rotulo="Transferido de (opcional)" placeholder="Número do certificado anterior" value={f.anterior} onChange={(e) => mudar("anterior", e.target.value.toUpperCase())} />
            </div>
          </Secao>

          <Secao numero={5} titulo="Datas">
            <div className="grade-2">
              <Campo rotulo="Emissão" type="date" value={f.emissao} onChange={(e) => mudar("emissao", e.target.value)} />
            </div>
            <p className="pequeno secundario">Validade: permanente.</p>
          </Secao>

          </>}

          {lendoFotos && <p className="pequeno secundario" role="status">Preparando as fotos…</p>}
          {problemas.length > 0 && (origem || tocado) && <Faixa tom="atencao">{problemas.join(" ")}</Faixa>}
          <Botao type="submit" variante="principal" largo icone="selo" disabled={(Boolean(origem) && problemas.length > 0) || chave.dados === false || lendoFotos}>{origem ? "Emitir certificado" : "Gerar certificado"}</Botao>
        </form>

        <aside className="coluna previa-lateral" aria-label="Prévia do certificado">
          <h2 className="rotulo">Prévia</h2>
          <div className="previa-cert">
            {!escolhido ? <p className="secundario" style={{ padding: 24, textAlign: "center" }}>Escolha o parecer para ver a prévia.</p>
              : previa ? <img src={previa} alt="Prévia do certificado como vai ficar" /> : previaFalhou ? <p className="secundario" style={{ padding: 24, textAlign: "center" }}>A prévia não abriu neste aparelho. Mude algum campo para tentar de novo.</p> : <Carregando texto="Desenhando a prévia…" />}
          </div>
          <p className="pequeno secundario">Na prévia não aparecem o número, o código nem a Cifra: eles nascem na emissão.</p>
        </aside>
      </div>

      <Janela titulo="Emitir este certificado?" aberta={confirmar} fechar={() => setConfirmar(false)}
        pe={<><Botao onClick={() => setConfirmar(false)}>Voltar e revisar</Botao><Botao variante="principal" carregando={emitindo} onClick={() => void emitir()} data-foco-inicial>Emitir agora</Botao></>}>
        <dl className="dados">
          <Dado rotulo="Parecer"><Etiqueta tom={f.veredito === "autentico" ? "ok" : "erro"}>{NOME_VEREDITO[f.veredito]}</Etiqueta></Dado>
          <Dado rotulo="Peça">{[f.marca, f.modelo, f.categoria].filter(Boolean).join(" · ")}</Dado>
          <Dado rotulo={origem ? "Titular" : "Cliente"}>{f.titular || "—"}</Dado>
          <Dado rotulo="E-mail">{f.email_cliente.trim() || "Não informado"}</Dado>
          <Dado rotulo="Autenticador">{f.autenticador}</Dado>
          <Dado rotulo="Emissão">{fmtData(f.emissao)}</Dado>
          <Dado rotulo="Fotos">{f.fotos.length}</Dado>
        </dl>
        {previa && <img src={previa} alt="Prévia do certificado" className="previa-confirmar" />}
        <p className="pequeno secundario">Depois de emitido, o certificado não pode ser alterado nem apagado.</p>
        {erro && <Faixa tom="erro">{erro}</Faixa>}
      </Janela>
    </>
  );
}

const simples = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const igual = (a: string, b: string) => simples(a) === simples(b);

/** Opções prontas para tocar. Mostra as primeiras e um botão para ver todas. */
function Opcoes({ rotulo, lista, ativo, limite, escolher }: { rotulo: string; lista: string[]; ativo: string; limite: number; escolher: (v: string) => void }) {
  const [todas, setTodas] = useState(false);
  const curta = !todas && lista.length > limite + 2;
  if (!lista.length) return null;
  const vistas = curta ? lista.slice(0, limite) : lista;
  const fora = curta ? lista.filter((v) => igual(v, ativo) && !vistas.includes(v)) : [];
  return (
    <div className="chips" role="group" aria-label={rotulo}>
      {[...fora, ...vistas].map((v) => <button key={v} type="button" className="chip" aria-pressed={igual(v, ativo)} onClick={() => escolher(v)}>{v}</button>)}
      {lista.length > limite + 2 && <button type="button" className="chip chip--ver" onClick={() => setTodas((x) => !x)}>{todas ? "Mostrar menos" : `Ver todas (${lista.length})`}</button>}
    </div>
  );
}

function desenhoDoForm(f: Formulario) {
  return {
    marca: f.marca, modelo: f.modelo, categoria: f.categoria, materiais: f.materiais, condicao: f.condicao,
    titular: f.titular, metodo: f.metodo, pontos: f.pontos, observacoes: f.observacoes, autenticador: f.autenticador,
    colaborador: f.colaborador, veredito: f.veredito, anterior: f.anterior, emissao: f.emissao,
    validade: "", marcaDagua: f.marcaDagua, fotos: f.fotos, link: "", versao: 2,
  };
}

function Secao({ numero, titulo, detalhe, children }: { numero: number; titulo: string; detalhe?: string; children: ReactNode }) {
  return (
    <Cartao>
      <div className="cartao__cabeca">
        <h2 className="secao-titulo"><span className="secao-numero" aria-hidden="true">{numero}</span>{titulo}</h2>
        {detalhe && <span className="pequeno secundario">{detalhe}</span>}
      </div>
      <div className="coluna">{children}</div>
    </Cartao>
  );
}

// ---------------------------------------------------------------- Depois de emitir
function Emitido({ cert, imagem, outro, solicitacao }: { cert: Certificado; imagem: string; outro: (mesmoCliente: boolean) => void; solicitacao?: Solicitacao }) {
  const { api } = usePortal();
  const [guardada, setGuardada] = useState<"enviando" | "ok" | "erro">("enviando");
  const [enviado, setEnviado] = useState<string | null>(null);
  const pdf = useMemo(() => pdfDaImagem(imagem, { id: cert.id, marca: cert.marca, modelo: cert.modelo }), [imagem, cert]);
  const comecou = useRef(false);
  const destino = (cert.email_cliente ?? solicitacao?.email ?? "").trim();

  const guardarImagem = useCallback(async () => {
    setGuardada("enviando");
    // tenta algumas vezes sozinho; continua mesmo se a pessoa mudar de tela
    for (const pausa of [1500, 4000, 10000, 0]) {
      try { await api.enviarImagem(cert.id, await imagemParaGuardar(imagem)); setGuardada("ok"); return; }
      catch (e) { if (/já foi guardada/.test((e as Error).message)) { setGuardada("ok"); return; } }
      if (pausa) await new Promise((r) => setTimeout(r, pausa));
    }
    setGuardada("erro");
  }, [api, cert.id, imagem]);

  useEffect(() => {
    if (comecou.current) return;
    comecou.current = true;
    void guardarImagem();
  }, [guardarImagem]);
  useEffect(() => {
    if (guardada === "ok") return;
    const segurar = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", segurar);
    return () => window.removeEventListener("beforeunload", segurar);
  }, [guardada]);

  return (
    <>
      <CabecaPagina titulo="Certificado emitido" texto={`${cert.id} · ${[cert.marca, cert.modelo].filter(Boolean).join(" ")}`}
        acoes={solicitacao
          ? <><a className="botao" href={link("autenticacoes", { id: cert.id })}>Ver em Autenticações</a><a className="botao" href={link("fila")}>Voltar para a fila</a><ProximaDaFila /></>
          : <><a className="botao" href={link("autenticacoes")}>Ver em Autenticações</a><Botao onClick={() => outro(true)}>Outra peça deste cliente</Botao><Botao variante="principal" icone="nova" onClick={() => outro(false)}>Emitir outro</Botao></>} />
      <div className="grade-emissao">
        <div className="coluna">
          <Cartao>
            <dl className="dados">
              <Dado rotulo="Número"><span className="mono">{cert.id}</span></Dado>
              {cert.veredito === "autentico"
                ? <Dado rotulo="Código de validação"><span className="mono">{cert.codigo}</span></Dado>
                : <Dado rotulo="Código de validação">Não autêntico não leva código</Dado>}
              <Dado rotulo="Parecer"><Etiqueta tom={cert.veredito === "autentico" ? "ok" : "erro"}>{NOME_VEREDITO[cert.veredito]}</Etiqueta></Dado>
            </dl>
          </Cartao>
          <div className="linha">
            <Botao icone="baixar" onClick={() => baixar(pdf, `${cert.id}.pdf`, "application/pdf")}>Baixar PDF</Botao>
            <a className="botao" href={imagem} download={`${cert.id}.jpg`}><Icone nome="foto" tamanho={18} />Baixar imagem</a>
          </div>
          <ul className="situacoes" aria-live="polite">
            <li><Situacao estado={guardada === "ok" ? "ok" : guardada === "erro" ? "erro" : "andando"} texto={guardada === "ok" ? "Guardado no aplicativo" : guardada === "erro" ? "A imagem não foi guardada no aplicativo" : "Guardando no aplicativo…"} />
              {guardada === "erro" && <Botao tamanho="pequeno" onClick={() => void guardarImagem()}>Tentar de novo</Botao>}</li>
            {enviado && <li><Situacao estado="ok" texto={`Enviado para ${enviado}.${solicitacao ? " Solicitação entregue." : ""}`} /></li>}
          </ul>
          <Cartao>
            <EnviarCliente cert={{ ...cert, email_cliente: destino || null, ...(enviado ? { enviado_em: new Date().toISOString(), enviado_para: enviado } : {}) }}
              pdf={pdf} cliente={cert.titular || solicitacao?.cliente_nome} aoMarcar={setEnviado} />
          </Cartao>
        </div>
        <div className="previa-cert">
          <img src={imagem} alt={`Certificado ${cert.id} emitido`} />
        </div>
      </div>
    </>
  );
}

/** Assume o próximo item livre, na mesma ordem da fila. */
export function ProximaDaFila({ variante = "principal" }: { variante?: "principal" | "secundario" }) {
  const { api } = usePortal();
  const avisar = useTorrada();
  const [indo, setIndo] = useState(false);
  const ir = async () => {
    setIndo(true);
    try {
      const livres = (await api.solicitacoes({ abertas: true })).filter((s) => s.estado === "na_fila" && !s.autenticador_id)
        .sort((a, b) => b.prioridade - a.prioridade || (a.vence_em ?? "9").localeCompare(b.vence_em ?? "9") || a.numero - b.numero);
      if (!livres.length) { avisar("Nenhum item livre na fila."); return; }
      await api.assumir(livres[0].id);
      irPara("fila", { id: livres[0].id });
    } catch (e) { avisar((e as Error).message, true); } finally { setIndo(false); }
  };
  return <Botao variante={variante} icone="seta" carregando={indo} onClick={() => void ir()}>Assumir a próxima</Botao>;
}

function Situacao({ estado, texto }: { estado: "ok" | "erro" | "andando"; texto: string }) {
  return (
    <span className={`situacao situacao--${estado}`}>
      {estado === "andando" ? <span className="girando" style={{ display: "inline-flex" }}><Icone nome="recarregar" tamanho={16} /></span>
        : <Icone nome={estado === "ok" ? "certo" : estado === "erro" ? "alerta" : "info"} tamanho={16} />}
      {texto}
    </span>
  );
}
