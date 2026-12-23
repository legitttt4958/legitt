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
    const f = () => setRota(lerRota());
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
