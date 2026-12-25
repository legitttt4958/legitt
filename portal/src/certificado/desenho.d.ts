// Tipos do desenho do certificado (desenho.js é cópia fiel do aplicativo atual)
export type FotoCert = { src: string; legenda?: string };
export type CertDesenho = {
  id: string; marca?: string; modelo?: string; categoria?: string; materiais?: string; condicao?: string;
  titular?: string; metodo?: string; pontos?: string[]; observacoes?: string; autenticador?: string;
  colaborador?: string; veredito?: string; anterior?: string; emissao?: string; validade?: string;
  marcaDagua?: boolean; fotos?: FotoCert[]; link?: string; versao?: number; sig?: string | null; cifra?: string | null;
  imagemOriginal?: string; origem?: string; codigo?: string; [k: string]: unknown;
};
export const INK: string, PAPER: string, HAIR: string, MUTED: string, OXBLOOD: string, VERDE: string;
export const IMG_W: number, IMG_H: number, DPR: number, VERSAO_CERT: number;
export const VEREDITOS: Record<"autentico" | "inautentico", { rotulo: string; cor: string; curto: string }>;
export const CATEGORIAS: string[], MODELOS: string[], CONSERVACAO: string[], PONTOS: string[],
  IRREGULARIDADES: string[], METODOS: string[], RESPONSAVEIS: string[];
export const PRESETS: Record<string, { categoria?: string; materiais?: string; pontos?: string[]; modelos?: string[] }>;
export function novoId(): string;
export function hoje(): string;
export function addMeses(iso: string, meses: number): string;
export function fmtData(iso: string): string;
export function comprimirImagem(file: File, max?: number, q?: number): Promise<string>;
export function montarPdf(jpegDataUrl: string, larguraPx: number, alturaPx: number, meta?: Record<string, string>): Uint8Array<ArrayBuffer>;
export function montarZip(arquivos: { nome: string; dados: Uint8Array | string }[]): Uint8Array<ArrayBuffer>;
export function baixar(dados: BlobPart | Uint8Array, nome: string, tipo: string): void;
export function hexParaBytes(h: string): Uint8Array<ArrayBuffer>;
export function bytesParaHex(b: Uint8Array): string;
export function codigoDaAssinatura(sig: Uint8Array | null): string;
export function normalizarNome(t: string): string;
export function msgCodigo(id: string): string;
export function msgCifra(id: string): string;
export function desenharCertificado(ctx: CanvasRenderingContext2D, c: CertDesenho, imgs: (HTMLImageElement | null)[], W: number, H: number): void;
export function gerarImagem(c: CertDesenho, cache: Map<string, unknown>): Promise<string>;
export function dimensoesJpeg(b: Uint8Array): { w: number; h: number } | null;
// peças usadas pelo desenho novo (modelo.ts)
type Ctx = CanvasRenderingContext2D;
export const MONO: string;
export function fonte(tam: number, familia?: string, peso?: number): string;
export function carregarImg(src: string, cache: Map<string, unknown>): Promise<HTMLImageElement | null>;
export function cobrir(ctx: Ctx, img: HTMLImageElement, x: number, y: number, w: number, h: number): void;
export function marcaNoCanvas(ctx: Ctx, x: number, y: number, altura: number, cor: string, alpha?: number): number;
export function marcaLargura(altura: number): number;
export function textoEspacado(ctx: Ctx, txt: string, x: number, y: number, tracking: number, align?: "left" | "center" | "right"): number;
export function rotuloAjustado(ctx: Ctx, txt: string, x: number, y: number, larguraMax: number, tracking?: number, corpo?: number): number;
export function cifraNoCanvas(ctx: Ctx, sig: Uint8Array, cx: number, cy: number, raio: number, cor: string): void;
export function glifoInstagram(ctx: Ctx, x: number, y: number, lado: number, cor: string): void;
export function qrMatriz(texto: string): { n: number; m: boolean[][] } | null;
