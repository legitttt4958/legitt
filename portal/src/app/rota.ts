// Navegação pelo endereço: #/fila?estado=na_fila
import { useEffect, useState } from "react";
import type { IdAba } from "../acesso/abas";

export type Rota = { aba: IdAba | ""; params: URLSearchParams };

export function lerRota(): Rota {
  const h = window.location.hash.replace(/^#\/?/, "");
  if (/(^|&)(access_token|error)=/.test(h)) return { aba: "", params: new URLSearchParams() };
  const [caminho, consulta = ""] = h.split("?");
  return { aba: (caminho.split("/")[0] || "") as IdAba | "", params: new URLSearchParams(consulta) };
}

export function useRota(): Rota {
  const [rota, setRota] = useState(lerRota);
  useEffect(() => {
    // tela nova começa do alto; abrir uma janela sobre a lista não mexe na rolagem
    const tela = (r: Rota) => [r.aba, ...["novo", "nova", "galeria", "emitir", "solicitacao", "estado", ...(r.aba === "fila" ? ["id"] : [])].map((k) => r.params.get(k))].join("|");
    let atual = tela(lerRota());
    const f = () => {
      const r = lerRota();
      if (tela(r) !== atual) { atual = tela(r); window.scrollTo(0, 0); }
      setRota(r);
    };
    window.addEventListener("hashchange", f);
    return () => window.removeEventListener("hashchange", f);
  }, []);
  return rota;
}

export const link = (aba: IdAba, params?: Record<string, string>) =>
  `#/${aba}${params && Object.keys(params).length ? "?" + new URLSearchParams(params).toString() : ""}`;

export function irPara(aba: IdAba, params?: Record<string, string>) {
  window.location.hash = link(aba, params).slice(1);
}
