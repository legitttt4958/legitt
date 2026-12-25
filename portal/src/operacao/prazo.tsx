// Prazo da fila: contado pela hora do servidor, igual em todos os aparelhos.
// Verde acima de 10 min, amarelo de 10 min para baixo, vermelho atrasado, cinza pausado.
import { useEffect, useState } from "react";
import type { Backend } from "../dados/backend";
import type { Solicitacao } from "../dados/tipos";
import { Icone } from "../ui/Icone";

let diferenca: number | null = null;   // hora do servidor menos a hora do aparelho
let acertadoEm = 0;
let acertando: Promise<void> | null = null;

function acertar(api: Backend) {
  if (acertando) return acertando;
  acertando = api.agora()
    .then((t) => { diferenca = t - Date.now(); acertadoEm = Date.now(); })
    .catch(() => undefined)
    .finally(() => { acertando = null; });
  return acertando;
}

/** Hora do servidor, atualizada a cada segundo. */
export function useRelogio(api: Backend): { agora: number; acertado: boolean } {
  const [agora, setAgora] = useState(() => Date.now() + (diferenca ?? 0));
  const [acertado, setAcertado] = useState(diferenca !== null);
  useEffect(() => {
    let vivo = true;
    if (diferenca === null || Date.now() - acertadoEm > 5 * 60_000) void acertar(api).then(() => vivo && setAcertado(diferenca !== null));
    const t = setInterval(() => setAgora(Date.now() + (diferenca ?? 0)), 1000);
    return () => { vivo = false; clearInterval(t); };
  }, [api]);
  return { agora, acertado };
}

export type SituacaoPrazo = "ok" | "perto" | "atrasado" | "pausado" | "sem";

export function calcularPrazo(s: Solicitacao, agora: number, prazoMin = 30, avisoMin = 10) {
  if (!s.vence_em || !["na_fila", "em_analise", "aguardando_cliente"].includes(s.estado)) {
    return { situacao: "sem" as SituacaoPrazo, resta: 0, fracao: 0 };
  }
  const vence = new Date(s.vence_em).getTime();
  const pausado = s.estado === "aguardando_cliente" && s.pausada_em;
  const ref = pausado ? new Date(s.pausada_em!).getTime() : agora;
  const resta = vence - ref;
  const total = prazoMin * 60_000;
  const fracao = Math.min(1, Math.max(0, 1 - resta / total));
  const situacao: SituacaoPrazo = pausado ? "pausado" : resta < 0 ? "atrasado" : resta <= avisoMin * 60_000 ? "perto" : "ok";
  return { situacao, resta, fracao };
}

export function formatarTempo(ms: number): string {
  const neg = ms < 0;
  const s = Math.floor(Math.abs(ms) / 1000);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), seg = s % 60;
  const t = h ? `${h}:${String(m).padStart(2, "0")}:${String(seg).padStart(2, "0")}` : `${String(m).padStart(2, "0")}:${String(seg).padStart(2, "0")}`;
  return neg ? `−${t}` : t;
}

const TEXTO: Record<SituacaoPrazo, string> = { ok: "no prazo", perto: "perto do prazo", atrasado: "atrasado", pausado: "prazo pausado", sem: "" };

/** Tempo restante com barra de progresso. */
export function Prazo({ s, agora, prazoMin, avisoMin, compacto }: { s: Solicitacao; agora: number; prazoMin?: number; avisoMin?: number; compacto?: boolean }) {
  const p = calcularPrazo(s, agora, prazoMin, avisoMin);
  if (p.situacao === "sem") {
    const texto = s.estado === "recebida" ? "Prazo começa ao liberar" : s.estado === "emitida" ? "Aguardando entrega" : s.estado === "entregue" ? "Entregue" : s.estado === "cancelada" ? "Cancelada" : "";
    return texto ? <span className="pequeno secundario">{texto}</span> : null;
  }
  const rotulo = p.situacao === "atrasado" ? `Atrasado há ${formatarTempo(-p.resta).replace("−", "")}` : p.situacao === "pausado" ? `Pausado com ${formatarTempo(p.resta)}` : `${formatarTempo(p.resta)} restantes`;
  return (
    <div className={`prazo prazo--${p.situacao}${compacto ? " prazo--compacto" : ""}`}>
      <span className="prazo__texto">
        <Icone nome={p.situacao === "pausado" ? "pausa" : p.situacao === "atrasado" ? "alerta" : "relogio"} tamanho={16} />
        <span className="prazo__tempo" aria-label={`${rotulo}, ${TEXTO[p.situacao]}`}>{rotulo}</span>
      </span>
      <span className="prazo__barra" role="progressbar" aria-label="Tempo do prazo já usado" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p.fracao * 100)}>
        <span style={{ width: `${Math.round(p.fracao * 100)}%` }} />
      </span>
    </div>
  );
}

export const horaCurta = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "");
