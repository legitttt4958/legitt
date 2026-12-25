// Desenho dos certificados novos: mais alto, com cifra e QR lado a lado.
// A altura acompanha o conteúdo, então nenhum texto é cortado.
// O desenho anterior (desenho.js) continua valendo para os certificados do aplicativo antigo.
import { SITE } from "../site/endereco";
import { LOGO_ALTURA, LOGO_DESENHO, LOGO_LARGURA } from "../marca/Logo";
import {
  DPR, HAIR, IMG_W, INK, MUTED, PAPER, VEREDITOS, carregarImg, cifraNoCanvas, cobrir, codigoDaAssinatura, fmtData,
  glifoInstagram, hexParaBytes, qrMatriz, textoEspacado, type CertDesenho,
} from "./desenho";

type Ctx = CanvasRenderingContext2D;
const ALTURA_MINIMA = 1620;
const P = 64;
const LARGURA = IMG_W - P * 2;
const SELOS = 165; // cifra e QR têm o mesmo tamanho

/** A letra da Legitt, embutida no aplicativo: o certificado sai igual em qualquer aparelho. */
const fonte = (tam: number, peso: 400 | 500 = 400) => `${peso} ${tam}px Poppins, sans-serif`;

/** A logo oficial, no mesmo desenho vetorial do aplicativo e do site. */
const logoLargura = (altura: number) => (altura * LOGO_LARGURA) / LOGO_ALTURA;
function logo(ctx: Ctx, x: number, y: number, altura: number, cor: string, alpha = 1) {
  const e = altura / LOGO_ALTURA;
  ctx.save();
  ctx.globalAlpha = alpha; ctx.fillStyle = cor;
  ctx.translate(x, y); ctx.scale(e, e);
  ctx.translate(-824.186258, 3195.018671); ctx.scale(1, -1); // o mesmo de LOGO_TRANSFORMACAO
  ctx.fill(new Path2D(LOGO_DESENHO));
  ctx.restore();
}

/** Rótulo em maiúsculas espaçadas que nunca passa da largura. */
function rotulo(ctx: Ctx, t: string, x: number, y: number, largura: number, corpo: number) {
  let tam = corpo, espaco = 3.4;
  const medir = () => { ctx.font = fonte(tam); return ctx.measureText(t).width + espaco * (t.length - 1); };
  while (medir() > largura && tam > 11) { if (espaco > 0.8) espaco -= 0.4; else tam -= 0.5; }
  textoEspacado(ctx, t, x, y, espaco);
}

/** O que o QR abre: o site público, já com o resultado. "Não autêntico" não tem código: vai só o número. */
export function linkDoQr(c: { id: string; veredito?: string; sig?: string | null }): string {
  if (c.veredito === "inautentico") return `${SITE}#/${c.id}`;
  const codigo = c.sig ? codigoDaAssinatura(hexParaBytes(c.sig)) : "";
  return codigo ? `${SITE}#/${c.id}/${codigo.replace(/-/g, "")}` : "";
}

/** Quebra o texto na largura, sem perder nada (palavra maior que a linha é dividida). */
function linhas(ctx: Ctx, texto: string, largura: number): string[] {
  const out: string[] = [];
  let atual = "";
  for (let p of texto.split(/\s+/).filter(Boolean)) {
    if (atual && ctx.measureText(`${atual} ${p}`).width <= largura) { atual += ` ${p}`; continue; }
    if (atual) out.push(atual);
    while (ctx.measureText(p).width > largura && p.length > 1) {
      let n = p.length - 1;
      while (n > 1 && ctx.measureText(p.slice(0, n)).width > largura) n--;
      out.push(p.slice(0, n)); p = p.slice(n);
    }
    atual = p;
  }
  if (atual) out.push(atual);
  return out;
}

function qr(ctx: Ctx, link: string, x: number, y: number, lado: number) {
  const r = qrMatriz(link);
  if (!r) return;
  const passo = Math.floor((lado * DPR) / r.n) / DPR; // pontos inteiros: bordas nítidas para a câmera
  const x0 = Math.round(x + (lado - passo * r.n) / 2), y0 = Math.round(y + (lado - passo * r.n) / 2);
  const borda = passo * 4;
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(x0 - borda, y0 - borda, passo * r.n + borda * 2, passo * r.n + borda * 2);
  ctx.fillStyle = INK;
  r.m.forEach((linha, i) => linha.forEach((v, j) => { if (v) ctx.fillRect(x0 + j * passo, y0 + i * passo, passo, passo); }));
}

/** Imagem do certificado novo (2160 de largura). */
export async function imagemDoCertificado(c: CertDesenho, cache: Map<string, unknown> = new Map()): Promise<string> {
  await Promise.all(([400, 500] as const).map((p) => document.fonts.load(fonte(30, p)).catch(() => undefined)));
  const todas = await Promise.all((c.fotos ?? []).map(async (f) => ({ f, img: await carregarImg(f.src, cache) })));
  const fotos = todas.filter((x): x is { f: typeof x.f; img: HTMLImageElement } => Boolean(x.img));
  const cv = document.createElement("canvas");
  const ctx = cv.getContext("2d")!;
  const v = VEREDITOS[c.veredito === "inautentico" ? "inautentico" : "autentico"];
  const negativo = c.veredito === "inautentico";
  const previa = !c.sig;

  // ---- medidas
  ctx.font = fonte(64, 500);
  const marca = linhas(ctx, c.marca?.trim() || "Marca não informada", LARGURA);
  ctx.font = fonte(32);
  const peca = linhas(ctx, [c.modelo, c.categoria].map((t) => t?.trim()).filter(Boolean).join(" · "), LARGURA);
  const topoFotos = 212 + marca.length * 76 + peca.length * 42 + 36;

  const n = fotos.length;
  const colunas = n <= 3 ? Math.max(n, 1) : n === 4 ? 2 : 3;
  const fileirasFoto = n === 0 ? 0 : n <= 3 ? 1 : 2;
  const legenda = fotos.some((x) => x.f.legenda?.trim()) ? 32 : 0;
  const vao = 16;
  const fotoW = (LARGURA - (colunas - 1) * vao) / colunas;
  let fotoH = [0, 540, 540, 440, 330, 330, 330][n] ?? 330;

  const dados = ([
    ["Titular", c.titular], ["Materiais", c.materiais], ["Conservação", c.condicao],
    ["Validação", negativo ? "" : previa ? "XXXX-XXXX-XXXX" : codigoDaAssinatura(hexParaBytes(c.sig!))],
    ["Transferido de", c.anterior],
  ] as [string, string | undefined][]).filter(([, t]) => t?.trim()) as [string, string][];
  const porFileira = dados.length === 4 ? 2 : 3;
  const nCols = Math.min(dados.length || 1, porFileira);
  const entre = 40;
  const colW = (LARGURA - (nCols - 1) * entre) / nCols;
  ctx.font = fonte(29);
  const fileiras: { rotulo: string; linhas: string[] }[][] = [];
  for (let i = 0; i < dados.length; i += porFileira) fileiras.push(dados.slice(i, i + porFileira).map(([rotulo, t]) => ({ rotulo, linhas: linhas(ctx, t, colW) })));
  const alturas = fileiras.map((f) => 72 + Math.max(...f.map((x) => x.linhas.length)) * 38 + 18);
  const dadosH = alturas.reduce((a, b) => a + b, 0);

  const texto = [
    c.metodo?.trim() ? c.metodo.trim().replace(/\.?$/, ".") : "",
    c.pontos?.length ? `${negativo ? "Irregularidades" : "Verificados"}: ${c.pontos.join(", ")}.` : "",
    c.observacoes?.trim() ?? "",
  ].filter(Boolean).join(" ");
  ctx.font = fonte(27);
  const laudo = linhas(ctx, texto, LARGURA);
  const laudoH = laudo.length ? 36 + 60 + laudo.length * 42 : 0;

  const blocoH = 44 + SELOS + 64; // assinaturas à esquerda, cifra e QR à direita
  const faixaH = 124, rodapeH = 92;
  const fotosH = () => (n ? fileirasFoto * (fotoH + legenda) + (fileirasFoto - 1) * vao + 40 : 20);
  let H = topoFotos + fotosH() + dadosH + laudoH + blocoH + faixaH + rodapeH;
  if (H < ALTURA_MINIMA) {
    // sobrou espaço: as fotos crescem
    if (n) fotoH += Math.floor((ALTURA_MINIMA - H) / fileirasFoto);
    H = n ? topoFotos + fotosH() + dadosH + laudoH + blocoH + faixaH + rodapeH : H;
  }
  H = Math.ceil(H);

  cv.width = IMG_W * DPR; cv.height = H * DPR;
  ctx.scale(DPR, DPR);
  ctx.fillStyle = PAPER; ctx.fillRect(0, 0, IMG_W, H);
  ctx.textBaseline = "alphabetic"; ctx.textAlign = "left";

  // ---- cabeçalho
  logo(ctx, P, 60, 62, INK);
  ctx.fillStyle = INK; ctx.font = fonte(28, 500);
  textoEspacado(ctx, c.id, IMG_W - P, 104, 1.6, "right");
  ctx.font = fonte(19); ctx.fillStyle = MUTED;
  textoEspacado(ctx, "CERTIFICADO DE AUTENTICIDADE", P, 158, 5.5);
  ctx.fillStyle = INK; ctx.fillRect(P, 180, LARGURA, 3);

  // ---- peça
  let y = 212;
  ctx.font = fonte(64, 500);
  marca.forEach((l) => { y += 76; ctx.fillText(l, P, y - 14); });
  ctx.font = fonte(32); ctx.fillStyle = MUTED;
  peca.forEach((l) => { y += 42; ctx.fillText(l, P, y - 4); });

  // ---- fotos
  y = topoFotos;
  fotos.forEach(({ f, img }, i) => {
    const naUltima = Math.floor(i / colunas) === fileirasFoto - 1;
    const nesta = naUltima ? n - colunas * (fileirasFoto - 1) : colunas;
    const w = (LARGURA - (nesta - 1) * vao) / nesta; // cinco fotos: a fileira de baixo também preenche a largura
    const x = P + (i % colunas) * (w + vao);
    const yy = y + Math.floor(i / colunas) * (fotoH + legenda + vao);
    cobrir(ctx, img, x, yy, w, fotoH);
    ctx.strokeStyle = HAIR; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, yy + 0.5, w - 1, fotoH - 1);
    if (c.marcaDagua !== false) {
      const alt = Math.min(fotoW * 0.13, fotoH * 0.24);
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,.4)"; ctx.shadowBlur = 6; ctx.shadowOffsetY = 2;
      logo(ctx, x + (w - logoLargura(alt)) / 2, yy + (fotoH - alt) / 2, alt, "#FFFFFF", 0.55);
      ctx.restore();
    }
    if (f.legenda?.trim()) {
      ctx.font = fonte(18); ctx.fillStyle = MUTED;
      const [l, ...resto] = linhas(ctx, f.legenda.trim(), w - 14);
      ctx.fillText(resto.length ? `${l}…` : l, x, yy + fotoH + 24);
    }
  });
  y += fotosH();

  // ---- dados
  if (dados.length) { ctx.fillStyle = INK; ctx.fillRect(P, y, LARGURA, 2); }
  fileiras.forEach((fileira, k) => {
    if (k) { ctx.fillStyle = HAIR; ctx.fillRect(P, y, LARGURA, 1); }
    fileira.forEach((d, i) => {
      const x = P + i * (colW + entre);
      if (i) { ctx.fillStyle = HAIR; ctx.fillRect(x - entre / 2, y + 22, 1, alturas[k] - 40); }
      ctx.fillStyle = MUTED;
      rotulo(ctx, d.rotulo.toUpperCase(), x, y + 40, colW, 18);
      ctx.fillStyle = INK; ctx.font = fonte(29);
      d.linhas.forEach((l, j) => ctx.fillText(l, x, y + 82 + j * 38));
    });
    y += alturas[k];
  });

  // ---- laudo
  if (laudo.length) {
    if (dados.length) { ctx.fillStyle = HAIR; ctx.fillRect(P, y, LARGURA, 1); }
    ctx.fillStyle = MUTED; ctx.font = fonte(19);
    textoEspacado(ctx, "LAUDO DE AUTENTICAÇÃO", P, y + 40, 4);
    ctx.fillStyle = "#333330"; ctx.font = fonte(27);
    laudo.forEach((l, i) => ctx.fillText(l, P, y + 84 + i * 42));
    y += laudoH;
  }

  // ---- conferência: assinaturas | cifra | QR
  ctx.fillStyle = HAIR; ctx.fillRect(P, y, LARGURA, 1);
  const topo = y + 44;
  const link = previa ? SITE : linkDoQr(c);
  const rotuloSelo = (t: string, centro: number) => {
    ctx.fillStyle = MUTED; ctx.font = fonte(15);
    textoEspacado(ctx, t, centro, topo + SELOS + 32, 2.4, "center");
  };
  const xQr = IMG_W - P - SELOS;
  const xCifra = link ? xQr - 52 - SELOS : xQr;
  if (link) { qr(ctx, link, xQr, topo, SELOS); rotuloSelo("CONFIRA", xQr + SELOS / 2); }
  if (c.cifra) cifraNoCanvas(ctx, hexParaBytes(c.cifra), xCifra + SELOS / 2, topo + SELOS / 2, SELOS / 2 / 0.975, INK);
  else {
    ctx.strokeStyle = HAIR; ctx.lineWidth = 2; ctx.beginPath();
    ctx.arc(xCifra + SELOS / 2, topo + SELOS / 2, SELOS / 2 - 1, 0, Math.PI * 2); ctx.stroke();
  }
  rotuloSelo("CIFRA LEGITT", xCifra + SELOS / 2);

  const assinaturas = [["Autenticador", c.autenticador], ...(c.colaborador?.trim() ? [["Colaborador", c.colaborador]] : [])] as [string, string | undefined][];
  const assW = xCifra - 60 - P;
  const passoAss = SELOS / 2 + 14;
  const inicioAss = assinaturas.length === 1 ? topo + SELOS / 2 - 18 : topo + 26;
  assinaturas.forEach(([papel, nome], i) => {
    const yy = inicioAss + i * passoAss;
    let corpo = 32;
    ctx.fillStyle = INK; ctx.font = fonte(corpo);
    while (corpo > 18 && ctx.measureText(nome || "—").width > assW) ctx.font = fonte(--corpo);
    ctx.fillText(nome || "—", P, yy);
    ctx.fillStyle = HAIR; ctx.fillRect(P, yy + 14, assW, 1.5);
    ctx.fillStyle = MUTED;
    rotulo(ctx, papel.toUpperCase(), P, yy + 40, assW, 16);
  });
  y += blocoH;

  // ---- parecer
  ctx.fillStyle = v.cor; ctx.fillRect(P, y, LARGURA, faixaH);
  ctx.fillStyle = "#FFFFFF"; ctx.font = fonte(60, 500); ctx.textBaseline = "middle";
  ctx.fillText(v.curto, P + 34, y + faixaH / 2 + 3);
  ctx.font = fonte(23); ctx.textAlign = "right"; ctx.globalAlpha = 0.9;
  ctx.fillText(`EMISSÃO ${fmtData(c.emissao ?? "")}`, IMG_W - P - 34, y + faixaH / 2 - 17);
  ctx.fillText(`VALIDADE ${c.validade ? fmtData(c.validade) : "PERMANENTE"}`, IMG_W - P - 34, y + faixaH / 2 + 19);
  ctx.globalAlpha = 1; ctx.textBaseline = "alphabetic"; ctx.textAlign = "left";

  // ---- rodapé
  const yRod = y + faixaH + 44;
  glifoInstagram(ctx, P, yRod - 19, 22, MUTED);
  ctx.fillStyle = MUTED; ctx.font = fonte(20);
  ctx.fillText("@legitt.br", P + 32, yRod);
  ctx.textAlign = "right"; ctx.font = fonte(20);
  const site = SITE.replace(/^https:\/\/|\/$/g, "");
  ctx.fillText(link ? `Aponte a câmera para o QR ou confira em ${site}` : `Confira em ${site}`, IMG_W - P, yRod);
  ctx.textAlign = "left";

  ctx.strokeStyle = HAIR; ctx.lineWidth = 1; ctx.strokeRect(20.5, 20.5, IMG_W - 41, H - 41);
  return cv.toDataURL("image/jpeg", 0.92);
}
