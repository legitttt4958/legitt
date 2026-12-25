// Casca do aplicativo: topo, abas (computador), barra inferior (celular),
// busca geral, avisos e perfil.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Logo } from "../marca/Logo";
import { Icone } from "../ui/Icone";
import { Botao, Etiqueta, Janela, iniciais, useTorrada } from "../ui/componentes";
import { ABAS, NA_BARRA, RECURSOS, abasDe, linkNova, nomeNova, podeVer, type IdAba } from "../acesso/abas";
import { NOME_PAPEL, type Aviso, type Papel, type ResultadoBusca } from "../dados/tipos";
import { usePortal, useOnline } from "./contexto";
import { link } from "./rota";

function useResumoFila() {
  const { api } = usePortal();
  const [naFila, setNaFila] = useState<number | null>(null);
  useEffect(() => {
    let vivo = true;
    const ler = () => api.resumo().then((r) => vivo && setNaFila(r.na_fila)).catch(() => undefined);
    void ler();
    const t = setInterval(ler, 30_000);
    const parar = api.aoMudarOperacao(ler);
    window.addEventListener("focus", ler);
    return () => { vivo = false; clearInterval(t); parar(); window.removeEventListener("focus", ler); };
  }, [api]);
  return naFila;
}

function FaixaDemo() {
  const { api, perfil } = usePortal();
  if (!api.demo) return null;
  return (
    <div className="faixa-topo faixa-topo--demo" role="note">
      <strong>Demonstração · dados fictícios</strong>
      <label className="linha" style={{ gap: 8 }}>
        <span className="so-leitor">Ver o aplicativo como</span>
        <span aria-hidden="true" className="secundario">Ver como</span>
        <select className="entrada" value={perfil.papel ?? "admin"} onChange={(e) => void api.trocarPessoaDemo?.(e.target.value as Papel)}>
          {(["admin", "autenticador", "atendimento", "loja"] as Papel[]).map((p) => <option key={p} value={p}>{NOME_PAPEL[p]}</option>)}
        </select>
      </label>
    </div>
  );
}

function FaixaOffline() {
  const online = useOnline();
  if (online) return null;
  return (
    <div className="faixa-topo faixa-topo--offline" role="status">
      <Icone nome="semInternet" tamanho={16} />
      Sem internet. Você vê o que já foi carregado; emitir exige conexão.
    </div>
  );
}

/** Saiu versão nova enquanto o aplicativo estava aberto: oferece atualizar. */
function FaixaVersao() {
  const [nova, setNova] = useState(false);
  useEffect(() => {
    const atual = document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/"]')?.getAttribute("src");
    if (!atual) return;
    const ver = () => {
      if (document.visibilityState !== "visible") return;
      fetch(import.meta.env.BASE_URL, { cache: "no-store" }).then((r) => (r.ok ? r.text() : "")).then((h) => { if (h.includes("/assets/") && !h.includes(atual)) setNova(true); }).catch(() => undefined);
    };
    const t = setInterval(ver, 10 * 60_000);
    document.addEventListener("visibilitychange", ver);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", ver); };
  }, []);
  if (!nova) return null;
  return (
    <div className="faixa-topo faixa-topo--demo" role="status">
      Há uma versão nova do aplicativo. Termine o que está fazendo e atualize.
      <Botao tamanho="pequeno" onClick={() => window.location.reload()}>Atualizar</Botao>
    </div>
  );
}

// ------------------------------------------------------------------ Busca geral
/** Só mostra o que a função da pessoa consegue abrir. */
function paraQuem(papel: Papel, r: ResultadoBusca): ResultadoBusca[] {
  if (papel === "loja" && r.tipo === "solicitacao") return [{ ...r, link: link("dashboard", { solicitacao: r.id }) }];
  return podeVer(papel, r.link.replace(/^#\//, "").split("?")[0] as IdAba) ? [r] : [];
}

function Busca({ aberta, fechar }: { aberta: boolean; fechar: () => void }) {
  const { api, perfil } = usePortal();
  const [termo, setTermo] = useState("");
  const [resultados, setResultados] = useState<ResultadoBusca[]>([]);
  const [procurando, setProcurando] = useState(false);
  const [sel, setSel] = useState(0);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => { if (!aberta) { setTermo(""); setResultados([]); setErro(null); } }, [aberta]);
  useEffect(() => {
    if (termo.trim().length < 2) { setResultados([]); setProcurando(false); return; }
    let vivo = true;
    setProcurando(true);
    const t = setTimeout(() => {
      api.buscar(termo).then((r) => { if (vivo) { setResultados(r.flatMap((x) => paraQuem(perfil.papel!, x))); setSel(0); setErro(null); } })
        .catch((e) => { if (vivo) setErro((e as Error).message); }).finally(() => { if (vivo) setProcurando(false); });
    }, 220);
    return () => { vivo = false; clearTimeout(t); };
  }, [termo, api, perfil.papel]);
  const abrir = (r: ResultadoBusca) => { window.location.hash = r.link.slice(1); fechar(); };
  const ICONE = { cliente: "usuario", loja: "loja", solicitacao: "fila", pessoa: "pessoas", certificado: "selo" } as const;
  return (
    <Janela titulo="Buscar" aberta={aberta} fechar={fechar} className="busca-janela">
      <div className="busca-campo" style={{ margin: "-20px -20px 0" }}>
        <Icone nome="busca" />
        <label htmlFor="busca-geral" className="so-leitor">Buscar por número, cliente, marca ou loja</label>
        <input
          id="busca-geral" data-foco-inicial value={termo} onChange={(e) => setTermo(e.target.value)} placeholder="Número, cliente, marca ou loja"
          autoComplete="off" role="combobox" aria-expanded={resultados.length > 0} aria-controls="busca-lista"
          aria-activedescendant={resultados[sel] ? `busca-${resultados[sel].id}` : undefined}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(s + 1, resultados.length - 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
            if (e.key === "Enter" && resultados[sel]) abrir(resultados[sel]);
          }}
        />
        {procurando && <span className="girando" style={{ display: "inline-flex" }}><Icone nome="recarregar" tamanho={16} /></span>}
      </div>
      <div id="busca-lista" role="listbox" aria-label="Resultados" style={{ margin: "0 -20px -20px" }}>
        {resultados.map((r, i) => (
          <button key={r.tipo + r.id} id={`busca-${r.id}`} role="option" aria-selected={i === sel} className="busca-resultado" onClick={() => abrir(r)} onMouseEnter={() => setSel(i)}>
            <Icone nome={ICONE[r.tipo]} />
            <span className="coluna" style={{ gap: 0 }}>
              <span>{r.titulo}</span>
              <span className="pequeno secundario">{r.detalhe}</span>
            </span>
            <span style={{ marginLeft: "auto" }} className="secundario"><Icone nome="seta" tamanho={16} /></span>
          </button>
        ))}
        {erro && <p className="pequeno" style={{ padding: 16, color: "var(--erro)" }}>{erro}</p>}
        {!erro && termo.trim().length >= 2 && !procurando && resultados.length === 0 && (
          <p className="pequeno secundario" style={{ padding: 16 }}>Nada encontrado para "{termo.trim()}".</p>
        )}
        {termo.trim().length < 2 && <p className="pequeno secundario" style={{ padding: 16 }}>Digite pelo menos 2 letras ou o número.</p>}
      </div>
    </Janela>
  );
}

// ------------------------------------------------------------------ Popover genérico
function Popover({ botao, children, rotulo }: { botao: (aberto: boolean, alternar: () => void) => ReactNode; children: (fechar: () => void) => ReactNode; rotulo: string }) {
  const [aberto, setAberto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setAberto(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setAberto(false); };
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", fora); document.removeEventListener("keydown", esc); };
  }, [aberto]);
  return (
    <div ref={ref} style={{ position: "relative" }}>
      {botao(aberto, () => setAberto((v) => !v))}
      {aberto && <div className="popover" role="dialog" aria-label={rotulo}>{children(() => setAberto(false))}</div>}
    </div>
  );
}

function Avisos() {
  const { api } = usePortal();
  const [lista, setLista] = useState<Aviso[] | null>(null);
  const ler = useCallback(() => api.avisos().then(setLista).catch(() => setLista((l) => l ?? [])), [api]);
  useEffect(() => {
    void ler();
    const t = setInterval(ler, 60_000);
    const parar = api.aoMudarOperacao(() => void ler());
    return () => { clearInterval(t); parar(); };
  }, [ler, api]);
  const novos = (lista ?? []).filter((a) => !a.lido_em);
  return (
    <Popover rotulo="Avisos"
      botao={(aberto, alternar) => (
        <button className="botao botao--fantasma botao--icone" aria-expanded={aberto} aria-haspopup="dialog" style={{ position: "relative" }}
          aria-label={novos.length ? `Avisos: ${novos.length} novo${novos.length > 1 ? "s" : ""}` : "Avisos"}
          onClick={() => { alternar(); if (!aberto && novos.length) void api.marcarAvisosLidos(novos.map((a) => a.id)).then(ler).catch(() => undefined); }}>
          <Icone nome="sino" />
          {novos.length > 0 && <span className="ponto-novo" aria-hidden="true" />}
        </button>
      )}>
      {(fechar) => (
        <div onClick={(e) => { if ((e.target as HTMLElement).closest("a[href]")) fechar(); }}>
          <div className="popover__cabeca"><strong>Avisos</strong></div>
          {lista === null ? <div className="popover__item secundario">Carregando…</div>
            : lista.length === 0 ? <div className="popover__item secundario">Nenhum aviso.</div>
            : lista.map((a) => (
              <a key={a.id} className="popover__item popover__item--link" href={a.link || undefined}>
                <span style={{ fontWeight: a.lido_em ? 400 : 600 }}>{a.titulo}</span>
                {a.texto && <span className="pequeno secundario">{a.texto}</span>}
                <span className="pequeno secundario">{new Date(a.criado_em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</span>
              </a>
            ))}
        </div>
      )}
    </Popover>
  );
}

function MenuPerfil() {
  const { api, perfil } = usePortal();
  return (
    <Popover rotulo="Seu perfil"
      botao={(aberto, alternar) => (
        <button className="botao botao--fantasma botao--icone" aria-expanded={aberto} aria-haspopup="dialog" aria-label={`Seu perfil: ${perfil.nome || perfil.email}`} onClick={alternar}>
          <span className="avatar" aria-hidden="true">{iniciais(perfil.nome || perfil.email)}</span>
        </button>
      )}>
      {() => (
        <>
          <div className="popover__item">
            <strong>{perfil.nome || perfil.email}</strong>
            <span className="pequeno secundario">{perfil.email}</span>
            <span style={{ marginTop: 6 }}><Etiqueta tom="neutra" icone={null}>{perfil.papel ? NOME_PAPEL[perfil.papel] : "Sem função"}</Etiqueta></span>
          </div>
          <div className="popover__item">
            <button className="mais-item" style={{ minHeight: 44, border: 0 }} onClick={() => void api.sair()}>
              <Icone nome="sair" /> Sair
            </button>
          </div>
        </>
      )}
    </Popover>
  );
}

// ------------------------------------------------------------------ Casca
export function Casca({ aba, children }: { aba: IdAba; children: ReactNode }) {
  const { perfil, api } = usePortal();
  const papel = perfil.papel!;
  const minhas = useMemo(() => abasDe(papel), [papel]);
  const naFila = useResumoFila();
  const [busca, setBusca] = useState(false);
  const [mais, setMais] = useState(false);
  const avisar = useTorrada();

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setBusca(true); }
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, []);
  useEffect(() => { setMais(false); }, [aba]);

  const naBarra = minhas.filter((a) => NA_BARRA.includes(a.id));
  const noMais = minhas.filter((a) => !NA_BARRA.includes(a.id));
  const nomeAba = (id: IdAba) => ABAS.find((a) => a.id === id)!;

  return (
    <div className="casca">
      <a className="pular-para-conteudo" href="#conteudo" onClick={(e) => { e.preventDefault(); document.getElementById("conteudo")?.focus(); }}>Pular para o conteúdo</a>
      <FaixaDemo />
      <FaixaOffline />
      <FaixaVersao />
      <header className="topo">
        <div className="topo__linha">
          <a className="topo__marca" href={link("dashboard")} aria-label="Legitt Aplicativo, início">
            <Logo altura={22} rotulo="legitt" />
            <span className="topo__titulo so-computador">Aplicativo</span>
          </a>
          <button className="topo__busca so-computador" onClick={() => setBusca(true)}>
            <Icone nome="busca" tamanho={18} />
            Buscar número, cliente, marca ou loja
            <kbd>{/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl"} K</kbd>
          </button>
          <div className="topo__acoes" style={{ marginLeft: "auto" }}>
            <Botao className="so-celular" variante="fantasma" soIcone icone="busca" aria-label="Buscar" onClick={() => setBusca(true)} />
            {RECURSOS.novaSolicitacao && <Botao className="so-computador" variante="principal" icone="nova" onClick={() => { window.location.hash = linkNova(perfil.papel).slice(1); }}>{nomeNova(perfil.papel)}</Botao>}
            <Avisos />
            <span className="so-computador"><MenuPerfil /></span>
          </div>
        </div>
        <nav className="abas so-computador" aria-label="Abas do aplicativo">
          <ul className="abas__lista">
            {minhas.map((a) => (
              <li key={a.id} style={{ display: "flex" }}>
                <a className="aba" href={link(a.id)} aria-current={a.id === aba ? "page" : undefined}>
                  {a.nome}
                  {a.id === "fila" && naFila !== null && (
                    <span className={naFila > 0 ? "contador contador--cheio" : "contador"} aria-label={`${naFila} na fila`}>{naFila}</span>
                  )}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </header>

      <main id="conteudo" className="conteudo" tabIndex={-1} aria-label={nomeAba(aba).nome}>
        {children}
      </main>

      <nav className="barra-inferior so-celular" aria-label="Navegação principal">
        <ul className="barra-inferior__lista">
          {naBarra.slice(0, 2).map((a) => (
            <li key={a.id}>
              <a className="barra-item" href={link(a.id)} aria-current={a.id === aba ? "page" : undefined}>
                <Icone nome={a.icone} tamanho={22} />
                {a.nomeCurto ?? a.nome}
                {a.id === "fila" && naFila !== null && naFila > 0 && <span className="contador contador--cheio" aria-label={`${naFila} na fila`}>{naFila}</span>}
              </a>
            </li>
          ))}
          {RECURSOS.novaSolicitacao && (
            <li><button className="barra-nova" aria-label={nomeNova(perfil.papel)} onClick={() => { window.location.hash = linkNova(perfil.papel).slice(1); }}><Icone nome="nova" tamanho={24} /></button></li>
          )}
          {naBarra.slice(2).map((a) => (
            <li key={a.id}>
              <a className="barra-item" href={link(a.id)} aria-current={a.id === aba ? "page" : undefined}>
                <Icone nome={a.icone} tamanho={22} />
                {a.nomeCurto ?? a.nome}
              </a>
            </li>
          ))}
          <li>
            <button className="barra-item" aria-current={noMais.some((a) => a.id === aba) ? "page" : undefined} aria-haspopup="dialog" onClick={() => setMais(true)}>
              <Icone nome="mais" tamanho={22} />
              Mais
            </button>
          </li>
        </ul>
      </nav>

      <Janela titulo="Mais" aberta={mais} fechar={() => setMais(false)}>
        <div className="coluna" style={{ gap: 4 }}>
          <div className="linha" style={{ gap: 12 }}>
            <span className="avatar" aria-hidden="true">{iniciais(perfil.nome || perfil.email)}</span>
            <span className="coluna" style={{ gap: 0 }}>
              <strong>{perfil.nome || perfil.email}</strong>
              <span className="pequeno secundario">{NOME_PAPEL[papel]}</span>
            </span>
          </div>
        </div>
        <nav className="mais-lista" aria-label="Outras abas">
          {noMais.map((a) => (
            <a key={a.id} className="mais-item" href={link(a.id)} aria-current={a.id === aba ? "page" : undefined}>
              <Icone nome={a.icone} /> {a.nome} <span className="seta"><Icone nome="seta" tamanho={16} /></span>
            </a>
          ))}
          <button className="mais-item" onClick={() => { setMais(false); void api.sair().then(() => avisar("Você saiu do aplicativo.")); }}>
            <Icone nome="sair" /> Sair
          </button>
        </nav>
      </Janela>

      <Busca aberta={busca} fechar={() => setBusca(false)} />
    </div>
  );
}
