// Corrigir ou apagar um certificado já guardado (só administradores).
import { useState } from "react";
import { usePortal } from "../app/contexto";
import { CATEGORIAS, CONSERVACAO, METODOS, PRESETS, RESPONSAVEIS } from "../certificado/desenho";
import type { Certificado, CorrecaoCertificado } from "../dados/tipos";
import { Botao, Campo, Faixa, Selecao, useTorrada } from "../ui/componentes";

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const COD = /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;
const MARCAS = Object.keys(PRESETS).sort((a, b) => a.localeCompare(b, "pt-BR"));
const texto = (v: unknown) => (typeof v === "string" ? v : "");

function doCertificado(c: Certificado) {
  const d = c.dados ?? {};
  return {
    id: c.id, codigo: c.codigo ?? "", veredito: c.veredito, marca: c.marca, modelo: c.modelo, categoria: c.categoria, titular: c.titular,
    email_cliente: c.email_cliente ?? "", emissao: c.emissao, autenticador: c.autenticador, colaborador: texto(d.colaborador),
    materiais: texto(d.materiais), condicao: texto(d.condicao), metodo: texto(d.metodo), observacoes: texto(d.observacoes),
    pontos: Array.isArray(d.pontos) ? d.pontos.join(", ") : "",
  };
}

export function EditarCertificado({ cert, pronto, cancelar }: { cert: Certificado; pronto: (c: Certificado) => void; cancelar: () => void }) {
  const { api } = usePortal();
  const avisar = useTorrada();
  const [antes] = useState(() => doCertificado(cert));
  const [f, setF] = useState(antes);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  // lido de uma imagem: até o número pode ter sido lido errado. Nos outros ele vem da assinatura.
  const daImagem = cert.origem === "importado" && !cert.sig;
  const mudar = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const mudou = (Object.keys(f) as (keyof typeof f)[]).filter((k) => f[k] !== antes[k]);
  const problema = !f.marca.trim() ? "Informe a marca." : !f.emissao ? "Informe a data de emissão."
    : f.email_cliente.trim() && !EMAIL.test(f.email_cliente.trim()) ? "Confira o e-mail."
    : daImagem && !/^[A-Za-z0-9._-]{3,40}$/.test(f.id.trim()) ? "Confira o número."
    : daImagem && f.veredito === "autentico" && (f.codigo !== antes.codigo || antes.veredito !== f.veredito) && !COD.test(f.codigo) ? "O código tem 3 grupos de 4 (XXXX-XXXX-XXXX)." : null;

  const salvar = async () => {
    setErro(null); setSalvando(true);
    try {
      const { pontos, ...resto } = f;
      const p = Object.fromEntries(mudou.filter((k) => k !== "pontos").map((k) => [k, resto[k as keyof typeof resto].trim()])) as CorrecaoCertificado;
      if (mudou.includes("pontos")) p.pontos = pontos.split(",").map((x) => x.trim()).filter(Boolean);
      const n = await api.corrigirCertificado(cert.id, p);
      avisar("Dados corrigidos. O site já mostra a versão nova.");
      pronto(n);
    } catch (e) { setErro((e as Error).message); setSalvando(false); }
  };
  const nomes = (atual: string) => [...new Set([...RESPONSAVEIS, atual].filter(Boolean))].map((n) => <option key={n} value={n}>{n}</option>);

  return (
    <form className="coluna" noValidate onSubmit={(e) => { e.preventDefault(); void salvar(); }}>
      <h3 className="secao-titulo">Editar dados</h3>
      <Faixa tom={daImagem ? "padrao" : "atencao"}>{daImagem ? "Compare com a imagem e corrija o que foi lido errado."
        : "A imagem do certificado não muda. Se o erro também está na imagem, apague este e emita outro."}</Faixa>
      <div className="grade-2">
        {daImagem && <>
          <Campo rotulo="Número" className="mono" value={f.id} autoComplete="off" onChange={(e) => setF((x) => ({ ...x, id: e.target.value.toUpperCase().trim() }))} />
          <Selecao rotulo="Parecer" value={f.veredito} onChange={(e) => setF((x) => ({ ...x, veredito: e.target.value as typeof f.veredito }))}>
            <option value="autentico">Autêntico</option><option value="inautentico">Não autêntico</option>
          </Selecao>
          {f.veredito === "autentico" && <Campo rotulo="Código de validação" className="mono" value={f.codigo} autoComplete="off" placeholder="XXXX-XXXX-XXXX"
            onChange={(e) => setF((x) => ({ ...x, codigo: e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, "") }))} />}
        </>}
        <Campo rotulo="Marca" list="editar-marcas" value={f.marca} onChange={mudar("marca")} autoComplete="off" />
        <datalist id="editar-marcas">{MARCAS.map((m) => <option key={m} value={m} />)}</datalist>
        <Campo rotulo="Modelo" value={f.modelo} onChange={mudar("modelo")} autoComplete="off" />
        <Campo rotulo="Categoria" list="editar-categorias" value={f.categoria} onChange={mudar("categoria")} autoComplete="off" />
        <datalist id="editar-categorias">{CATEGORIAS.map((m) => <option key={m} value={m} />)}</datalist>
        <Campo rotulo="Titular" value={f.titular} onChange={mudar("titular")} autoComplete="off" />
        <Campo rotulo="E-mail do cliente" type="email" value={f.email_cliente} onChange={mudar("email_cliente")} autoComplete="off" />
        <Campo rotulo="Emissão" type="date" value={f.emissao} onChange={mudar("emissao")} />
        <Selecao rotulo="Autenticador" value={f.autenticador} onChange={mudar("autenticador")}><option value="">Não informado</option>{nomes(f.autenticador)}</Selecao>
        <Selecao rotulo="Colaborador" value={f.colaborador} onChange={mudar("colaborador")}><option value="">Nenhum</option>{nomes(f.colaborador)}</Selecao>
        <Campo rotulo="Materiais" value={f.materiais} onChange={mudar("materiais")} autoComplete="off" />
        <Campo rotulo="Conservação" list="editar-conservacao" value={f.condicao} onChange={mudar("condicao")} autoComplete="off" />
        <datalist id="editar-conservacao">{CONSERVACAO.map((m) => <option key={m} value={m} />)}</datalist>
        <Campo rotulo="Método" list="editar-metodos" value={f.metodo} onChange={mudar("metodo")} autoComplete="off" />
        <datalist id="editar-metodos">{METODOS.map((m) => <option key={m} value={m} />)}</datalist>
        <Campo rotulo={f.veredito === "inautentico" ? "Irregularidades" : "Pontos verificados"} value={f.pontos} onChange={mudar("pontos")} autoComplete="off" ajuda="Separe com vírgula." />
      </div>
      <Campo rotulo="Observações" value={f.observacoes} onChange={mudar("observacoes")} autoComplete="off" />
      {problema && <Faixa tom="atencao">{problema}</Faixa>}
      {erro && <Faixa tom="erro">{erro}</Faixa>}
      <div className="linha">
        <Botao type="submit" variante="principal" icone="certo" carregando={salvando} disabled={!mudou.length || Boolean(problema)}>Salvar correção</Botao>
        <Botao disabled={salvando} onClick={cancelar}>Cancelar</Botao>
      </div>
    </form>
  );
}

export function ApagarCertificado({ cert, pronto, cancelar }: { cert: Certificado; pronto: () => void; cancelar: () => void }) {
  const { api } = usePortal();
  const avisar = useTorrada();
  const [apagando, setApagando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const apagar = async () => {
    setErro(null); setApagando(true);
    try { await api.apagarCertificado(cert.id); avisar(`${cert.id} foi apagado.`); pronto(); }
    catch (e) { setErro((e as Error).message); setApagando(false); }
  };
  return (
    <div className="coluna">
      <h3 className="secao-titulo">Apagar {cert.id}?</h3>
      <Faixa tom="erro">Não dá para desfazer. A imagem é apagada, e ele sai das listas, do CRM e do Financeiro.</Faixa>
      <p>{cert.enviado_em ? "Este certificado já foi enviado ao cliente. " : ""}Quem conferir no site, pelo número ou pelo QR, vai ver <strong>Certificado não confirmado</strong>.</p>
      {cert.origem === "portal" && <p className="secundario">Se ele veio de um pedido da fila, o pedido volta para a fila. Lá você emite outro ou cancela.</p>}
      {erro && <Faixa tom="erro">{erro}</Faixa>}
      <div className="linha">
        <Botao variante="perigo" carregando={apagando} onClick={() => void apagar()}>Apagar de vez</Botao>
        <Botao disabled={apagando} onClick={cancelar}>Cancelar</Botao>
      </div>
    </div>
  );
}
