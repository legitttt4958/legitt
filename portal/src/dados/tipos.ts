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

export type Solicitacao = {
  id: string;
  numero: number;
  marca: string;
  categoria: string;
  estado: Estado;
  criado_em: string;
  cliente: { nome: string } | null;
  loja: { nome: string } | null;
};

export type Resumo = Record<Estado, number>;

export type Aviso = { id: string; titulo: string; texto: string; link: string; lido_em: string | null; criado_em: string };

export type Registro = {
  id: number; quando: string; quem_nome: string; acao: string; alvo: string;
  antes: Record<string, unknown> | null; depois: Record<string, unknown> | null; motivo: string;
};

export type ResultadoBusca = { tipo: "cliente" | "loja" | "solicitacao" | "pessoa"; id: string; titulo: string; detalhe: string; link: string };

/** Situação do login, do ponto de vista das telas */
export type Etapa =
  | { tipo: "entrar"; aviso?: string }
  | { tipo: "definir_senha"; motivo: "convite" | "recuperacao" }
  | { tipo: "cadastrar_2fa"; obrigatorio: boolean }
  | { tipo: "verificar_2fa"; fatorId: string }
  | { tipo: "sem_funcao"; perfil: Perfil }
  | { tipo: "portal"; perfil: Perfil; doisFatores: boolean };

export type CadastroTotp = { fatorId: string; qr: string; segredo: string };
