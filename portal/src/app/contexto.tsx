import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { Backend } from "../dados/backend";
import type { Perfil } from "../dados/tipos";

export type Contexto = { api: Backend; perfil: Perfil; doisFatores: boolean; recarregarSessao: () => void };
export const CtxPortal = createContext<Contexto | null>(null);
export function usePortal(): Contexto {
  const c = useContext(CtxPortal);
  if (!c) throw new Error("Fora do portal");
  return c;
}

/** Carrega dados com estado de carregando, erro e tentar de novo. */
export function useCarregar<T>(f: () => Promise<T>, deps: unknown[] = []) {
  const [dados, setDados] = useState<T | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const vez = useRef(0);
  const carregar = useCallback(async () => {
    const minha = ++vez.current;
    setCarregando(true);
    setErro(null);
    try {
      const d = await f();
      if (minha === vez.current) setDados(d);
    } catch (e) {
      if (minha === vez.current) setErro((e as Error).message || "Tente de novo em instantes.");
    } finally {
      if (minha === vez.current) setCarregando(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { void carregar(); }, [carregar]);
  return { dados, erro, carregando, recarregar: carregar };
}

export function useOnline(): boolean {
  const [online, setOnline] = useState(typeof navigator === "undefined" ? true : navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);
  return online;
}
