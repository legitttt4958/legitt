// Site público no celular: conferir certificado, pedir autenticação e completar fotos.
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
  conferir(true, "link do QR confere sozinho");

  console.log("\nPedir autenticação");
  await p.getByRole("link", { name: "Autenticar minha peça" }).click();
  await p.getByRole("button", { name: "Enviar pedido" }).click();
  await p.getByText("Informe o seu nome.").waitFor();
  conferir(true, "avisa o que falta preencher");
  await p.getByLabel("Seu nome").fill("João Cliente");
  await p.getByLabel("E-mail para receber o certificado").fill("joao@exemplo.com");
  await p.getByLabel("Tipo da peça").selectOption("Tênis");
  await p.getByLabel("Marca").fill("Nike");
  await p.getByLabel("Modelo (se souber)").fill("Dunk Low");
  const jpg = Buffer.from(await p.evaluate(() => {
    const c = document.createElement("canvas"); c.width = 1200; c.height = 1500; const x = c.getContext("2d");
    for (let i = 0; i < 900; i++) { x.fillStyle = `hsl(${i * 47 % 360} 60% ${20 + i % 60}%)`; x.fillRect((i * 137) % 1200, (i * 211) % 1500, 90, 70); }
    return c.toDataURL("image/jpeg", 0.9).split(",")[1];
  }), "base64");
  const por = (r) => p.getByLabel(`Foto: ${r}`, { exact: true }).setInputFiles({ name: "f.jpg", mimeType: "image/jpeg", buffer: jpg });
  for (const r of ["Lateral de fora", "Lateral de dentro", "Solado", "Etiqueta interna"]) { await por(r); await p.locator(".slot--ok", { hasText: r }).waitFor(); }
  await tela("formulario");
  await p.getByRole("button", { name: "Enviar pedido" }).click();
  await p.getByRole("heading", { name: "Pedido recebido. Faltam fotos" }).waitFor({ timeout: 30000 });
  await por("Palmilha"); await p.locator(".slot--ok").waitFor();
  await tela("faltam fotos");
  await p.getByRole("button", { name: "Enviar fotos" }).click();
  await p.getByRole("heading", { name: "Pedido recebido", exact: true }).waitFor({ timeout: 20000 });
  conferir(/R\$\s*16,00/.test(await p.locator("main").innerText()), "fotos completas: mostra o valor a pagar");
  await tela("pedido recebido");
  const id = p.url().split("/pedido/")[1];
  const sol = await certo(adm.from("solicitacoes").select("origem,estado").eq("id", id).single());
  conferir(sol.origem === "publico" && sol.estado === "recebida", "o pedido chegou ao aplicativo");
  await certo(dono.rpc("confirmar_pagamento", { p_sol: id }));
  await certo(dono.rpc("pedir_fotos", { p_sol: id, p_texto: "Foto da língua, de perto" }));
  await p.reload();
  await p.getByRole("heading", { name: "Precisamos de mais fotos" }).waitFor();
  await por("Foto pedida"); await p.locator(".slot--ok").waitFor();
  await p.getByRole("button", { name: "Enviar fotos" }).click();
  await p.getByRole("heading", { name: "Sua peça está em análise" }).waitFor({ timeout: 20000 });
  conferir(true, "cliente manda a foto pedida e a análise continua sozinha");
  await p.goto(BASE);
  conferir(await p.getByText("Seus pedidos neste aparelho").isVisible(), "o início lembra dos pedidos do aparelho");
  await p.goto(`${BASE}#/pedido/${crypto.randomUUID()}`);
  await p.getByText("Não encontramos este pedido").waitFor();
  conferir(!erros.length, `nenhum erro na página ${erros.join(" | ")}`);
} catch (e) { falhas++; console.log("  FALHOU", e.message); } finally { await nav.close(); }
console.log(`\n${ok} ok, ${falhas} falha(s)`);
process.exit(falhas ? 1 : 0);
