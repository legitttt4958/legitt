// Telas de entrada: login, senha nova, sem função
import { useState, type FormEvent, type ReactNode } from "react";
import { Logo } from "../marca/Logo";
import { Botao, Campo, Faixa } from "../ui/componentes";
import { SLOGAN, INSTAGRAM } from "../config";
import type { Backend } from "../dados/backend";
import type { Perfil } from "../dados/tipos";
import { NOME_PAPEL } from "../dados/tipos";

function Moldura({ titulo, texto, children, rodape }: { titulo: string; texto?: ReactNode; children: ReactNode; rodape?: ReactNode }) {
  return (
    <main className="entrada-pagina" id="conteudo">
      <div className="entrada-caixa">
        <div className="entrada-marca">
          <Logo altura={38} rotulo="legitt" />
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
    <Moldura titulo="Legitt Aplicativo" texto="Entre com o e-mail e a senha do seu convite.">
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
      texto={motivo === "convite" ? "Bem-vindo ao aplicativo da Legitt. Escolha uma senha para entrar daqui em diante." : "Escolha a nova senha de acesso ao aplicativo."}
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

export function TelaSemFuncao({ perfil, aoSair }: { perfil: Perfil; aoSair: () => void }) {
  return (
    <Moldura titulo="Acesso ainda não liberado"
      texto={perfil.papel && !perfil.ativo
        ? `Seu acesso como ${NOME_PAPEL[perfil.papel].toLowerCase()} está desativado.`
        : "Sua conta existe, mas ainda não tem uma função no aplicativo."}>
      <Faixa>Fale com um administrador da Legitt para liberar o acesso. Conta: {perfil.email || "sem e-mail"}.</Faixa>
      <Botao largo onClick={aoSair} icone="sair">Sair</Botao>
    </Moldura>
  );
}

export function TelaNaoConfigurado() {
  return (
    <Moldura titulo="Aplicativo ainda não conectado" texto="Falta ligar o aplicativo ao banco de dados da Legitt.">
      <Faixa tom="atencao">O endereço e a chave pública do Supabase ainda não foram informados nesta versão.</Faixa>
      <p className="pequeno secundario">Dúvidas: @{INSTAGRAM} no Instagram.</p>
    </Moldura>
  );
}
