// Site público da Legitt: conferir um certificado e pedir a autenticação de uma peça.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { INSTAGRAM, SLOGAN } from "../config";
import { Logo } from "../marca/Logo";
import { fotosObrigatorias, prepararFoto, type FotoPreparada } from "../operacao/fotos";
import type { Regras, Servico } from "../dados/tipos";
import { Botao, Campo, Cartao, Carregando, Faixa, Selecao } from "../ui/componentes";
import { Icone } from "../ui/Icone";
import { api, type Consulta, type Pedido, type RegrasSite } from "./api";

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const GUARDA = "legitt-site:pedidos";
const data = (d: string) => d.slice(0, 10).split("-").reverse().join("/");
const real = (v: number) => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const direct = `https://ig.me/m/${INSTAGRAM}`;
const msg = (e: unknown) => (e as Error).message;

const meusPedidos = (): { id: string; numero: number; peca: string }[] => {
  try { const l = JSON.parse(localStorage.getItem(GUARDA) ?? "[]"); return Array.isArray(l) ? l : []; } catch { return []; }
};
const guardarPedido = (p: Pedido) => {
  try {
    localStorage.setItem(GUARDA, JSON.stringify([{ id: p.id, numero: p.numero, peca: [p.marca, p.modelo].filter(Boolean).join(" ") }, ...meusPedidos().filter((x) => x.id !== p.id)].slice(0, 10)));
  } catch { /* navegador sem armazenamento: o link continua valendo */ }
};

function useCaminho() {
  const ler = () => location.hash.replace(/^#\/?/, "").split("/").filter(Boolean).map((x) => { try { return decodeURIComponent(x); } catch { return x; } });
  const [c, setC] = useState(ler);
  useEffect(() => {
    const f = () => { setC(ler()); window.scrollTo(0, 0); };
    window.addEventListener("hashchange", f);
    return () => window.removeEventListener("hashchange", f);
  }, []);
  return c;
}

export function Site() {
  const [a, b] = useCaminho();
  return (
    <div className="site">
      <header className="site__topo"><a href="#/" aria-label="Legitt, início"><Logo altura={30} /></a></header>
      <main className="site__corpo" id="conteudo">
        {a === "autenticar" ? <Pedir />
          : a === "pedido" && b ? <Acompanhar key={b} id={b} />
          : <Verificar key={`${a}/${b}`} numero={a ?? ""} codigo={b ?? ""} />}
      </main>
      <footer className="site__pe pequeno secundario">
        <a href={`https://instagram.com/${INSTAGRAM}`} target="_blank" rel="noreferrer">@{INSTAGRAM}</a>
        <span>A Legitt nunca pede senha nem dados de cartão.</span>
      </footer>
    </div>
  );
}

// ---------------------------------------------------------------- Verificar
/** "LGT 2026 abc123" e "lgt2026abc123" viram LGT-2026-ABC123 */
function arrumarNumero(t: string) {
  const s = t.toUpperCase().replace(/\s+/g, "");
  const m = s.match(/^LGT-?(\d{4})-?([A-Z0-9]{6})$/);
  return m ? `LGT-${m[1]}-${m[2]}` : s;
}
const arrumarCodigo = (t: string) => t.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12).replace(/(.{4})(?=.)/g, "$1-");

function Verificar({ numero: n0, codigo: c0 }: { numero: string; codigo: string }) {
  const [numero, setNumero] = useState(arrumarNumero(n0));
  const [codigo, setCodigo] = useState(arrumarCodigo(c0));
  const [res, setRes] = useState<Consulta | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [indo, setIndo] = useState(false);
  const verificar = useCallback(async (n: string, c: string) => {
    setErro(null);
    if (!n.trim()) { setErro("Digite o número do certificado."); return; }
    setIndo(true);
    try { setRes(await api.verificar(arrumarNumero(n), c)); window.scrollTo(0, 0); } catch (e) { setErro(msg(e)); } finally { setIndo(false); }
  }, []);
  // veio pelo QR: já confere sozinho
  const comecou = useRef(false);
  useEffect(() => { if (n0 && !comecou.current) { comecou.current = true; void verificar(n0, c0); } }, [n0, c0, verificar]);
  const pedidos = useMemo(meusPedidos, []);

  if (res) return <Resultado r={res} numero={arrumarNumero(numero)} outro={() => { setRes(null); setNumero(""); setCodigo(""); if (n0) location.hash = "#/"; }} />;
  if (indo && n0) return <Carregando texto="Conferindo o certificado…" />;
  return (
    <>
      <div className="site__chamada">
        <h1>{SLOGAN}</h1>
        <p className="secundario">Confira um certificado da Legitt ou peça a autenticação da sua peça.</p>
      </div>
      <Cartao>
        <form className="formulario" noValidate onSubmit={(e) => { e.preventDefault(); void verificar(numero, codigo); }}>
          <h2 className="secao-titulo">Verificar certificado</h2>
          <Campo rotulo="Número do certificado" placeholder="LGT-2026-XXXXXX" value={numero} autoComplete="off" autoCapitalize="characters" spellCheck={false} className="mono"
            onChange={(e) => setNumero(e.target.value.toUpperCase())} onBlur={() => setNumero(arrumarNumero(numero))} />
          <Campo rotulo="Código de validação" placeholder="XXXX-XXXX-XXXX" value={codigo} autoComplete="off" autoCapitalize="characters" spellCheck={false} className="mono"
            onChange={(e) => setCodigo(arrumarCodigo(e.target.value))} ajuda="Os dois estão no certificado. O código fica no campo Validação." />
          {erro && <Faixa tom="erro">{erro}</Faixa>}
          <Botao type="submit" variante="principal" largo carregando={indo}>Verificar certificado</Botao>
        </form>
      </Cartao>
      <Cartao className="site__convite">
        <h2 className="secao-titulo">Tem uma peça e quer saber se é original?</h2>
        <p className="secundario">Mande as fotos por aqui. A equipe da Legitt analisa e o certificado chega no seu e-mail.</p>
        <a className="botao botao--largo" href="#/autenticar">Autenticar minha peça</a>
      </Cartao>
      {pedidos.length > 0 && (
        <section className="coluna" aria-labelledby="t-pedidos">
          <h2 id="t-pedidos" className="rotulo">Seus pedidos neste aparelho</h2>
          {pedidos.map((p) => <a key={p.id} className="cartao cartao--clicavel site__pedido" href={`#/pedido/${p.id}`}><span>#{p.numero} · {p.peca}</span><Icone nome="seta" tamanho={18} /></a>)}
        </section>
      )}
    </>
  );
}

function Resultado({ r, numero, outro }: { r: Consulta; numero: string; outro: () => void }) {
  const titulo = useRef<HTMLHeadingElement>(null);
  useEffect(() => titulo.current?.focus(), []);
  const tom = r.resultado === "verdadeiro" ? (r.transferido ? "atencao" : "ok") : r.resultado === "nao_autentico" || r.resultado === "nao_confere" ? "erro" : "atencao";
  const [cabeca, texto] = {
    verdadeiro: "transferido" in r && r.transferido
      ? ["Certificado substituído", "Ele foi emitido pela Legitt, mas a peça passou para outro dono, que recebeu um certificado novo. Peça o certificado atual ao vendedor."]
      : ["Certificado verdadeiro", "Emitido pela Legitt. Confira se os dados abaixo são os mesmos do certificado e da peça."],
    nao_autentico: ["Peça não autêntica", "A Legitt analisou esta peça e o parecer foi NÃO AUTÊNTICO. Se mostraram este número como prova de que a peça é original, desconfie."],
    nao_confere: ["Certificado não confirmado", "Este número e este código não batem com nenhum certificado da Legitt. Confira se digitou tudo certo. Se estiver igual ao do certificado, desconfie dele."],
    sem_codigo: ["Fale com a Legitt", "Este certificado é antigo e não dá para conferir por aqui. Mande uma foto dele no nosso Instagram."],
  }[r.resultado];
  return (
    <>
      <div className={`site__resultado site__resultado--${tom}`} role="status">
        <Icone nome={tom === "ok" ? "certo" : tom === "erro" ? "erro" : "alerta"} tamanho={28} />
        <div><h1 ref={titulo} tabIndex={-1}>{cabeca}</h1><p>{texto}</p></div>
      </div>
      {"marca" in r ? (
        <Cartao>
          <dl className="site__dados">
            <Linha rotulo="Número"><span className="mono">{r.numero}</span></Linha>
            <Linha rotulo="Parecer">{r.resultado === "verdadeiro" ? "Autêntico" : "Não autêntico"}</Linha>
            <Linha rotulo="Peça">{[r.marca, r.modelo, r.categoria].filter(Boolean).join(" · ") || "Não informada"}</Linha>
            {r.titular && <Linha rotulo="Titular">{r.titular}</Linha>}
            <Linha rotulo="Emissão">{data(r.emissao)}</Linha>
            {r.resultado === "verdadeiro" && <Linha rotulo="Validade">{r.validade ? data(r.validade) : "Permanente"}</Linha>}
          </dl>
        </Cartao>
      ) : <p className="secundario">Número consultado: <span className="mono">{numero}</span></p>}
      <div className="coluna">
        <Botao largo onClick={outro}>Verificar outro</Botao>
        {r.resultado !== "verdadeiro" && <a className="botao botao--largo" href={direct} target="_blank" rel="noreferrer">Falar com a Legitt</a>}
        <a className="botao botao--principal botao--largo" href="#/autenticar">Autenticar minha peça</a>
      </div>
    </>
  );
}
const Linha = ({ rotulo, children }: { rotulo: string; children: ReactNode }) => <div><dt>{rotulo}</dt><dd>{children}</dd></div>;

// ---------------------------------------------------------------- Fotos
function LugarDaFoto({ rotulo, foto, lendo, escolher }: { rotulo: string; foto?: FotoPreparada; lendo: boolean; escolher: (f: File) => void }) {
  return (
    <li className={`slot ${foto ? (foto.ok ? "slot--ok" : "slot--problema") : ""}`}>
      {foto ? <img src={foto.url} alt={rotulo} /> : <span className="slot__vazio" aria-hidden="true"><Icone nome="foto" tamanho={26} /></span>}
      <span className="slot__rotulo">{rotulo}</span>
      {foto && !foto.ok && <span className="pequeno slot__problema"><Icone nome="alerta" tamanho={14} /> {foto.problema}</span>}
      <label className="botao botao--pequeno">
        {lendo ? "Conferindo…" : foto ? "Trocar" : "Escolher"}
        <input type="file" accept="image/*" className="so-leitor" aria-label={`Foto: ${rotulo}`} disabled={lendo}
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) escolher(f); }} />
      </label>
    </li>
  );
}

function useFotos(regras: RegrasSite | null) {
  const [fotos, setFotos] = useState<Record<string, FotoPreparada>>({});
  const [lendo, setLendo] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const escolher = async (rotulo: string, f: File) => {
    if (!regras) return;
    setErro(null); setLendo(rotulo);
    try { const p = await prepararFoto(f, regras); setFotos((x) => ({ ...x, [rotulo]: p })); }
    catch (e) { setErro(msg(e)); } finally { setLendo(null); }
  };
  return { fotos, setFotos, lendo, erro, escolher };
}

// ---------------------------------------------------------------- Pedir autenticação
function Pedir() {
  const [regras, setRegras] = useState<RegrasSite | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const carregar = useCallback(() => { setErro(null); api.regras().then(setRegras).catch((e) => setErro(msg(e))); }, []);
  useEffect(carregar, [carregar]);
  const [d, setD] = useState({ nome: "", email: "", marca: "", modelo: "", categoria: "", observacoes: "" });
  const [servico, setServico] = useState<Servico>("certificado");
  const [tocado, setTocado] = useState(false);
  const [enviando, setEnviando] = useState<string | null>(null);
  const { fotos, setFotos, lendo, erro: erroFoto, escolher } = useFotos(regras);
  const id = useRef(crypto.randomUUID());
  const enviadas = useRef(new Set<string>());
  const mudar = (k: keyof typeof d) => (e: { target: { value: string } }) => setD((x) => ({ ...x, [k]: e.target.value }));
  if (!regras) return erro ? <><Faixa tom="erro">{erro}</Faixa><Botao onClick={carregar}>Tentar de novo</Botao></> : <Carregando />;

  const tipos = regras.fotos.grupos.filter((g) => g.nome !== "Perfume").flatMap((g) => g.categorias);
  const pedidas = servico === "perfume" || d.categoria ? fotosObrigatorias(regras as Regras, d.categoria, servico) : [];
  const faltam = pedidas.filter((r) => !fotos[r]);
  const ruim = {
    nome: d.nome.trim().length < 2 ? "Informe o seu nome." : null,
    email: !EMAIL.test(d.email.trim()) ? "Confira o seu e-mail." : null,
    marca: !d.marca.trim() ? "Informe a marca." : null,
    categoria: servico === "certificado" && !d.categoria ? "Escolha o tipo da peça." : null,
  };
  const invalido = Object.values(ruim).some(Boolean);
  const enviar = async () => {
    setTocado(true); setErro(null);
    if (invalido) { document.querySelector<HTMLElement>("[aria-invalid=true]")?.focus(); return; }
    setEnviando("Enviando o pedido…");
    try {
      const p = await api.pedir({ id: id.current, servico, ...d });
      guardarPedido(p);
      const lista = pedidas.filter((r) => fotos[r]);
      for (let i = 0; i < lista.length; i++) {
        if (enviadas.current.has(lista[i])) continue;
        setEnviando(`Enviando foto ${i + 1} de ${lista.length}…`);
        await api.foto(p.id, lista[i], fotos[lista[i]]);
        enviadas.current.add(lista[i]);
      }
      location.hash = `#/pedido/${p.id}`;
    } catch (e) { setErro(`${msg(e)} O que já foi enviado está guardado: é só tocar de novo.`); } finally { setEnviando(null); }
  };
  return (
    <>
      <div className="site__chamada"><h1>Autenticar minha peça</h1><p className="secundario">Leva uns 3 minutos. Você só precisa dos seus dados e das fotos.</p></div>
      <form className="coluna site__form" noValidate onSubmit={(e) => { e.preventDefault(); void enviar(); }}>
        <Cartao><div className="formulario">
          <h2 className="secao-titulo">Você</h2>
          <Campo rotulo="Seu nome" autoComplete="name" maxLength={120} value={d.nome} onChange={mudar("nome")} erro={tocado ? ruim.nome : null} ajuda="Sai no certificado como titular." />
          <Campo rotulo="E-mail para receber o certificado" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" value={d.email} onChange={mudar("email")} erro={tocado ? ruim.email : null} />
        </div></Cartao>
        <Cartao><div className="formulario">
          <h2 className="secao-titulo">A peça</h2>
          <div className="chips" role="radiogroup" aria-label="O que você quer autenticar">
            {(["certificado", "perfume"] as const).map((v) => (
              <button key={v} type="button" role="radio" aria-checked={servico === v} className="chip chip--escolha" disabled={Boolean(enviando)} onClick={() => { setServico(v); setFotos({}); enviadas.current.clear(); }}>
                {v === "certificado" ? "Roupa, tênis ou acessório" : "Perfume"} · {real(regras.precos[v])}
              </button>
            ))}
          </div>
          {servico === "certificado" && (
            <Selecao rotulo="Tipo da peça" value={d.categoria} onChange={(e) => { mudar("categoria")(e); }} erro={tocado ? ruim.categoria : null}>
              <option value="">Escolha</option>
              {tipos.map((t) => <option key={t} value={t}>{t}</option>)}
              <option value="Outro">Outro</option>
            </Selecao>
          )}
          <Campo rotulo="Marca" maxLength={120} autoComplete="off" value={d.marca} onChange={mudar("marca")} erro={tocado ? ruim.marca : null} />
          <Campo rotulo="Modelo (se souber)" maxLength={120} autoComplete="off" value={d.modelo} onChange={mudar("modelo")} />
          <div className="campo">
            <label className="campo__rotulo" htmlFor="obs">Quer contar algo? (opcional)</label>
            <textarea id="obs" className="entrada area" rows={2} maxLength={1000} value={d.observacoes} onChange={mudar("observacoes")} />
          </div>
        </div></Cartao>
        <Cartao><div className="formulario">
          <h2 className="secao-titulo">Fotos</h2>
          {pedidas.length === 0 ? <p className="secundario">Escolha o tipo da peça para ver as fotos que precisamos.</p> : <>
            <p className="secundario">Boa luz, sem filtro e bem de perto. A localização da foto é apagada antes do envio.</p>
            <ul className="slots">{pedidas.map((r) => <LugarDaFoto key={r} rotulo={r} foto={fotos[r]} lendo={lendo === r} escolher={(f) => { enviadas.current.delete(r); void escolher(r, f); }} />)}</ul>
            {erroFoto && <Faixa tom="erro">{erroFoto}</Faixa>}
            {faltam.length > 0 && <p className="pequeno secundario">Faltam {faltam.length}. Pode enviar assim e completar depois: a análise começa quando todas chegarem.</p>}
          </>}
        </div></Cartao>
        {erro && <Faixa tom="erro">{erro}</Faixa>}
        <p className="pequeno secundario">Usamos seus dados e fotos só para fazer a autenticação e enviar o certificado.</p>
        <Botao type="submit" variante="principal" largo carregando={Boolean(enviando)} disabled={Boolean(lendo)}>{enviando ?? "Enviar pedido"}</Botao>
      </form>
    </>
  );
}

// ---------------------------------------------------------------- Acompanhar
function Acompanhar({ id }: { id: string }) {
  const [p, setP] = useState<Pedido | null | undefined>(undefined);
  const [regras, setRegras] = useState<RegrasSite | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);
  const { fotos, setFotos, lendo, erro: erroFoto, escolher } = useFotos(regras);
  const ler = useCallback(async () => {
    if (!/^[0-9a-f-]{36}$/i.test(id)) { setP(null); return; }
    try { const x = await api.pedido(id); setP(x); setErro(null); if (x) guardarPedido(x); } catch (e) { setErro(msg(e)); }
  }, [id]);
  useEffect(() => {
    void ler();
    api.regras().then(setRegras).catch(() => undefined);
    const t = setInterval(() => { if (document.visibilityState === "visible") void ler(); }, 30_000);
    return () => clearInterval(t);
  }, [ler]);
  if (p === undefined) return erro ? <><Faixa tom="erro">{erro}</Faixa><Botao onClick={() => void ler()}>Tentar de novo</Botao></> : <Carregando />;
  if (!p) return <><Faixa tom="atencao">Não encontramos este pedido. Confira se o link está completo.</Faixa><a className="botao" href="#/">Ir para o início</a></>;

  const pedindo = p.estado === "aguardando_cliente";
  const lugares = [...p.faltam, ...(pedindo ? ["Foto pedida", "Outra foto pedida"] : [])];
  const recebeFotos = (p.estado === "recebida" && p.faltam.length > 0) || pedindo;
  const [tom, titulo, texto]: ["ok" | "atencao" | "erro" | undefined, string, string] =
    pedindo ? ["atencao", "Precisamos de mais fotos", p.pedido_fotos]
    : p.estado === "recebida" && p.faltam.length ? ["atencao", "Pedido recebido. Faltam fotos", "Envie as fotos abaixo para a análise poder começar."]
    : p.estado === "recebida" ? [undefined, "Pedido recebido", `Fotos completas. Agora falta o pagamento de ${real(p.valor)}: a Legitt vai falar com você pelo e-mail, ou você pode chamar no Instagram para adiantar.`]
    : p.estado === "na_fila" || p.estado === "em_analise" ? ["ok", "Sua peça está em análise", "Pagamento confirmado. O certificado chega no seu e-mail."]
    : p.estado === "emitida" ? ["ok", "Análise concluída", "O certificado está sendo enviado para o seu e-mail."]
    : p.estado === "entregue" ? ["ok", "Certificado enviado", "Confira o seu e-mail. Se não achar, olhe também a caixa de spam."]
    : ["erro", "Pedido cancelado", "Se tiver dúvida, fale com a Legitt no Instagram."];
  const enviar = async () => {
    setErro(null);
    try {
      const lista = lugares.filter((r) => fotos[r]);
      for (let i = 0; i < lista.length; i++) {
        setEnviando(`Enviando foto ${i + 1} de ${lista.length}…`);
        await api.foto(p.id, /oto pedida$/.test(lista[i]) ? "" : lista[i], fotos[lista[i]]);
        setFotos((x) => { const { [lista[i]]: _f, ...resto } = x; return resto; });
      }
      setP(pedindo ? await api.terminar(p.id) : await api.pedido(p.id));
      window.scrollTo(0, 0);
    } catch (e) { setErro(msg(e)); void ler(); } finally { setEnviando(null); }
  };
  return (
    <>
      <div className="site__chamada"><p className="rotulo">Pedido #{p.numero}</p><h1>{[p.marca, p.modelo].filter(Boolean).join(" ")}</h1></div>
      <div className={`site__resultado site__resultado--${tom ?? "neutro"}`} role="status">
        <Icone nome={tom === "ok" ? "certo" : tom === "erro" ? "erro" : tom === "atencao" ? "alerta" : "relogio"} tamanho={28} />
        <div><h2>{titulo}</h2><p>{texto}</p></div>
      </div>
      {recebeFotos && (
        <Cartao><div className="formulario">
          <h2 className="secao-titulo">Enviar fotos</h2>
          {!regras ? <Carregando linhas={1} /> : <ul className="slots">{lugares.map((r) => <LugarDaFoto key={r} rotulo={r} foto={fotos[r]} lendo={lendo === r} escolher={(f) => void escolher(r, f)} />)}</ul>}
          {(erroFoto || erro) && <Faixa tom="erro">{erroFoto || erro}</Faixa>}
          <Botao variante="principal" largo carregando={Boolean(enviando)} disabled={Boolean(lendo) || !lugares.some((r) => fotos[r])} onClick={() => void enviar()}>{enviando ?? "Enviar fotos"}</Botao>
        </div></Cartao>
      )}
      <div className="coluna">
        {p.estado !== "entregue" && p.estado !== "cancelada" && <Botao largo icone="copiar" onClick={() => { navigator.clipboard.writeText(location.href).then(() => setCopiado(true)).catch(() => undefined); }}>{copiado ? "Link copiado" : "Copiar link para acompanhar"}</Botao>}
        <a className="botao botao--largo" href={direct} target="_blank" rel="noreferrer">Falar com a Legitt</a>
      </div>
    </>
  );
}
