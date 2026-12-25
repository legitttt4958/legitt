// Trazer os certificados direto do aplicativo atual, no mesmo aparelho, sem arquivo.
// Serve o aplicativo (pasta APP) e o portal (vite) no MESMO endereço, como no GitHub Pages.
// Uso: npx supabase start; npx vite; APP=/caminho/do/ramo/main node testes/aparelho.e2e.mjs
import { chromium } from "playwright";
import { execSync } from "node:child_process";
import { createServer, request } from "node:http";
import { readFile } from "node:fs/promises";
import { join, normalize, extname } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { codigoDaAssinatura } from "../src/certificado/desenho.js";

const APP = process.env.APP;
if (!APP) throw new Error("Informe APP com a pasta do aplicativo atual (ramo main).");
const st = JSON.parse(execSync("npx supabase status -o json", { stdio: ["ignore", "pipe", "ignore"] }).toString());
const adm = createClient(st.API_URL, st.SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const sql = (q) => execSync(`docker exec -i supabase_db_portal-legitt psql -U postgres -d postgres -tA`, { input: q }).toString().trim();
const FOTOS = process.env.FOTOS || "";
let ok = 0, falhas = 0;
const conferir = (c, t) => { if (c) { ok++; console.log("  ok  ", t); } else { falhas++; console.log("  FALHOU", t); } };

const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".png": "image/png", ".webmanifest": "application/manifest+json", ".json": "application/json" };
const site = createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  if (url.pathname.startsWith("/legitt/portal/")) {
    const r = request({ host: "127.0.0.1", port: 5173, path: req.url, method: req.method, headers: req.headers }, (v) => { res.writeHead(v.statusCode, v.headers); v.pipe(res); });
    req.pipe(r);
    return;
  }
  if (!url.pathname.startsWith("/legitt/")) { res.writeHead(404); return res.end(); }
  let caminho = url.pathname.slice("/legitt/".length) || "index.html";
  if (caminho.endsWith("/")) caminho += "index.html";
  const arquivo = normalize(join(APP, caminho));
  if (!arquivo.startsWith(normalize(APP))) { res.writeHead(403); return res.end(); }
  try { const d = await readFile(arquivo); res.writeHead(200, { "content-type": TIPOS[extname(arquivo)] ?? "application/octet-stream" }); res.end(d); }
  catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => site.listen(8800, "127.0.0.1", r));
const BASE = "http://127.0.0.1:8800/legitt/";

const marca = async (pg, m) => {
  const sel = `button:text-is("${m}")`;
  if (!(await pg.locator(sel).count())) await pg.fill('input[placeholder="Buscar ou digitar a marca"]', m);
  await pg.locator(sel).first().click();
};

try {
  execSync("npx supabase db reset", { stdio: "ignore" });
  await adm.auth.admin.createUser({ email: "davi@teste.legitt", password: "senha-do-davi-123", email_confirm: true, user_metadata: { nome: "Davi Lacerda" } });
  const nav = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
  const ctx = await nav.newContext();
  const p = await ctx.newPage();
  const erros = [];
  p.on("pageerror", (e) => erros.push(e.message));

  console.log("\nNo aplicativo atual: emitir dois certificados");
  await p.goto(BASE);
  await p.waitForSelector("text=Novo certificado");
  const ids = [];
  for (const [m, modelo] of [["Nike", "Air Force 1"], ["Gucci", "Marmont"]]) {
    await marca(p, m);
    if (m === "Nike") await p.fill('input[placeholder="Air Force 1"]', modelo);
    if (!(await p.locator('button:has-text("Davi Lacerda")').first().isVisible())) await p.click('button:has-text("Responsáveis")');
    await p.locator('button:has-text("Davi Lacerda")').first().click();
    await p.waitForTimeout(1200);
    ids.push(await p.locator("input").first().inputValue());
    await p.click('button:has-text("Emitir e arquivar")');
    try { await p.locator("text=/registrado no arquivo/i").waitFor({ timeout: 8000 }); }
    catch (e) { if (FOTOS) await p.screenshot({ path: `${FOTOS}/aparelho-erro-app.png`, fullPage: true }); console.log("ids até aqui:", ids, await p.locator("text=/erro|preencha|escolha|informe/i").allInnerTexts()); throw e; }
    await p.click('button:has-text("Novo certificado"), button:has-text("Emitir outro")').catch(() => {});
    await p.goto(BASE); await p.waitForSelector("text=Novo certificado");
  }
  const doApp = await p.evaluate(async (lista) => {
    const out = {};
    for (const id of lista) { const r = await window.storage.get("legitt:cert:" + id); out[id] = JSON.parse(r.value).sig; }
    return out;
  }, ids);
  conferir(ids.length === 2 && ids.every((i) => /^LGT-\d{4}-[A-Z2-9]{6}$/.test(i) && doApp[i]), `aplicativo emitiu ${ids.join(" e ")}`);

  console.log("\nLevar ao Portal");
  await p.click('nav button:has-text("Arquivo")');
  await p.click('button:has-text("Levar ao Portal")');
  await p.waitForURL(/\/legitt\/portal\/#\/administracao\?secao=trazer/);
  conferir(true, "o botão abre o portal no mesmo lugar, já na seção certa");
  await p.getByLabel("E-mail").fill("davi@teste.legitt");
  await p.getByLabel("Senha").fill("senha-do-davi-123");
  await p.getByRole("button", { name: "Entrar" }).click();
  await p.waitForTimeout(1500);
  if (!/secao=trazer/.test(p.url()) || !(await p.getByRole("tab", { name: "Trazer do aplicativo antigo", selected: true }).count())) {
    await p.goto(BASE + "portal/#/administracao?secao=trazer");
  }
  await p.getByText("Encontrei 2 certificado(s) do aplicativo antigo neste aparelho, e a chave de assinatura.").waitFor({ timeout: 15000 });
  conferir(true, "portal acha os 2 certificados e a chave do aplicativo, sem arquivo");
  if (FOTOS) await p.screenshot({ path: `${FOTOS}/aparelho-encontrei.png` });
  await p.getByRole("button", { name: "Conferir e trazer" }).click();
  await p.getByText("Conferência antes de gravar").waitFor();
  conferir(/2\s+certificado\(s\) novo/.test(await p.locator(".lista-conferencia").innerText()), "conferência: 2 novos");
  await p.getByRole("button", { name: "Trazer 2 certificado(s)" }).click();
  await p.locator(".faixa", { hasText: "2 certificado(s) trazido(s)" }).waitFor({ timeout: 60000 });
  conferir(sql("select count(*) from certificados where origem='importado'") === "2", "2 certificados no portal");
  conferir(sql("select count(*) from vault.secrets where name='legitt_chave_assinatura'") === "1", "chave guardada no cofre do servidor");
  conferir(sql("select count(*) from storage.objects where bucket_id='certificados'") === "2", "as 2 imagens guardadas");
  for (const id of ids) conferir(sql(`select codigo from certificados where id='${id}'`) === codigoDaAssinatura(Uint8Array.from(Buffer.from(doApp[id], "hex"))), `${id}: código igual ao do aplicativo`);
  if (FOTOS) await p.screenshot({ path: `${FOTOS}/aparelho-pronto.png` });

  console.log("\nO aplicativo continua igual");
  await p.getByRole("link", { name: "Voltar ao aplicativo" }).click();
  await p.waitForSelector("text=Novo certificado");
  const aindaLa = await p.evaluate(async (lista) => {
    const idx = JSON.parse((await window.storage.get("legitt:indice")).value);
    return lista.every((id) => idx.some((x) => x.id === id));
  }, ids);
  conferir(aindaLa, "os certificados continuam no aplicativo (nada foi apagado)");

  console.log("\nAparelho sem o aplicativo");
  const outro = await nav.newContext();
  const q = await outro.newPage();
  await q.goto(BASE + "portal/");
  await q.getByLabel("E-mail").fill("davi@teste.legitt");
  await q.getByLabel("Senha").fill("senha-do-davi-123");
  await q.getByRole("button", { name: "Entrar" }).click();
  await q.getByRole("heading", { name: /Olá, Davi/ }).waitFor();
  await q.goto(BASE + "portal/#/administracao?secao=trazer");
  await q.getByText("Não encontrei o aplicativo antigo neste aparelho.").waitFor();
  conferir(true, "sem o aplicativo, explica como abrir o portal pelo aplicativo");
  conferir(!(await q.evaluate(async () => (await indexedDB.databases()).some((d) => d.name === "legitt"))), "e não cria nada no aparelho");
  if (FOTOS) await q.screenshot({ path: `${FOTOS}/aparelho-nao-encontrei.png` });

  conferir(erros.length === 0, "nenhum erro na página" + (erros.length ? ": " + erros.slice(0, 3).join(" | ") : ""));
  await nav.close();
} catch (e) {
  console.error(e); falhas++;
} finally {
  site.close();
  console.log(`\n${ok} ok, ${falhas} falha(s)`);
  process.exit(falhas ? 1 : 0);
}
