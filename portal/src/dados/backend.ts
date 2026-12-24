// Tudo o que as telas pedem aos dados passa por aqui.
// Duas implementações: Supabase (de verdade) e demonstração (dados fictícios).
import type {
  Aviso, Certificado, Cliente, Etapa, Papel, PedidoCertificado, Perfil, Registro, Resumo, ResultadoBusca, ResultadoImportacao, Solicitacao, Veredito,
} from "./tipos";

export interface Backend {
  readonly demo: boolean;
  /** Descobre em que etapa do login a pessoa está. */
  etapa(): Promise<Etapa>;
  aoMudarSessao(cb: () => void): () => void;
  entrar(email: string, senha: string): Promise<void>;
  sair(): Promise<void>;
  definirSenha(senha: string): Promise<void>;

  resumo(): Promise<Resumo>;
  solicitacoes(filtro?: { estado?: string }): Promise<Solicitacao[]>;
  clientes(): Promise<Cliente[]>;
  equipe(): Promise<Perfil[]>;
  avisos(): Promise<Aviso[]>;
  marcarAvisosLidos(ids: string[]): Promise<void>;
  registro(): Promise<Registro[]>;
  buscar(termo: string): Promise<ResultadoBusca[]>;

  convidar(d: { email: string; nome: string; papel: Papel; loja_id?: string | null }): Promise<{ link: string; perfil: Perfil }>;
  alterarPessoa(d: { id: string; nome?: string; papel: Papel | null; loja_id?: string | null; ativo: boolean; motivo?: string }): Promise<Perfil>;
  linkSenha(id: string): Promise<string>;

  // Certificados
  certificados(filtro?: { termo?: string; veredito?: Veredito | "" }): Promise<Certificado[]>;
  certificado(id: string): Promise<Certificado | null>;
  /** Endereço local (blob) da imagem guardada do certificado, ou null se não houver. */
  imagemCertificado(id: string): Promise<string | null>;
  emitir(p: PedidoCertificado): Promise<Certificado>;
  enviarImagem(id: string, jpeg: Blob): Promise<void>;
  enviarEmail(id: string, email: string, pdfBase64: string, fotos: string[]): Promise<{ para: string; drive_url: string | null }>;
  arquivarNoDrive(id: string, pdfBase64: string, fotos: string[]): Promise<string | null>;
  chaveGuardada(): Promise<boolean>;
  guardarChave(chave: string, numero?: string, codigo?: string): Promise<void>;
  gmailConfigurado(): Promise<boolean>;
  configurarGmail(url: string, segredo: string): Promise<void>;
  testarGmail(): Promise<{ para: string }>;
  importarCertificados(lista: unknown[], simular: boolean): Promise<ResultadoImportacao>;

  /** Só na demonstração: trocar de pessoa para ver o portal com outra função. */
  trocarPessoaDemo?(papel: Papel): Promise<void>;
}

/** Erro com mensagem pronta para mostrar na tela. */
export class ErroPortal extends Error {}

export function resumoVazio(): Resumo {
  return { recebida: 0, na_fila: 0, em_analise: 0, aguardando_cliente: 0, emitida: 0, entregue: 0, cancelada: 0 };
}
