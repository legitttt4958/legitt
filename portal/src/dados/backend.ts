// Tudo o que as telas pedem aos dados passa por aqui.
// Duas implementações: Supabase (de verdade) e demonstração (dados fictícios).
import type {
  Aviso, Certificado, Cliente, Conferencia, ConsultaSite, CorrecaoCertificado, Etapa, EventoSolicitacao, FotoSolicitacao, InfoFoto, NovaSolicitacao, Papel, PedidoCertificado, Perfil,
  Registro, Regras, Resumo, ResultadoBusca, ResultadoImportacao, Solicitacao, Veredito,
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
  /** Solicitações (as mais recentes primeiro). "abertas": só as que ainda não terminaram. */
  solicitacoes(filtro?: { estado?: string; abertas?: boolean }): Promise<Solicitacao[]>;

  // Operação (fase 3)
  /** Hora do servidor, em milissegundos: o prazo é contado por ela, não pelo relógio do aparelho. */
  agora(): Promise<number>;
  regras(): Promise<Regras>;
  solicitacao(id: string): Promise<Solicitacao | null>;
  fotosSolicitacao(id: string): Promise<FotoSolicitacao[]>;
  eventosSolicitacao(id: string): Promise<EventoSolicitacao[]>;
  fotosFaltando(id: string): Promise<string[]>;
  criarSolicitacao(p: NovaSolicitacao): Promise<Solicitacao>;
  enviarFoto(solicitacao: string, jpeg: Blob, info: InfoFoto): Promise<FotoSolicitacao>;
  removerFoto(foto: FotoSolicitacao): Promise<void>;
  confirmarPagamento(id: string): Promise<Solicitacao>;
  assumir(id: string): Promise<Solicitacao>;
  devolver(id: string, motivo?: string): Promise<Solicitacao>;
  pedirFotos(id: string, texto: string): Promise<Solicitacao>;
  retomar(id: string): Promise<Solicitacao>;
  priorizar(id: string, prioridade: number, motivo: string): Promise<Solicitacao>;
  cancelarSolicitacao(id: string, motivo: string): Promise<Solicitacao>;
  anotar(id: string, texto: string): Promise<void>;
  salvarConferencia(id: string, c: Conferencia): Promise<void>;
  /** Avisa quando algo muda na operação (em qualquer aparelho). Devolve a função para parar. */
  aoMudarOperacao(cb: () => void): () => void;
  mudarMensagemEntrega(assunto: string, mensagem: string): Promise<void>;
  clientes(): Promise<Cliente[]>;
  salvarCliente(id: string, d: Pick<Cliente, "nome" | "email" | "instagram"> & { observacoes: string | null }): Promise<void>;
  /** Passa tudo de um cadastro para outro e apaga o primeiro. */
  juntarClientes(de: string, para: string): Promise<void>;
  /** Todos os certificados, do mais novo para o mais antigo (CRM, Desempenho e Financeiro). */
  historico(): Promise<Certificado[]>;
  definirValor(cert: string, valor: number): Promise<void>;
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
  /** Só administradores. A imagem guardada não muda. */
  corrigirCertificado(id: string, p: CorrecaoCertificado): Promise<Certificado>;
  apagarCertificado(id: string): Promise<void>;
  /** O envio é feito à mão; aqui só fica registrado. */
  marcarEnviado(id: string, para: string): Promise<void>;
  /** Consultas do site público, as mais recentes primeiro. */
  consultas(): Promise<ConsultaSite[]>;
  chaveGuardada(): Promise<boolean>;
  guardarChave(chave: string, numero?: string, codigo?: string): Promise<void>;
  importarCertificados(lista: unknown[], simular: boolean): Promise<ResultadoImportacao>;

  /** Só na demonstração: trocar de pessoa para ver o portal com outra função. */
  trocarPessoaDemo?(papel: Papel): Promise<void>;
}

/** Erro com mensagem pronta para mostrar na tela. */
export class ErroPortal extends Error {
  constructor(m: string) { super(m.replace(/\bportal\b/g, "aplicativo")); }
}

export function resumoVazio(): Resumo {
  return { recebida: 0, na_fila: 0, em_analise: 0, aguardando_cliente: 0, emitida: 0, entregue: 0, cancelada: 0 };
}
