// Administração dos certificados: chave de assinatura, e-mail de entrega e a
// importação dos certificados do aplicativo antigo (pelo backup dele).
import { useEffect, useState, type ReactNode } from "react";
import { usePortal, useCarregar } from "../app/contexto";
import { Botao, Campo, Carregando, Cartao, ErroTela, Faixa, Etiqueta, useTorrada } from "../ui/componentes";
import { Icone } from "../ui/Icone";
import type { ResultadoImportacao } from "../dados/tipos";
import { bytesParaHex, codigoDaAssinatura, hexParaBytes, msgCodigo, type CertDesenho } from "../certificado/desenho";
import { imagemEmAlta, imagemParaGuardar } from "../certificado/arquivos";
import { abrirBackup, fonteDoBackup, type FonteApp } from "../certificado/backup";
import { procurarNoAparelho } from "../certificado/aparelho";
import { contaGmail, guardarContaGmail } from "../certificado/mensagem";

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
          {estado.dados === null ? (estado.erro ? <Botao tamanho="pequeno" onClick={() => void estado.recarregar()}>Não deu para conferir. Tentar de novo</Botao> : <span className="secundario">Conferindo…</span>)
            : guardada ? <Etiqueta tom="ok">Guardada</Etiqueta> : <Etiqueta tom="atencao">Ainda não guardada</Etiqueta>}
        </div>
      </Cartao>
      {estado.dados === false && <Faixa>O jeito mais simples é usar <strong>Trazer do aplicativo antigo</strong>: o backup do aplicativo antigo já traz a chave e os certificados.</Faixa>}
      <Cartao>
        <form className="formulario" noValidate onSubmit={(e) => { e.preventDefault(); void guardar(); }}>
          <h3 className="secao-titulo">{guardada ? "Trocar a chave" : "Guardar a chave à mão"}</h3>
          <Passos>
            <li>No aplicativo antigo, abra o <strong>Arquivo de certificados</strong> e toque em <strong>Salvar chave</strong> (letras pequenas, ao lado de "Planilha"). Ele baixa o arquivo <span className="mono">legitt-chave-de-assinatura.txt</span>.</li>
            <li>Escolha esse arquivo abaixo (ou cole a chave de 64 caracteres).</li>
            <li>Informe um certificado já emitido com essa chave: o número e o código impressos nele. Assim o aplicativo confere que é a chave certa.</li>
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
// E-mail de entrega (envio à mão)
// ============================================================================
// O segredo fica guardado neste aparelho só até o envio ser ligado, para não
// mudar se a página for recarregada enquanto a pessoa está no Google.
export function Integracoes() {
  const avisar = useTorrada();
  const [conta, setConta] = useState(contaGmail);
  const [salva, setSalva] = useState(contaGmail);
  const valida = !conta.trim() || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(conta.trim());
  return (
    <section className="coluna" aria-labelledby="t-integracoes">
      <div>
        <h2 id="t-integracoes" className="titulo-secao">E-mail de entrega</h2>
        <p className="subtitulo">Depois de emitir, o aplicativo baixa o PDF e abre o e-mail já preenchido. Você anexa e envia.</p>
      </div>
      <MensagemEntrega />
      <Cartao>
        <form className="coluna" noValidate onSubmit={(e) => { e.preventDefault(); guardarContaGmail(conta.trim()); setSalva(conta.trim()); avisar("Conta salva neste aparelho."); }}>
          <h3 className="secao-titulo">Conta do Gmail neste aparelho</h3>
          <Campo rotulo="Gmail da Legitt (opcional)" type="email" inputMode="email" autoComplete="off" value={conta} onChange={(e) => setConta(e.target.value)}
            erro={valida ? null : "Este e-mail parece incompleto."} ajuda="Se o navegador tem mais de uma conta do Google, o e-mail abre nesta." />
          <Botao type="submit" disabled={!valida || conta.trim() === salva} style={{ alignSelf: "flex-start" }}>Salvar conta</Botao>
        </form>
      </Cartao>
    </section>
  );
}

// ============================================================================
// Trazer do aplicativo antigo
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
      avisar(novos.length ? `${novos.length} certificado(s) trazido(s) do aplicativo antigo.` : "Tudo já estava no aplicativo.");
    } catch (e) { setErro((e as Error).message); setEtapa("conferir"); } finally { setOcupado(""); }
  };

  const n = noAparelho?.lista.length ?? 0;
  return (
    <section className="coluna" aria-labelledby="t-trazer">
      <div>
        <h2 id="t-trazer" className="titulo-secao">Trazer do aplicativo antigo</h2>
        <p className="subtitulo">Traz os certificados e a chave do aplicativo antigo. Nada é apagado dele, e rodar de novo não duplica nada.</p>
      </div>

      {etapa === "inicio" && (
        <>
          <Cartao>
            <div className="coluna">
              <h3 className="secao-titulo">Deste aparelho</h3>
              {noAparelho === undefined ? <p className="secundario">Procurando o aplicativo antigo neste aparelho…</p>
                : noAparelho ? (
                  <>
                    <Faixa tom="ok">Encontrei {n} certificado(s) do aplicativo antigo neste aparelho{noAparelho.chaves.principal ? ", e a chave de assinatura" : ""}.</Faixa>
                    <Botao variante="principal" icone="subir" carregando={ocupado === "aparelho"} style={{ alignSelf: "flex-start" }}
                      onClick={() => void conferir(noAparelho, "aparelho")}>Conferir e trazer</Botao>
                  </>
                ) : (
                  <>
                    <p>Não encontrei o aplicativo antigo neste aparelho. Faça assim, no celular onde estão os certificados:</p>
                    <Passos>
                      <li>Abra o aplicativo antigo da Legitt (o ícone da tela inicial).</li>
                      <li>Toque em <strong>Arquivo</strong> e depois em <strong>Levar ao Portal</strong>.</li>
                      <li>O aplicativo novo abre dentro do antigo. Entre com seu e-mail e senha e volte aqui, em <strong>Administração › Trazer do aplicativo antigo</strong>.</li>
                    </Passos>
                    <p className="pequeno secundario">No iPhone, cada ícone da tela inicial guarda os dados separados. Por isso o aplicativo novo precisa ser aberto pelo antigo.</p>
                  </>
                )}
            </div>
          </Cartao>
          {erro && !verArquivo && <Faixa tom="erro">{erro}</Faixa>}

          <Cartao>
            <div className="coluna">
              <h3 className="secao-titulo">Da galeria de fotos</h3>
              <p>Tem certificados antigos só como imagem (foto ou captura de tela)? Escolha as imagens na galeria: o aplicativo lê cada uma e você confere antes de salvar.</p>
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
                  <li>No aplicativo antigo, abra o <strong>Arquivo de certificados</strong>. Mais abaixo, em <strong>Sincronização entre aparelhos e backup</strong>, toque em <strong>Baixar backup completo</strong> e crie uma senha.</li>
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
              <li><strong>{simulacao.existentes.length}</strong> já estão no aplicativo (ficam como estão)</li>
              {simulacao.invalidos.length > 0 && <li><strong>{simulacao.invalidos.length}</strong> com problema, não serão trazidos: {simulacao.invalidos.map((x) => x.id || "sem número").join(", ")}</li>}
              <li>Chave de assinatura: {chaveJa ? "já guardada no aplicativo (não muda)" : fonte.chaves.principal ? "será guardada no cofre do servidor" : (fonte.origem === "aparelho" ? "não está neste aparelho" : "não veio no backup")}</li>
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
                  : "Nada novo para trazer: tudo já estava no aplicativo. As imagens que faltavam foram conferidas."}</Faixa>
                {progresso.falhas.length > 0 && <Faixa tom="atencao">Não deu para guardar a imagem de {progresso.falhas.join(", ")}. Rode a importação de novo para tentar outra vez: nada será duplicado.</Faixa>}
                <div className="linha">
                  <a className="botao" href="#/autenticacoes">Ver em Autenticações</a>
                  {fonte?.origem === "aparelho" && <a className="botao" href="../">Voltar ao aplicativo antigo</a>}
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
  if (!regras.dados) return regras.erro ? <ErroTela texto={regras.erro} tentar={regras.recarregar} /> : <Carregando linhas={2} />;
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
        <p className="pequeno secundario">Aparece pronta na hora de enviar. Use <strong>{"{nome do cliente}"}</strong> e <strong>{"{número}"}</strong>: o aplicativo troca pelo nome e pelo número do certificado.</p>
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
