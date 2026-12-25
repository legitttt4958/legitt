// Conjunto único de componentes do Portal Legitt
import {
  createContext, useCallback, useContext, useEffect, useId, useRef, useState,
  type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes,
} from "react";
import { createPortal } from "react-dom";
import { Icone, type NomeIcone } from "./Icone";

const juntar = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

// ---------------------------------------------------------------- Botão
type BotaoProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variante?: "principal" | "secundario" | "perigo" | "fantasma";
  tamanho?: "normal" | "pequeno";
  largo?: boolean;
  icone?: NomeIcone;
  carregando?: boolean;
  soIcone?: boolean;
};
export function Botao({
  variante = "secundario", tamanho = "normal", largo, icone, carregando, soIcone, className, children, disabled, type, ...resto
}: BotaoProps) {
  return (
    <button
      type={type ?? "button"}
      className={juntar("botao", variante !== "secundario" && `botao--${variante}`, tamanho === "pequeno" && "botao--pequeno",
        largo && "botao--largo", soIcone && "botao--icone", className)}
      disabled={disabled || carregando}
      aria-busy={carregando || undefined}
      {...resto}
    >
      {carregando ? <span className="girando" style={{ display: "inline-flex" }}><Icone nome="recarregar" tamanho={18} /></span>
        : icone ? <Icone nome={icone} tamanho={18} /> : null}
      {children}
    </button>
  );
}

// ---------------------------------------------------------------- Campos
type CampoBase = { rotulo: string; ajuda?: ReactNode; erro?: string | null; ocultarRotulo?: boolean };
export function Campo({ rotulo, ajuda, erro, ocultarRotulo, className, id, ...resto }: CampoBase & InputHTMLAttributes<HTMLInputElement>) {
  const auto = useId();
  const ident = id ?? auto;
  const idAjuda = ajuda ? `${ident}-ajuda` : undefined;
  const idErro = erro ? `${ident}-erro` : undefined;
  return (
    <div className="campo">
      <label htmlFor={ident} className={ocultarRotulo ? "so-leitor" : "campo__rotulo"}>{rotulo}</label>
      <input
        id={ident} className={juntar("entrada", className)} aria-invalid={erro ? true : undefined}
        aria-describedby={[idErro, idAjuda].filter(Boolean).join(" ") || undefined} {...resto}
      />
      {erro && <span id={idErro} className="campo__erro" role="alert"><Icone nome="erro" tamanho={14} />{erro}</span>}
      {ajuda && <span id={idAjuda} className="campo__ajuda">{ajuda}</span>}
    </div>
  );
}

export function Selecao({ rotulo, ajuda, erro, ocultarRotulo, className, id, children, ...resto }: CampoBase & SelectHTMLAttributes<HTMLSelectElement>) {
  const auto = useId();
  const ident = id ?? auto;
  const idAjuda = ajuda ? `${ident}-ajuda` : undefined;
  return (
    <div className="campo">
      <label htmlFor={ident} className={ocultarRotulo ? "so-leitor" : "campo__rotulo"}>{rotulo}</label>
      <select id={ident} className={juntar("entrada", className)} aria-invalid={erro ? true : undefined} aria-describedby={idAjuda} {...resto}>
        {children}
      </select>
      {erro && <span className="campo__erro" role="alert"><Icone nome="erro" tamanho={14} />{erro}</span>}
      {ajuda && <span id={idAjuda} className="campo__ajuda">{ajuda}</span>}
    </div>
  );
}

// ---------------------------------------------------------------- Etiqueta
export type Tom = "ok" | "atencao" | "erro" | "neutra" | "forte" | "padrao";
const ICONE_DO_TOM: Partial<Record<Tom, NomeIcone>> = { ok: "certo", atencao: "alerta", erro: "erro" };
export function Etiqueta({ tom = "padrao", icone, children }: { tom?: Tom; icone?: NomeIcone | null; children: ReactNode }) {
  const i = icone === null ? null : icone ?? ICONE_DO_TOM[tom];
  return (
    <span className={juntar("etiqueta", tom !== "padrao" && `etiqueta--${tom}`)}>
      {i && <Icone nome={i} tamanho={13} />}
      {children}
    </span>
  );
}

// ---------------------------------------------------------------- Número tabular
export function Num({ children }: { children: string | number }) {
  const t = String(children);
  return (
    <span className="num">
      <span className="so-leitor">{t}</span>
      {[...t].map((c, i) => <span key={i} className={/\d/.test(c) ? "dig" : undefined} aria-hidden="true">{c}</span>)}
    </span>
  );
}

// ---------------------------------------------------------------- Cartão
export function Cartao({ children, elevado, className, ...resto }: { children: ReactNode; elevado?: boolean; className?: string } & React.HTMLAttributes<HTMLDivElement>) {
  return <div className={juntar("cartao", elevado && "cartao--elevado", className)} {...resto}>{children}</div>;
}

export function Resumo({ rotulo, valor, rodape, tom, href, icone }: {
  rotulo: string; valor: number | string; rodape?: ReactNode; tom?: Tom; href?: string; icone?: NomeIcone;
}) {
  const conteudo = (
    <>
      <span className="rotulo">{rotulo}</span>
      {typeof valor === "string" && !/^[\d.,\s]+$/.test(valor)
        ? <span className="resumo__valor resumo__valor--texto">{valor}</span>
        : <span className="resumo__valor"><Num>{valor}</Num></span>}
      {rodape && (
        <span className="resumo__rodape" style={tom === "ok" ? { color: "var(--ok)" } : tom === "atencao" ? { color: "var(--atencao)" } : tom === "erro" ? { color: "var(--erro)" } : undefined}>
          {icone && <Icone nome={icone} tamanho={14} />}{rodape}
        </span>
      )}
    </>
  );
  return href
    ? <a className="cartao cartao--clicavel resumo" href={href} aria-label={`${rotulo}: ${valor}. Abrir a lista`}>{conteudo}</a>
    : <div className="cartao resumo">{conteudo}</div>;
}

// ---------------------------------------------------------------- Tabela
export type Coluna<T> = { titulo: string; celula: (l: T) => ReactNode; principal?: boolean; acoes?: boolean; largura?: string };
export function Tabela<T>({ colunas, linhas, chave, rotulo }: { colunas: Coluna<T>[]; linhas: T[]; chave: (l: T) => string; rotulo: string }) {
  return (
    <div className="tabela-caixa">
      <table className="tabela" aria-label={rotulo}>
        <thead>
          <tr>{colunas.map((c) => <th key={c.titulo} scope="col" style={c.largura ? { width: c.largura } : undefined} className={c.acoes ? "acoes" : undefined}>{c.acoes ? <span className="so-leitor">{c.titulo}</span> : c.titulo}</th>)}</tr>
        </thead>
        <tbody>
          {linhas.map((l) => (
            <tr key={chave(l)}>
              {colunas.map((c) => (
                <td key={c.titulo} data-rotulo={c.titulo} className={juntar(c.principal && "principal", c.acoes && "acoes")}>{c.celula(l)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------- Estados
export function Vazio({ icone = "info", titulo, texto, acao }: { icone?: NomeIcone; titulo: string; texto?: ReactNode; acao?: ReactNode }) {
  return (
    <div className="estado" role="status">
      <span className="estado__icone"><Icone nome={icone} /></span>
      <span className="estado__titulo">{titulo}</span>
      {texto && <span className="estado__texto">{texto}</span>}
      {acao}
    </div>
  );
}

export function Carregando({ texto = "Carregando…", linhas }: { texto?: string; linhas?: number }) {
  if (linhas) {
    return (
      <div className="coluna" role="status" aria-label={texto}>
        {Array.from({ length: linhas }, (_, i) => <div key={i} className="esqueleto" style={{ height: 64 }} />)}
      </div>
    );
  }
  return (
    <div className="estado" role="status">
      <span className="girando" style={{ display: "inline-flex" }}><Icone nome="recarregar" tamanho={22} /></span>
      <span className="estado__texto">{texto}</span>
    </div>
  );
}

export function ErroTela({ texto, tentar }: { texto: string; tentar?: () => void }) {
  return (
    <div className="estado estado--erro" role="alert">
      <span className="estado__icone"><Icone nome="erro" /></span>
      <span className="estado__titulo">Não foi possível carregar</span>
      <span className="estado__texto">{texto}</span>
      {tentar && <Botao icone="recarregar" onClick={tentar}>Tentar de novo</Botao>}
    </div>
  );
}

export function Faixa({ tom = "padrao", children }: { tom?: "ok" | "atencao" | "erro" | "padrao"; children: ReactNode }) {
  const icone: NomeIcone = tom === "ok" ? "certo" : tom === "atencao" ? "alerta" : tom === "erro" ? "erro" : "info";
  return (
    <div className={juntar("faixa", tom !== "padrao" && `faixa--${tom}`)} role={tom === "erro" ? "alert" : undefined}>
      <Icone nome={icone} tamanho={18} />
      <div>{children}</div>
    </div>
  );
}

// ---------------------------------------------------------------- Janela
export function Janela({ titulo, aberta, fechar: aoFechar, sujo, children, pe, className }: {
  titulo: string; aberta: boolean; fechar: () => void; /** Tem mudança não salva: não fecha sem perguntar. */ sujo?: boolean; children: ReactNode; pe?: ReactNode; className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const idTitulo = useId();
  const fechar = () => { if (!sujo || window.confirm("Descartar as alterações?")) aoFechar(); };
  // a tela pode se redesenhar a cada segundo: o foco só muda ao abrir e ao fechar
  const fecharAtual = useRef(fechar);
  fecharAtual.current = fechar;
  useEffect(() => {
    if (!aberta) return;
    const anterior = document.activeElement as HTMLElement | null;
    const el = ref.current!;
    const focaveis = () => [...el.querySelectorAll<HTMLElement>("button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])")].filter((x) => !x.hasAttribute("disabled"));
    (el.querySelector<HTMLElement>("[data-foco-inicial]") ?? focaveis()[1] ?? focaveis()[0])?.focus();
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); fecharAtual.current(); }
      if (e.key === "Tab") {
        const f = focaveis();
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    };
    document.addEventListener("keydown", tecla);
    const corpo = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", tecla); document.body.style.overflow = corpo; anterior?.focus?.(); };
  }, [aberta]);
  if (!aberta) return null;
  return createPortal(
    <div className="veu" onMouseDown={(e) => { if (e.target === e.currentTarget && !sujo) fechar(); }}>
      <div ref={ref} className={juntar("janela", className)} role="dialog" aria-modal="true" aria-labelledby={idTitulo}>
        <div className="janela__cabeca">
          <h2 id={idTitulo} className="janela__titulo">{titulo}</h2>
          <Botao variante="fantasma" soIcone icone="fechar" aria-label="Fechar" onClick={fechar} />
        </div>
        <div className="janela__corpo">{children}</div>
        {pe && <div className="janela__pe">{pe}</div>}
      </div>
    </div>,
    document.body,
  );
}

// ---------------------------------------------------------------- Torradas (avisos rápidos)
type Torrada = { id: number; texto: string; erro?: boolean };
const CtxTorrada = createContext<(texto: string, erro?: boolean) => void>(() => {});
export function useTorrada() { return useContext(CtxTorrada); }
export function ProvedorTorradas({ children }: { children: ReactNode }) {
  const [lista, setLista] = useState<Torrada[]>([]);
  const avisar = useCallback((texto: string, erro?: boolean) => {
    const id = Date.now() + Math.random();
    setLista((l) => [...l.slice(-2), { id, texto, erro }]);
    setTimeout(() => setLista((l) => l.filter((t) => t.id !== id)), erro ? 6000 : 3500);
  }, []);
  return (
    <CtxTorrada.Provider value={avisar}>
      {children}
      <div className="torradas" aria-live="polite" role="status">
        {lista.map((t) => (
          <div key={t.id} className={juntar("torrada", t.erro && "torrada--erro")}>
            <Icone nome={t.erro ? "erro" : "certo"} tamanho={18} />{t.texto}
          </div>
        ))}
      </div>
    </CtxTorrada.Provider>
  );
}

export function iniciais(nome: string): string {
  const p = nome.trim().split(/\s+/).filter(Boolean);
  if (!p.length) return "·";
  return ((p[0][0] ?? "") + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase();
}
