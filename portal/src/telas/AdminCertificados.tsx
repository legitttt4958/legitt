// Administração dos certificados: chave de assinatura, Gmail e Drive, e a
// importação dos certificados do aplicativo atual (pelo backup dele).
import { useEffect, useState, type ReactNode } from "react";
import { usePortal, useCarregar } from "../app/contexto";
import { Botao, Campo, Cartao, Faixa, Etiqueta, useTorrada } from "../ui/componentes";
import { Icone } from "../ui/Icone";
import type { ResultadoImportacao } from "../dados/tipos";
import { bytesParaHex, codigoDaAssinatura, hexParaBytes, msgCodigo, type CertDesenho } from "../certificado/desenho";
import { imagemEmAlta, imagemParaGuardar } from "../certificado/arquivos";
import { abrirBackup, fonteDoBackup, type FonteApp } from "../certificado/backup";
import { procurarNoAparelho } from "../certificado/aparelho";
import codigoScript from "../../apps-script/Codigo.gs?raw";

async function copiar(texto: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(texto); return true; } catch { return false; }
}

function Passos({ children }: { children: ReactNode }) {
  return <ol className="passos">{children}</ol>;
}

// ============================================================================
// Chave de assinatura
// ============================================================================
export function ChaveAssinatura() {
  const { api } = usePortal();
  const avisar = useTorrada();
  const estado = useCarregar(() => api.chaveGuardada(), [api]);
  const [chave, setChave] = useState("");
  const [numero, setNumero] = useState("");
  const [codigo, setCodigo] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const limpa = chave.toLowerCase().replace(/[^0-9a-f]/g, "");
  const guardada = estado.dados === true;

  const lerArquivo = async (f: File | undefined) => {
    if (!f) return;
    const m = (await f.text()).match(/\b[0-9a-fA-F]{64}\b/);
    if (m) setChave(m[0]); else setErro("Não achei a chave nesse arquivo. Ele se chama legitt-chave-de-assinatura.txt.");
  };

  const guardar = async () => {
    setErro(null);
    setOcupado(true);
    try {
      await api.guardarChave(limpa, numero.trim() || undefined, codigo.trim() || undefined);
      setChave(""); setNumero(""); setCodigo("");
      avisar("Chave guardada no cofre do servidor.");
      estado.recarregar();
    } catch (e) { setErro((e as Error).message); } finally { setOcupado(false); }
  };

  return (
    <section className="coluna" aria-labelledby="t-chave">
      <div>
        <h2 id="t-chave" className="titulo-secao">Chave de assinatura</h2>
        <p className="subtitulo">É ela que cria o código de validação e a Cifra. Fica no cofre do servidor: ninguém consegue ler de volta, nem administradores.</p>
      </div>
      <Cartao>
        <div className="linha" style={{ justifyContent: "space-between" }}>
          <span>Situação</span>
          {estado.dados === null ? <span className="secundario">Conferindo…</span>
            : guardada ? <Etiqueta tom="ok">Guardada</Etiqueta> : <Etiqueta tom="atencao">Ainda não guardada</Etiqueta>}
        </div>
      </Cartao>
      {!guardada && <Faixa>O jeito mais simples é usar <strong>Trazer do aplicativo</strong>: o backup do aplicativo atual já traz a chave e os certificados.</Faixa>}
      <Cartao>
        <form className="formulario" noValidate onSubmit={(e) => { e.preventDefault(); void guardar(); }}>
          <h3 className="secao-titulo">{guardada ? "Trocar a chave" : "Guardar a chave à mão"}</h3>
          <Passos>
            <li>No aplicativo atual, abra o <strong>Arquivo de certificados</strong> e toque em <strong>Salvar chave</strong> (letras pequenas, ao lado de "Planilha"). Ele baixa o arquivo <span className="mono">legitt-chave-de-assinatura.txt</span>.</li>
            <li>Escolha esse arquivo abaixo (ou cole a chave de 64 caracteres).</li>
            <li>Informe um certificado já emitido com essa chave: o número e o código impressos nele. Assim o portal confere que é a chave certa.</li>
          </Passos>
          <label className="botao" style={{ alignSelf: "flex-start" }}>
            <Icone nome="subir" tamanho={18} />Escolher o arquivo da chave
            <input type="file" accept=".txt,text/plain" className="so-leitor" onChange={(e) => { void lerArquivo(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
          <Campo rotulo="Chave (64 caracteres)" value={chave} onChange={(e) => setChave(e.target.value)} autoComplete="off" spellCheck={false}
            className="mono" erro={chave && limpa.length !== 64 ? `A chave tem 64 caracteres; esta tem ${limpa.length}.` : null} />
          <div className="grade-2">
            <Campo rotulo="Número de um certificado" placeholder="LGT-2026-XXXXXX" value={numero} onChange={(e) => setNumero(e.target.value.toUpperCase())} autoComplete="off" />
            <Campo rotulo="Código desse certificado" placeholder="XXXX-XXXX-XXXX" value={codigo} onChange={(e) => setCodigo(e.target.value.toUpperCase())} autoComplete="off" />
          </div>
          {guardada && <p className="pequeno secundario">Para trocar uma chave já guardada, o número e o código são obrigatórios.</p>}
          {erro && <Faixa tom="erro">{erro}</Faixa>}
          <Botao type="submit" variante="principal" icone="chave" carregando={ocupado} disabled={limpa.length !== 64 || (guardada && (!numero || !codigo))}>
            {guardada ? "Trocar a chave" : "Guardar a chave"}
          </Botao>
        </form>
      </Cartao>
    </section>
  );
}

// ============================================================================
// Gmail e Google Drive (Google Apps Script)
// ============================================================================
// O segredo fica guardado neste aparelho só até o envio ser ligado, para não
// mudar se a página for recarregada enquanto a pessoa está no Google.
const SEGREDO_PENDENTE = "legitt-portal:segredo-gmail";
function novoSegredo() {
  const guardado = localStorage.getItem(SEGREDO_PENDENTE);
  if (guardado && guardado.length >= 24) return guardado;
  const b = crypto.getRandomValues(new Uint8Array(24));
  const s = btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  localStorage.setItem(SEGREDO_PENDENTE, s);
  return s;
}

export function Integracoes() {
  const { api } = usePortal();
  const avisar = useTorrada();
  const estado = useCarregar(() => api.gmailConfigurado(), [api]);
  const [segredo] = useState(novoSegredo);
  const [url, setUrl] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<"" | "salvar" | "testar">("");
  const [mostrar, setMostrar] = useState(false);
  const ligado = estado.dados === true;

  const salvar = async () => {
    setErro(null); setOcupado("salvar");
    try { await api.configurarGmail(url.trim(), segredo); localStorage.removeItem(SEGREDO_PENDENTE); avisar("Envio por e-mail ligado."); setMostrar(false); setUrl(""); estado.recarregar(); }
    catch (e) { setErro((e as Error).message); } finally { setOcupado(""); }
  };
  const testar = async () => {
    setErro(null); setOcupado("testar");
    try { const r = await api.testarGmail(); avisar(`E-mail de teste enviado para ${r.para}.`); }
    catch (e) { setErro((e as Error).message); } finally { setOcupado(""); }
  };

  const copiarComAviso = (t: string, o: string) => void copiar(t).then((ok) => avisar(ok ? `${o} copiado.` : "Não deu para copiar. Selecione e copie.", !ok));

  return (
    <section className="coluna" aria-labelledby="t-integracoes">
      <div>
        <h2 id="t-integracoes" className="titulo-secao">Gmail e Google Drive</h2>
        <p className="subtitulo">O portal envia o certificado pelo Gmail da Legitt e guarda o PDF e as fotos no Drive, por um script gratuito do Google. A senha do Gmail nunca é pedida.</p>
      </div>
      <Cartao>
        <div className="linha" style={{ justifyContent: "space-between" }}>
          <span>Situação</span>
          {estado.dados === null ? <span className="secundario">Conferindo…</span>
            : ligado ? <Etiqueta tom="ok">Ligado</Etiqueta> : <Etiqueta tom="atencao">Desligado</Etiqueta>}
        </div>
        {ligado && (
          <div className="linha" style={{ marginTop: 12 }}>
            <Botao icone="email" carregando={ocupado === "testar"} onClick={() => void testar()}>Mandar e-mail de teste para mim</Botao>
            <Botao variante="fantasma" onClick={() => setMostrar((m) => !m)}>{mostrar ? "Fechar" : "Configurar de novo"}</Botao>
          </div>
        )}
        <p className="pequeno secundario" style={{ marginTop: 12 }}>O Gmail comum envia até 100 e-mails por dia. Passando disso, o portal avisa e você baixa o PDF.</p>
      </Cartao>
      <MensagemEntrega />
      {erro && <Faixa tom="erro">{erro}</Faixa>}
      {(!ligado || mostrar) && estado.dados !== null && (
        <Cartao>
          <form className="formulario" noValidate onSubmit={(e) => { e.preventDefault(); void salvar(); }}>
            <h3 className="secao-titulo">Ligar em 10 minutos, no computador</h3>
            <Passos>
              <li>Entre no Google com a conta Gmail da Legitt e abra <a href="https://script.google.com/home/start" target="_blank" rel="noreferrer">script.google.com</a>. Toque em <strong>Novo projeto</strong>.</li>
              <li>Apague o que estiver escrito no editor, toque em <strong>Copiar o script</strong> aqui embaixo e cole lá. Dê o nome <strong>Portal Legitt</strong> ao projeto e salve (ícone de disquete).
                <div className="linha" style={{ marginTop: 8 }}><Botao tamanho="pequeno" icone="copiar" onClick={() => copiarComAviso(codigoScript, "Script")}>Copiar o script</Botao></div></li>
              <li>No menu da esquerda, abra <strong>Configurações do projeto</strong> (engrenagem). Em <strong>Propriedades do script</strong>, toque em <strong>Adicionar propriedade</strong>. Nome: <span className="mono">SEGREDO</span>. Valor: o segredo abaixo. Salve.
                <div className="coluna" style={{ marginTop: 8, gap: 8 }}>
                  <code className="segredo-caixa mono">{segredo}</code>
                  <Botao tamanho="pequeno" icone="copiar" style={{ alignSelf: "flex-start" }} onClick={() => copiarComAviso(segredo, "Segredo")}>Copiar o segredo</Botao>
                </div></li>
              <li>Volte ao editor. No alto, escolha a função <strong>autorizar</strong> e toque em <strong>Executar</strong>. O Google pede permissão para enviar e-mails e usar o Drive: escolha a conta da Legitt, toque em <strong>Avançado</strong> › <strong>Acessar Portal Legitt</strong> › <strong>Permitir</strong>.</li>
              <li>Toque em <strong>Implantar</strong> › <strong>Nova implantação</strong>. Na engrenagem, escolha <strong>App da Web</strong>. Em <strong>Executar como</strong>: <strong>Eu</strong>. Em <strong>Quem pode acessar</strong>: <strong>Qualquer pessoa</strong>. Toque em <strong>Implantar</strong>.</li>
              <li>Copie o <strong>URL do app da Web</strong> (termina em <span className="mono">/exec</span>), cole abaixo e toque em <strong>Ligar</strong>.</li>
            </Passos>
            <Campo rotulo="URL do app da Web" placeholder="https://script.google.com/macros/s/.../exec" value={url} onChange={(e) => setUrl(e.target.value)} autoComplete="off" spellCheck={false} />
            <Botao type="submit" variante="principal" carregando={ocupado === "salvar"} disabled={!url.trim()}>Ligar</Botao>
            <p className="pequeno secundario">Depois de ligar, use "Mandar e-mail de teste para mim" para conferir.</p>
          </form>
        </Cartao>
      )}
    </section>
  );
}

// ============================================================================
// Trazer do aplicativo atual
// ============================================================================
type Etapa = "inicio" | "conferir" | "importando" | "pronto";

async function assinarCom(chave: string, mensagem: string) {
  const k = await crypto.subtle.importKey("raw", hexParaBytes(chave), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(mensagem)));
}

const ID_VALIDO = /^[A-Za-z0-9._-]{3,40}$/;

export function TrazerDoApp() {
  const { api } = usePortal();
  const avisar = useTorrada();
  const [etapa, setEtapa] = useState<Etapa>("inicio");
  const [noAparelho, setNoAparelho] = useState<FonteApp | null | undefined>(undefined);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [senha, setSenha] = useState("");
  const [verArquivo, setVerArquivo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<"" | "aparelho" | "arquivo" | "trazer">("");
  const [fonte, setFonte] = useState<FonteApp | null>(null);
  const [simulacao, setSimulacao] = useState<ResultadoImportacao | null>(null);
  const [chaveJa, setChaveJa] = useState(false);
  const [progresso, setProgresso] = useState({ feito: 0, total: 0, falhas: [] as string[] });

  useEffect(() => {
    let vivo = true;
    procurarNoAparelho().then((f) => { if (vivo) setNoAparelho(f); }, () => { if (vivo) setNoAparelho(null); });
    return () => { vivo = false; };
  }, []);

  const conferir = async (f: FonteApp, qual: "aparelho" | "arquivo") => {
    setErro(null); setOcupado(qual);
    try {
      const [sim, guardada] = await Promise.all([api.importarCertificados(f.lista, true), api.chaveGuardada()]);
      setFonte(f); setSimulacao(sim); setChaveJa(guardada); setEtapa("conferir");
    } catch (e) { setErro((e as Error).message); } finally { setOcupado(""); }
  };

  const abrirArquivo = async () => {
    if (!arquivo) return;
    setErro(null); setOcupado("arquivo");
    try { await conferir(fonteDoBackup(await abrirBackup(arquivo, senha)), "arquivo"); }
    catch (e) { setErro((e as Error).message); setOcupado(""); }
  };

  const importar = async () => {
    if (!fonte) return;
    setErro(null); setOcupado("trazer");
    try {
      // 1) chave: conferida com um certificado assinado por ela
      const principal = fonte.chaves.principal;
      if (!chaveJa && principal) {
        let prova: { id: string; codigo: string } | null = null;
        for (const c of fonte.lista) {
          if (!c.sig || c.origem === "importado") continue;
          const s = bytesParaHex(await assinarCom(principal, msgCodigo(c.id)));
          if (s === c.sig) { prova = { id: c.id, codigo: codigoDaAssinatura(hexParaBytes(s)) }; break; }
        }
        await api.guardarChave(principal, prova?.id, prova?.codigo);
        setChaveJa(true);
      }
      // 2) certificados, em lotes; nada é sobrescrito
      const novos: string[] = [];
      for (let i = 0; i < fonte.lista.length; i += 100) {
        const r = await api.importarCertificados(fonte.lista.slice(i, i + 100), false);
        novos.push(...r.novos);
      }
      // 3) imagens, um certificado por vez (as fotos só são lidas na hora)
      setEtapa("importando");
      const ids = fonte.lista.map((c) => String(c.id)).filter((id) => ID_VALIDO.test(id));
      const falhas: string[] = [];
      setProgresso({ feito: 0, total: ids.length, falhas });
      const cache = new Map<string, unknown>();
      for (let i = 0; i < ids.length; i++) {
        try {
          const c = await fonte.pegar(ids[i]);
          const img = await imagemEmAlta(c as CertDesenho, cache);
          await api.enviarImagem(ids[i], await imagemParaGuardar(img));
        } catch (e) {
          if (!/já foi guardada/.test((e as Error).message)) falhas.push(ids[i]);
        }
        cache.clear();
        setProgresso({ feito: i + 1, total: ids.length, falhas: [...falhas] });
      }
      setSimulacao((s) => (s ? { ...s, novos } : s));
      setEtapa("pronto");
      avisar(novos.length ? `${novos.length} certificado(s) trazido(s) do aplicativo.` : "Tudo já estava no portal.");
    } catch (e) { setErro((e as Error).message); setEtapa("conferir"); } finally { setOcupado(""); }
  };

  const n = noAparelho?.lista.length ?? 0;
  return (
    <section className="coluna" aria-labelledby="t-trazer">
      <div>
        <h2 id="t-trazer" className="titulo-secao">Trazer do aplicativo</h2>
        <p className="subtitulo">Traz os certificados e a chave do aplicativo atual. Nada é apagado do aplicativo, e rodar de novo não duplica nada.</p>
      </div>

      {etapa === "inicio" && (
        <>
          <Cartao>
            <div className="coluna">
              <h3 className="secao-titulo">Deste aparelho</h3>
              {noAparelho === undefined ? <p className="secundario">Procurando o aplicativo neste aparelho…</p>
                : noAparelho ? (
                  <>
                    <Faixa tom="ok">Encontrei {n} certificado(s) do aplicativo neste aparelho{noAparelho.chaves.principal ? ", e a chave de assinatura" : ""}.</Faixa>
                    <Botao variante="principal" icone="subir" carregando={ocupado === "aparelho"} style={{ alignSelf: "flex-start" }}
                      onClick={() => void conferir(noAparelho, "aparelho")}>Conferir e trazer</Botao>
                  </>
                ) : (
                  <>
                    <p>Não encontrei o aplicativo neste aparelho. Faça assim, no celular onde estão os certificados:</p>
                    <Passos>
                      <li>Abra o aplicativo da Legitt (o ícone da tela inicial).</li>
                      <li>Toque em <strong>Arquivo</strong> e depois em <strong>Levar ao Portal</strong>.</li>
                      <li>O portal abre dentro do aplicativo. Entre com seu e-mail e senha e volte aqui, em <strong>Administração › Trazer do aplicativo</strong>.</li>
                    </Passos>
                    <p className="pequeno secundario">No iPhone, cada ícone da tela inicial guarda os dados separados. Por isso o portal precisa ser aberto pelo próprio aplicativo.</p>
                  </>
                )}
            </div>
          </Cartao>
          {erro && !verArquivo && <Faixa tom="erro">{erro}</Faixa>}

          <Cartao>
            <div className="coluna">
              <h3 className="secao-titulo">Da galeria de fotos</h3>
              <p>Tem certificados antigos só como imagem (foto ou captura de tela)? Escolha as imagens na galeria: o portal lê cada uma e você confere antes de salvar.</p>
              <a className="botao" href="#/autenticacoes?galeria=1" style={{ alignSelf: "flex-start" }}><Icone nome="foto" tamanho={18} />Trazer da galeria</a>
            </div>
          </Cartao>
          {!verArquivo ? (
            <Botao variante="fantasma" style={{ alignSelf: "flex-start" }} onClick={() => { setVerArquivo(true); setErro(null); }}>Prefiro usar um arquivo de backup</Botao>
          ) : (
            <Cartao>
              <form className="formulario" noValidate onSubmit={(e) => { e.preventDefault(); void abrirArquivo(); }}>
                <h3 className="secao-titulo">Pelo arquivo de backup</h3>
                <Passos>
                  <li>No aplicativo atual, abra o <strong>Arquivo de certificados</strong>. Mais abaixo, em <strong>Sincronização entre aparelhos e backup</strong>, toque em <strong>Baixar backup completo</strong> e crie uma senha.</li>
                  <li>O arquivo <span className="mono">legitt-backup-…json</span> vai para a pasta de downloads (no iPhone, no app <strong>Arquivos</strong>, não na galeria de fotos).</li>
                  <li>Escolha esse arquivo aqui e digite a mesma senha.</li>
                </Passos>
                <label className="botao" style={{ alignSelf: "flex-start" }}>
                  <Icone nome="subir" tamanho={18} />{arquivo ? arquivo.name : "Escolher o backup"}
                  <input type="file" accept=".json,application/json" className="so-leitor" onChange={(e) => { setArquivo(e.target.files?.[0] ?? null); e.target.value = ""; }} />
                </label>
                <Campo rotulo="Senha do backup" type="password" autoComplete="off" value={senha} onChange={(e) => setSenha(e.target.value)} />
                {erro && <Faixa tom="erro">{erro}</Faixa>}
                <Botao type="submit" variante="principal" carregando={ocupado === "arquivo"} disabled={!arquivo || senha.length < 1}>Abrir e conferir</Botao>
              </form>
            </Cartao>
          )}
        </>
      )}

      {etapa === "conferir" && simulacao && fonte && (
        <Cartao>
          <div className="coluna">
            <h3 className="secao-titulo">Conferência antes de gravar</h3>
            <ul className="lista-conferencia">
              <li><strong>{simulacao.novos.length}</strong> certificado(s) novo(s) para trazer</li>
              <li><strong>{simulacao.existentes.length}</strong> já estão no portal (ficam como estão)</li>
              {simulacao.invalidos.length > 0 && <li><strong>{simulacao.invalidos.length}</strong> com problema, não serão trazidos: {simulacao.invalidos.map((x) => x.id || "sem número").join(", ")}</li>}
              <li>Chave de assinatura: {chaveJa ? "já guardada no portal (não muda)" : fonte.chaves.principal ? "será guardada no cofre do servidor" : (fonte.origem === "aparelho" ? "não está neste aparelho" : "não veio no backup")}</li>
            </ul>
            {erro && <Faixa tom="erro">{erro}</Faixa>}
            <div className="linha">
              <Botao onClick={() => { setEtapa("inicio"); setSimulacao(null); setFonte(null); }}>Voltar</Botao>
              <Botao variante="principal" carregando={ocupado === "trazer"} onClick={() => void importar()}>
                {simulacao.novos.length ? `Trazer ${simulacao.novos.length} certificado(s)` : "Só conferir as imagens"}
              </Botao>
            </div>
          </div>
        </Cartao>
      )}

      {(etapa === "importando" || etapa === "pronto") && (
        <Cartao>
          <div className="coluna" aria-live="polite">
            <h3 className="secao-titulo">{etapa === "pronto" ? "Pronto" : "Guardando as imagens… deixe esta tela aberta"}</h3>
            <div className="progresso" role="progressbar" aria-valuemin={0} aria-valuemax={progresso.total} aria-valuenow={progresso.feito} aria-label="Progresso">
              <span style={{ width: `${progresso.total ? (100 * progresso.feito) / progresso.total : 0}%` }} />
            </div>
            <p className="pequeno secundario">{progresso.feito} de {progresso.total} imagens conferidas</p>
            {etapa === "pronto" && (
              <>
                <Faixa tom="ok">{simulacao?.novos.length
                  ? `${simulacao.novos.length} certificado(s) trazido(s). Eles já aparecem em Autenticações.`
                  : "Nada novo para trazer: tudo já estava no portal. As imagens que faltavam foram conferidas."}</Faixa>
                {progresso.falhas.length > 0 && <Faixa tom="atencao">Não deu para guardar a imagem de {progresso.falhas.join(", ")}. Rode a importação de novo para tentar outra vez: nada será duplicado.</Faixa>}
                <div className="linha">
                  <a className="botao" href="#/autenticacoes">Ver em Autenticações</a>
                  {fonte?.origem === "aparelho" && <a className="botao" href="../">Voltar ao aplicativo</a>}
                </div>
              </>
            )}
          </div>
        </Cartao>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Mensagem de entrega: o texto do e-mail que leva o certificado
// ---------------------------------------------------------------------------
function MensagemEntrega() {
  const { api } = usePortal();
  const avisar = useTorrada();
  const regras = useCarregar(() => api.regras(), [api]);
  const [assunto, setAssunto] = useState("");
  const [mensagem, setMensagem] = useState("");
  const [salvando, setSalvando] = useState(false);
  useEffect(() => {
    if (regras.dados) { setAssunto(regras.dados.email_assunto); setMensagem(regras.dados.email_mensagem); }
  }, [regras.dados]);
  if (!regras.dados) return null;
  const mudou = assunto !== regras.dados.email_assunto || mensagem !== regras.dados.email_mensagem;
  const exemplo = (t: string) => t.replaceAll("{nome do cliente}", "Maria").replaceAll("{número}", "LGT-2026-ABC123");
  const salvar = async () => {
    setSalvando(true);
    try { await api.mudarMensagemEntrega(assunto, mensagem); avisar("Mensagem salva."); regras.recarregar(); }
    catch (e) { avisar((e as Error).message, true); } finally { setSalvando(false); }
  };
  return (
    <Cartao>
      <form className="coluna" noValidate onSubmit={(e) => { e.preventDefault(); void salvar(); }}>
        <h3 className="secao-titulo">Mensagem do e-mail de entrega</h3>
        <p className="pequeno secundario">Vai sozinha logo depois da emissão. Use <strong>{"{nome do cliente}"}</strong> e <strong>{"{número}"}</strong>: o portal troca pelo nome e pelo número do certificado.</p>
        <Campo rotulo="Assunto" value={assunto} maxLength={150} onChange={(e) => setAssunto(e.target.value)} />
        <div className="campo">
          <label className="campo__rotulo" htmlFor="msg-entrega">Mensagem</label>
          <textarea id="msg-entrega" className="entrada area" rows={3} maxLength={2000} value={mensagem} onChange={(e) => setMensagem(e.target.value)} />
        </div>
        <p className="pequeno secundario">Exemplo: <em>{exemplo(assunto)}</em> — {exemplo(mensagem)}</p>
        <Botao type="submit" variante="principal" carregando={salvando} disabled={!mudou} style={{ alignSelf: "flex-start" }}>Salvar mensagem</Botao>
      </form>
    </Cartao>
  );
}
