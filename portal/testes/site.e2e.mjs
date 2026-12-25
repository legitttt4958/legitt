// Site público no celular: conferir certificado.
// Uso: npx supabase start; npx vite build -c vite.site.config.ts --mode development;
//      npx vite preview -c vite.site.config.ts --mode development; node testes/site.e2e.mjs
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import { execSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";

const BASE = "http://127.0.0.1:5174/";
const FOTOS = process.env.FOTOS || "";
const st = JSON.parse(execSync("npx supabase status -o json", { stdio: ["ignore", "pipe", "ignore"] }).toString());
const semSessao = { auth: { persistSession: false } };
const adm = createClient(st.API_URL, st.SERVICE_ROLE_KEY, semSessao);
let ok = 0, falhas = 0;
const conferir = (c, t) => { if (c) { ok++; console.log("  ok  ", t); } else { falhas++; console.log("  FALHOU", t); } };
const certo = async (q) => { const r = await q; if (r.error) throw r.error; return r.data; };

execSync("npx supabase db reset", { stdio: "ignore" });
await adm.auth.admin.createUser({ email: "dono@teste.legitt", password: "senha-do-dono-123", email_confirm: true });
const dono = createClient(st.API_URL, st.ANON_KEY, semSessao);
await certo(dono.auth.signInWithPassword({ email: "dono@teste.legitt", password: "senha-do-dono-123" }));
await certo(dono.rpc("guardar_chave", { p_chave: "0f".repeat(32) }));
const emitir = (e) => certo(dono.rpc("emitir_certificado", { p: { marca: "Nike", modelo: "Dunk Low", categoria: "Tênis", titular: "Maria Souza", autenticador: "Teste", veredito: "autentico", ...e } }));
const cert = await emitir({}), falso = await emitir({ veredito: "inautentico" });

const nav = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
const erros = [];
try {
  const p = await (await nav.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, permissions: ["clipboard-read", "clipboard-write"] })).newPage();
  p.on("pageerror", (e) => erros.push(e.message));
  p.on("console", (m) => { if (m.type() === "error") erros.push(m.text()); });
  const tela = async (nome) => {
    conferir(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${nome}: cabe no celular`);
    const r = await new AxeBuilder({ page: p }).withTags(["wcag2a", "wcag2aa"]).analyze();
    const g = r.violations.filter((v) => ["serious", "critical"].includes(v.impact));
    conferir(!g.length, `${nome}: acessível ${g.map((v) => `${v.id} ${v.nodes[0]?.target}`).join("; ")}`);
    if (FOTOS) await p.screenshot({ path: `${FOTOS}/site-${nome.replace(/\W+/g, "-")}.png`, fullPage: true });
  };
  console.log("\nVerificar");
  await p.goto(BASE);
  await p.getByRole("heading", { name: "O que não é legítimo, não passa." }).waitFor();
  await tela("inicio");
  await p.getByLabel("Número do certificado").fill(cert.id.toLowerCase().replaceAll("-", " "));
  await p.getByLabel("Código de validação").fill(cert.codigo.replaceAll("-", "").toLowerCase());
  conferir(await p.getByLabel("Código de validação").inputValue() === cert.codigo, "o código ganha os traços sozinho");
  await p.getByRole("button", { name: "Verificar certificado" }).click();
  await p.getByRole("heading", { name: "Certificado verdadeiro" }).waitFor();
  conferir(/M\*{4} S\*{4}/.test(await p.locator("main").innerText()) && !/Maria/.test(await p.locator("main").innerText()), "nome do dono aparece escondido");
  await tela("verdadeiro");
  await p.getByRole("button", { name: "Verificar outro" }).click();
  await p.getByLabel("Número do certificado").fill(cert.id);
  await p.getByLabel("Código de validação").fill("AAAABBBBCCCC");
  await p.getByRole("button", { name: "Verificar certificado" }).click();
  await p.getByRole("heading", { name: "Certificado não confirmado" }).waitFor();
  await tela("nao confirmado");
  await p.goto(`${BASE}#/${falso.id}`);
  await p.getByRole("heading", { name: "Peça não autêntica" }).waitFor();
  conferir(true, "não autêntico é mostrado só com o número");
  await p.goto(`${BASE}#/${cert.id}/${cert.codigo.replaceAll("-", "")}`);
  await p.getByRole("heading", { name: "Certificado verdadeiro" }).waitFor();
  conferir(true, "link com número e código confere sozinho");

  conferir(await p.getByText(/Autenticar minha peça/).count() === 0, "o site só confere, não recebe pedidos");
  conferir(!erros.length, `nenhum erro na página ${erros.join(" | ")}`);
} catch (e) { falhas++; console.log("  FALHOU", e.message); } finally { await nav.close(); }
console.log(`\n${ok} ok, ${falhas} falha(s)`);
process.exit(falhas ? 1 : 0);
