// Telas de entrada: login, senha nova, verificação em duas etapas, sem função
import { useState, type FormEvent, type ReactNode } from "react";
import { Logo } from "../marca/Logo";
import { Botao, Campo, Faixa } from "../ui/componentes";
import { SLOGAN, INSTAGRAM } from "../config";
import type { Backend } from "../dados/backend";
import type { CadastroTotp, Perfil } from "../dados/tipos";
import { NOME_PAPEL } from "../dados/tipos";

function Moldura({ titulo, texto, children, rodape }: { titulo: string; texto?: ReactNode; children: ReactNode; rodape?: ReactNode }) {
  return (
    <main className="entrada-pagina" id="conteudo">
      <div className="entrada-caixa">
        <div className="entrada-marca">
          <Logo altura={44} rotulo="legitt" />
          <p className="slogan">{SLOGAN}</p>
        </div>
        <div className="coluna" style={{ gap: 6 }}>
          <h1 className="titulo-pagina">{titulo}</h1>
          {texto && <p className="subtitulo">{texto}</p>}
        </div>
        {children}
        {rodape && <div className="pequeno secundario">{rodape}</div>}
      </div>
    </main>
  );
}

function useEnvio() {
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const enviar = async (f: () => Promise<void>) => {
    setErro(null);
    setOcupado(true);
    try { await f(); } catch (e) { setErro((e as Error).message); } finally { setOcupado(false); }
  };
  return { erro, ocupado, enviar };
}

export function TelaEntrar({ api, aviso }: { api: Backend; aviso?: string }) {
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [ajudaSenha, setAjudaSenha] = useState(false);
  const { erro, ocupado, enviar } = useEnvio();
  const enviarForm = (e: FormEvent) => {
    e.preventDefault();
    void enviar(() => api.entrar(email, senha));
  };
  return (
    <Moldura titulo="Portal do Autenticador" texto="Entre com o e-mail e a senha do seu convite.">
      {aviso && <Faixa tom="atencao">{aviso}</Faixa>}
      {api.demo && <Faixa>Demonstração: entre com qualquer e-mail e qualquer senha.</Faixa>}
      <form className="formulario" onSubmit={enviarForm} noValidate>
        <Campo rotulo="E-mail" type="email" autoComplete="username" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <Campo rotulo="Senha" type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} required />
        {erro && <Faixa tom="erro">{erro}</Faixa>}
        <Botao type="submit" variante="principal" largo carregando={ocupado} disabled={!email || !senha}>Entrar</Botao>
        <Botao variante="fantasma" onClick={() => setAjudaSenha((v) => !v)} aria-expanded={ajudaSenha}>Esqueci a senha</Botao>
        {ajudaSenha && (
          <Faixa>Peça a um administrador da Legitt um link de senha nova. Ele gera o link em Administração › Equipe e envia para você.</Faixa>
        )}
      </form>
    </Moldura>
  );
}

export function TelaDefinirSenha({ api, motivo, aoConcluir }: { api: Backend; motivo: "convite" | "recuperacao"; aoConcluir: () => void }) {
  const [senha, setSenha] = useState("");
  const [repetir, setRepetir] = useState("");
  const { erro, ocupado, enviar } = useEnvio();
  const curta = senha.length > 0 && senha.length < 10;
  const diferente = repetir.length > 0 && repetir !== senha;
  return (
    <Moldura
      titulo={motivo === "convite" ? "Crie sua senha" : "Crie uma senha nova"}
      texto={motivo === "convite" ? "Bem-vindo ao Portal Legitt. Escolha uma senha para entrar daqui em diante." : "Escolha a nova senha de acesso ao portal."}
    >
      <form className="formulario" noValidate onSubmit={(e) => { e.preventDefault(); void enviar(async () => { await api.definirSenha(senha); aoConcluir(); }); }}>
        <Campo rotulo="Senha nova" type="password" autoComplete="new-password" value={senha} onChange={(e) => setSenha(e.target.value)}
          ajuda="Pelo menos 10 caracteres. Misture letras e números." erro={curta ? "Use pelo menos 10 caracteres." : null} />
        <Campo rotulo="Repita a senha" type="password" autoComplete="new-password" value={repetir} onChange={(e) => setRepetir(e.target.value)}
          erro={diferente ? "As duas senhas não são iguais." : null} />
        {erro && <Faixa tom="erro">{erro}</Faixa>}
        <Botao type="submit" variante="principal" largo carregando={ocupado} disabled={senha.length < 10 || senha !== repetir}>Salvar senha</Botao>
      </form>
    </Moldura>
  );
}

function CampoCodigo({ valor, mudar }: { valor: string; mudar: (v: string) => void }) {
  return (
    <Campo rotulo="Código de 6 números" className="entrada--codigo" inputMode="numeric" autoComplete="one-time-code" maxLength={7}
      value={valor} onChange={(e) => mudar(e.target.value.replace(/\D/g, "").slice(0, 6))} data-foco-inicial autoFocus />
  );
}

export function TelaCadastrarDoisFatores({ api, obrigatorio, aoConcluir, aoSair }: { api: Backend; obrigatorio: boolean; aoConcluir: () => void; aoSair: () => void }) {
  const [cadastro, setCadastro] = useState<CadastroTotp | null>(null);
  const [codigo, setCodigo] = useState("");
  const { erro, ocupado, enviar } = useEnvio();
  const iniciar = () => void enviar(async () => setCadastro(await api.cadastrarTotp()));
  return (
    <Moldura
      titulo="Verificação em duas etapas"
      texto={obrigatorio
        ? "Administradores entram com a senha e com um código do celular. Faça este cadastro uma vez."
        : "Além da senha, o portal vai pedir um código do seu celular ao entrar."}
      rodape={<button className="botao botao--fantasma botao--pequeno" onClick={aoSair} type="button">Sair</button>}
    >
      {!cadastro ? (
        <div className="coluna">
          <ol className="coluna" style={{ paddingLeft: 20, margin: 0, gap: 8 }}>
            <li>Instale no celular um app autenticador, como Google Authenticator ou Microsoft Authenticator.</li>
            <li>Toque em "Começar" e leia com o app o quadrado que vai aparecer.</li>
            <li>Digite aqui o código de 6 números que o app mostrar.</li>
          </ol>
          {erro && <Faixa tom="erro">{erro}</Faixa>}
          <Botao variante="principal" largo onClick={iniciar} carregando={ocupado}>Começar</Botao>
        </div>
      ) : (
        <form className="formulario" noValidate onSubmit={(e) => { e.preventDefault(); void enviar(async () => { await api.confirmarTotp(cadastro.fatorId, codigo); aoConcluir(); }); }}>
          <div className="qr-caixa" aria-label="Quadrado para ler com o app autenticador">
            <img src={cadastro.qr} alt="Código para ler com o app autenticador" />
          </div>
          <div className="campo">
            <span className="campo__rotulo">Não consegue ler? Digite esta chave no app:</span>
            <code className="segredo">{cadastro.segredo.replace(/(.{4})/g, "$1 ").trim()}</code>
          </div>
          <CampoCodigo valor={codigo} mudar={setCodigo} />
          {erro && <Faixa tom="erro">{erro}</Faixa>}
          <Botao type="submit" variante="principal" largo carregando={ocupado} disabled={codigo.length !== 6}>Confirmar</Botao>
        </form>
      )}
    </Moldura>
  );
}

export function TelaVerificarDoisFatores({ api, fatorId, aoConcluir, aoSair }: { api: Backend; fatorId: string; aoConcluir: () => void; aoSair: () => void }) {
  const [codigo, setCodigo] = useState("");
  const { erro, ocupado, enviar } = useEnvio();
  return (
    <Moldura titulo="Código do celular" texto="Abra o app autenticador e digite o código do Portal Legitt."
      rodape={<span>Trocou de celular? Peça a outro administrador para zerar a sua verificação. <button className="botao botao--fantasma botao--pequeno" onClick={aoSair} type="button">Sair</button></span>}>
      {api.demo && <Faixa>Demonstração: digite qualquer código de 6 números.</Faixa>}
      <form className="formulario" noValidate onSubmit={(e) => { e.preventDefault(); void enviar(async () => { await api.confirmarTotp(fatorId, codigo); aoConcluir(); }); }}>
        <CampoCodigo valor={codigo} mudar={setCodigo} />
        {erro && <Faixa tom="erro">{erro}</Faixa>}
        <Botao type="submit" variante="principal" largo carregando={ocupado} disabled={codigo.length !== 6}>Confirmar</Botao>
      </form>
    </Moldura>
  );
}

export function TelaSemFuncao({ perfil, aoSair }: { perfil: Perfil; aoSair: () => void }) {
  return (
    <Moldura titulo="Acesso ainda não liberado"
      texto={perfil.papel && !perfil.ativo
        ? `Seu acesso como ${NOME_PAPEL[perfil.papel].toLowerCase()} está desativado.`
        : "Sua conta existe, mas ainda não tem uma função no portal."}>
      <Faixa>Fale com um administrador da Legitt para liberar o acesso. Conta: {perfil.email || "sem e-mail"}.</Faixa>
      <Botao largo onClick={aoSair} icone="sair">Sair</Botao>
    </Moldura>
  );
}

export function TelaNaoConfigurado() {
  return (
    <Moldura titulo="Portal ainda não conectado" texto="Falta ligar o portal ao banco de dados da Legitt.">
      <Faixa tom="atencao">O endereço e a chave pública do Supabase ainda não foram informados nesta versão.</Faixa>
      <p className="pequeno secundario">Dúvidas: @{INSTAGRAM} no Instagram.</p>
    </Moldura>
  );
}
