// Trazer certificados antigos pela galeria (imagens), contra o Supabase local.
// As imagens de teste são desenhadas na hora, com dados fictícios.
// Opcional: ANTIGAS=pasta com imagens reais e GABARITO=json legitt-importacao-1 (fora do repositório),
// só para medir a leitura; nada delas é salvo.
// Uso: npx supabase start; npm run dev; node testes/galeria.e2e.mjs
import { chromium } from "playwright";
import { execSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { codigoDaAssinatura } from "../src/certificado/desenho.js";

const BASE = process.env.BASE || "http://127.0.0.1:5173/legitt/portal/";
const st = JSON.parse(execSync("npx supabase status -o json", { stdio: ["ignore", "pipe", "ignore"] }).toString());
const adm = createClient(st.API_URL, st.SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const sql = (q) => execSync(`docker exec -i supabase_db_portal-legitt psql -U postgres -d postgres -tA`, { input: q }).toString().trim();
const FOTOS = process.env.FOTOS || "";
let ok = 0, falhas = 0;
const conferir = (c, t) => { if (c) { ok++; console.log("  ok  ", t); } else { falhas++; console.log("  FALHOU", t); } };
const valor = (p, rotulo) => p.getByLabel(rotulo, { exact: true }).inputValue();

const SIG_A = "5a".repeat(32), SIG_B = "c4".repeat(32);
const CASOS = [
  { id: "LGT-2025-GALXA7", veredito: "autentico", marca: "Louis Vuitton", modelo: "Speedy 30", categoria: "Bolsa", materiais: "Canvas", condicao: "Bom — sinais leves de uso",
    titular: "Cliente Galeria Um", metodo: "Análise digital por fotografias", pontos: ["costura", "logotipo"], autenticador: "Davi Lacerda", colaborador: "João Vitor Morais",
    emissao: "2025-11-03", validade: "2026-05-03", marcaDagua: true, link: "", versao: 2, sig: SIG_A, cifra: "77".repeat(32) },
  { id: "LGT-2025-GALXB8", veredito: "inautentico", marca: "Nike", modelo: "Dunk Low", categoria: "Tênis", materiais: "", condicao: "",
    titular: "Cliente Galeria Dois", metodo: "Análise digital em alta resolução", pontos: ["costura irregular", "etiqueta divergente"], autenticador: "João Vitor Morais", colaborador: "",
    emissao: "2025-12-15", validade: "", marcaDagua: true, link: "", versao: 2, sig: SIG_B, cifra: "88".repeat(32) },
];

try {
  execSync("npx supabase db reset", { stdio: "ignore" });
  await adm.auth.admin.createUser({ email: "davi@teste.legitt", password: "senha-do-davi-123", email_confirm: true, user_metadata: { nome: "Davi Lacerda" } });
  const nav = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
  const ctx = await nav.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const p = await ctx.newPage();
  const erros = [];
  p.on("pageerror", (e) => erros.push(e.message));
  await p.goto(BASE);
  await p.getByLabel("E-mail").fill("davi@teste.legitt");
  await p.getByLabel("Senha").fill("senha-do-davi-123");
  await p.getByRole("button", { name: "Entrar" }).click();
  await p.getByRole("heading", { name: /Olá, Davi/ }).waitFor();

  // imagens fictícias com o desenho do certificado (fotos coloridas de mentira)
  // desenhadas pelo código do portal no servidor de desenvolvimento (funciona também quando BASE é a versão pronta)
  const gerador = await ctx.newPage();
  await gerador.goto("http://127.0.0.1:5173/legitt/portal/");
  const imagens = await gerador.evaluate(async (casos) => {
    const { gerarImagem } = await import("/legitt/portal/src/certificado/desenho.js");
    const foto = (cor) => { const c = document.createElement("canvas"); c.width = 600; c.height = 450; const x = c.getContext("2d"); x.fillStyle = cor; x.fillRect(0, 0, 600, 450); return c.toDataURL("image/jpeg"); };
    const out = [];
    for (const c of casos) out.push(await gerarImagem({ ...c, fotos: [{ src: foto("#887766"), legenda: "" }, { src: foto("#445566"), legenda: "" }] }, new Map()));
    return out;
  }, CASOS);
  await gerador.close();
  const arquivo = (i) => ({ name: `IMG_000${i + 1}.jpg`, mimeType: "image/jpeg", buffer: Buffer.from(imagens[i].split(",")[1], "base64") });

  console.log("\nEntrada pela aba Autenticações");
  await p.goto(BASE + "#/autenticacoes");
  await p.getByRole("link", { name: "Trazer da galeria" }).click();
  await p.getByRole("heading", { name: "Trazer da galeria" }).waitFor();
  conferir(true, "botão Trazer da galeria abre a tela");
  await p.locator('input[type="file"][accept="image/*"]').setInputFiles([arquivo(0), arquivo(1)]);

  console.log("\nPrimeira imagem (autêntico)");
  await p.getByText("Lido automaticamente.").waitFor({ timeout: 90000 });
  const a = CASOS[0];
  conferir(await valor(p, "Número") === a.id, `número lido: ${await valor(p, "Número")}`);
  conferir(await valor(p, "Código de validação") === codigoDaAssinatura(Uint8Array.from(Buffer.from(SIG_A, "hex"))), `código lido: ${await valor(p, "Código de validação")}`);
  conferir(await p.getByRole("radio", { name: "Autêntico", exact: true }).getAttribute("aria-checked") === "true", "parecer autêntico (faixa verde)");
  conferir(await valor(p, "Marca") === a.marca, `marca: ${await valor(p, "Marca")}`);
  conferir(await valor(p, "Titular") === a.titular, `titular: ${await valor(p, "Titular")}`);
  conferir(await valor(p, "Emissão") === a.emissao && await p.getByLabel("Validade").count() === 0, "data de emissão lida; validade não é mais perguntada");
  conferir(await p.getByLabel("Autenticador").inputValue() === a.autenticador, "autenticador");
  await p.getByLabel("Modelo", { exact: true }).fill(a.modelo); // conferência: corrige se precisar
  if (FOTOS) await p.screenshot({ path: `${FOTOS}/galeria-conferir.png` });
  await p.getByRole("button", { name: /^Salvar/ }).click();

  console.log("\nSegunda imagem (não autêntico)");
  await p.getByText("Imagem 2 de 2").waitFor();
  await p.getByText("Lido automaticamente.").waitFor({ timeout: 90000 });
  const b = CASOS[1];
  conferir(await valor(p, "Número") === b.id, `número lido: ${await valor(p, "Número")}`);
  conferir(await p.getByRole("radio", { name: "Não autêntico" }).getAttribute("aria-checked") === "true", "parecer não autêntico (faixa vermelha)");
  conferir(await p.getByLabel("Código de validação").count() === 0, "não autêntico não pede código");
  conferir(await valor(p, "Marca") === b.marca, `marca: ${await valor(p, "Marca")}`);
  conferir(await valor(p, "Emissão") === b.emissao, "data de emissão");
  await p.getByRole("button", { name: /^Salvar/ }).click();
  await p.getByRole("heading", { name: "Pronto" }).waitFor();
  conferir(await p.getByText("2 certificado(s) trazido(s) da galeria.").isVisible(), "resumo: 2 trazidos");
  if (FOTOS) await p.screenshot({ path: `${FOTOS}/galeria-pronto.png` });

  console.log("\nNo banco");
  conferir(sql(`select count(*) from certificados where origem='importado' and dados->>'fonte'='galeria'`) === "2", "2 certificados marcados como vindos da galeria");
  conferir(sql(`select codigo from certificados where id='${a.id}'`) === codigoDaAssinatura(Uint8Array.from(Buffer.from(SIG_A, "hex"))), "código guardado igual ao impresso");
  conferir(sql(`select codigo is null from certificados where id='${b.id}'`) === "t", "não autêntico sem código");
  conferir(sql("select count(*) from storage.objects where bucket_id='certificados'") === "2", "as 2 imagens guardadas");
  conferir(sql("select count(*) from registro where acao='certificado.importar'") === "2", "cada importação registrada no histórico");

  console.log("\nDetalhe e PDF");
  await p.goto(BASE + "#/autenticacoes?id=" + a.id);
  await p.getByRole("dialog").locator("img").waitFor();
  const [dl] = await Promise.all([p.waitForEvent("download"), p.getByRole("dialog").getByRole("button", { name: "Baixar PDF", exact: true }).click()]);
  const pdf = readFileSync(await dl.path());
  conferir(pdf.subarray(0, 5).toString() === "%PDF-", "PDF baixado a partir da imagem da galeria");
  await p.keyboard.press("Escape");

  console.log("\nMesma imagem de novo");
  await p.goto(BASE + "#/autenticacoes?galeria=1");
  await p.locator('input[type="file"][accept="image/*"]').setInputFiles([arquivo(0)]);
  await p.getByText("Lido automaticamente.").waitFor({ timeout: 90000 });
  await p.locator(".faixa", { hasText: "Este número já está no aplicativo." }).waitFor();
  conferir(await p.getByRole("button", { name: /^Salvar/ }).isDisabled(), "número repetido: avisa e não deixa salvar de novo");
  await p.getByRole("button", { name: "Pular esta imagem" }).click();
  await p.getByRole("heading", { name: "Pronto" }).waitFor();
  conferir(sql("select count(*) from certificados") === "2", "continua com 2 certificados");

  console.log("\nEditar e apagar");
  const d = p.getByRole("dialog");
  await p.goto(BASE + "#/autenticacoes?id=" + a.id);
  await d.locator("img").waitFor();
  conferir(await d.getByText("Permanente").isVisible(), "validade permanente no trazido");
  await d.getByRole("button", { name: "Editar dados" }).click();
  conferir(await d.getByRole("button", { name: "Salvar correção" }).isDisabled(), "sem mudança não há o que salvar");
  await d.getByLabel("Titular").fill("Nome Corrigido");
  await d.getByLabel("Número").fill("LGT-2025-CORR01");
  if (FOTOS) await p.screenshot({ path: `${FOTOS}/editar.png`, fullPage: true });
  await d.getByRole("button", { name: "Salvar correção" }).click();
  await p.getByRole("dialog", { name: "LGT-2025-CORR01" }).locator("img").waitFor();
  conferir(await d.getByText("Nome Corrigido", { exact: true }).isVisible(), "titular e número corrigidos, com a imagem junto");
  conferir(sql("select titular from certificados where id='LGT-2025-CORR01'") === "Nome Corrigido", "correção gravada no banco");
  await p.setViewportSize({ width: 375, height: 800 });
  await d.getByRole("button", { name: "Editar dados" }).click();
  conferir(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll("[role=dialog] *")].every((e) => e.getBoundingClientRect().right <= innerWidth + 1)), "editar cabe no celular");
  if (FOTOS) { await d.getByLabel("Número").scrollIntoViewIfNeeded(); await p.screenshot({ path: `${FOTOS}/editar-celular.png` }); }
  await d.getByRole("button", { name: "Cancelar" }).click();
  await p.setViewportSize({ width: 1280, height: 900 });
  await d.getByRole("button", { name: "Apagar", exact: true }).click();
  if (FOTOS) await p.screenshot({ path: `${FOTOS}/apagar.png` });
  await d.getByRole("button", { name: "Cancelar" }).click();
  conferir(sql("select count(*) from certificados") === "2", "cancelar não apaga");
  await d.getByRole("button", { name: "Apagar", exact: true }).click();
  await d.getByRole("button", { name: "Apagar de vez" }).click();
  await d.waitFor({ state: "detached" });
  conferir(sql("select count(*) from certificados") === "1", "apagado do banco");
  conferir(sql("select count(*) from storage.objects where bucket_id='certificados'") === "1", "imagem apagada junto");
  conferir(await p.getByText("LGT-2025-CORR01", { exact: true }).count() === 0, "saiu da lista");

  // leitura das imagens antigas reais (só mede; não salva nada)
  if (process.env.ANTIGAS && process.env.GABARITO) {
    console.log("\nLeitura das imagens antigas reais (não salva)");
    const gab = Object.fromEntries(JSON.parse(readFileSync(process.env.GABARITO, "utf8")).certificados.map((c) => [c.id, c]));
    const arqs = readdirSync(process.env.ANTIGAS).filter((f) => /\.(jpe?g|png)$/i.test(f));
    await p.goto(BASE + "#/autenticacoes?galeria=1"); await p.reload();
    await p.locator('input[type="file"][accept="image/*"]').setInputFiles(arqs.map((f) => join(process.env.ANTIGAS, f)));
    let certos = 0, total = 0;
    for (let i = 0; i < arqs.length; i++) {
      await p.getByText(`Imagem ${i + 1} de ${arqs.length}`).waitFor();
      await p.getByText(/Lido automaticamente|Preencha/).first().waitFor({ timeout: 90000 });
      const id = await valor(p, "Número");
      const g = gab[id];
      if (!g) { console.log(`   ${arqs[i]}: ${id} (sem gabarito)`); await p.getByRole("button", { name: "Pular esta imagem" }).click(); continue; }
      const campos = { "Número": g.id, "Código de validação": g.codigo, "Marca": g.marca, "Titular": g.titular, "Emissão": g.emissao };
      const erradas = [];
      for (const [rot, esperado] of Object.entries(campos)) { total++; const v = await valor(p, rot); if (v === esperado) certos++; else erradas.push(`${rot}: "${v}" ≠ "${esperado}"`); }
      const par = await p.getByRole("radio", { name: "Autêntico", exact: true }).getAttribute("aria-checked") === "true"; total++; if (par) certos++; else erradas.push("parecer");
      console.log(`   ${id}: ${erradas.length ? erradas.join("; ") : "tudo certo"}`);
      await p.getByRole("button", { name: "Pular esta imagem" }).click();
    }
    conferir(certos / total >= 0.9, `imagens antigas reais: ${certos}/${total} campos principais lidos certo`);
    conferir(sql("select count(*) from certificados") === "2", "nada das imagens reais foi salvo");
  }

  conferir(erros.length === 0, "nenhum erro na página" + (erros.length ? ": " + erros.slice(0, 3).join(" | ") : ""));
  await nav.close();
} catch (e) { console.error(e); falhas++; }
console.log(`\n${ok} ok, ${falhas} falha(s)`);
process.exit(falhas ? 1 : 0);
