import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { Backend } from "../dados/backend";
import type { Perfil } from "../dados/tipos";

export type Contexto = { api: Backend; perfil: Perfil; recarregarSessao: () => void };
export const CtxPortal = createContext<Contexto | null>(null);
export function usePortal(): Contexto {
  const c = useContext(CtxPortal);
  if (!c) throw new Error("Fora do portal");
  return c;
}

/** Últimos dados de cada tela, só na memória: trocar de aba mostra na hora e atualiza por trás. */
const guarda = new Map<string, unknown>();
export const limparGuarda = () => guarda.clear();

/** Carrega dados com estado de carregando, erro e tentar de novo. Com "chave", reabre com o que já tinha. */
export function useCarregar<T>(f: () => Promise<T>, deps: unknown[] = [], chave?: string) {
  const [dados, setDados] = useState<T | null>(() => (chave ? (guarda.get(chave) as T | undefined) ?? null : null));
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const vez = useRef(0);
  const carregar = useCallback(async () => {
    const minha = ++vez.current;
    setCarregando(true);
    setErro(null);
    try {
      const d = await f();
      if (minha === vez.current) { setDados(d); if (chave) guarda.set(chave, d); }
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

/** Recarrega quando algo muda na operação (qualquer aparelho) e, por garantia, a cada 30 s. */
export function useAoVivo(api: Backend, recarregar: () => void) {
  const ref = useRef(recarregar);
  ref.current = recarregar;
  useEffect(() => {
    const parar = api.aoMudarOperacao(() => ref.current());
    const t = setInterval(() => ref.current(), 30_000);
    return () => { parar(); clearInterval(t); };
  }, [api]);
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
