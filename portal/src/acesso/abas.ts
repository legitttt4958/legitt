// Abas do portal e quem pode usar cada uma.
// Isto só organiza a tela: a proteção de verdade está nas regras do banco.
import type { NomeIcone } from "../ui/Icone";
import type { Papel } from "../dados/tipos";

export type IdAba =
  | "dashboard" | "fila" | "painel" | "autenticacoes" | "crm" | "site" | "desempenho" | "financeiro" | "administracao";

export type Aba = { id: IdAba; nome: string; nomeCurto?: string; icone: NomeIcone; papeis: Papel[] };

export const ABAS: Aba[] = [
  { id: "dashboard", nome: "Dashboard", nomeCurto: "Início", icone: "inicio", papeis: ["admin", "autenticador", "atendimento", "loja"] },
  { id: "fila", nome: "Fila", icone: "fila", papeis: ["admin", "autenticador", "atendimento"] },
  { id: "painel", nome: "Painel Operacional", icone: "painel", papeis: ["admin"] },
  { id: "autenticacoes", nome: "Autenticações", icone: "selo", papeis: ["admin", "autenticador", "atendimento", "loja"] },
  { id: "crm", nome: "CRM", icone: "pessoas", papeis: ["admin", "atendimento"] },
  { id: "site", nome: "Site de Verificação", icone: "escudo", papeis: ["admin"] },
  { id: "desempenho", nome: "Desempenho", icone: "grafico", papeis: ["admin", "autenticador"] },
  { id: "financeiro", nome: "Financeiro", icone: "moeda", papeis: ["admin"] },
  { id: "administracao", nome: "Administração", icone: "engrenagem", papeis: ["admin"] },
];

export const abasDe = (papel: Papel) => ABAS.filter((a) => a.papeis.includes(papel));
export const podeVer = (papel: Papel, aba: IdAba) => abasDe(papel).some((a) => a.id === aba);

/** Celular: barra inferior com Início, Fila, (Nova), Autenticações e Mais */
export const NA_BARRA: IdAba[] = ["dashboard", "fila", "autenticacoes"];

/**
 * Recursos que ainda dependem de fases seguintes ficam fora da tela até
 * funcionarem de verdade (nada de botão sem função).
 */
export const RECURSOS = {
  novaSolicitacao: true, // fase 3
} as const;

/** Quem autentica gera o certificado direto, sem passar pela fila. */
export const emiteDireto = (papel: Papel | null) => papel === "admin" || papel === "autenticador";

/** Botão principal: certificado direto para quem autentica; solicitação para o atendimento (Fila) e a loja (Início). */
export const linkNova = (papel: Papel | null) =>
  (emiteDireto(papel) ? "#/autenticacoes?novo=" : papel === "loja" ? "#/dashboard?nova=" : "#/fila?nova=") + Date.now().toString(36);
export const nomeNova = (papel: Papel | null) => (emiteDireto(papel) ? "Novo certificado" : papel === "loja" ? "Enviar peça" : "Nova solicitação");
