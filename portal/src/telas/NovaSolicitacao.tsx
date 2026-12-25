// Nova solicitação: cliente cadastrado pelo atendimento ou peça
// enviada pela loja parceira. As fotos são conferidas no aparelho antes de enviar.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePortal, useCarregar } from "../app/contexto";
import { link } from "../app/rota";
import { Botao, Campo, Carregando, Cartao, ErroTela, Etiqueta, Faixa, Selecao, useTorrada } from "../ui/componentes";
import { Icone } from "../ui/Icone";
import { CATEGORIAS, MODELOS, PRESETS } from "../certificado/desenho";
import type { Pagamento, Regras, Servico, Solicitacao } from "../dados/tipos";
import { fotosObrigatorias, linkDirect, mensagemPedindoFotos, prepararFoto, type FotoPreparada } from "../operacao/fotos";
import { linkGmail } from "../certificado/mensagem";
import { CabecaPagina } from "./Abas";

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const MAX_EXTRAS = 6;
const real = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 0 });

type Foto = FotoPreparada & { aceita: boolean };

export async function copiar(texto: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(texto); return true; } catch {
    const t = document.createElement("textarea");
    t.value = texto; t.setAttribute("readonly", ""); t.style.position = "fixed"; t.style.opacity = "0";
    document.body.appendChild(t); t.select();
    const ok = document.execCommand("copy");
    t.remove();
    return ok;
  }
}

export function NovaSolicitacao() {
  const { api, perfil } = usePortal();
  const regras = useCarregar(() => api.regras(), [api]);
  if (regras.erro) return <ErroTela texto={regras.erro} tentar={regras.recarregar} />;
  if (!regras.dados) return <Carregando texto="Abrindo…" />;
  return <Formulario regras={regras.dados} loja={perfil.papel === "loja"} />;
}

function Formulario({ regras, loja }: { regras: Regras; loja: boolean }) {
  const { api, perfil } = usePortal();
  const avisar = useTorrada();
  const voltar = loja ? link("dashboard") : link("fila");
  const podeConfirmar = perfil.papel === "admin" || perfil.papel === "atendimento";
  const lojas = useCarregar(() => (loja ? Promise.resolve([]) : api.clientes().then((l) => l.filter((c) => c.tipo === "loja"))), [api, loja]);

  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [servico, setServico] = useState<Servico>("certificado");
  const [marca, setMarca] = useState("");
  const [modelo, setModelo] = useState("");
  const [categoria, setCategoria] = useState("");
  const [pagamento, setPagamento] = useState<Pagamento>(loja ? "coins" : "pix");
  const [pago, setPago] = useState(false);
  const [lojaId, setLojaId] = useState("");
  const [obs, setObs] = useState("");
  const [fotos, setFotos] = useState<Record<string, Foto>>({});
  const [extras, setExtras] = useState<Foto[]>([]);
  const [lendo, setLendo] = useState<string | null>(null);
  const [tocado, setTocado] = useState(false);
  const [enviando, setEnviando] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [pronto, setPronto] = useState<{ s: Solicitacao; falhas: string[]; faltando: string[] } | null>(null);

  const cat = servico === "perfume" ? "Perfume" : categoria.trim();
  const obrigatorias = useMemo(() => fotosObrigatorias(regras, cat, servico), [regras, cat, servico]);
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);
  useEffect(() => { if (servico === "perfume" && pagamento === "coins" && !loja) setPagamento("pix"); }, [servico, pagamento, loja]);

  // mudou a categoria: foto com rótulo que não vale mais vira foto extra (nada some)
  useEffect(() => {
    const sobra = Object.keys(fotos).filter((r) => !obrigatorias.includes(r));
    if (!sobra.length) return;
    setFotos((x) => Object.fromEntries(Object.entries(x).filter(([r]) => obrigatorias.includes(r))));
    setExtras((x) => [...x, ...sobra.map((r) => fotos[r])]);
    avisar("As fotos que não são desta categoria foram para Outras fotos.");
  }, [obrigatorias]); // eslint-disable-line react-hooks/exhaustive-deps

  const escolherMarca = (m: string) => {
    setMarca(m);
    const p = PRESETS[m];
    if (p?.categoria && !categoria) setCategoria(p.categoria);
  };

  const ler = async (arquivo: File, rotulo: string | null) => {
    setLendo(rotulo ?? "extra");
    try {
      const f = await prepararFoto(arquivo, regras);
      urls.current.push(f.url);
      const foto = { ...f, aceita: false };
      if (rotulo) setFotos((x) => ({ ...x, [rotulo]: foto }));
      else setExtras((x) => [...x, foto].slice(0, MAX_EXTRAS));
    } catch (e) { avisar((e as Error).message, true); } finally { setLendo(null); }
  };

  const aprovada = (f?: Foto) => Boolean(f && (f.ok || f.aceita));
  const faltam = obrigatorias.filter((r) => !aprovada(fotos[r]));
  const ruins = obrigatorias.filter((r) => fotos[r] && !aprovada(fotos[r]));
  const pedido = faltam.map((r) => (fotos[r] ? `${r} (a enviada ficou ${fotos[r].largura < regras.foto_lado_minimo || fotos[r].altura < regras.foto_lado_minimo ? "pequena" : "pouco nítida"})` : r));
  const mensagem = mensagemPedindoFotos(nome, pedido);

  const problemas = [
    !nome.trim() && "Informe o nome do cliente.",
    !EMAIL.test(email.trim()) && "Informe um e-mail válido para o cliente receber o certificado.",
    !marca.trim() && "Informe a marca.",
    servico === "certificado" && !categoria.trim() && "Informe a categoria.",
  ].filter(Boolean) as string[];

  const criar = async () => {
    setTocado(true);
    if (problemas.length) return;
    setErro(null);
    setEnviando("Criando a solicitação…");
    try {
      const s = await api.criarSolicitacao({
        cliente_nome: nome.trim(), instagram: "", email: email.trim(), marca: marca.trim(), modelo: modelo.trim(),
        categoria: cat, servico, pagamento, observacoes: obs.trim(), loja_id: loja ? null : lojaId || null, pago: podeConfirmar && pago,
      });
      const fila: [string, Foto][] = [...obrigatorias.filter((r) => fotos[r]).map((r) => [r, fotos[r]] as [string, Foto]), ...extras.map((f) => ["", f] as [string, Foto])];
      const falhas: string[] = [];
      for (let i = 0; i < fila.length; i++) {
        const [rotulo, f] = fila[i];
        setEnviando(`Enviando foto ${i + 1} de ${fila.length}…`);
        try { await api.enviarFoto(s.id, f.blob, { rotulo, largura: f.largura, altura: f.altura, nitidez: f.nitidez, ok: f.ok || f.aceita }); }
        catch { falhas.push(rotulo || `Foto extra ${i + 1 - obrigatorias.length}`); }
      }
      const atual = (await api.solicitacao(s.id).catch(() => null)) ?? s;
      const faltando = await api.fotosFaltando(s.id).catch(() => faltam);
      setPronto({ s: atual, falhas, faltando });
      window.scrollTo({ top: 0 });
    } catch (e) { setErro((e as Error).message); } finally { setEnviando(null); }
  };

  if (pronto) return <Criada {...pronto} loja={loja} nome={nome} />;

  return (
    <>
      <CabecaPagina titulo="Nova solicitação" texto={loja ? "Envie a peça para a Legitt autenticar." : "Cadastre a peça para a fila de autenticação."}
        acoes={<a className="botao" href={voltar}><Icone nome="voltar" tamanho={18} />Voltar</a>} />
      <form className="coluna formulario-solicitacao" noValidate onSubmit={(e) => { e.preventDefault(); void criar(); }}>
        <Secao numero={1} titulo="Cliente">
          <div className="grade-2">
            <Campo rotulo="Nome do cliente" value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="off" erro={tocado && !nome.trim() ? "Informe o nome." : null} />
            <Campo rotulo="E-mail para receber o certificado" type="email" inputMode="email" autoComplete="off" autoCapitalize="none" value={email}
              onChange={(e) => setEmail(e.target.value)} erro={(tocado || email.includes("@")) && email.trim() && !EMAIL.test(email.trim()) ? "Este e-mail parece incompleto." : tocado && !email.trim() ? "Obrigatório." : null}
              ajuda="O certificado chega por este e-mail." />
          </div>
        </Secao>

        <Secao numero={2} titulo="Peça">
          <div className="chips" role="radiogroup" aria-label="Serviço">
            {(["certificado", "perfume"] as const).map((v) => (
              <button key={v} type="button" role="radio" aria-checked={servico === v} className="chip chip--escolha" onClick={() => setServico(v)}>
                {v === "certificado" ? "Autenticação de peça" : "Autenticação de perfume"} · {real(regras.precos[v])}
              </button>
            ))}
          </div>
          <div className="grade-2">
            <Campo rotulo="Marca" list="ns-marcas" value={marca} onChange={(e) => escolherMarca(e.target.value)} autoComplete="off" placeholder="Buscar ou digitar" erro={tocado && !marca.trim() ? "Informe a marca." : null} />
            <datalist id="ns-marcas">{Object.keys(PRESETS).sort((a, b) => a.localeCompare(b, "pt-BR")).map((m) => <option key={m} value={m} />)}</datalist>
            <Campo rotulo="Modelo (opcional)" list="ns-modelos" value={modelo} onChange={(e) => setModelo(e.target.value)} autoComplete="off" />
            <datalist id="ns-modelos">{[...(PRESETS[marca]?.modelos ?? []).map((m) => m.split("|")[0]), ...MODELOS].map((m) => <option key={m} value={m} />)}</datalist>
            {servico === "certificado" && <>
              <Campo rotulo="Categoria" list="ns-categorias" value={categoria} onChange={(e) => setCategoria(e.target.value)} autoComplete="off" erro={tocado && !categoria.trim() ? "Informe a categoria." : null} />
              <datalist id="ns-categorias">{CATEGORIAS.map((m) => <option key={m} value={m} />)}</datalist>
            </>}
          </div>
        </Secao>

        <Secao numero={3} titulo="Fotos" detalhe={`${obrigatorias.length - faltam.length} de ${obrigatorias.length} obrigatórias`}>
          <p className="pequeno secundario">Fotos pedidas para {servico === "perfume" ? "perfume" : cat ? cat.toLowerCase() : "esta peça"}. Cada foto é conferida aqui mesmo: tamanho e nitidez. A localização é retirada antes de enviar.</p>
          <ul className="slots">
            {obrigatorias.map((r) => (
              <Slot key={r} rotulo={r} foto={fotos[r]} lendo={lendo === r} podeAceitar={!loja}
                escolher={(a) => void ler(a, r)} tirar={() => setFotos((x) => { const { [r]: _t, ...resto } = x; return resto; })}
                aceitar={(v) => setFotos((x) => ({ ...x, [r]: { ...x[r], aceita: v } }))} />
            ))}
          </ul>
          <div className="coluna" style={{ gap: 8 }}>
            <span className="rotulo">Outras fotos (opcional)</span>
            {extras.length > 0 && (
              <ul className="slots slots--extras">
                {extras.map((f, i) => (
                  <li key={f.url} className="slot slot--ok">
                    <img src={f.url} alt={`Foto extra ${i + 1}`} />
                    <Botao tamanho="pequeno" variante="fantasma" icone="fechar" onClick={() => setExtras((x) => x.filter((_, j) => j !== i))}>Tirar</Botao>
                  </li>
                ))}
              </ul>
            )}
            {extras.length < MAX_EXTRAS && (
              <label className="botao subir-fotos" style={{ alignSelf: "flex-start" }}>
                <Icone nome="foto" tamanho={18} />{lendo === "extra" ? "Lendo…" : "Adicionar outras fotos"}
                <input type="file" accept="image/*" multiple className="so-leitor"
                  onChange={(e) => { const l = [...(e.target.files ?? [])]; e.target.value = ""; void (async () => { for (const a of l.slice(0, MAX_EXTRAS - extras.length)) await ler(a, null); })(); }} />
              </label>
            )}
          </div>
          {faltam.length > 0 ? (
            <div className="coluna conferencia-resumo" aria-live="polite">
              <Faixa tom="atencao">
                {ruins.length ? `${ruins.length} foto(s) não passaram na conferência. ` : ""}
                Faltam {faltam.length}: {faltam.join(", ")}. A solicitação pode ser criada assim mesmo: ela entra na fila quando as fotos chegarem.
              </Faixa>
              {!loja && <MensagemPronta texto={mensagem} instagram={null} email={EMAIL.test(email.trim()) ? email.trim() : null} />}
            </div>
          ) : <Faixa tom="ok">Fotos obrigatórias completas e conferidas.</Faixa>}
        </Secao>

        <Secao numero={4} titulo="Pagamento">
          <div className="chips" role="radiogroup" aria-label="Forma de pagamento">
            <button type="button" role="radio" aria-checked={pagamento === "pix"} className="chip chip--escolha" onClick={() => setPagamento("pix")}>Avulso (Pix) · {real(regras.precos[servico])}</button>
            {(servico !== "perfume" || loja) && (
              <button type="button" role="radio" aria-checked={pagamento === "coins"} className="chip chip--escolha" onClick={() => setPagamento("coins")}>Legitt Coins · 1 LC</button>
            )}
          </div>
          {podeConfirmar ? (
            <label className="linha" style={{ minHeight: 44, cursor: "pointer" }}>
              <input type="checkbox" checked={pago} onChange={(e) => setPago(e.target.checked)} style={{ width: 20, height: 20, accentColor: "#F5F5F2" }} />
              <span>{pagamento === "pix" ? "Pix já recebido e conferido" : "Legitt Coins já descontadas"}</span>
            </label>
          ) : <p className="pequeno secundario">{loja ? "A Legitt confirma o pagamento e a peça entra na fila." : "O atendimento confirma o pagamento depois."}</p>}
          {!loja && (
            <Selecao rotulo="Peça de loja parceira (opcional)" value={lojaId} onChange={(e) => setLojaId(e.target.value)} ajuda="A loja passa a acompanhar esta solicitação e o certificado.">
              <option value="">Não, cliente direto</option>
              {(lojas.dados ?? []).map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}
            </Selecao>
          )}
        </Secao>

        <Secao numero={5} titulo="Observações" detalhe="opcional">
          <label className="so-leitor" htmlFor="ns-obs">Observações</label>
          <textarea id="ns-obs" className="entrada area" rows={3} maxLength={1000} value={obs} onChange={(e) => setObs(e.target.value)}
            placeholder={loja ? "Algo que a Legitt precisa saber sobre a peça" : "Algo que o autenticador precisa saber"} />
        </Secao>

        {tocado && problemas.length > 0 && <Faixa tom="atencao">{problemas.join(" ")}</Faixa>}
        {erro && <Faixa tom="erro">{erro}</Faixa>}
        <div className="barra-acao">
          <Botao type="submit" variante="principal" largo icone="certo" carregando={Boolean(enviando)}>{enviando ?? (loja ? "Enviar para a Legitt" : "Criar solicitação")}</Botao>
        </div>
      </form>
    </>
  );
}

function Slot({ rotulo, foto, lendo, podeAceitar, escolher, tirar, aceitar }: {
  rotulo: string; foto?: Foto; lendo: boolean; podeAceitar: boolean;
  escolher: (a: File) => void; tirar: () => void; aceitar: (v: boolean) => void;
}) {
  const estado = !foto ? "vazio" : foto.ok || foto.aceita ? "ok" : "problema";
  return (
    <li className={`slot slot--${estado}`}>
      {foto ? <img src={foto.url} alt={rotulo} /> : <span className="slot__vazio" aria-hidden="true"><Icone nome="foto" tamanho={26} /></span>}
      <span className="slot__rotulo">{rotulo}</span>
      {estado === "ok" && <Etiqueta tom="ok">{foto!.ok ? "Conferida" : "Aceita pela equipe"}</Etiqueta>}
      {estado === "problema" && <span className="pequeno slot__problema"><Icone nome="alerta" tamanho={14} /> {foto!.problema}</span>}
      {estado === "problema" && podeAceitar && (
        <label className="linha pequeno" style={{ minHeight: 36, cursor: "pointer", gap: 8 }}>
          <input type="checkbox" checked={foto!.aceita} onChange={(e) => aceitar(e.target.checked)} style={{ width: 18, height: 18, accentColor: "#F5F5F2" }} />
          Aceitar assim
        </label>
      )}
      <span className="linha" style={{ gap: 6 }}>
        <label className="botao botao--pequeno">
          {lendo ? "Lendo…" : foto ? "Trocar" : "Adicionar"}
          <input type="file" accept="image/*" className="so-leitor" aria-label={`${foto ? "Trocar" : "Adicionar"} foto: ${rotulo}`}
            onChange={(e) => { const a = e.target.files?.[0]; e.target.value = ""; if (a) escolher(a); }} />
        </label>
        {foto && <Botao tamanho="pequeno" variante="fantasma" onClick={tirar} aria-label={`Tirar foto: ${rotulo}`}>Tirar</Botao>}
      </span>
    </li>
  );
}

/** Mensagem pronta: o aplicativo copia e abre o direct; a equipe cola e envia. */
export function MensagemPronta({ texto, instagram, email, titulo = "Mensagem pronta para o cliente" }: { texto: string; instagram: string | null; email?: string | null; titulo?: string }) {
  const avisar = useTorrada();
  return (
    <div className="mensagem-pronta">
      <span className="rotulo">{titulo}</span>
      <pre className="mensagem-pronta__texto">{texto}</pre>
      <div className="linha">
        <Botao tamanho="pequeno" icone="copiar" onClick={async () => { const ok = await copiar(texto); avisar(ok ? "Mensagem copiada." : "Não foi possível copiar. Selecione o texto e copie.", !ok); }}>Copiar</Botao>
        {email && <a className="botao botao--pequeno" href={linkGmail(email, "Faltam fotos para a sua autenticação Legitt", texto)} target="_blank" rel="noreferrer"><Icone nome="email" tamanho={16} />Abrir e-mail pronto</a>}
        {(instagram || !email) && <a className="botao botao--pequeno" href={linkDirect(instagram)} target="_blank" rel="noreferrer"
          onClick={() => { void copiar(texto); avisar("Mensagem copiada. Cole no direct e envie."); }}>
          Copiar e abrir o direct{instagram ? ` de @${instagram.replace(/^@+/, "")}` : ""}
        </a>}
      </div>
    </div>
  );
}

function Criada({ s, falhas, faltando, loja, nome }: { s: Solicitacao; falhas: string[]; faltando: string[]; loja: boolean; nome: string }) {
  const abrir = loja ? link("dashboard", { solicitacao: s.id }) : link("fila", { id: s.id });
  const nova = loja ? link("dashboard", { nova: String(Date.now()) }) : link("fila", { nova: String(Date.now()) });
  return (
    <>
      <CabecaPagina titulo={`Solicitação #${s.numero} criada`} texto={[s.marca, s.categoria].filter(Boolean).join(" · ")} />
      <Cartao>
        <div className="coluna">
          {s.estado === "na_fila"
            ? <Faixa tom="ok">Fotos completas e pagamento confirmado: entrou na fila. O prazo de 30 minutos começou.</Faixa>
            : <Faixa tom="atencao">Ainda não entrou na fila. Falta: {[faltando.length ? `fotos (${faltando.join(", ")})` : "", !s.pago_em ? "confirmar o pagamento" : ""].filter(Boolean).join(" e ")}.</Faixa>}
          {falhas.length > 0 && <Faixa tom="erro">Não foi possível enviar: {falhas.join(", ")}. Abra a solicitação e envie de novo.</Faixa>}
          {!loja && faltando.length > 0 && <MensagemPronta texto={mensagemPedindoFotos(nome, faltando)} instagram={null} email={s.email} />}
          <div className="linha">
            <a className="botao botao--principal" href={abrir}>Abrir solicitação</a>
            <a className="botao" href={nova}><Icone nome="nova" tamanho={18} />Outra solicitação</a>
          </div>
        </div>
      </Cartao>
    </>
  );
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
