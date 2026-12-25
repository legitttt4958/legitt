// Trazer certificados antigos a partir das IMAGENS da galeria do celular.
// O aplicativo lê cada imagem sozinho (no próprio aparelho), a pessoa confere e salva.
// A imagem original vira a imagem guardada do certificado; nada é redesenhado.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePortal } from "../app/contexto";
import { link } from "../app/rota";
import { Botao, Campo, Cartao, Etiqueta, Faixa, Selecao, useTorrada } from "../ui/componentes";
import { Icone } from "../ui/Icone";
import { CATEGORIAS, CONSERVACAO, METODOS, PRESETS, RESPONSAVEIS } from "../certificado/desenho";
import { abrirImagem, codigoSuspeito, imagemDaGaleriaParaGuardar, lerCertificado, prepararLeitor, type Lido } from "../certificado/leitura";
import { CabecaPagina } from "./Abas";

type Situacao = "esperando" | "lendo" | "lido" | "salvo" | "pulado" | "falhou";
type Item = { chave: string; arquivo: File; url: string; situacao: Situacao; lido?: Lido; aviso?: string; id?: string };
type Form = Lido;

const ID_VALIDO = /^[A-Za-z0-9._-]{3,40}$/;
const COD = /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;
const vazio = (): Form => ({
  id: "", codigo: "", veredito: "", marca: "", modelo: "", categoria: "", materiais: "", condicao: "", titular: "",
  metodo: "", pontos: [], autenticador: "", colaborador: "", emissao: "", validade: "", permanente: false,
});

export function TrazerDaGaleria() {
  const { api } = usePortal();
  const avisar = useTorrada();
  const [itens, setItens] = useState<Item[]>([]);
  const [atual, setAtual] = useState(0);
  const [form, setForm] = useState<Form>(vazio);
  const [leitor, setLeitor] = useState<"" | "carregando" | "pronto" | "falhou">("");
  const [existe, setExiste] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const lendo = useRef(false);
  const itensRef = useRef(itens);
  itensRef.current = itens;

  // solta as imagens da memória ao sair
  useEffect(() => () => { itensRef.current.forEach((i) => URL.revokeObjectURL(i.url)); }, []);

  const mudarItem = useCallback((chave: string, m: Partial<Item>) => setItens((l) => l.map((i) => (i.chave === chave ? { ...i, ...m } : i))), []);

  // lê as imagens uma de cada vez, em segundo plano, na ordem
  useEffect(() => {
    if (lendo.current || leitor === "falhou") return;
    const proximo = itens.find((i) => i.situacao === "esperando");
    if (!proximo) return;
    lendo.current = true;
    (async () => {
      mudarItem(proximo.chave, { situacao: "lendo" });
      try {
        if (leitor !== "pronto") { setLeitor("carregando"); await prepararLeitor(); setLeitor("pronto"); }
        const img = await abrirImagem(proximo.arquivo);
        const lido = await lerCertificado(img);
        mudarItem(proximo.chave, { situacao: "lido", lido });
      } catch (e) {
        const msg = (e as Error).message || "";
        if (/abrir esta imagem/.test(msg)) mudarItem(proximo.chave, { situacao: "lido", lido: vazio(), aviso: msg });
        else { setLeitor("falhou"); mudarItem(proximo.chave, { situacao: "lido", lido: vazio(), aviso: "Não consegui ler sozinho. Preencha olhando a imagem." }); }
      } finally {
        lendo.current = false;
        setItens((l) => [...l]); // segue para a próxima
      }
    })();
  }, [itens, leitor, mudarItem]);

  // sem leitor (sem internet na primeira vez): as próximas ficam para preencher à mão
  useEffect(() => {
    if (leitor !== "falhou") return;
    setItens((l) => l.map((i) => (i.situacao === "esperando" ? { ...i, situacao: "lido", lido: vazio(), aviso: "Preencha olhando a imagem." } : i)));
  }, [leitor]);

  const item = itens[atual];
  const pendentes = itens.filter((i) => i.situacao !== "salvo" && i.situacao !== "pulado");

  // quando a leitura da imagem atual termina, preenche o formulário
  const preenchido = useRef<string>("");
  useEffect(() => {
    if (!item || item.situacao !== "lido" || preenchido.current === item.chave) return;
    preenchido.current = item.chave;
    setForm({ ...vazio(), ...item.lido });
    setErro(null);
  }, [item]);

  // número já existe no aplicativo?
  useEffect(() => {
    setExiste(false);
    if (!ID_VALIDO.test(form.id)) return;
    let vivo = true;
    const t = setTimeout(() => { api.certificado(form.id).then((c) => { if (vivo) setExiste(!!c); }, () => undefined); }, 300);
    return () => { vivo = false; clearTimeout(t); };
  }, [api, form.id]);

  const escolher = (lista: FileList | null) => {
    if (!lista?.length) return;
    const novos: Item[] = [...lista].filter((f) => f.type.startsWith("image/") || /\.(jpe?g|png|heic|heif|webp)$/i.test(f.name))
      .map((f, i) => ({ chave: `${Date.now()}-${i}-${f.name}`, arquivo: f, url: URL.createObjectURL(f), situacao: "esperando" as const }));
    if (!novos.length) { avisar("Escolha imagens (fotos ou capturas de tela).", true); return; }
    const primeiroNovo = itens.length;
    setItens((l) => [...l, ...novos]);
    if (!item || item.situacao === "salvo" || item.situacao === "pulado") setAtual(primeiroNovo);
  };

  const irParaProxima = () => {
    const depois = itensRef.current.findIndex((i, k) => k > atual && i.situacao !== "salvo" && i.situacao !== "pulado");
    const antes = itensRef.current.findIndex((i) => i.situacao !== "salvo" && i.situacao !== "pulado");
    setAtual(depois >= 0 ? depois : antes >= 0 ? antes : itensRef.current.length);
  };

  const mudar = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));

  const problemas = [
    !ID_VALIDO.test(form.id) && "Informe o número do certificado (ex.: LGT-2026-ABC123).",
    !form.veredito && "Escolha o parecer.",
    form.veredito === "autentico" && !COD.test(form.codigo) && "Informe o código de validação (XXXX-XXXX-XXXX).",
    !form.marca.trim() && "Informe a marca.",
    !form.emissao && "Informe a data de emissão.",
    existe && "Este número já está no aplicativo.",
  ].filter(Boolean) as string[];

  // já salvos nesta visita: tentar de novo envia só a imagem
  const guardados = useRef(new Set<string>());
  const salvar = async () => {
    if (!item || problemas.length) return;
    setErro(null); setSalvando(true);
    try {
      const img = await abrirImagem(item.arquivo);
      const { blob } = await imagemDaGaleriaParaGuardar(img);
      const cert = {
        id: form.id.trim().toUpperCase(), versao: 1, origem: "importado", fonte: "galeria",
        veredito: form.veredito, codigo: form.veredito === "autentico" ? form.codigo.trim().toUpperCase() : "",
        marca: form.marca.trim(), modelo: form.modelo.trim(), categoria: form.categoria.trim(), materiais: form.materiais.trim(),
        condicao: form.condicao.trim(), titular: form.titular.trim(), metodo: form.metodo.trim(), pontos: form.pontos,
        autenticador: form.autenticador.trim(), colaborador: form.colaborador.trim(), emissao: form.emissao,
        validade: form.permanente ? "" : form.validade, link: "", marcaDagua: true,
      };
      const r = guardados.current.has(cert.id) ? { novos: [], existentes: [], invalidos: [] } : await api.importarCertificados([cert], false);
      if (r.invalidos.length) throw new Error(`Não deu para salvar: ${r.invalidos[0].motivo}.`);
      if (r.existentes.length) { setExiste(true); throw new Error("Este número já está no aplicativo. Pule esta imagem."); }
      guardados.current.add(cert.id);
      try { await api.enviarImagem(cert.id, blob); }
      catch (e) { if (!/já foi guardada/.test((e as Error).message)) throw new Error("O certificado foi salvo, mas a imagem não. Toque em Salvar de novo para enviar a imagem."); }
      mudarItem(item.chave, { situacao: "salvo", id: cert.id });
      avisar(`${cert.id} trazido para o aplicativo.`);
      irParaProxima();
    } catch (e) {
      setErro((e as Error).message);
    } finally { setSalvando(false); }
  };

  const pular = () => { if (item) { mudarItem(item.chave, { situacao: "pulado" }); irParaProxima(); } };

  const salvos = itens.filter((i) => i.situacao === "salvo");
  const terminou = itens.length > 0 && pendentes.length === 0;
  const marcas = useMemo(() => Object.keys(PRESETS).sort((a, b) => a.localeCompare(b, "pt-BR")), []);

  return (
    <>
      <CabecaPagina titulo="Trazer da galeria" texto="Certificados antigos que você tem só como imagem. O aplicativo lê cada imagem, você confere e salva."
        acoes={<a className="botao" href={link("autenticacoes")}><Icone nome="voltar" tamanho={18} />Voltar</a>} />

      {itens.length === 0 && (
        <Cartao>
          <div className="coluna">
            <ol className="passos">
              <li>Toque em <strong>Escolher imagens</strong> e escolha na galeria os certificados antigos. Pode escolher vários de uma vez.</li>
              <li>O aplicativo lê cada imagem sozinho: número, código, marca, titular e datas. A leitura acontece neste aparelho; a imagem não vai para ninguém além do aplicativo.</li>
              <li>Você confere, corrige o que precisar e toca em <strong>Salvar</strong>. A imagem fica guardada como o certificado.</li>
            </ol>
            <EscolherImagens escolher={escolher} principal texto="Escolher imagens" />
          </div>
        </Cartao>
      )}

      {itens.length > 0 && (
        <div className="linha" style={{ justifyContent: "space-between" }}>
          <span className="secundario">{salvos.length} salvo(s) · {pendentes.length} para conferir · {itens.length} imagem(ns)</span>
          <EscolherImagens escolher={escolher} texto="Adicionar mais imagens" />
        </div>
      )}
      {leitor === "carregando" && <Faixa>Preparando a leitura automática. Só na primeira vez demora um pouco (baixa uns 5 MB).</Faixa>}
      {leitor === "falhou" && <Faixa tom="atencao">A leitura automática não funcionou agora (pode ser a internet). Você ainda pode preencher olhando a imagem.</Faixa>}

      {item && !terminou && item.situacao !== "salvo" && item.situacao !== "pulado" && (
        <div className="grade-galeria">
          <figure className="galeria-imagem">
            <a href={item.url} target="_blank" rel="noreferrer" aria-label="Abrir a imagem inteira">
              <img src={item.url} alt={`Imagem ${atual + 1} de ${itens.length}`} />
            </a>
            <figcaption className="pequeno secundario">Imagem {atual + 1} de {itens.length} · toque para ampliar</figcaption>
          </figure>

          {item.situacao !== "lido" ? (
            <Cartao><p className="linha"><span className="girando" style={{ display: "inline-flex" }}><Icone nome="recarregar" tamanho={18} /></span>Lendo a imagem…</p></Cartao>
          ) : (
            <Cartao>
              <form className="coluna" noValidate onSubmit={(e) => { e.preventDefault(); void salvar(); }}>
                {item.aviso ? <Faixa tom="atencao">{item.aviso}</Faixa> : <Faixa tom="ok">Lido automaticamente. Confira cada campo com a imagem antes de salvar.</Faixa>}
                <div className="grade-2">
                  <Campo rotulo="Número" value={form.id} onChange={(e) => mudar("id", e.target.value.toUpperCase().trim())} autoComplete="off" className="mono"
                    erro={existe ? "Este número já está no aplicativo." : null} />
                  <div className="campo">
                    <span className="campo__rotulo" id="rot-parecer">Parecer</span>
                    <div className="chips" role="radiogroup" aria-labelledby="rot-parecer">
                      {(["autentico", "inautentico"] as const).map((v) => (
                        <button key={v} type="button" role="radio" aria-checked={form.veredito === v} className={`chip chip--parecer chip--${v}`}
                          onClick={() => mudar("veredito", v)}>{v === "autentico" ? "Autêntico" : "Não autêntico"}</button>
                      ))}
                    </div>
                  </div>
                  {form.veredito !== "inautentico" && (
                    <Campo rotulo="Código de validação" value={form.codigo} placeholder="XXXX-XXXX-XXXX" autoComplete="off" className="mono"
                      onChange={(e) => mudar("codigo", e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ""))}
                      ajuda={codigoSuspeito(form.codigo) ? "Confira com a imagem: o código tem 3 grupos de 4, sem 0, 1, I ou O." : "Exatamente como está impresso."} />
                  )}
                  <Campo rotulo="Marca" list="galeria-marcas" value={form.marca} onChange={(e) => mudar("marca", e.target.value)} autoComplete="off" />
                  <datalist id="galeria-marcas">{marcas.map((m) => <option key={m} value={m} />)}</datalist>
                  <Campo rotulo="Modelo" value={form.modelo} onChange={(e) => mudar("modelo", e.target.value)} autoComplete="off" />
                  <Campo rotulo="Categoria" list="galeria-categorias" value={form.categoria} onChange={(e) => mudar("categoria", e.target.value)} autoComplete="off" />
                  <datalist id="galeria-categorias">{CATEGORIAS.map((m) => <option key={m} value={m} />)}</datalist>
                  <Campo rotulo="Titular" value={form.titular} onChange={(e) => mudar("titular", e.target.value)} autoComplete="off" />
                  <Campo rotulo="Materiais" value={form.materiais} onChange={(e) => mudar("materiais", e.target.value)} autoComplete="off" />
                  <Campo rotulo="Conservação" list="galeria-conservacao" value={form.condicao} onChange={(e) => mudar("condicao", e.target.value)} autoComplete="off" />
                  <datalist id="galeria-conservacao">{CONSERVACAO.map((m) => <option key={m} value={m} />)}</datalist>
                  <Campo rotulo="Método" list="galeria-metodos" value={form.metodo} onChange={(e) => mudar("metodo", e.target.value)} autoComplete="off" />
                  <datalist id="galeria-metodos">{METODOS.map((m) => <option key={m} value={m} />)}</datalist>
                  <Selecao rotulo="Autenticador" value={form.autenticador} onChange={(e) => mudar("autenticador", e.target.value)}>
                    <option value="">Não informado</option>
                    {[...new Set([...RESPONSAVEIS, form.autenticador].filter(Boolean))].map((n) => <option key={n} value={n}>{n}</option>)}
                  </Selecao>
                  <Selecao rotulo="Colaborador" value={form.colaborador} onChange={(e) => mudar("colaborador", e.target.value)}>
                    <option value="">Nenhum</option>
                    {[...new Set([...RESPONSAVEIS, form.colaborador].filter(Boolean))].map((n) => <option key={n} value={n}>{n}</option>)}
                  </Selecao>
                  <Campo rotulo="Emissão" type="date" value={form.emissao} onChange={(e) => mudar("emissao", e.target.value)} />
                  <Campo rotulo="Validade" type="date" value={form.permanente ? "" : form.validade} disabled={form.permanente} onChange={(e) => mudar("validade", e.target.value)} />
                </div>
                <label className="linha" style={{ minHeight: 44, cursor: "pointer" }}>
                  <input type="checkbox" checked={form.permanente} onChange={(e) => mudar("permanente", e.target.checked)} style={{ width: 20, height: 20, accentColor: "#F5F5F2" }} />
                  <span>Validade permanente</span>
                </label>
                {form.pontos.length > 0 && <p className="pequeno secundario">{form.veredito === "inautentico" ? "Irregularidades" : "Pontos verificados"}: {form.pontos.join(", ")}</p>}
                {problemas.length > 0 && <Faixa tom="atencao">{problemas.join(" ")}</Faixa>}
                {erro && <Faixa tom="erro">{erro}</Faixa>}
                <div className="linha">
                  <Botao type="submit" variante="principal" icone="certo" carregando={salvando} disabled={problemas.length > 0}>Salvar{pendentes.length > 1 ? " e ir para a próxima" : ""}</Botao>
                  <Botao onClick={pular}>Pular esta imagem</Botao>
                </div>
              </form>
            </Cartao>
          )}
        </div>
      )}

      {terminou && (
        <Cartao>
          <div className="coluna">
            <h2 className="secao-titulo">Pronto</h2>
            <Faixa tom="ok">{salvos.length} certificado(s) trazido(s) da galeria. Eles já aparecem em Autenticações.</Faixa>
            <ul className="lista-conferencia">
              {itens.map((i, k) => (
                <li key={i.chave}>Imagem {k + 1}: {i.situacao === "salvo" ? <><span className="mono">{i.id}</span> <Etiqueta tom="ok">Salvo</Etiqueta></> : <Etiqueta tom="neutra" icone={null}>Pulada</Etiqueta>}</li>
              ))}
            </ul>
            <div className="linha">
              <a className="botao botao--principal" href={link("autenticacoes")}>Ver em Autenticações</a>
              <EscolherImagens escolher={escolher} texto="Trazer mais imagens" />
            </div>
          </div>
        </Cartao>
      )}
    </>
  );
}

function EscolherImagens({ escolher, texto, principal }: { escolher: (l: FileList | null) => void; texto: string; principal?: boolean }) {
  return (
    <label className={`botao subir-fotos${principal ? " botao--principal" : ""}`}>
      <Icone nome="foto" tamanho={18} />{texto}
      <input type="file" accept="image/*" multiple className="so-leitor" onChange={(e) => { escolher(e.target.files); e.target.value = ""; }} />
    </label>
  );
}
