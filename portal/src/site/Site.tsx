// Site público da Legitt: confere se um certificado é verdadeiro. Só isso.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { INSTAGRAM, SLOGAN } from "../config";
import { Logo } from "../marca/Logo";
import { Botao, Campo, Cartao, Carregando, Faixa } from "../ui/componentes";
import { Icone } from "../ui/Icone";
import { verificar as consultar, type Consulta } from "./api";

const data = (d: string) => d.slice(0, 10).split("-").reverse().join("/");
const direct = `https://ig.me/m/${INSTAGRAM}`;
const msg = (e: unknown) => (e as Error).message;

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
        <Verificar key={`${a}/${b}`} numero={a ?? ""} codigo={b ?? ""} />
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
    try { setRes(await consultar(arrumarNumero(n), c)); window.scrollTo(0, 0); } catch (e) { setErro(msg(e)); } finally { setIndo(false); }
  }, []);
  // veio com o número no link: já confere sozinho
  const comecou = useRef(false);
  useEffect(() => { if (n0 && !comecou.current) { comecou.current = true; void verificar(n0, c0); } }, [n0, c0, verificar]);

  if (res) return <Resultado r={res} numero={arrumarNumero(numero)} outro={() => { setRes(null); setNumero(""); setCodigo(""); if (n0) location.hash = "#/"; }} />;
  if (indo && n0) return <Carregando texto="Conferindo o certificado…" />;
  return (
    <>
      <div className="site__chamada">
        <h1>{SLOGAN}</h1>
        <p className="secundario">Confira se o certificado é mesmo da Legitt.</p>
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
        <Botao variante="principal" largo onClick={outro}>Verificar outro</Botao>
        {r.resultado !== "verdadeiro" && <a className="botao botao--largo" href={direct} target="_blank" rel="noreferrer">Falar com a Legitt</a>}
      </div>
    </>
  );
}
const Linha = ({ rotulo, children }: { rotulo: string; children: ReactNode }) => <div><dt>{rotulo}</dt><dd>{children}</dd></div>;
