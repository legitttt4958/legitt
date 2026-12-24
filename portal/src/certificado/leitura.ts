// Lê um certificado antigo a partir da IMAGEM (foto da galeria), no próprio
// aparelho, com o Tesseract (gratuito, sem enviar a imagem para ninguém).
// A leitura só preenche o formulário: a pessoa confere e corrige antes de salvar.
import { PRESETS, RESPONSAVEIS, CATEGORIAS } from "./desenho";

export type Caixa = { x0: number; y0: number; x1: number; y1: number };
export type Palavra = { texto: string; caixa: Caixa };
export type Linha = { texto: string; caixa: Caixa; palavras: Palavra[] };

export type Lido = {
  id: string; codigo: string; veredito: "autentico" | "inautentico" | "";
  marca: string; modelo: string; categoria: string; materiais: string; condicao: string;
  titular: string; metodo: string; pontos: string[]; autenticador: string; colaborador: string;
  emissao: string; validade: string; permanente: boolean;
};

// ------------------------------------------------------------------ utilidades
const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const chave = (s: string) => semAcento(s).toUpperCase().replace(/[^A-Z0-9]/g, "");
const altura = (c: Caixa) => c.y1 - c.y0;
const limpar = (s: string) => s.replace(/\s+/g, " ").replace(/^[\s\-–—|.,:;*+•·'"`]+|[\s\-–—|,:;*+•·'"`]+$/g, "").trim();

export function distancia(a: string, b: string): number {
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  let ant = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const at = [i];
    for (let j = 1; j <= n; j++) at[j] = Math.min(ant[j] + 1, at[j - 1] + 1, ant[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    ant = at;
  }
  return ant[n];
}

/** Acha o nome conhecido mais parecido (marca, pessoa); devolve o original se nenhum for parecido. */
export function maisParecido(lido: string, conhecidos: readonly string[], tolerancia = 0.25): string {
  const k = chave(lido).toLowerCase();
  if (!k) return "";
  let melhor = "", menor = Infinity;
  for (const c of conhecidos) {
    const kc = chave(c).toLowerCase();
    // lixo lido em volta do nome ("Davi Lacerda o") conta pouco; nome exato sempre ganha
    const d = Math.min(distancia(k, kc), k.includes(kc) && kc.length >= 4 ? 0.5 + (k.length - kc.length) / 4 : Infinity);
    if (d < menor) { menor = d; melhor = c; }
  }
  return melhor && menor <= Math.max(1, chave(melhor).length * tolerancia) ? melhor : limpar(lido);
}

const B32 = /^[ABCDEFGHJKLMNPQRSTUVWXYZ2-9]+$/;
/** Código no formato XXXX-XXXX-XXXX; avisa se tem letra que não existe nos códigos Legitt. */
export function codigoSuspeito(c: string) { return !!c && (!B32.test(c.replace(/-/g, "")) || !/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(c)); }

const ROTULOS: Record<string, keyof Lido> = {
  MATERIAIS: "materiais", CONSERVACAO: "condicao", TITULAR: "titular", VALIDACAO: "codigo",
};
// os títulos das colunas são impressos em maiúsculas; "código de validação" no rodapé não conta
const ehRotulo = (p: Palavra) => chave(p.texto) in ROTULOS && p.texto === p.texto.toUpperCase();
const linhaDeRotulos = (l: Linha) => l.palavras.some(ehRotulo);
const linhaContem = (l: Linha, palavra: string) => l.palavras.some((p) => chave(p.texto) === palavra);

/** Divide as palavras de uma linha de valores pelas colunas dos rótulos acima dela. */
function porColuna(rotulos: Palavra[], linhas: Linha[]) {
  const cols = [...rotulos].sort((a, b) => a.caixa.x0 - b.caixa.x0);
  const out = cols.map(() => [] as string[]);
  for (const l of linhas) for (const p of l.palavras) {
    let k = 0;
    cols.forEach((c, i) => { if (p.caixa.x0 >= c.caixa.x0 - 12) k = i; });
    out[k].push(p.texto);
  }
  return cols.map((c, i) => ({ rotulo: c, valor: limpar(out[i].join(" ")) }));
}

function data(dd: string, mm: string, aaaa: string) {
  const d = Number(dd), m = Number(mm), a = Number(aaaa);
  if (!(d >= 1 && d <= 31 && m >= 1 && m <= 12 && a >= 2000 && a <= 2100)) return "";
  return `${aaaa}-${mm.padStart(2, "0")}-${dd.padStart(2, "0")}`;
}

// ------------------------------------------------------------------ interpretação
/** Transforma as linhas lidas da imagem nos campos do certificado. */
export function interpretar(linhas: Linha[], veredito: Lido["veredito"] = ""): Lido {
  const r: Lido = {
    id: "", codigo: "", veredito, marca: "", modelo: "", categoria: "", materiais: "", condicao: "", titular: "",
    metodo: "", pontos: [], autenticador: "", colaborador: "", emissao: "", validade: "", permanente: false,
  };
  const ordenadas = [...linhas].filter((l) => l.texto.trim()).sort((a, b) => a.caixa.y0 - b.caixa.y0);
  const tudo = ordenadas.map((l) => l.texto).join("\n");
  const TUDO = semAcento(tudo).toUpperCase();

  // número
  const mId = TUDO.match(/L\s*G\s*[A-Z0-9]?\s*T\s*[-–—~_]?\s*(\d{4})\s*[-–—~_]?\s*([A-Z0-9]{6})\b/);
  if (mId) r.id = `LGT-${mId[1]}-${mId[2]}`;

  // marca, modelo e categoria: a linha grande logo abaixo do cabeçalho
  const iCab = ordenadas.findIndex((l) => /CERTIFICADO|LGT/.test(semAcento(l.texto).toUpperCase()));
  if (iCab >= 0) {
    const cab = ordenadas[iCab];
    const perto = ordenadas.slice(iCab + 1).filter((l) => l.caixa.y0 < cab.caixa.y1 + altura(cab.caixa) * 5 && !linhaDeRotulos(l));
    const candidatas = perto.filter((l) => l.palavras.some((p) => altura(p.caixa) > altura(cab.caixa) * 1.6));
    const linha = candidatas.sort((a, b) => (b.caixa.x1 - b.caixa.x0) - (a.caixa.x1 - a.caixa.x0))[0];
    if (linha) {
      const maior = Math.max(...linha.palavras.map((p) => altura(p.caixa)));
      const grandes = linha.palavras.filter((p) => altura(p.caixa) >= maior * 0.78);
      const ultimaGrande = Math.max(...grandes.map((p) => linha.palavras.indexOf(p)));
      const marca = linha.palavras.slice(0, ultimaGrande + 1).map((p) => p.texto).join(" ");
      const resto = linha.palavras.slice(ultimaGrande + 1).map((p) => p.texto).join(" ");
      r.marca = maisParecido(marca.replace(/[|]/g, ""), Object.keys(PRESETS));
      const partes = resto.split(/\s[+*·•\-–—]\s|\s[+*·•]|[+*·•]\s/).map(limpar).filter(Boolean);
      if (partes.length >= 2) { r.modelo = partes.slice(0, -1).join(" "); r.categoria = maisParecido(partes[partes.length - 1], CATEGORIAS); }
      else if (partes.length === 1) {
        const cat = maisParecido(partes[0], CATEGORIAS);
        if (CATEGORIAS.includes(cat)) r.categoria = cat; else r.modelo = partes[0];
      }
    }
  }

  // colunas: MATERIAIS / CONSERVAÇÃO / TITULAR / VALIDAÇÃO
  ordenadas.forEach((l, i) => {
    if (!linhaDeRotulos(l)) return;
    const rotulos = l.palavras.filter(ehRotulo);
    const valores: Linha[] = [];
    for (const v of ordenadas.slice(i + 1)) {
      if (linhaDeRotulos(v) || linhaContem(v, "LAUDO") || valores.length >= 3) break;
      if (v.caixa.y0 > l.caixa.y1 + altura(l.caixa) * 6) break;
      valores.push(v);
    }
    for (const { rotulo, valor } of porColuna(rotulos, valores)) {
      const campo = ROTULOS[chave(rotulo.texto)];
      if (campo === "codigo") { if (valor) r.codigo = valor; }
      else if (campo && !r[campo]) (r[campo] as string) = valor.replace(/\s*—\s*—+\s*$/, "").replace(/\s—{2,}/g, "");
    }
  });

  // código: XXXX-XXXX-XXXX (o da coluna ou o primeiro que aparecer fora do número)
  // o leitor às vezes separa o código em pedaços ("FUVN-P434- 7RAA"): junta antes de conferir
  const normCod = (c: string) => semAcento(c).toUpperCase().replace(/[–—_~]/g, "-").replace(/[^A-Z0-9-]/g, "").replace(/-+/g, "-");
  const mCod = normCod(r.codigo).match(/([A-Z0-9]{4})-?([A-Z0-9]{4})-?([A-Z0-9]{4})/)
    ?? TUDO.replace(/L\s*G\s*[A-Z0-9]?\s*T\s*[-–—~_]?\s*\d{4}\s*[-–—~_]?\s*[A-Z0-9]{6}/g, "").match(/\b([A-Z0-9]{4})\s*[-–—]\s*([A-Z0-9]{4})\s*[-–—]\s*([A-Z0-9]{4})\b/);
  // sem o formato certo, deixa o que foi lido na coluna para a pessoa corrigir olhando a imagem
  r.codigo = mCod ? `${mCod[1]}-${mCod[2]}-${mCod[3]}` : /^[A-Z0-9]{3,6}(-[A-Z0-9]{3,6}){2}$/.test(normCod(r.codigo)) ? normCod(r.codigo) : "";

  // laudo: método e pontos
  const iLaudo = ordenadas.findIndex((l) => linhaContem(l, "LAUDO"));
  if (iLaudo >= 0) {
    const corpo: string[] = [];
    for (const v of ordenadas.slice(iLaudo + 1, iLaudo + 5)) {
      if (/AUTENTICADOR|COLABORADOR/.test(chave(v.texto))) break;
      if (v.caixa.y0 > ordenadas[iLaudo].caixa.y1 + altura(ordenadas[iLaudo].caixa) * 6) break;
      const conf = v.palavras.filter((p) => /[a-zà-ú]{3,}/i.test(p.texto)).length / Math.max(1, v.palavras.length);
      if (conf < 0.5) break;
      corpo.push(v.texto.trim());
    }
    const laudo = limpar(corpo.join(" "));
    const m = laudo.match(/^(.*?)[.]\s*(Verificad[oa]s?|Irregularidades?(?: encontradas?)?)\s*:\s*(.*)$/i);
    if (m) {
      r.metodo = limpar(m[1]);
      r.pontos = m[3].replace(/\.$/, "").split(/,\s*|\s+e\s+/).map(limpar).filter(Boolean);
    } else r.metodo = limpar(laudo.split(/\.(\s|$)/)[0]);
  }

  // pessoas: primeiro procura os nomes da equipe depois do laudo (da esquerda para a direita)
  const depois = ordenadas.slice(Math.max(0, iLaudo));
  for (const l of depois) {
    const k = chave(l.texto);
    const achados = RESPONSAVEIS.map((n) => ({ n, i: k.indexOf(chave(n)) })).filter((x) => x.i >= 0).sort((a, b) => a.i - b.i);
    if (achados.length) { r.autenticador = achados[0].n; r.colaborador = achados[1]?.n ?? ""; break; }
  }
  // senão, os nomes ficam logo acima de AUTENTICADOR / COLABORADOR
  const iPessoas = ordenadas.findIndex((l) => l.palavras.some((p) => /^(AUTENTICADOR|COLABORADOR)/.test(chave(p.texto))));
  if (iPessoas > 0 && !r.autenticador) {
    const rot = ordenadas[iPessoas].palavras.filter((p) => /^(AUTENTICADOR|COLABORADOR)/.test(chave(p.texto)));
    const acima = ordenadas.slice(0, iPessoas).reverse().find((l) => l.caixa.y1 <= ordenadas[iPessoas].caixa.y0 + 6 && /[a-z]{3,}/i.test(l.texto));
    if (acima) {
      for (const { rotulo, valor } of porColuna(rot, [acima])) {
        const nome = maisParecido(valor, RESPONSAVEIS, 0.3);
        const achado = RESPONSAVEIS.find((n) => chave(valor).includes(chave(n))) ?? nome;
        if (/^AUTENTICADOR/.test(chave(rotulo.texto))) r.autenticador = achado; else r.colaborador = achado;
      }
    }
  }

  // datas
  const mEm = TUDO.match(/EMISS[A-Z]?O\s*(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{4})/);
  if (mEm) r.emissao = data(mEm[1], mEm[2], mEm[3]);
  const mVal = TUDO.match(/VALIDADE\s*(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{4})/);
  if (mVal) r.validade = data(mVal[1], mVal[2], mVal[3]);
  else if (/VALIDADE\s*PERMANENTE/.test(TUDO)) r.permanente = true;

  // parecer pelo texto, se a cor não decidiu
  if (!r.veredito) {
    if (/N[A-Z]?O\s*AUT[E-Z]NTICO|INAUT[E-Z]NTICO/.test(TUDO)) r.veredito = "inautentico";
    else if (/AUT[E-Z]NTICO/.test(TUDO.replace(/AUTENTICIDADE|AUTENTICACAO|AUTENTICADOR/g, ""))) r.veredito = "autentico";
  }
  if (r.veredito === "inautentico") r.codigo = "";
  return r;
}

/** Faixa do parecer: verde = autêntico, vermelha = não autêntico (parte de baixo da imagem). */
export function parecerPelaCor(px: Uint8ClampedArray, largura: number, alturaImg: number): Lido["veredito"] {
  let verde = 0, vermelho = 0, total = 0;
  const y0 = Math.floor(alturaImg * 0.7);
  for (let y = y0; y < alturaImg; y += 3) for (let x = 0; x < largura; x += 3) {
    const i = (y * largura + x) * 4, r = px[i], g = px[i + 1], b = px[i + 2];
    total++;
    if (g - r > 30 && g - b > 10) verde++;
    else if (r - g > 40 && r - b > 25) vermelho++;
  }
  if (verde > total * 0.04 && verde > vermelho * 2) return "autentico";
  if (vermelho > total * 0.04 && vermelho > verde * 2) return "inautentico";
  return "";
}

// ------------------------------------------------------------------ no navegador
type Trabalhador = { recognize: (img: HTMLCanvasElement, o: object, s: object) => Promise<{ data: { blocks: Bloco[] | null } }> };
type Bloco = { paragraphs: { lines: { text: string; bbox: Caixa; words: { text: string; bbox: Caixa }[] }[] }[] };
let trabalhador: Promise<Trabalhador> | null = null;

/** Carrega o leitor (uns 5 MB, só na primeira vez; depois fica guardado no aparelho). */
export function prepararLeitor(): Promise<Trabalhador> {
  if (!trabalhador) {
    trabalhador = (async () => {
      const { createWorker } = await import("tesseract.js");
      const base = new URL(`${import.meta.env.BASE_URL}ocr/`, location.href).href;
      return createWorker("por", 1, { workerPath: `${base}worker.min.js`, corePath: base, langPath: base, gzip: true, workerBlobURL: false }) as unknown as Trabalhador;
    })();
    trabalhador.catch(() => { trabalhador = null; });
  }
  return trabalhador;
}

export async function abrirImagem(arquivo: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(arquivo);
  try {
    const img = new Image();
    img.decoding = "async";
    await new Promise<void>((ok, falha) => { img.onload = () => ok(); img.onerror = () => falha(new Error("Não foi possível abrir esta imagem.")); img.src = url; });
    await img.decode().catch(() => undefined);
    return img;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

function emCanvas(img: HTMLImageElement, largura: number) {
  const escala = Math.min(1, largura / img.naturalWidth);
  const cv = document.createElement("canvas");
  cv.width = Math.round(img.naturalWidth * escala);
  cv.height = Math.round(img.naturalHeight * escala);
  const ctx = cv.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.drawImage(img, 0, 0, cv.width, cv.height);
  return { cv, ctx };
}

/** Linhas da faixa colorida do parecer (verde ou vermelha), onde ficam o parecer e as datas. */
export function faixaDoParecer(px: Uint8ClampedArray, largura: number, alturaImg: number): { x0: number; x1: number; y0: number; y1: number } | null {
  const naFaixa = (x: number, y: number) => {
    const i = (y * largura + x) * 4, r = px[i], g = px[i + 1], b = px[i + 2];
    return (g - r > 30 && g - b > 10) || (r - g > 40 && r - b > 25);
  };
  let y0 = -1, y1 = -1;
  for (let y = Math.floor(alturaImg * 0.6); y < alturaImg; y++) {
    let n = 0;
    for (let x = 0; x < largura; x += 4) {
      const i = (y * largura + x) * 4, r = px[i], g = px[i + 1], b = px[i + 2];
      if ((g - r > 30 && g - b > 10) || (r - g > 40 && r - b > 25)) n++;
    }
    if (n > (largura / 4) * 0.5) { if (y0 < 0) y0 = y; y1 = y; }
    else if (y0 >= 0 && y - y1 > 6) break;
  }
  if (y0 < 0 || y1 - y0 <= 20) return null;
  const meio = Math.round((y0 + y1) / 2);
  let x0 = 0, x1 = largura - 1;
  while (x0 < largura - 1 && !naFaixa(x0, meio)) x0++;
  while (x1 > x0 && !naFaixa(x1, meio)) x1--;
  return { x0, x1, y0, y1 };
}

function linhasDe(data: { blocks: Bloco[] | null }, dx = 0, dy = 0, escala = 1): Linha[] {
  const ajuste = (c: Caixa): Caixa => ({ x0: dx + c.x0 / escala, x1: dx + c.x1 / escala, y0: dy + c.y0 / escala, y1: dy + c.y1 / escala });
  const out: Linha[] = [];
  for (const b of data.blocks ?? []) for (const p of b.paragraphs) for (const l of p.lines) {
    out.push({ texto: l.text, caixa: ajuste(l.bbox), palavras: l.words.map((x) => ({ texto: x.text, caixa: ajuste(x.bbox) })) });
  }
  return out;
}

/** Lê a imagem de um certificado antigo e devolve os campos que conseguiu reconhecer. */
export async function lerCertificado(img: HTMLImageElement): Promise<Lido> {
  const { cv, ctx } = emCanvas(img, 1080);
  const px = ctx.getImageData(0, 0, cv.width, cv.height).data;
  const cor = parecerPelaCor(px, cv.width, cv.height);
  const w = await prepararLeitor();
  const { data } = await w.recognize(cv, {}, { blocks: true, text: false });
  const linhas = linhasDe(data);
  // segunda leitura só das datas, na metade direita da faixa: letras brancas viram pretas
  const faixa = faixaDoParecer(px, cv.width, cv.height);
  if (faixa) {
    const esc = 2, alt = faixa.y1 - faixa.y0 + 1;
    const x0 = Math.round(faixa.x0 + (faixa.x1 - faixa.x0) * 0.5) , larg = faixa.x1 - 4 - x0;
    const f = document.createElement("canvas");
    f.width = larg * esc; f.height = alt * esc;
    const fx = f.getContext("2d", { willReadFrequently: true })!;
    fx.imageSmoothingQuality = "high";
    fx.drawImage(cv, x0, faixa.y0, larg, alt, 0, 0, f.width, f.height);
    const d = fx.getImageData(0, 0, f.width, f.height);
    for (let i = 0; i < d.data.length; i += 4) {
      const lum = 0.299 * d.data[i] + 0.587 * d.data[i + 1] + 0.114 * d.data[i + 2];
      const v = lum > 150 ? 0 : 255;
      d.data[i] = d.data[i + 1] = d.data[i + 2] = v;
    }
    fx.putImageData(d, 0, 0);
    const { data: df } = await w.recognize(f, {}, { blocks: true, text: false });
    linhas.push(...linhasDe(df, x0, faixa.y0, esc));
  }
  return interpretar(linhas, cor);
}

/** Versão para guardar no portal: JPEG, no máximo 1600 px, mantendo a proporção. */
export async function imagemDaGaleriaParaGuardar(img: HTMLImageElement): Promise<{ blob: Blob; dataUrl: string }> {
  const { cv } = emCanvas(img, 1600);
  const maxLado = Math.max(cv.width, cv.height);
  let alvo = cv;
  if (maxLado > 1600) {
    const e = 1600 / maxLado;
    alvo = document.createElement("canvas");
    alvo.width = Math.round(cv.width * e); alvo.height = Math.round(cv.height * e);
    alvo.getContext("2d")!.drawImage(cv, 0, 0, alvo.width, alvo.height);
  }
  for (const q of [0.88, 0.8, 0.7, 0.6]) {
    const blob = await new Promise<Blob | null>((ok) => alvo.toBlob(ok, "image/jpeg", q));
    if (blob && blob.size <= 1_900_000) return { blob, dataUrl: alvo.toDataURL("image/jpeg", q) };
  }
  throw new Error("A imagem ficou grande demais. Tente uma captura de tela menor.");
}
