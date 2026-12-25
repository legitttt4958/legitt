// CRM, Desempenho e Financeiro: tudo sai dos certificados que estão no painel.
import { useMemo, useState } from "react";
import { Botao, Campo, Carregando, ErroTela, Etiqueta, Faixa, Janela, Resumo, Selecao, Tabela, Vazio, useTorrada } from "../ui/componentes";
import { usePortal, useCarregar } from "../app/contexto";
import { irPara, link, type Rota } from "../app/rota";
import { fmtData } from "../certificado/desenho";
import { hojeSP } from "../certificado/cabe";
import type { Certificado, Cliente, Regras } from "../dados/tipos";
import { CabecaPagina } from "./Abas";

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const INSTA = /^@?[A-Za-z0-9._]{1,30}$/;
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const real = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const nomeMes = (m: string) => `${MESES[Number(m.slice(5, 7)) - 1]} de ${m.slice(0, 4)}`;
const ehPerfume = (c: Certificado) => c.categoria === "Perfume";
const precoTabela = (c: Certificado, r: Regras) => Number(r.precos[ehPerfume(c) ? "perfume" : "certificado"]);
const valorDe = (c: Certificado, r: Regras) => (c.valor == null ? precoTabela(c, r) : Number(c.valor));

export const somaDe = (l: Certificado[], r: Regras) => real(l.reduce((t, c) => t + valorDe(c, r), 0));

/** O banco ainda não recebeu a atualização que liga certificados e clientes. */
const bancoAntigo = (l: Certificado[] | null) => Boolean(l?.length && !("cliente_id" in l[0]));
const AvisoBanco = () => (
  <Faixa tom="atencao">Falta um passo: aplicar a atualização do banco no Supabase (arquivo 20261225000003_crm_dos_certificados.sql). Até lá, os clientes dos certificados não aparecem no CRM e os valores não podem ser corrigidos.</Faixa>
);

type Periodo = "tudo" | "ano" | "mes" | "passado";
const mesAntes = (d: string) => (d.slice(5, 7) === "01" ? `${Number(d.slice(0, 4)) - 1}-12` : `${d.slice(0, 5)}${String(Number(d.slice(5, 7)) - 1).padStart(2, "0")}`);
function usePeriodo(lista: Certificado[] | null) {
  const [periodo, setPeriodo] = useState<Periodo>("tudo");
  const d = hojeSP();
  const corte = periodo === "ano" ? d.slice(0, 4) : periodo === "mes" ? d.slice(0, 7) : periodo === "passado" ? mesAntes(d) : "";
  const filtrada = useMemo(() => (lista ?? []).filter((c) => c.emissao.startsWith(corte)), [lista, corte]);
  const filtro = (
    <div className="chips" role="group" aria-label="Período">
      {([["tudo", "Tudo"], ["ano", "Este ano"], ["mes", "Este mês"], ["passado", "Mês passado"]] as const).map(([id, nome]) => (
        <button key={id} type="button" className="chip" aria-pressed={periodo === id} onClick={() => setPeriodo(id)}>{nome}</button>
      ))}
    </div>
  );
  return { filtrada, filtro };
}

function agrupar(lista: Certificado[], por: (c: Certificado) => string): [string, Certificado[]][] {
  const m = new Map<string, Certificado[]>();
  const nomes = new Map<string, string>(); // "NIKE" e "Nike" contam juntos
  for (const c of lista) {
    const nome = por(c).trim(), k = semAcento(nome);
    if (!nomes.has(k)) nomes.set(k, nome);
    const l = m.get(k);
    if (l) l.push(c); else m.set(k, [c]);
  }
  return [...m].map(([k, l]) => [nomes.get(k)!, l]);
}
const maiores = (l: [string, Certificado[]][]) => l.sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], "pt-BR"));
const porMes = (l: Certificado[]) => agrupar(l, (c) => c.emissao.slice(0, 7)).sort((a, b) => b[0].localeCompare(a[0]));
const autenticos = (l: Certificado[]) => l.filter((c) => c.veredito === "autentico").length;

// ------------------------------------------------------------------ CRM
export function Crm({ rota }: { rota: Rota }) {
  const { api } = usePortal();
  const { dados, erro, recarregar } = useCarregar(() => Promise.all([api.clientes(), api.historico()]), [api], "crm");
  const [tipo, setTipo] = useState<"" | "cliente" | "loja">("");
  const [termo, setTermo] = useState("");
  const aberto = rota.params.get("id");
  const fechar = () => irPara("crm");
  const clientes = dados?.[0] ?? null;
  const certs = dados?.[1] ?? null;
  const porCliente = useMemo(() => {
    const m = new Map<string, Certificado[]>();
    for (const c of certs ?? []) for (const id of new Set([c.cliente_id, c.loja_id])) if (id) { const l = m.get(id); if (l) l.push(c); else m.set(id, [c]); }
    return m;
  }, [certs]);
  const linhas = useMemo(() => {
    const t = semAcento(termo).replace(/^@/, "");
    return (clientes ?? []).filter((c) => (!tipo || c.tipo === tipo)
      && (!t || semAcento([c.nome, c.email, c.instagram, c.observacoes].filter(Boolean).join(" ")).includes(t)));
  }, [clientes, tipo, termo]);
  const atual = clientes?.find((c) => c.id === aberto) ?? null;
  return (
    <>
      <CabecaPagina titulo="CRM" texto="Clientes e lojas parceiras, formados pelos certificados do painel." />
      {bancoAntigo(certs) && <AvisoBanco />}
      <Campo rotulo="Buscar no CRM" ocultarRotulo type="search" placeholder="Buscar nome, e-mail ou @" value={termo} onChange={(e) => setTermo(e.target.value)} />
      <div className="chips" role="group" aria-label="Filtrar por tipo">
        {([["", "Todos"], ["cliente", "Clientes"], ["loja", "Lojas parceiras"]] as const).map(([id, nome]) => (
          <button key={id} type="button" className="chip" aria-pressed={tipo === id} onClick={() => setTipo(id)}>{nome}</button>
        ))}
      </div>
      {erro && !dados ? <ErroTela texto={erro} tentar={recarregar} /> : !clientes ? <Carregando linhas={3} />
        : linhas.length === 0 ? <Vazio icone="pessoas" titulo={termo ? "Ninguém encontrado" : tipo === "loja" ? "Nenhuma loja parceira" : "Nenhum cliente cadastrado"} />
        : <Tabela<Cliente> rotulo="Clientes e lojas" linhas={linhas} chave={(c) => c.id} colunas={[
            { titulo: "Nome", principal: true, celula: (c) => c.nome },
            { titulo: "Tipo", celula: (c) => <Etiqueta tom={c.tipo === "loja" ? "forte" : "neutra"} icone={c.tipo === "loja" ? "loja" : null}>{c.tipo === "loja" ? "Loja parceira" : "Cliente"}</Etiqueta> },
            { titulo: "Certificados", celula: (c) => porCliente.get(c.id)?.length ?? 0 },
            { titulo: "Último", celula: (c) => { const u = porCliente.get(c.id)?.map((x) => x.emissao).sort().at(-1); return u ? fmtData(u) : <span className="secundario">—</span>; } },
            { titulo: "E-mail", celula: (c) => c.email ?? <span className="secundario">—</span> },
            { titulo: "Ações", acoes: true, celula: (c) => <Botao tamanho="pequeno" onClick={() => irPara("crm", { id: c.id })} aria-label={`Abrir ${c.nome}`}>Abrir</Botao> },
          ]} />}
      {atual && <Ficha key={atual.id} cliente={atual} certs={porCliente.get(atual.id) ?? []} todos={clientes!} fechar={fechar} mudou={() => { fechar(); void recarregar(); }} />}
    </>
  );
}

function Ficha({ cliente, certs, todos, fechar, mudou }: { cliente: Cliente; certs: Certificado[]; todos: Cliente[]; fechar: () => void; mudou: () => void }) {
  const { api, perfil } = usePortal();
  const avisar = useTorrada();
  const [nome, setNome] = useState(cliente.nome);
  const [email, setEmail] = useState(cliente.email ?? "");
  const [insta, setInsta] = useState(cliente.instagram ?? "");
  const [obs, setObs] = useState(cliente.observacoes ?? "");
  const [destino, setDestino] = useState("");
  const [ocupado, setOcupado] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const fazer = async (qual: string, f: () => Promise<void>, ok: string) => {
    setErro(null); setOcupado(qual);
    try { await f(); avisar(ok); mudou(); } catch (e) { setErro((e as Error).message); setOcupado(""); }
  };
  const salvar = () => {
    if (!nome.trim()) return setErro("Informe o nome.");
    if (email.trim() && !EMAIL.test(email.trim())) return setErro("Este e-mail parece incompleto.");
    if (insta.trim() && !INSTA.test(insta.trim())) return setErro("Confira o @: só letras, números, ponto e traço baixo.");
    void fazer("salvar", () => api.salvarCliente(cliente.id, {
      nome: nome.trim().replace(/\s+/g, " "), email: email.trim().toLowerCase() || null, instagram: insta.trim().replace(/^@+/, "") || null, observacoes: obs.trim() || null,
    }), "Cadastro salvo.");
  };
  const sujo = nome !== cliente.nome || email !== (cliente.email ?? "") || insta !== (cliente.instagram ?? "") || obs !== (cliente.observacoes ?? "");
  const outros = todos.filter((c) => c.id !== cliente.id && c.tipo === "cliente");
  return (
    <Janela titulo={cliente.nome} aberta fechar={fechar} sujo={sujo} pe={<><Botao onClick={fechar}>Fechar</Botao><Botao variante="principal" carregando={ocupado === "salvar"} onClick={salvar}>Salvar</Botao></>}>
      <form className="coluna" noValidate onSubmit={(e) => { e.preventDefault(); salvar(); }}>
        <Campo rotulo="Nome" value={nome} maxLength={120} onChange={(e) => setNome(e.target.value)} autoComplete="off" />
        <Campo rotulo="E-mail" type="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" />
        <Campo rotulo="Instagram (opcional)" value={insta} onChange={(e) => setInsta(e.target.value)} autoComplete="off" autoCapitalize="none" />
        <div className="campo">
          <label className="campo__rotulo" htmlFor="crm-obs">Observações</label>
          <textarea id="crm-obs" className="entrada area" rows={2} maxLength={2000} value={obs} onChange={(e) => setObs(e.target.value)} />
        </div>
        <button type="submit" hidden />
      </form>
      {erro && <Faixa tom="erro">{erro}</Faixa>}
      <p className="pequeno secundario">A correção vale para o cadastro. Os certificados já emitidos continuam como foram impressos.</p>
      <h3 className="rotulo">Certificados ({certs.length})</h3>
      {certs.length === 0 ? <p className="secundario pequeno">Nenhum certificado ligado a este cadastro.</p> : (
        <ul className="lista-certs">
          {certs.map((c) => (
            <li key={c.id}>
              <a href={link("autenticacoes", { id: c.id })}><span className="mono">{c.id}</span></a>
              <span className="pequeno secundario">{[[c.marca, c.modelo].filter(Boolean).join(" "), fmtData(c.emissao), c.veredito === "autentico" ? "Autêntico" : "Não autêntico", semAcento(c.titular) !== semAcento(cliente.nome) && c.titular ? `titular: ${c.titular}` : ""].filter(Boolean).join(" · ")}</span>
            </li>
          ))}
        </ul>
      )}
      {perfil.papel === "admin" && cliente.tipo === "cliente" && outros.length > 0 && (
        <details className="mais-opcoes">
          <summary>Cadastro repetido?</summary>
          <div className="coluna">
            <Selecao rotulo="Juntar com" value={destino} onChange={(e) => setDestino(e.target.value)} ajuda="Os certificados passam para o cadastro escolhido e este aqui deixa de existir. Não dá para desfazer.">
              <option value="">Escolha o cadastro certo</option>
              {outros.map((c) => <option key={c.id} value={c.id}>{[c.nome, c.email].filter(Boolean).join(" · ")}</option>)}
            </Selecao>
            <Botao disabled={!destino} carregando={ocupado === "juntar"} onClick={() => void fazer("juntar", () => api.juntarClientes(cliente.id, destino), "Cadastros juntados.")}>Juntar cadastros</Botao>
          </div>
        </details>
      )}
    </Janela>
  );
}

// ------------------------------------------------------------------ Desempenho
export function Desempenho() {
  const { api, perfil } = usePortal();
  const admin = perfil.papel === "admin";
  const { dados, erro, recarregar } = useCarregar(() => api.historico().then((l) => (admin ? l
    : l.filter((c) => c.emitido_por === perfil.id || semAcento(c.autenticador) === semAcento(perfil.nome)))), [api, admin, perfil.id, perfil.nome], "desempenho");
  const { filtrada: l, filtro } = usePeriodo(dados);
  const ok = autenticos(l);
  const clientes = new Set(l.map((c) => c.cliente_id ?? semAcento(c.titular)).filter(Boolean)).size;
  const quadro = (titulo: string, coluna: string, grupos: [string, Certificado[]][], nome = (k: string) => k) => (
    <section className="coluna">
      <h2 className="rotulo">{titulo}</h2>
      <Tabela rotulo={titulo} linhas={grupos} chave={([k]) => k} colunas={[
        { titulo: coluna, principal: true, celula: ([k]) => nome(k) || "Não informado" },
        { titulo: "Certificados", celula: ([, x]) => x.length },
        { titulo: "Autênticos", celula: ([, x]) => autenticos(x) },
        { titulo: "Não autênticos", celula: ([, x]) => x.length - autenticos(x) },
      ]} />
    </section>
  );
  return (
    <>
      <CabecaPagina titulo="Desempenho" texto={admin ? "Todos os certificados do painel, inclusive os trazidos do aplicativo antigo." : "Os seus certificados."} />
      {filtro}
      {erro && !dados ? <ErroTela texto={erro} tentar={recarregar} /> : !dados ? <Carregando linhas={3} />
        : l.length === 0 ? <Vazio icone="grafico" titulo="Nenhum certificado no período" /> : <>
          <div className="resumos">
            <Resumo rotulo="Certificados" valor={l.length} rodape="Emitidos no período" />
            <Resumo rotulo="Autênticos" valor={ok} rodape={`${Math.round((ok / l.length) * 100)}% do total`} />
            <Resumo rotulo="Não autênticos" valor={l.length - ok} rodape={`${Math.round(((l.length - ok) / l.length) * 100)}% do total`} />
            <Resumo rotulo="Clientes" valor={clientes} rodape="Pessoas atendidas" />
          </div>
          {quadro("Por mês", "Mês", porMes(l), nomeMes)}
          {admin && quadro("Por autenticador", "Autenticador", maiores(agrupar(l, (c) => c.autenticador)))}
          {quadro("Marcas mais autenticadas", "Marca", maiores(agrupar(l, (c) => c.marca)).slice(0, 10))}
          {quadro("Por categoria", "Categoria", maiores(agrupar(l, (c) => c.categoria)).slice(0, 10))}
        </>}
    </>
  );
}

// ------------------------------------------------------------------ Financeiro
export function Financeiro() {
  const { api } = usePortal();
  const { dados, erro, recarregar } = useCarregar(() => Promise.all([api.historico(), api.regras()]), [api], "financeiro");
  const { filtrada: l, filtro } = usePeriodo(dados?.[0] ?? null);
  const [editar, setEditar] = useState<Certificado | null>(null);
  const [mostrar, setMostrar] = useState(50);
  const [soEstimados, setSoEstimados] = useState(false);
  const r = dados?.[1];
  const antigo = bancoAntigo(dados?.[0] ?? null);
  const soma = (x: Certificado[]) => x.reduce((t, c) => t + valorDe(c, r!), 0);
  const estimados = l.filter((c) => c.valor == null);
  const entradas = soEstimados ? estimados : l;
  return (
    <>
      <CabecaPagina titulo="Financeiro" texto="Entradas dos certificados do painel." />
      {filtro}
      {antigo && <AvisoBanco />}
      {erro && !dados ? <ErroTela texto={erro} tentar={recarregar} /> : !r ? <Carregando linhas={3} />
        : l.length === 0 ? <Vazio icone="moeda" titulo="Nenhum certificado no período" /> : <>
          {estimados.length > 0 && <Faixa>{estimados.length} certificado(s) não têm o valor cobrado guardado. Eles entram pela tabela atual ({real(r.precos.certificado)} por peça, {real(r.precos.perfume)} por perfume) e aparecem como "Estimado". Corrija na lista abaixo quando o valor foi outro.</Faixa>}
          <div className="resumos">
            <Resumo rotulo="Total" valor={real(soma(l))} rodape={`${l.length} certificado(s)`} />
            <Resumo rotulo="Parte estimada" valor={real(soma(estimados))} rodape={`${estimados.length} certificado(s)`} />
            <Resumo rotulo="Peças" valor={real(soma(l.filter((c) => !ehPerfume(c))))} rodape={`${l.filter((c) => !ehPerfume(c)).length} certificado(s)`} />
            <Resumo rotulo="Perfumes" valor={real(soma(l.filter(ehPerfume)))} rodape={`${l.filter(ehPerfume).length} certificado(s)`} />
          </div>
          <section className="coluna">
            <h2 className="rotulo">Por mês</h2>
            <Tabela rotulo="Entradas por mês" linhas={porMes(l)} chave={([k]) => k} colunas={[
              { titulo: "Mês", principal: true, celula: ([k]) => nomeMes(k) },
              { titulo: "Certificados", celula: ([, x]) => x.length },
              { titulo: "Entradas", celula: ([, x]) => real(soma(x)) },
            ]} />
          </section>
          <section className="coluna">
            <h2 className="rotulo">Entradas</h2>
            <div className="chips" role="group" aria-label="Filtrar entradas">
              <button type="button" className="chip" aria-pressed={!soEstimados} onClick={() => setSoEstimados(false)}>Todas</button>
              <button type="button" className="chip" aria-pressed={soEstimados} onClick={() => setSoEstimados(true)}>Só estimados ({estimados.length})</button>
            </div>
            {entradas.length === 0 && <p className="secundario pequeno">Nenhum valor estimado no período.</p>}
            <Tabela<Certificado> rotulo="Entradas" linhas={entradas.slice(0, mostrar)} chave={(c) => c.id} colunas={[
              { titulo: "Certificado", principal: true, celula: (c) => <a className="mono" href={link("autenticacoes", { id: c.id })}>{c.id}</a> },
              { titulo: "Data", celula: (c) => fmtData(c.emissao) },
              { titulo: "Cliente", celula: (c) => c.titular || <span className="secundario">—</span> },
              { titulo: "Peça", celula: (c) => [c.marca, c.modelo].filter(Boolean).join(" ") },
              { titulo: "Valor", celula: (c) => <>{real(valorDe(c, r))} {c.valor == null && <Etiqueta tom="neutra" icone={null}>Estimado</Etiqueta>}</> },
              ...(antigo ? [] : [{ titulo: "Ações", acoes: true, celula: (c: Certificado) => <Botao tamanho="pequeno" onClick={() => setEditar(c)} aria-label={`Editar valor de ${c.id}`}>Editar</Botao> }]),
            ]} />
            {entradas.length > mostrar && <Botao onClick={() => setMostrar((n) => n + 100)}>Mostrar mais ({entradas.length - mostrar})</Botao>}
          </section>
          {editar && <EditarValor key={editar.id} cert={editar} atual={valorDe(editar, r)} proximo={estimados.find((c) => c.id !== editar.id)}
            fechar={() => setEditar(null)} mudou={(depois) => { setEditar(depois ?? null); void recarregar(); }} />}
        </>}
    </>
  );
}

/** "1.234,56", "R$ 16", "16.50": devolve o número, ou null se não der para entender. */
export function lerValor(t: string): number | null {
  let v = t.replace(/R\$|\s/g, "");
  if (v.includes(",") || /^\d{1,3}(\.\d{3})+$/.test(v)) v = v.replace(/\./g, "").replace(",", ".");
  return /^\d{1,6}(\.\d{1,2})?$/.test(v) ? Number(v) : null;
}

function EditarValor({ cert, atual, proximo, fechar, mudou }: { cert: Certificado; atual: number; proximo?: Certificado; fechar: () => void; mudou: (depois?: Certificado) => void }) {
  const { api } = usePortal();
  const avisar = useTorrada();
  const inicial = atual.toFixed(2).replace(".", ",");
  const [texto, setTexto] = useState(inicial);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const salvar = async (depois?: Certificado) => {
    const valor = lerValor(texto);
    if (valor === null) { setErro("Escreva só o valor, como 16 ou 16,50."); return; }
    setOcupado(true);
    try { await api.definirValor(cert.id, valor); avisar("Valor salvo."); mudou(depois); } catch (e) { setErro((e as Error).message); setOcupado(false); }
  };
  return (
    <Janela titulo={`Valor de ${cert.id}`} aberta fechar={fechar} sujo={texto !== inicial} pe={<><Botao onClick={fechar}>Cancelar</Botao>{proximo && <Botao disabled={ocupado} onClick={() => void salvar(proximo)}>Salvar e ir ao próximo</Botao>}<Botao variante="principal" carregando={ocupado} onClick={() => void salvar()}>Salvar valor</Botao></>}>
      <p className="pequeno secundario">{[[cert.marca, cert.modelo].filter(Boolean).join(" "), cert.titular, fmtData(cert.emissao)].filter(Boolean).join(" · ")}</p>
      <form noValidate onSubmit={(e) => { e.preventDefault(); void salvar(); }}>
        <Campo rotulo="Valor cobrado (R$)" inputMode="decimal" value={texto} onChange={(e) => setTexto(e.target.value)} erro={erro} ajuda="Use 0 para cortesia." />
      </form>
    </Janela>
  );
}
