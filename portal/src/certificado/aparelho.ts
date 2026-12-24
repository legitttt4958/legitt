// Lê os certificados que o aplicativo atual guarda NESTE aparelho (IndexedDB
// "legitt", mesma origem do portal). Só lê: nunca grava, nunca apaga.
// No iPhone, o portal precisa ser aberto pelo próprio aplicativo (botão
// "Levar ao Portal"), porque cada atalho da tela inicial tem sua própria memória.
import type { CertDoApp, FonteApp } from "./backup";

const BANCO = "legitt";
const LOJA = "kv";
const chaveValida = (k: unknown): k is string => typeof k === "string" && /^[0-9a-f]{64}$/.test(k);

function abrirSemCriar(): Promise<IDBDatabase | null> {
  return new Promise((ok) => {
    let req: IDBOpenDBRequest;
    try { req = indexedDB.open(BANCO); } catch { ok(null); return; }
    // banco inexistente: cancela a criação, para não deixar nada para trás
    req.onupgradeneeded = () => { try { req.transaction?.abort(); } catch { /* nada */ } };
    req.onsuccess = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(LOJA)) { db.close(); ok(null); return; }
      ok(db);
    };
    req.onerror = () => ok(null);
    req.onblocked = () => ok(null);
  });
}

function ler(db: IDBDatabase, chave: string): Promise<unknown> {
  return new Promise((ok, falha) => {
    const r = db.transaction(LOJA, "readonly").objectStore(LOJA).get(chave);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => falha(r.error);
  });
}

const json = (v: unknown) => { try { return typeof v === "string" ? JSON.parse(v) : null; } catch { return null; } };

export async function procurarNoAparelho(): Promise<FonteApp | null> {
  if (typeof indexedDB === "undefined") return null;
  if ("databases" in indexedDB) {
    try {
      const lista = await indexedDB.databases();
      if (!lista.some((d) => d.name === BANCO)) return null;
    } catch { /* segue tentando abrir */ }
  }
  const db = await abrirSemCriar();
  if (!db) return null;
  try {
    const indice = (json(await ler(db, "legitt:indice")) ?? []) as { id?: string }[];
    const principalBruta = await ler(db, "legitt:chave");
    const todasBrutas = (json(await ler(db, "legitt:chaves")) ?? []) as unknown[];
    const principal = chaveValida(principalBruta) ? principalBruta : null;
    const todas = [...new Set([principal, ...todasBrutas].filter(chaveValida))];
    const lista: CertDoApp[] = [];
    for (const item of indice) {
      if (!item || typeof item.id !== "string") continue;
      const c = json(await ler(db, `legitt:cert:${item.id}`)) as CertDoApp | null;
      if (!c || typeof c.id !== "string") continue;
      const { fotos: _f, imagemOriginal: _i, ...leve } = c;
      lista.push(leve as CertDoApp);
    }
    db.close();
    if (!lista.length && !principal) return null;
    return {
      origem: "aparelho",
      chaves: { principal, todas },
      lista,
      async pegar(id: string) {
        const d = await abrirSemCriar();
        if (!d) throw new Error("Não foi possível abrir o aplicativo neste aparelho.");
        try { return json(await ler(d, `legitt:cert:${id}`)) as CertDoApp; } finally { d.close(); }
      },
    };
  } catch {
    try { db.close(); } catch { /* nada */ }
    return null;
  }
}
