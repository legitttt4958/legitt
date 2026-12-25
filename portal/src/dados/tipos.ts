export type Papel = "admin" | "autenticador" | "atendimento" | "loja";

export const NOME_PAPEL: Record<Papel, string> = {
  admin: "Administrador",
  autenticador: "Autenticador",
  atendimento: "Atendimento",
  loja: "Loja parceira",
};

export type Perfil = {
  id: string;
  nome: string;
  email: string;
  papel: Papel | null;
  loja_id: string | null;
  ativo: boolean;
  criado_em: string;
};

export type Cliente = {
  id: string;
  tipo: "cliente" | "loja";
  nome: string;
  instagram: string | null;
  email: string | null;
  observacoes?: string | null;
  criado_em: string;
};

export type Estado =
  | "recebida" | "na_fila" | "em_analise" | "aguardando_cliente" | "emitida" | "entregue" | "cancelada";

export const ESTADOS: { id: Estado; nome: string }[] = [
  { id: "recebida", nome: "Recebida" },
  { id: "na_fila", nome: "Na fila" },
  { id: "em_analise", nome: "Em análise" },
  { id: "aguardando_cliente", nome: "Aguardando cliente" },
  { id: "emitida", nome: "Emitida" },
  { id: "entregue", nome: "Entregue" },
  { id: "cancelada", nome: "Cancelada" },
];
export const NOME_ESTADO = Object.fromEntries(ESTADOS.map((e) => [e.id, e.nome])) as Record<Estado, string>;

export type Servico = "certificado" | "perfume";
export type Pagamento = "pix" | "coins";
export const NOME_PAGAMENTO: Record<Pagamento, string> = { pix: "Avulso (Pix)", coins: "Legitt Coins" };

export type Solicitacao = {
  id: string;
  numero: number;
  marca: string;
  modelo: string;
  categoria: string;
  estado: Estado;
  criado_em: string;
  cliente: { nome: string } | null;
  loja: { nome: string } | null;
  cliente_id: string | null;
  loja_id: string | null;
  cliente_nome: string;
  instagram: string | null;
  email: string | null;
  servico: Servico;
  valor: number;
  pagamento: Pagamento;
  pago_em: string | null;
  observacoes: string;
  origem: "equipe" | "loja" | "publico";
  liberada_em: string | null;
  vence_em: string | null;
  pausada_em: string | null;
  estado_antes_pausa: Estado | null;
  pedido_fotos: string;
  autenticador_id: string | null;
  assumida_em: string | null;
  prioridade: number;
  conferencia: Conferencia;
  motivo_cancelamento: string | null;
  certificado_id: string | null;
  emitida_em: string | null;
  entregue_em: string | null;
  envio_erro: string | null;
  envio_erro_em: string | null;
  atualizado_em: string;
  /** Foto de capa (link temporário), quando houver. */
  capa?: string | null;
  /** Nomes das fotos já aprovadas (para saber o que falta). */
  fotos_ok?: string[];
};

/** O que o autenticador marcou na tela de análise. */
export type Conferencia = { pontos?: string[]; irregularidades?: string[]; usar?: string[] };

export type FotoSolicitacao = {
  id: string; solicitacao_id: string; caminho: string; rotulo: string;
  largura: number; altura: number; nitidez: number; ok: boolean; criado_em: string;
  /** Link temporário para ver a foto. */
  url: string;
};

/** Consulta feita por um visitante no site de verificação. */
export type ConsultaSite = { id: number; quando: string; numero: string; certificado_id: string | null; resultado: "verdadeiro" | "nao_autentico" | "sem_codigo" | "codigo_errado" | "nao_encontrado" };

export type EventoSolicitacao = { id: number; quando: string; quem_nome: string; tipo: string; texto: string };

export type Regras = {
  prazo_minutos: number;
  aviso_minutos: number;
  precos: Record<Servico, number>;
  fotos: { grupos: { nome: string; categorias: string[]; fotos: string[] }[]; padrao: string[] };
  foto_lado_minimo: number;
  foto_nitidez_min: number;
  email_assunto: string;
  email_mensagem: string;
};

export type NovaSolicitacao = {
  cliente_nome: string; instagram: string; email: string; marca: string; modelo: string; categoria: string;
  servico: Servico; pagamento: Pagamento; observacoes: string; loja_id: string | null; pago: boolean;
};

export type InfoFoto = { rotulo: string; largura: number; altura: number; nitidez: number; ok: boolean };

export type Resumo = Record<Estado, number>;

export type Aviso = { id: string; titulo: string; texto: string; link: string; lido_em: string | null; criado_em: string };

export type Registro = {
  id: number; quando: string; quem_nome: string; acao: string; alvo: string;
  antes: Record<string, unknown> | null; depois: Record<string, unknown> | null; motivo: string;
};

export type ResultadoBusca = { tipo: "cliente" | "loja" | "solicitacao" | "pessoa" | "certificado"; id: string; titulo: string; detalhe: string; link: string };

/** Situação do login, do ponto de vista das telas */
export type Etapa =
  | { tipo: "entrar"; aviso?: string }
  | { tipo: "definir_senha"; motivo: "convite" | "recuperacao" }
  | { tipo: "sem_funcao"; perfil: Perfil }
  | { tipo: "portal"; perfil: Perfil };


// ---------------------------------------------------------------- Certificados
export type Veredito = "autentico" | "inautentico";

/** Só vai o que mudou de verdade; número, parecer e código só mudam nos lidos de uma imagem. */
export type CorrecaoCertificado = Partial<Record<"id" | "codigo" | "marca" | "modelo" | "categoria" | "titular" | "materiais" | "condicao" | "metodo"
  | "observacoes" | "autenticador" | "colaborador" | "emissao" | "email_cliente", string>> & { veredito?: Veredito; pontos?: string[] };

export type Certificado = {
  id: string;
  versao: number;
  veredito: Veredito;
  marca: string;
  modelo: string;
  categoria: string;
  titular: string;
  autenticador: string;
  emissao: string;
  validade: string | null;
  /** Código de validação impresso. O "não autêntico" não tem. */
  codigo: string | null;
  /** Nome da imagem guardada, quando não é "<número>.jpg". */
  arquivo?: string | null;
  sig: string | null;
  cifra: string | null;
  /** Todos os campos do desenho, sem as fotos. */
  dados: Record<string, unknown>;
  origem: "portal" | "importado";
  loja_id: string | null;
  email_cliente: string | null;
  enviado_em: string | null;
  enviado_para: string | null;
  drive_url: string | null;
  emitido_por: string | null;
  /** Cadastro no CRM. Ausente enquanto o banco não recebe a atualização. */
  cliente_id?: string | null;
  /** Valor cobrado; vazio = estimado pela tabela. */
  valor?: number | null;
  criado_em: string;
};

/** O que a tela de emissão manda para o banco (as fotos ficam no aparelho). */
export type PedidoCertificado = {
  marca: string; modelo: string; categoria: string; materiais: string; condicao: string;
  titular: string; metodo: string; pontos: string[]; observacoes: string;
  autenticador: string; colaborador: string; veredito: Veredito; anterior: string;
  emissao: string; validade: string; marcaDagua: boolean; legendas: string[];
  loja_id: string | null; email_cliente: string;
  /** Emitir a partir de uma solicitação da fila (certificado e solicitação mudam juntos). */
  solicitacao_id?: string;
  /** Identifica o pedido: repetir devolve o mesmo certificado. */
  pedido_id?: string;
};

export type ResultadoImportacao = { novos: string[]; existentes: string[]; invalidos: { id: string; motivo: string }[] };
