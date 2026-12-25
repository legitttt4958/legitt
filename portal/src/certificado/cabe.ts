// Datas de São Paulo e conferência do que cabe no papel do certificado.
import { IMG_W, type CertDesenho } from "./desenho";

/** Hoje em São Paulo (AAAA-MM-DD), a qualquer hora e em qualquer aparelho. */
export const hojeSP = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

const LETRA = "400 26px Futura, 'Century Gothic', 'Avenir Next', 'Avenir', 'Nunito Sans', 'Segoe UI', Helvetica, Arial, sans-serif"; // a mesma do desenho
let tela: CanvasRenderingContext2D | null = null;
/** O laudo (método, pontos e observações) sai em até 3 linhas. Falso quando o fim seria cortado. */
export function laudoCabe(c: Partial<CertDesenho>): boolean {
  tela ??= document.createElement("canvas").getContext("2d");
  if (!tela) return true;
  const d = c as { metodo?: string; pontos?: string[]; observacoes?: string; veredito?: string };
  const texto = [
    d.metodo?.trim() ? d.metodo.trim().replace(/\.?$/, ".") : "",
    d.pontos?.length ? `${d.veredito === "inautentico" ? "Irregularidades" : "Verificados"}: ${d.pontos.join(", ")}.` : "",
    d.observacoes?.trim() ?? "",
  ].filter(Boolean).join(" ");
  tela.font = LETRA;
  let linhas = 1, atual = "";
  for (const p of texto.split(/\s+/).filter(Boolean)) {
    const teste = atual ? `${atual} ${p}` : p;
    if (!atual || tela.measureText(teste).width <= IMG_W - 112) atual = teste;
    else { linhas++; atual = p; }
  }
  return linhas <= 3;
}
