// Abre o "backup completo" do aplicativo atual (formato legitt-backup-1),
// com a mesma receita dele: PBKDF2-SHA256 (250 000 voltas) e AES-GCM 256.
// Tudo acontece neste aparelho; a senha não sai daqui.

export type CertDoApp = Record<string, unknown> & { id: string; sig?: string; origem?: string; fotos?: unknown; imagemOriginal?: unknown };
export type BackupAberto = { chaves: { principal: string | null; todas: string[] }; certificados: CertDoApp[] };
/** De onde vêm os certificados: lista leve (sem fotos) e o certificado completo sob pedido. */
export type FonteApp = {
  origem: "aparelho" | "arquivo";
  chaves: { principal: string | null; todas: string[] };
  lista: CertDoApp[];
  pegar: (id: string) => Promise<CertDoApp>;
};

export function fonteDoBackup(b: BackupAberto): FonteApp {
  const porId = new Map(b.certificados.map((c) => [c.id, c]));
  const lista = b.certificados.map((c) => { const { fotos: _f, imagemOriginal: _i, ...leve } = c; return leve as CertDoApp; });
  return { origem: "arquivo", chaves: b.chaves, lista, pegar: async (id) => porId.get(id)! };
}

const chaveValida = (k: unknown): k is string => typeof k === "string" && /^[0-9a-f]{64}$/.test(k);

function base64ParaBytes(b64: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export async function abrirBackup(arquivo: File | Blob, senha: string): Promise<BackupAberto> {
  let pacote: { formato?: string; sal?: string; dados?: string };
  try { pacote = JSON.parse(await arquivo.text()); } catch { throw new Error("Este arquivo não é um backup da Legitt."); }
  if (pacote?.formato !== "legitt-backup-1" || !pacote.sal || !pacote.dados) throw new Error("Este arquivo não é um backup da Legitt.");
  const [tag, iv, cifrado] = String(pacote.dados).trim().split(":");
  if (tag !== "LGT1" || !iv || !cifrado) throw new Error("Este arquivo não é um backup da Legitt.");
  let texto: string;
  try {
    const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(senha), "PBKDF2", false, ["deriveKey"]);
    const k = await crypto.subtle.deriveKey({ name: "PBKDF2", salt: base64ParaBytes(pacote.sal), iterations: 250000, hash: "SHA-256" },
      base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
    texto = new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: base64ParaBytes(iv) }, k, base64ParaBytes(cifrado)));
  } catch {
    throw new Error("Senha errada ou arquivo danificado.");
  }
  const dados = JSON.parse(texto) as { chaves?: { principal?: unknown; todas?: unknown[] }; certificados?: unknown[] };
  const principal = chaveValida(dados.chaves?.principal) ? dados.chaves!.principal as string : null;
  const todas = [...new Set([principal, ...(dados.chaves?.todas ?? [])].filter(chaveValida))];
  const certificados = (dados.certificados ?? []).filter((c): c is CertDoApp => !!c && typeof c === "object" && typeof (c as CertDoApp).id === "string");
  return { chaves: { principal, todas }, certificados };
}
