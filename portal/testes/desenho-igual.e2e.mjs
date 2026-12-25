// Os certificados trazidos do aplicativo antigo saem exatamente como lá?
// (Fora o QR: o do aplicativo antigo tinha um defeito de leitura, corrigido aqui.)
// Desenha os mesmos certificados nos dois, no mesmo navegador, e compara a imagem.
// Uso: APP=http://127.0.0.1:8765/ PORTAL=http://127.0.0.1:5173/legitt/portal/ node testes/desenho-igual.e2e.mjs
import { chromium } from "playwright";

const APP = process.env.APP ?? "http://127.0.0.1:8765/";
const PORTAL = process.env.PORTAL ?? "http://127.0.0.1:5173/legitt/portal/";
const b = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });

// Fotos sintéticas, iguais nos dois lados
const fotosJs = `(() => { const out = []; for (let i = 0; i < 4; i++) { const c = document.createElement("canvas"); c.width = 800; c.height = 600;
  const x = c.getContext("2d"); const g = x.createLinearGradient(0, 0, 800, 600); g.addColorStop(0, ["#c33","#3a7","#36c","#aa3"][i]); g.addColorStop(1, "#222");
  x.fillStyle = g; x.fillRect(0, 0, 800, 600); x.fillStyle = "#fff"; x.font = "80px sans-serif"; x.fillText("FOTO " + (i + 1), 200, 320);
  out.push({ src: c.toDataURL("image/jpeg", 0.9), legenda: i === 1 ? "Etiqueta interna" : "" }); } return out; })()`;

const casos = [
  { id: "LGT-2026-TESTE1", marca: "Louis Vuitton", modelo: "Premium", categoria: "Bolsa", materiais: "Couro", condicao: "Novo, sem uso",
    titular: "Cliente de Teste", metodo: "Análise digital por fotografias", pontos: ["costura", "etiqueta interna", "logotipo"],
    observacoes: "Peça conferida com referência.", autenticador: "Davi Lacerda", colaborador: "João Vitor Morais", veredito: "autentico",
    anterior: "", emissao: "2026-12-24", validade: "2027-06-24", marcaDagua: true, link: "", versao: 2,
    sig: "a1".repeat(32), cifra: "b2".repeat(32), comFotos: true },
  { id: "LGT-2026-TESTE2", marca: "Nike", modelo: "", categoria: "Tênis", titular: "Outro Cliente", metodo: "Análise digital em alta resolução",
    pontos: ["costura irregular", "etiqueta divergente"], observacoes: "", autenticador: "João Vitor Morais", veredito: "inautentico",
    emissao: "2026-12-24", validade: "", marcaDagua: true, link: "", versao: 2, sig: "c3".repeat(32), cifra: "d4".repeat(32), comFotos: true },
  { id: "LGT-2025-ANTIGO", marca: "Osklen", categoria: "Camiseta", titular: "Cliente Antigo", autenticador: "Davi Lacerda", veredito: "autentico",
    emissao: "2025-03-01", validade: "2025-09-01", versao: 1, sig: "e5".repeat(32), link: "", comFotos: false },
];

async function desenhar(url, comoPortal) {
  const p = await b.newPage();
  await p.goto(url);
  await p.waitForTimeout(1500);
  const r = await p.evaluate(async ({ casos, fotosJs, comoPortal }) => {
    const fotos = eval(fotosJs);
    const mod = comoPortal ? await import("./src/certificado/desenho.js") : { gerarImagem };
    const out = [];
    for (const c of casos) out.push(await mod.gerarImagem({ ...c, fotos: c.comFotos ? fotos : [] }, new Map()));
    return out;
  }, { casos, fotosJs, comoPortal });
  await p.close();
  return r;
}

const doApp = await desenhar(APP, false);
const doPortal = await desenhar(PORTAL, true);
let falhas = 0;
casos.forEach((c, i) => {
  const igual = doApp[i] === doPortal[i];
  if (!igual) falhas++;
  console.log(`${igual ? "ok   " : "FALHA"} ${c.id}: ${igual ? "idêntico ao aplicativo" : "diferente"} (${Math.round(doApp[i].length / 1024)} KB)`);
});
await b.close();
console.log(`\n${casos.length - falhas} ok, ${falhas} falha(s)`);
process.exit(falhas ? 1 : 0);
