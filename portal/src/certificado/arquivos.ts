// Imagem, PDF e envio do certificado, sempre com o desenho do aplicativo atual.
import type { Certificado } from "../dados/tipos";
import { DPR, IMG_H, IMG_W, dimensoesJpeg, gerarImagem, montarPdf, type CertDesenho, type FotoCert } from "./desenho";

/** Junta o que está no banco com as fotos (que só existem no aparelho na hora da emissão). */
export function paraDesenho(c: Certificado, fotos: FotoCert[] = []): CertDesenho {
  return { ...(c.dados as Record<string, unknown>), id: c.id, versao: c.versao, veredito: c.veredito, sig: c.sig, cifra: c.cifra, fotos };
}

/** Imagem com o desenho do aplicativo antigo, para os certificados trazidos dele. */
export function imagemEmAlta(d: CertDesenho, cache: Map<string, unknown> = new Map()): Promise<string> {
  return gerarImagem(d, cache);
}

/** PDF com os mesmos dados do aplicativo atual. */
export function pdfDaImagem(imagem: string, d: { id: string; marca?: unknown; modelo?: unknown }): Uint8Array<ArrayBuffer> {
  // imagens trazidas da galeria podem ter outra proporção: a página segue a imagem
  let w = IMG_W, h = IMG_H;
  try {
    const bin = atob(semPrefixo(imagem).slice(0, 87380)); // os primeiros 64 KB bastam para achar o tamanho
    const dim = dimensoesJpeg(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
    if (dim && Math.abs(dim.w / dim.h - IMG_W / IMG_H) > 0.01) { w = IMG_W; h = Math.round(IMG_W * dim.h / dim.w); }
  } catch { /* fica no tamanho padrão */ }
  return montarPdf(imagem, w, h, {
    titulo: `Certificado de autenticidade ${d.id}`,
    assunto: `${d.marca ?? ""} ${d.modelo ?? ""}`.trim(),
  });
}

/** Versão de 1080 de largura guardada no Supabase para consulta. */
export async function imagemParaGuardar(imagem: string): Promise<Blob> {
  const img = await carregar(imagem);
  const cv = document.createElement("canvas");
  cv.width = IMG_W;
  cv.height = Math.round((IMG_W * img.naturalHeight) / img.naturalWidth);
  const ctx = cv.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, cv.width, cv.height);
  return new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("imagem"))), "image/jpeg", 0.86));
}

function carregar(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => rej(new Error("Não foi possível abrir a imagem."));
    i.src = src;
  });
}

export function bytesParaBase64(b: Uint8Array): string {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, Array.from(b.subarray(i, i + 0x8000)));
  return btoa(s);
}

export const semPrefixo = (dataUrl: string) => dataUrl.replace(/^data:[^,]+,/, "");

/** A imagem guardada (1080) vira PDF quando o certificado é reenviado depois. */
export async function imagemGuardadaComoDataUrl(url: string): Promise<string> {
  const b = await (await fetch(url)).blob();
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(new Error("imagem"));
    r.readAsDataURL(b);
  });
}

export { DPR, IMG_H, IMG_W };
