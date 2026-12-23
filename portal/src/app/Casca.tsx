// Casca do portal: topo, abas (computador), barra inferior (celular),
// busca geral, avisos e perfil.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Logo } from "../marca/Logo";
import { Icone } from "../ui/Icone";
import { Botao, Etiqueta, Janela, iniciais, useTorrada } from "../ui/componentes";
import { ABAS, NA_BARRA, RECURSOS, abasDe, type IdAba } from "../acesso/abas";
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
    window.addEventListener("focus", ler);
    return () => { vivo = false; clearInterval(t); window.removeEventListener("focus", ler); };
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
        <span className="so-leitor">Ver o portal como</span>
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

// ------------------------------------------------------------------ Busca geral
function Busca({ aberta, fechar }: { aberta: boolean; fechar: () => void }) {
  const { api } = usePortal();
  const [termo, setTermo] = useState("");
  const [resultados, setResultados] = useState<ResultadoBusca[]>([]);
  const [procurando, setProcurando] = useState(false);
  const [sel, setSel] = useState(0);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => { if (!aberta) { setTermo(""); setResultados([]); setErro(null); } }, [aberta]);
  useEffect(() => {
    if (termo.trim().length < 2) { setResultados([]); return; }
    setProcurando(true);
    const t = setTimeout(() => {
      api.buscar(termo).then((r) => { setResultados(r); setSel(0); setErro(null); })
        .catch((e) => setErro((e as Error).message)).finally(() => setProcurando(false));
    }, 220);
    return () => clearTimeout(t);
  }, [termo, api]);
  const abrir = (r: ResultadoBusca) => { window.location.hash = r.link.slice(1); fechar(); };
  const ICONE = { cliente: "usuario", loja: "loja", solicitacao: "fila", pessoa: "pessoas" } as const;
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
  const ler = useCallback(() => api.avisos().then(setLista).catch(() => setLista([])), [api]);
  useEffect(() => { void ler(); const t = setInterval(ler, 60_000); return () => clearInterval(t); }, [ler]);
  const novos = (lista ?? []).filter((a) => !a.lido_em);
  return (
    <Popover rotulo="Avisos"
      botao={(aberto, alternar) => (
        <button className="botao botao--fantasma botao--icone" aria-expanded={aberto} aria-haspopup="dialog" style={{ position: "relative" }}
          aria-label={novos.length ? `Avisos: ${novos.length} novo${novos.length > 1 ? "s" : ""}` : "Avisos"}
          onClick={() => { alternar(); if (!aberto && novos.length) void api.marcarAvisosLidos(novos.map((a) => a.id)).then(ler); }}>
          <Icone nome="sino" />
          {novos.length > 0 && <span className="ponto-novo" aria-hidden="true" />}
        </button>
      )}>
      {() => (
        <>
          <div className="popover__cabeca"><strong>Avisos</strong></div>
          {lista === null ? <div className="popover__item secundario">Carregando…</div>
            : lista.length === 0 ? <div className="popover__item secundario">Nenhum aviso.</div>
            : lista.map((a) => (
              <div key={a.id} className="popover__item">
                <span style={{ fontWeight: a.lido_em ? 400 : 600 }}>{a.titulo}</span>
                {a.texto && <span className="pequeno secundario">{a.texto}</span>}
                <span className="pequeno secundario">{new Date(a.criado_em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</span>
              </div>
            ))}
        </>
      )}
    </Popover>
  );
}

function MenuPerfil({ abrirSeguranca }: { abrirSeguranca: () => void }) {
  const { api, perfil, doisFatores } = usePortal();
  return (
    <Popover rotulo="Seu perfil"
      botao={(aberto, alternar) => (
        <button className="botao botao--fantasma botao--icone" aria-expanded={aberto} aria-haspopup="dialog" aria-label={`Seu perfil: ${perfil.nome || perfil.email}`} onClick={alternar}>
          <span className="avatar" aria-hidden="true">{iniciais(perfil.nome || perfil.email)}</span>
        </button>
      )}>
      {(fechar) => (
        <>
          <div className="popover__item">
            <strong>{perfil.nome || perfil.email}</strong>
            <span className="pequeno secundario">{perfil.email}</span>
            <span style={{ marginTop: 6 }}><Etiqueta tom="neutra" icone={null}>{perfil.papel ? NOME_PAPEL[perfil.papel] : "Sem função"}</Etiqueta></span>
          </div>
          <div className="popover__item">
            <button className="mais-item" style={{ minHeight: 44, border: 0 }} onClick={() => { fechar(); abrirSeguranca(); }}>
              <Icone nome="celular" /> Verificação em duas etapas
              <span className="seta"><Etiqueta tom={doisFatores ? "ok" : "neutra"} icone={doisFatores ? "certo" : null}>{doisFatores ? "Ativa" : "Desligada"}</Etiqueta></span>
            </button>
            <button className="mais-item" style={{ minHeight: 44, border: 0 }} onClick={() => void api.sair()}>
              <Icone nome="sair" /> Sair
            </button>
          </div>
        </>
      )}
    </Popover>
  );
}

function JanelaSeguranca({ aberta, fechar }: { aberta: boolean; fechar: () => void }) {
  const { doisFatores, perfil, recarregarSessao } = usePortal();
  return (
    <Janela titulo="Verificação em duas etapas" aberta={aberta} fechar={fechar}
      pe={!doisFatores ? <><Botao onClick={fechar}>Agora não</Botao><Botao variante="principal" onClick={() => { fechar(); sessionStorage.setItem("legitt-portal:cadastrar-2fa", "1"); recarregarSessao(); }}>Ativar</Botao></> : <Botao onClick={fechar}>Fechar</Botao>}>
      {doisFatores
        ? <p>Está ativa. Ao entrar, o portal pede a senha e o código do app autenticador do seu celular.</p>
        : <p>Além da senha, o portal passa a pedir um código do seu celular ao entrar. {perfil.papel === "admin" ? "Para administradores é obrigatório." : "É opcional para a sua função, mas recomendado."}</p>}
      {doisFatores && <p className="pequeno secundario">Trocou de celular? Peça a um administrador para zerar a sua verificação em Administração › Equipe.</p>}
    </Janela>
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
  const [seguranca, setSeguranca] = useState(false);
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
      <header className="topo">
        <div className="topo__linha">
          <a className="topo__marca" href={link("dashboard")} aria-label="Portal Legitt, início">
            <Logo altura={26} rotulo="legitt" />
            <span className="topo__titulo so-computador">Portal do Autenticador</span>
          </a>
          <button className="topo__busca so-computador" onClick={() => setBusca(true)}>
            <Icone nome="busca" tamanho={18} />
            Buscar número, cliente, marca ou loja
            <kbd>{/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl"} K</kbd>
          </button>
          <div className="topo__acoes" style={{ marginLeft: "auto" }}>
            <Botao className="so-celular" variante="fantasma" soIcone icone="busca" aria-label="Buscar" onClick={() => setBusca(true)} />
            {RECURSOS.novaSolicitacao && <Botao className="so-computador" variante="principal" icone="nova">Nova solicitação</Botao>}
            <Avisos />
            <span className="so-computador"><MenuPerfil abrirSeguranca={() => setSeguranca(true)} /></span>
          </div>
        </div>
        <nav className="abas so-computador" aria-label="Abas do portal">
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
            <li><button className="barra-nova" aria-label="Nova solicitação"><Icone nome="nova" tamanho={24} /></button></li>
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
          <button className="mais-item" onClick={() => { setMais(false); setSeguranca(true); }}>
            <Icone nome="celular" /> Verificação em duas etapas <span className="seta"><Icone nome="seta" tamanho={16} /></span>
          </button>
          <button className="mais-item" onClick={() => { setMais(false); void api.sair().then(() => avisar("Você saiu do portal.")); }}>
            <Icone nome="sair" /> Sair
          </button>
        </nav>
      </Janela>

      <Busca aberta={busca} fechar={() => setBusca(false)} />
      <JanelaSeguranca aberta={seguranca} fechar={() => setSeguranca(false)} />
    </div>
  );
}
