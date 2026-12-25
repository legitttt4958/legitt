// Fotos das solicitações: comprimidas no aparelho, sem localização, com
// conferência automática de tamanho e nitidez. Nada aqui decide parecer.
import type { Regras } from "../dados/tipos";

export type FotoPreparada = {
  blob: Blob;
  /** Endereço local para mostrar na tela antes de enviar. */
  url: string;
  largura: number;
  altura: number;
  nitidez: number;
  ok: boolean;
  problema: string | null;
};

const LADO_MAXIMO = 1600;
const TAMANHO_MAXIMO = 2_800_000;

async function abrir(arquivo: Blob): Promise<ImageBitmap | HTMLImageElement> {
  try {
    // "from-image": respeita a foto em pé ou deitada, como o celular tirou
    return await createImageBitmap(arquivo, { imageOrientation: "from-image" });
  } catch {
    const url = URL.createObjectURL(arquivo);
    try {
      const img = new Image();
      await new Promise<void>((ok, falha) => { img.onload = () => ok(); img.onerror = () => falha(new Error("Não foi possível abrir esta foto.")); img.src = url; });
      return img;
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }
}

const tamanho = (i: ImageBitmap | HTMLImageElement) =>
  "naturalWidth" in i ? { w: i.naturalWidth, h: i.naturalHeight } : { w: i.width, h: i.height };

/**
 * Nitidez: variação do contorno (Laplaciano) numa cópia de 512 px em tons de cinza.
 * Foto nítida de celular passa de 150; tremida ou fora de foco fica abaixo de 15.
 */
export function medirNitidez(px: Uint8ClampedArray, w: number, h: number): number {
  const g = new Float32Array(w * h);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = 0.299 * px[j] + 0.587 * px[j + 1] + 0.114 * px[j + 2];
  let soma = 0, soma2 = 0, n = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const l = g[i - 1] + g[i + 1] + g[i - w] + g[i + w] - 4 * g[i];
      soma += l; soma2 += l * l; n++;
    }
  }
  if (!n) return 0;
  const media = soma / n;
  return soma2 / n - media * media;
}

/** Prepara a foto para enviar: JPEG de até 1600 px, sem os dados de localização, e confere. */
export async function prepararFoto(arquivo: Blob, regras: Pick<Regras, "foto_lado_minimo" | "foto_nitidez_min">): Promise<FotoPreparada> {
  if (arquivo.type && !arquivo.type.startsWith("image/")) throw new Error("Escolha uma foto (imagem).");
  const img = await abrir(arquivo);
  const { w, h } = tamanho(img);
  if (!w || !h) throw new Error("Não foi possível abrir esta foto.");

  // Nitidez numa cópia pequena
  const e = Math.min(1, 512 / Math.max(w, h));
  const p = document.createElement("canvas");
  p.width = Math.max(1, Math.round(w * e)); p.height = Math.max(1, Math.round(h * e));
  const pc = p.getContext("2d", { willReadFrequently: true })!;
  pc.drawImage(img, 0, 0, p.width, p.height);
  const nitidez = Math.round(medirNitidez(pc.getImageData(0, 0, p.width, p.height).data, p.width, p.height) * 10) / 10;

  // Versão para enviar. Redesenhar no canvas descarta o EXIF (onde fica a localização).
  const f = Math.min(1, LADO_MAXIMO / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = Math.round(w * f); c.height = Math.round(h * f);
  const cc = c.getContext("2d")!;
  cc.fillStyle = "#fff";
  cc.fillRect(0, 0, c.width, c.height);
  cc.imageSmoothingQuality = "high";
  cc.drawImage(img, 0, 0, c.width, c.height);
  if ("close" in img) img.close();
  let blob: Blob | null = null;
  for (const q of [0.86, 0.78, 0.68, 0.58]) {
    blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", q));
    if (blob && blob.size <= TAMANHO_MAXIMO) break;
  }
  if (!blob) throw new Error("Não foi possível preparar esta foto.");

  const menor = Math.min(w, h);
  const problema = menor < regras.foto_lado_minimo
    ? `Foto pequena demais (${menor} px no lado menor; o mínimo é ${regras.foto_lado_minimo} px).`
    : nitidez < regras.foto_nitidez_min
      ? "Foto pouco nítida: parece tremida ou fora de foco."
      : null;
  return { blob, url: URL.createObjectURL(blob), largura: w, altura: h, nitidez, ok: !problema, problema };
}

/** Fotos obrigatórias de uma categoria (a mesma regra do banco). */
export function fotosObrigatorias(r: Regras, categoria: string, servico: string): string[] {
  const g = r.fotos.grupos.find((x) => (servico === "perfume" ? x.nome === "Perfume" : x.categorias.includes(categoria)));
  return g ? g.fotos : r.fotos.padrao;
}

/** Mensagem pronta para o direct do Instagram, pedindo exatamente o que falta. */
export function mensagemPedindoFotos(nome: string, itens: string[], extra = ""): string {
  const primeiro = (nome || "").trim().split(/\s+/)[0];
  const lista = itens.map((i) => `• ${i}`).join("\n");
  return [
    `Olá${primeiro ? `, ${primeiro}` : ""}! Para concluirmos a autenticação, precisamos de mais algumas fotos:`,
    lista,
    extra.trim(),
    "Fotos com boa luz, sem filtro e bem focadas ajudam a análise. Obrigado! — Legitt",
  ].filter(Boolean).join("\n\n");
}

/** Abre o direct do Instagram da pessoa (o texto é copiado antes, o Instagram não aceita preencher por link). */
export const linkDirect = (instagram: string | null) =>
  instagram ? `https://ig.me/m/${instagram.replace(/^@+/, "")}` : "https://ig.me/m/legitt.br";
