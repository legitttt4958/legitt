// Certificados de ponta a ponta, contra o Supabase local (nunca o de produção):
// trazer o backup do aplicativo, emitir, baixar o PDF, conferir o código,
// e enviar ao cliente à mão (o Gmail é interceptado: nada sai de verdade).
// Uso: npx supabase start; npx vite; node testes/certificados.e2e.mjs
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { codigoDaAssinatura, msgCifra, msgCodigo } from "../src/certificado/desenho.js";

const BASE = "http://127.0.0.1:5173/legitt/portal/";
const st = JSON.parse(execSync("npx supabase status -o json", { stdio: ["ignore", "pipe", "ignore"] }).toString());
const adm = createClient(st.API_URL, st.SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const FOTOS = process.env.FOTOS || "";
const sql = (q) => execSync(`docker exec -i supabase_db_portal-legitt psql -U postgres -d postgres -tA`, { input: q }).toString().trim();

let ok = 0, falhas = 0;
const conferir = (cond, texto) => { if (cond) { ok++; console.log("  ok  ", texto); } else { falhas++; console.log("  FALHOU", texto); } };
async function acessibilidade(p, nome) {
  const r = await new AxeBuilder({ page: p }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  const graves = r.violations.filter((v) => ["serious", "critical"].includes(v.impact));
  conferir(graves.length === 0, `acessibilidade sem problemas graves: ${nome}` + (graves.length ? " → " + graves.map((v) => `${v.id} (${v.nodes.length}) ${v.nodes[0]?.target}`).join("; ") : ""));
}

// --- cripto igual à do aplicativo atual -----------------------------------
const sub = globalThis.crypto.subtle;
const hex = (b) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
const deHex = (h) => new Uint8Array(h.match(/../g).map((x) => parseInt(x, 16)));
const b64 = (b) => Buffer.from(b).toString("base64");
async function assinar(chave, msg) {
  const k = await sub.importKey("raw", deHex(chave), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await sub.sign("HMAC", k, new TextEncoder().encode(msg)));
}
async function backup(conteudo, senha) {
  const sal = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const base = await sub.importKey("raw", new TextEncoder().encode(senha), "PBKDF2", false, ["deriveKey"]);
  const k = await sub.deriveKey({ name: "PBKDF2", salt: sal, iterations: 250000, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt"]);
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const c = new Uint8Array(await sub.encrypt({ name: "AES-GCM", iv }, k, new TextEncoder().encode(JSON.stringify(conteudo))));
  return JSON.stringify({ formato: "legitt-backup-1", criadoEm: new Date().toISOString(), certificados: conteudo.certificados.length, sal: b64(sal), dados: `LGT1:${b64(iv)}:${b64(c)}` });
}

(async () => {
  execSync("npx supabase db reset", { stdio: "ignore" });
  await adm.auth.admin.createUser({ email: "davi@teste.legitt", password: "senha-do-davi-123", email_confirm: true, user_metadata: { nome: "Davi Lacerda" } });

  const nav = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
  const erros = [];
  const ctx = await nav.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const abertos = [];
  await ctx.route("https://mail.google.com/**", (r) => { abertos.push(new URL(r.request().url())); return r.fulfill({ contentType: "text/html", body: "ok" }); });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => erros.push(e.message));
  p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|status of 4\d\d|WebSocket/.test(m.text())) erros.push(m.text()); });

  await p.goto(BASE);
  await p.getByLabel("E-mail").fill("davi@teste.legitt");
  await p.getByLabel("Senha").fill("senha-do-davi-123");
  await p.getByRole("button", { name: "Entrar" }).click();
  await p.getByRole("heading", { name: /Olá, Davi/ }).waitFor();

  // imagens de teste feitas no navegador
  const jpeg = (texto, cor) => p.evaluate(([t, c]) => {
    const cv = document.createElement("canvas"); cv.width = 900; cv.height = 700;
    const x = cv.getContext("2d"); x.fillStyle = c; x.fillRect(0, 0, 900, 700); x.fillStyle = "#fff"; x.font = "70px sans-serif"; x.fillText(t, 80, 380);
    return cv.toDataURL("image/jpeg", 0.85);
  }, [texto, cor]);

  console.log("\nSem chave, ninguém emite");
  await p.goto(BASE + "#/autenticacoes?novo=1");
  await p.getByText("A chave de assinatura ainda não foi guardada").waitFor();
  conferir(await p.getByRole("button", { name: "Gerar certificado" }).last().isDisabled(), "botão de emitir travado e aviso para guardar a chave");

  console.log("\nTrazer do aplicativo (backup completo)");
  const CHAVE = hex(globalThis.crypto.getRandomValues(new Uint8Array(32)));
  const ANTIGA = hex(globalThis.crypto.getRandomValues(new Uint8Array(32)));
  const v2 = async (id, veredito, extra = {}) => ({
    id, marca: "Gucci", modelo: "Marmont", categoria: "Bolsa", titular: "Cliente do App", autenticador: "Davi Lacerda",
    veredito, metodo: "Análise digital por fotografias", pontos: veredito === "autentico" ? ["costura", "logotipo"] : ["costura irregular"],
    emissao: "2026-11-02", validade: "2027-05-02", marcaDagua: true, link: "", versao: 2,
    sig: hex(await assinar(CHAVE, msgCodigo(id))), cifra: hex(await assinar(CHAVE, msgCifra(id))),
    fotos: [{ src: await jpeg("FOTO APP", "#335"), legenda: "Frente" }], ...extra,
  });
  const certsApp = [
    await v2("LGT-2026-APP001", "autentico"),
    await v2("LGT-2026-APP002", "inautentico", { marca: "Prada", modelo: "" }),
    { id: "LGT-2025-VELHO1", marca: "Osklen", categoria: "Camiseta", titular: "Cliente Antigo", veredito: "autentico", emissao: "2025-03-01",
      versao: 1, origem: "importado", codigo: "ABCD-EFGH-JKLM", sig: hex(await assinar(ANTIGA, msgCodigo("LGT-2025-VELHO1"))),
      imagemOriginal: await jpeg("CERTIFICADO ANTIGO", "#552") },
  ];
  const arquivo = await backup({ chaves: { principal: CHAVE, todas: [CHAVE, ANTIGA] }, certificados: certsApp }, "senha-do-backup");
  await p.goto(BASE + "#/administracao?secao=trazer");
  await p.getByRole("button", { name: "Prefiro usar um arquivo de backup" }).click();
  await p.locator('input[type="file"]').setInputFiles({ name: "legitt-backup-2026-12-24.json", mimeType: "application/json", buffer: Buffer.from(arquivo) });
  await p.getByLabel("Senha do backup").fill("senha-errada");
  await p.getByRole("button", { name: "Abrir e conferir" }).click();
  await p.getByText("Senha errada ou arquivo danificado.").waitFor();
  conferir(true, "senha errada do backup mostra mensagem clara");
  await p.getByLabel("Senha do backup").fill("senha-do-backup");
  await p.getByRole("button", { name: "Abrir e conferir" }).click();
  await p.getByText("Conferência antes de gravar").waitFor();
  const resumo = await p.locator(".lista-conferencia").innerText();
  conferir(/3\s+certificado\(s\) novo/.test(resumo) && /será guardada/.test(resumo), "conferência mostra 3 novos e que a chave será guardada");
  conferir(sql("select count(*) from certificados") === "0", "conferir não grava nada");
  if (FOTOS) await p.screenshot({ path: `${FOTOS}/fase2-trazer-conferencia.png` });
  await acessibilidade(p, "trazer do aplicativo");
  await p.getByRole("button", { name: /Trazer 3 certificado/ }).click();
  await p.locator(".faixa", { hasText: "3 certificado(s) trazido(s). Eles já aparecem em Autenticações." }).waitFor({ timeout: 60000 });
  conferir(sql("select count(*) from certificados where origem='importado'") === "3", "3 certificados gravados como 'importado'");
  conferir(sql("select count(*) from vault.secrets where name='legitt_chave_assinatura'") === "1", "chave guardada no cofre, conferida com um certificado dela");
  conferir(sql("select count(*) from storage.objects where bucket_id='certificados'") === "3", "as 3 imagens guardadas no portal");
  conferir(sql("select codigo from certificados where id='LGT-2025-VELHO1'") === "ABCD-EFGH-JKLM", "certificado antigo mantém o código impresso nele");
  conferir(sql("select codigo from certificados where id='LGT-2026-APP001'") === codigoDaAssinatura(deHex(certsApp[0].sig)), "certificado do app mantém o código dele");
  conferir(sql("select codigo is null from certificados where id='LGT-2026-APP002'") === "t", "não autêntico continua sem código");
  conferir(sql("select count(*) from certificados where dados ? 'fotos' or dados ? 'imagemOriginal'") === "0", "fotos e imagem antiga não vão para a tabela");
  if (FOTOS) await p.screenshot({ path: `${FOTOS}/fase2-trazer-pronto.png` });

  console.log("\nRodar de novo não duplica");
  await p.goto(BASE + "#/administracao?secao=trazer");
  await p.reload();
  await p.getByRole("button", { name: "Prefiro usar um arquivo de backup" }).click();
  await p.locator('input[type="file"]').setInputFiles({ name: "legitt-backup-2026-12-24.json", mimeType: "application/json", buffer: Buffer.from(arquivo) });
  await p.getByLabel("Senha do backup").fill("senha-do-backup");
  await p.getByRole("button", { name: "Abrir e conferir" }).click();
  await p.getByText("Conferência antes de gravar").waitFor();
  const resumo2 = await p.locator(".lista-conferencia").innerText();
  conferir(/0\s+certificado\(s\) novo/.test(resumo2) && /3\s+já estão no aplicativo/.test(resumo2) && /já guardada/.test(resumo2), "segunda vez: 0 novos, 3 já no portal, chave não muda");
  await p.getByRole("button", { name: "Só conferir as imagens" }).click();
  await p.getByText("Nada novo para trazer: tudo já estava no aplicativo.", { exact: false }).waitFor({ timeout: 60000 });
  conferir(sql("select count(*) from certificados") === "3" && sql("select count(*) from storage.objects where bucket_id='certificados'") === "3", "continua com 3 certificados e 3 imagens");

  console.log("\nEmitir um certificado novo");
  await p.goto(BASE + "#/autenticacoes?novo=1");
  await p.reload();
  await p.getByLabel("Marca", { exact: true }).fill("Louis Vuitton");
  await p.getByLabel("Modelo", { exact: true }).fill("Neverfull MM");
  conferir(await p.getByLabel("Categoria", { exact: true }).inputValue() === "Bolsa", "a marca preenche a categoria sozinha, como no aplicativo");
  const foto = Buffer.from((await jpeg("FOTO NOVA", "#253")).split(",")[1], "base64");
  await p.locator('input[type="file"][accept="image/*"]').setInputFiles([{ name: "frente.jpg", mimeType: "image/jpeg", buffer: foto }, { name: "etiqueta.jpg", mimeType: "image/jpeg", buffer: foto }]);
  await p.getByText("2 de 6").waitFor();
  await p.getByLabel("Legenda da foto 2").fill("Etiqueta interna");
  await p.getByLabel("Nome do cliente").fill("Maria Cliente");
  await p.getByLabel("E-mail para receber o certificado").fill("maria@cliente.teste");
  conferir(await p.getByLabel("Autenticador", { exact: true }).inputValue() === "Davi Lacerda", "autenticador já vem com o nome de quem entrou");
  await p.getByRole("radio", { name: "Autêntico", exact: true }).click();
  await p.locator(".previa-cert img").waitFor();
  if (FOTOS) await p.screenshot({ path: `${FOTOS}/fase2-emissao.png`, fullPage: false });
  await acessibilidade(p, "emissão");
  await p.getByRole("button", { name: "Gerar certificado" }).last().click();
  await p.getByRole("dialog", { name: "Emitir este certificado?" }).waitFor();
  conferir(await p.locator(".previa-confirmar").isVisible(), "a confirmação mostra a prévia antes de emitir");
  await p.getByRole("button", { name: "Emitir agora" }).click();
  await p.getByRole("heading", { name: "Certificado emitido" }).waitFor({ timeout: 20000 });
  await p.getByText("Guardado no aplicativo").waitFor({ timeout: 20000 });
  const id = sql("select id from certificados where origem='portal'");
  const linha = sql(`select sig||'|'||cifra||'|'||codigo||'|'||titular||'|'||coalesce(email_cliente,'') from certificados where id='${id}'`).split("|");
  conferir(/^LGT-2026-[A-Z2-9]{6}$/.test(id), `número no formato do aplicativo (${id})`);
  conferir(linha[0] === hex(await assinar(CHAVE, msgCodigo(id))) && linha[1] === hex(await assinar(CHAVE, msgCifra(id))), "assinatura e Cifra feitas com a chave do aplicativo");
  conferir(linha[2] === codigoDaAssinatura(await assinar(CHAVE, msgCodigo(id))), `código ${linha[2]} confere com a chave`);
  conferir(await p.getByText(linha[2], { exact: true }).first().isVisible(), "o código aparece na tela");
  conferir(linha[3] === "Maria Cliente" && linha[4] === "maria@cliente.teste", "titular e e-mail gravados");
  conferir(sql(`select count(*) from storage.objects where bucket_id='certificados' and name='${id}.jpg'`) === "1", "imagem do novo certificado guardada no portal");
  conferir(await p.getByLabel("E-mail do cliente").inputValue() === "maria@cliente.teste", "envio ao cliente já vem com o e-mail");
  conferir(!(await p.getByText(/Google Drive/).count()), "sem Google Drive na tela");
  if (FOTOS) await p.screenshot({ path: `${FOTOS}/fase2-emitido.png` });
  await acessibilidade(p, "certificado emitido");

  console.log("\nBaixar o PDF");
  const [baixado] = await Promise.all([p.waitForEvent("download"), p.getByRole("button", { name: "Baixar PDF", exact: true }).click()]);
  const pdf = readFileSync(await baixado.path());
  conferir(baixado.suggestedFilename() === `${id}.pdf`, `arquivo se chama ${id}.pdf`);
  conferir(pdf.subarray(0, 5).toString() === "%PDF-" && pdf.includes(Buffer.from(`Certificado de autenticidade ${id}`)), "PDF válido, com o título do aplicativo");
  conferir(pdf.length > 150000, `PDF com a imagem em alta (${Math.round(pdf.length / 1024)} KB)`);

  console.log("\nConferir o certificado no arquivo");
  await p.goto(BASE + "#/autenticacoes");
  await p.getByLabel("Buscar certificado").fill(linha[2]);
  await p.getByRole("row", { name: new RegExp(id) }).waitFor();
  const soUm = await p.waitForFunction(() => document.querySelectorAll("tbody tr").length === 1, null, { timeout: 5000 }).then(() => true, () => false);
  conferir(soUm, "busca pelo código acha só esse certificado");
  await p.getByRole("link", { name: `Abrir ${id}` }).click();
  await p.getByRole("dialog", { name: id }).locator("img").waitFor();
  conferir(await p.getByRole("dialog").getByText(linha[2]).isVisible(), "detalhe mostra o código e a imagem guardada");
  await acessibilidade(p, "detalhe do certificado");
  const [b2] = await Promise.all([p.waitForEvent("download"), p.getByRole("dialog").getByRole("button", { name: "Baixar PDF", exact: true }).click()]);
  conferir(readFileSync(await b2.path()).subarray(0, 5).toString() === "%PDF-", "PDF baixado de novo a partir do arquivo");
  await p.keyboard.press("Escape");
  await p.getByLabel("Buscar certificado").fill("");
  await p.getByRole("button", { name: "Não autênticos" }).click();
  await p.getByRole("row", { name: /LGT-2026-APP002/ }).waitFor();
  conferir(await p.waitForFunction(() => document.querySelectorAll("tbody tr").length === 1, null, { timeout: 5000 }).then(() => true, () => false), "filtro Não autênticos mostra só o não autêntico");

  for (const secao of ["chave", "integracoes"]) {
    await p.goto(BASE + "#/administracao?secao=" + secao); await p.reload();
    await p.getByRole("tab", { selected: true }).waitFor(); await p.waitForTimeout(400);
    await acessibilidade(p, "administração › " + secao);
  }
  for (const w of [360, 390]) {
    await p.setViewportSize({ width: w, height: 800 });
    await p.goto(BASE + "#/autenticacoes?novo=1"); await p.reload(); await p.waitForTimeout(600);
    conferir(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `emissão sem rolagem lateral em ${w}px`);
  }
  await p.setViewportSize({ width: 1440, height: 900 });

  console.log("\nEnvio à mão, com tudo pronto");
  await p.goto(BASE + "#/autenticacoes?id=" + id);
  const jan = p.getByRole("dialog");
  await jan.getByLabel("E-mail do cliente").fill("errado");
  await jan.getByRole("button", { name: "Baixar PDF e abrir o Gmail" }).click();
  conferir(await jan.getByText("Confira o e-mail do cliente.").isVisible() && !abertos.length, "e-mail errado não abre o Gmail");
  await jan.getByLabel("E-mail do cliente").fill("maria@cliente.teste");
  const [pdfBaixado] = await Promise.all([p.waitForEvent("download"), jan.getByRole("button", { name: "Baixar PDF e abrir o Gmail" }).click()]);
  conferir(pdfBaixado.suggestedFilename() === `${id}.pdf` && readFileSync(await pdfBaixado.path()).subarray(0, 5).toString() === "%PDF-", "um toque baixa o PDF com o número");
  for (let i = 0; i < 50 && !abertos.length; i++) await p.waitForTimeout(100);
  const q = abertos[0]?.searchParams;
  conferir(abertos.length === 1 && q.get("to") === "maria@cliente.teste" && q.get("su") === `Seu certificado Legitt está pronto · ${id}`, "o Gmail abre com destinatário e assunto");
  conferir(/^Olá, Maria Cliente, /.test(q?.get("body") ?? "") && q.get("body").includes(id) && /@legitt\.br/.test(q.get("body")), "mensagem com nome, número e contato");
  conferir(sql(`select enviado_em is null from certificados where id='${id}'`) === "t", "abrir o Gmail não marca como enviado");
  await acessibilidade(p, "envio ao cliente");
  if (FOTOS) await p.screenshot({ path: `${FOTOS}/envio.png` });
  await jan.getByRole("button", { name: "Marcar como enviado" }).click();
  await jan.getByText(/Marcado como enviado para maria/).waitFor();
  conferir(sql(`select enviado_para from certificados where id='${id}'`) === "maria@cliente.teste", "envio gravado no certificado");
  conferir(sql("select count(*) from registro where acao='certificado.enviar'") === "1", "envio registrado no histórico");

  console.log("\nNo celular: PDF já anexado pelo compartilhar");
  const cel = await nav.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, storageState: await ctx.storageState() });
  await cel.addInitScript(() => {
    navigator.canShare = () => true;
    navigator.share = async (d) => { window.__share = { nome: d.files[0].name, tipo: d.files[0].type, texto: d.text }; };
  });
  const pc = await cel.newPage();
  await pc.goto(BASE + "#/autenticacoes?id=" + id);
  await pc.getByRole("button", { name: "Enviar com o PDF anexado" }).click();
  await pc.getByText("Confira o destinatário antes de enviar.").waitFor();
  const comp = await pc.evaluate(() => window.__share);
  conferir(comp?.nome === `${id}.pdf` && comp.tipo === "application/pdf" && /^Olá, Maria Cliente/.test(comp.texto), "compartilha o PDF e a mensagem");
  conferir(await pc.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "sem rolagem lateral no celular");
  if (FOTOS) await pc.screenshot({ path: `${FOTOS}/envio-cel.png` });
  await cel.close();

  console.log("\nNão autêntico");
  await p.goto(BASE + "#/autenticacoes?novo=1");
  await p.reload();
  await p.getByLabel("Marca", { exact: true }).fill("Nike");
  await p.getByLabel("Nome do cliente").fill("João Cliente");
  await p.getByLabel("E-mail para receber o certificado").fill("joao@cliente.teste");
  await p.getByRole("radio", { name: "Não autêntico" }).click();
  await p.getByRole("button", { name: "costura irregular" }).click();
  await p.getByRole("button", { name: "Gerar certificado" }).last().click();
  await p.getByRole("button", { name: "Emitir agora" }).click();
  await p.getByText("Guardado no aplicativo").waitFor({ timeout: 20000 });
  await p.getByText("Ver a mensagem ou copiar").click();
  conferir(/irregularidades/.test(await p.locator(".mensagem-pronta__texto").innerText()), "mensagem do não autêntico fala das irregularidades");
  conferir(await p.getByText("Não autêntico não leva código").isVisible(), "não autêntico não mostra código de validação");
  const neg = sql("select id from certificados where origem='portal' and veredito='inautentico'");
  conferir(sql(`select codigo is null and cifra is not null from certificados where id='${neg}'`) === "t", "não autêntico: sem código, com Cifra");

  conferir(erros.length === 0, "nenhum erro no console" + (erros.length ? ": " + erros.slice(0, 3).join(" | ") : ""));
  await nav.close();
  console.log(`\n${ok} ok, ${falhas} falha(s)`);
  process.exit(falhas ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
