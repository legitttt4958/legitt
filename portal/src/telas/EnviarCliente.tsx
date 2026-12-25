// Envio manual ao cliente: PDF, destinatário, assunto e mensagem prontos.
import { useEffect, useMemo, useRef, useState } from "react";
import { usePortal, useCarregar } from "../app/contexto";
import { Botao, Campo, ErroTela, Faixa, useTorrada } from "../ui/componentes";
import { baixar } from "../certificado/desenho";
import { linkGmail, linkMailto, mensagemEntrega } from "../certificado/mensagem";
import type { Certificado } from "../dados/tipos";
import { copiar } from "./NovaSolicitacao";

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function EnviarCliente({ cert, pdf, cliente, aoMarcar }: { cert: Certificado; pdf: Uint8Array | null; cliente?: string; aoMarcar: (para: string) => void }) {
  const { api } = usePortal();
  const avisar = useTorrada();
  const regras = useCarregar(() => api.regras(), [api]);
  const [email, setEmail] = useState(cert.email_cliente ?? "");
  const [erro, setErro] = useState<string | null>(null);
  const [aberto, setAberto] = useState<"" | "gmail" | "celular">("");
  const [marcando, setMarcando] = useState(false);
  const [falha, setFalha] = useState<string | null>(null);
  const arquivo = useMemo(() => pdf && new File([pdf as BlobPart], `${cert.id}.pdf`, { type: "application/pdf" }), [pdf, cert.id]);
  // No celular o PDF já vai anexado pelo menu de compartilhar do aparelho
  const celular = useMemo(() => matchMedia("(pointer: coarse)").matches && Boolean(arquivo && navigator.canShare?.({ files: [arquivo!] })), [arquivo]);
  // Ao voltar do e-mail, o botão de confirmar já está à mão
  const confirmar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const voltou = () => {
      if (document.visibilityState !== "visible") return;
      confirmar.current?.scrollIntoView({ block: "center", behavior: "smooth" });
      confirmar.current?.querySelector("button")?.focus({ preventScroll: true });
    };
    window.addEventListener("focus", voltou);
    document.addEventListener("visibilitychange", voltou);
    return () => { window.removeEventListener("focus", voltou); document.removeEventListener("visibilitychange", voltou); };
  }, [aberto]);
  if (regras.erro) return <ErroTela texto={`Não foi possível preparar a mensagem: ${regras.erro}`} tentar={regras.recarregar} />;
  if (!regras.dados) return null;
  const { assunto, texto } = mensagemEntrega(cert, regras.dados, cliente);
  const para = email.trim();

  const valido = () => {
    const ok = EMAIL.test(para);
    setErro(ok ? null : "Confira o e-mail do cliente.");
    return ok;
  };
  const abrirGmail = () => {
    if (!valido()) return;
    window.open(linkGmail(para, assunto, texto), "_blank", "noopener");
    if (pdf) baixar(pdf, `${cert.id}.pdf`, "application/pdf");
    setAberto("gmail");
  };
  const compartilhar = async () => {
    if (!valido()) return;
    void copiar(para);
    try { await navigator.share({ files: [arquivo!], title: assunto, text: texto }); setAberto("celular"); }
    catch (e) { if ((e as Error).name !== "AbortError") avisar("Não foi possível compartilhar. Use Abrir o Gmail.", true); }
  };
  const marcar = async () => {
    if (!valido()) return;
    setFalha(null); setMarcando(true);
    try { await api.marcarEnviado(cert.id, para); avisar("Marcado como enviado."); aoMarcar(para); setAberto(""); }
    catch (e) { setFalha((e as Error).message); } finally { setMarcando(false); }
  };
  const copia = (t: string, nome: string) => async () => {
    const ok = await copiar(t);
    avisar(ok ? `${nome}: copiado.` : "Não deu para copiar. Selecione o texto e copie.", !ok);
  };

  return (
    <section className="coluna enviar-cliente" aria-label="Enviar ao cliente">
      <h3 className="secao-titulo">Enviar ao cliente</h3>
      <Campo rotulo="E-mail do cliente" type="email" inputMode="email" autoComplete="off" autoCapitalize="none" placeholder="email@cliente.com" value={email}
        onChange={(e) => setEmail(e.target.value)} erro={erro} ajuda={cert.enviado_em ? `Marcado como enviado para ${cert.enviado_para}.` : undefined} />
      {celular
        ? <Botao variante="principal" largo icone="email" onClick={() => void compartilhar()}>Enviar com o PDF anexado</Botao>
        : <Botao variante="principal" largo icone="email" onClick={abrirGmail}>{pdf ? "Baixar PDF e abrir o Gmail" : "Abrir o Gmail"}</Botao>}
      <p className="pequeno secundario">{celular
        ? "Escolha o Gmail. O e-mail do cliente já fica copiado: é só colar em \"Para\"."
        : !pdf ? "A imagem deste certificado não está no aplicativo: anexe o PDF que você tem e marque como enviado." : "O e-mail abre preenchido. Arraste o PDF baixado para dentro dele e envie."}</p>
      {aberto && <Faixa tom="ok">{aberto === "gmail" ? `Anexe o ${cert.id}.pdf${pdf ? " (está nos downloads)" : ""} e envie.` : "Confira o destinatário antes de enviar."} Depois, toque em Marcar como enviado.</Faixa>}
      <div ref={confirmar} className="coluna"><Botao variante={aberto ? "principal" : "secundario"} icone="certo" carregando={marcando} onClick={() => void marcar()}>Marcar como enviado</Botao></div>
      {falha && <Faixa tom="erro">{falha}</Faixa>}
      <details className="mais-opcoes">
        <summary>Ver a mensagem ou copiar</summary>
        <div className="coluna">
          <div className="mensagem-pronta">
            <span className="rotulo">{assunto}</span>
            <pre className="mensagem-pronta__texto">{texto}</pre>
            <div className="linha">
              <Botao tamanho="pequeno" icone="copiar" onClick={copia(para, "E-mail")} disabled={!para}>Copiar e-mail</Botao>
              <Botao tamanho="pequeno" icone="copiar" onClick={copia(assunto, "Assunto")}>Copiar assunto</Botao>
              <Botao tamanho="pequeno" icone="copiar" onClick={copia(texto, "Mensagem")}>Copiar mensagem</Botao>
            </div>
          </div>
          <div className="linha">
            {celular && <Botao tamanho="pequeno" onClick={abrirGmail}>Abrir o Gmail</Botao>}
            <a className="botao botao--pequeno" href={linkMailto(para, assunto, texto)}>Usar outro programa de e-mail</a>
          </div>
        </div>
      </details>
    </section>
  );
}
