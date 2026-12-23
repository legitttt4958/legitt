// Teste das telas do portal, de ponta a ponta, contra o Supabase local.
// Uso: npx supabase start; npx vite; node testes/telas.e2e.mjs
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import { execSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";

const BASE = "http://127.0.0.1:5173/legitt/portal/";
const st = JSON.parse(execSync("npx supabase status -o json", { stdio: ["ignore", "pipe", "ignore"] }).toString());
const adm = createClient(st.API_URL, st.SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const FOTOS = process.env.FOTOS || "";

let ok = 0, falhas = 0;
const conferir = (cond, texto) => { if (cond) { ok++; console.log("  ok  ", texto); } else { falhas++; console.log("  FALHOU", texto); } };

function base32(s) {
  const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"; let bits = "";
  for (const c of s.replace(/=+$/, "").replace(/\s/g, "").toUpperCase()) bits += A.indexOf(c).toString(2).padStart(5, "0");
  const out = new Uint8Array(Math.floor(bits.length / 8));
  for (let i = 0; i < out.length; i++) out[i] = parseInt(bits.slice(i * 8, i * 8 + 8), 2);
  return out;
}
async function totp(segredo, desvio = 0) {
  const contador = Math.floor(Date.now() / 1000 / 30) + desvio;
  const msg = new Uint8Array(8); new DataView(msg.buffer).setUint32(4, contador);
  const k = await crypto.subtle.importKey("raw", base32(segredo), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const h = new Uint8Array(await crypto.subtle.sign("HMAC", k, msg)); const o = h[19] & 15;
  return String((((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1e6).padStart(6, "0");
}
const esperarTrocaDeCodigo = async () => { const s = (Date.now() / 1000) % 30; if (s > 26) await new Promise((r) => setTimeout(r, (31 - s) * 1000)); };

async function semRolagemLateral(p) {
  return p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
}
async function acessibilidade(p, nome) {
  const r = await new AxeBuilder({ page: p }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  const graves = r.violations.filter((v) => ["serious", "critical"].includes(v.impact));
  conferir(graves.length === 0, `acessibilidade sem problemas graves: ${nome}` + (graves.length ? " → " + graves.map((v) => `${v.id} (${v.nodes.length}) ${v.nodes[0]?.target}`).join("; ") : ""));
}

(async () => {
  execSync("npx supabase db reset", { stdio: "ignore" });
  await adm.auth.admin.createUser({ email: "dono@teste.legitt", password: "senha-do-dono-123", email_confirm: true, user_metadata: { nome: "Dono da Legitt" } });

  const nav = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
  const erros = [];
  const nova = async (opts = {}) => {
    const ctx = await nav.newContext({ viewport: { width: 1440, height: 900 }, ...opts });
    const p = await ctx.newPage();
    p.on("pageerror", (e) => erros.push(e.message));
    p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|status of 4\d\d/.test(m.text())) erros.push(m.text()); });
    return p;
  };

  console.log("\nEntrada e verificação em duas etapas (administrador)");
  const p = await nova();
  await p.goto(BASE);
  await p.getByRole("heading", { name: "Portal do Autenticador" }).waitFor();
  conferir(await p.getByText("O que não é legítimo, não passa.").isVisible(), "slogan aparece na entrada");
  await acessibilidade(p, "tela de entrada");
  await p.getByLabel("E-mail").fill("dono@teste.legitt");
  await p.getByLabel("Senha").fill("senha-errada-000");
  await p.getByRole("button", { name: "Entrar" }).click();
  await p.getByText("E-mail ou senha incorretos.").waitFor();
  conferir(true, "senha errada mostra mensagem clara");
  await p.getByLabel("Senha").fill("senha-do-dono-123");
  await p.getByRole("button", { name: "Entrar" }).click();
  await p.getByRole("heading", { name: "Verificação em duas etapas" }).waitFor();
  conferir(true, "administrador é levado a cadastrar o celular");
  await p.getByRole("button", { name: "Começar" }).click();
  const segredo = (await p.locator("code.segredo").innerText()).replace(/\s/g, "");
  conferir(await p.locator(".qr-caixa img").isVisible(), "quadrado para o app autenticador aparece");
  if (FOTOS) await p.screenshot({ path: `${FOTOS}/portal-fase1-2fa.png` });
  await p.getByLabel("Código de 6 números").fill("000000");
  await p.getByRole("button", { name: "Confirmar" }).click();
  await p.getByText(/Código incorreto/).waitFor();
  conferir(true, "código errado é recusado");
  await esperarTrocaDeCodigo();
  await p.getByLabel("Código de 6 números").fill(await totp(segredo));
  await p.getByRole("button", { name: "Confirmar" }).click();
  await p.getByRole("heading", { name: /Olá, Dono/ }).waitFor();
  conferir(true, "depois do código, abre o Dashboard");
  const abas = await p.locator(".abas .aba").allInnerTexts();
  conferir(abas.length === 9 && abas[1].startsWith("Fila"), `administrador vê as 9 abas (${abas.map((a) => a.split("\n")[0]).join(", ")})`);
  conferir(await p.locator(".topo__titulo").innerText() === "Portal do Autenticador", "topo mostra Portal do Autenticador");
  await acessibilidade(p, "dashboard");
  if (FOTOS) await p.screenshot({ path: `${FOTOS}/portal-fase1-dashboard.png` });

  console.log("\nAbas e larguras de tela");
  for (const [aba, titulo] of [["fila", "Fila"], ["painel", "Painel Operacional"], ["autenticacoes", "Autenticações"], ["crm", "CRM"], ["site", "Site de Verificação"], ["desempenho", "Desempenho"], ["financeiro", "Financeiro"], ["administracao", "Administração"]]) {
    await p.goto(BASE + "#/" + aba);
    await p.getByRole("heading", { level: 1, name: titulo }).waitFor();
    for (const w of [360, 390, 768, 1024, 1440]) {
      await p.setViewportSize({ width: w, height: 800 });
      await p.waitForTimeout(50);
      if (!(await semRolagemLateral(p))) conferir(false, `${titulo} sem rolagem lateral em ${w}px`);
    }
    await p.setViewportSize({ width: 1440, height: 900 });
    await acessibilidade(p, titulo);
  }
  conferir(true, "todas as abas abrem em 360, 390, 768, 1024 e 1440 px sem rolagem lateral (falhas listadas acima, se houver)");
  await p.goto(BASE + "#/crm");
  await p.getByText("Suez Marine Club").waitFor();
  conferir(await p.getByText("FR Club").isVisible(), "CRM mostra as lojas iniciais Suez Marine Club e FR Club");

  console.log("\nBusca geral (Ctrl + K)");
  await p.goto(BASE + "#/dashboard");
  await p.getByRole("heading", { name: /Olá/ }).waitFor();
  await p.keyboard.press("Control+k");
  await p.getByLabel("Buscar por número, cliente, marca ou loja").fill("suez");
  await p.getByRole("option", { name: /Suez Marine Club/ }).waitFor();
  await p.keyboard.press("Enter");
  await p.getByRole("heading", { level: 1, name: "CRM" }).waitFor();
  conferir(true, "Ctrl + K encontra a loja e abre o CRM");

  console.log("\nConvite de autenticador");
  await p.goto(BASE + "#/administracao");
  await p.getByRole("button", { name: "Convidar pessoa" }).click();
  await p.getByLabel("Nome").fill("Autenticador Teste");
  await p.getByLabel("E-mail", { exact: true }).fill("autenticador@teste.legitt");
  await p.getByLabel("Função").selectOption("autenticador");
  await p.getByRole("button", { name: "Gerar convite" }).click();
  await p.getByRole("heading", { name: "Convite pronto" }).waitFor();
  const linkConvite = await p.getByLabel("Link").inputValue();
  conferir(/type=invite/.test(linkConvite), "convite gera link para enviar pelo direct");
  if (FOTOS) await p.screenshot({ path: `${FOTOS}/portal-fase1-convite.png` });
  await p.getByRole("button", { name: "Concluir" }).click();
  await p.getByRole("cell", { name: "Autenticador Teste autenticador@teste.legitt" }).waitFor();
  conferir(true, "pessoa convidada aparece na equipe");

  const a = await nova();
  await a.goto(linkConvite);
  await a.getByRole("heading", { name: "Crie sua senha" }).waitFor();
  conferir(!a.url().includes("access_token"), "o endereço fica limpo depois de abrir o convite");
  await a.getByLabel("Senha nova").fill("curta");
  conferir(await a.getByText("Use pelo menos 10 caracteres.").isVisible(), "senha curta é avisada");
  await a.getByLabel("Senha nova").fill("senha-autenticador-1");
  await a.getByLabel("Repita a senha").fill("senha-autenticador-1");
  await a.getByRole("button", { name: "Salvar senha" }).click();
  await a.getByRole("heading", { name: /Olá, Autenticador/ }).waitFor();
  const abasAut = (await a.locator(".abas .aba").allInnerTexts()).map((t) => t.split("\n")[0]);
  conferir(JSON.stringify(abasAut) === JSON.stringify(["Dashboard", "Fila", "Autenticações", "Desempenho"]), `autenticador vê só as abas dele (${abasAut.join(", ")})`);
  await a.goto(BASE + "#/financeiro");
  await a.waitForTimeout(300);
  conferir(await a.getByRole("heading", { level: 1, name: "Financeiro" }).count() === 0, "autenticador não abre o Financeiro nem pelo endereço");

  console.log("\nCelular");
  await a.setViewportSize({ width: 390, height: 844 });
  await a.goto(BASE + "#/dashboard");
  await a.getByRole("navigation", { name: "Navegação principal" }).waitFor();
  const barra = (await a.locator(".barra-inferior .barra-item").allInnerTexts()).map((t) => t.trim().split("\n")[0]);
  conferir(JSON.stringify(barra) === JSON.stringify(["Início", "Fila", "Autenticações", "Mais"]), `barra inferior: ${barra.join(", ")}`);
  const alturas = await a.locator(".barra-inferior .barra-item").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
  conferir(alturas.every((h) => h >= 44), "áreas de toque com pelo menos 44 px");
  await a.getByRole("button", { name: "Mais" }).click();
  await a.getByRole("dialog", { name: "Mais" }).waitFor();
  conferir(await a.getByRole("link", { name: /Desempenho/ }).isVisible(), "Mais mostra as outras abas");
  if (FOTOS) await a.screenshot({ path: `${FOTOS}/portal-fase1-celular-mais.png` });
  await a.keyboard.press("Escape");
  if (FOTOS) { await a.goto(BASE + "#/fila"); await a.getByRole("heading", { level: 1, name: "Fila" }).waitFor(); await a.screenshot({ path: `${FOTOS}/portal-fase1-celular-fila.png` }); }

  console.log("\nDesativar corta o acesso");
  await p.goto(BASE + "#/administracao");
  await p.getByRole("button", { name: "Editar Autenticador Teste" }).click();
  await p.getByLabel("Acesso ativo").uncheck();
  await p.getByLabel("Motivo (fica no histórico)").fill("Teste de desativação");
  await p.getByRole("button", { name: "Salvar" }).click();
  await p.getByText("Alteração salva.").waitFor();
  await a.reload();
  await a.getByRole("heading", { name: "Acesso ainda não liberado" }).waitFor();
  conferir(true, "pessoa desativada perde o acesso ao recarregar");
  await p.getByRole("tab", { name: "Histórico de ações" }).click();
  await p.getByRole("cell", { name: "Teste de desativação" }).waitFor();
  conferir(await p.getByRole("cell", { name: /Acesso desativado/ }).isVisible(), "histórico registra a desativação com o motivo");
  if (FOTOS) await p.screenshot({ path: `${FOTOS}/portal-fase1-historico.png` });

  console.log("\nLoja parceira");
  await p.getByRole("tab", { name: "Equipe" }).click();
  await p.getByRole("button", { name: "Convidar pessoa" }).click();
  await p.getByLabel("Nome").fill("Loja Teste");
  await p.getByLabel("E-mail", { exact: true }).fill("loja@teste.legitt");
  await p.getByLabel("Função").selectOption("loja");
  conferir(await p.getByRole("button", { name: "Gerar convite" }).isDisabled(), "convite de loja exige escolher a loja");
  await p.getByLabel("Loja parceira").selectOption({ label: "Suez Marine Club" });
  await p.getByRole("button", { name: "Gerar convite" }).click();
  const linkLoja = await p.getByLabel("Link").inputValue();
  await p.getByRole("button", { name: "Concluir" }).click();
  const l = await nova();
  await l.goto(linkLoja);
  await l.getByLabel("Senha nova").fill("senha-da-loja-12");
  await l.getByLabel("Repita a senha").fill("senha-da-loja-12");
  await l.getByRole("button", { name: "Salvar senha" }).click();
  await l.getByRole("heading", { name: /Olá, Loja/ }).waitFor();
  const abasLoja = (await l.locator(".abas .aba").allInnerTexts()).map((t) => t.split("\n")[0]);
  conferir(JSON.stringify(abasLoja) === JSON.stringify(["Dashboard", "Autenticações"]), `loja vê só Dashboard e Autenticações (${abasLoja.join(", ")})`);

  console.log("\nSair e entrar de novo");
  await p.getByRole("button", { name: /Seu perfil/ }).click();
  await p.getByRole("button", { name: "Sair" }).click();
  await p.getByRole("heading", { name: "Portal do Autenticador" }).waitFor();
  await p.getByLabel("E-mail").fill("dono@teste.legitt");
  await p.getByLabel("Senha").fill("senha-do-dono-123");
  await p.getByRole("button", { name: "Entrar" }).click();
  await p.getByRole("heading", { name: "Código do celular" }).waitFor();
  await esperarTrocaDeCodigo();
  await p.getByLabel("Código de 6 números").fill(await totp(segredo));
  await p.getByRole("button", { name: "Confirmar" }).click();
  await p.getByRole("navigation", { name: "Abas do portal" }).waitFor({ timeout: 8000 }).catch(async () => { console.log("TELA:", (await p.locator("body").innerText()).slice(0, 600)); throw new Error("não entrou"); });
  conferir(true, "novo acesso pede o código do celular e entra");

  console.log("\nSem internet");
  await p.context().setOffline(true);
  await p.waitForTimeout(200);
  conferir(await p.getByText(/Sem internet\. Você vê o que já foi carregado; emitir exige conexão\./).isVisible(), "aviso de sem internet aparece");
  await p.context().setOffline(false);

  conferir(erros.length === 0, "nenhum erro de página" + (erros.length ? ": " + erros.slice(0, 3).join(" | ") : ""));
  await nav.close();
  console.log(`\n${ok} ok, ${falhas} falha(s)`);
  process.exit(falhas ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
