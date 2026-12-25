// Operação de ponta a ponta, contra o Supabase local (nunca o de produção):
// nova solicitação com conferência das fotos, fila ao vivo, dois autenticadores
// assumindo ao mesmo tempo, pausa e retomada, emissão ligada, entrega automática
// pelo Gmail (Apps Script de mentira), falha e reenvio sem duplicar, loja parceira.
// Uso: npx supabase start; npx vite; node testes/operacao.e2e.mjs
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import { execSync } from "node:child_process";
import { createServer } from "node:http";
import { createClient } from "@supabase/supabase-js";

const BASE = process.env.BASE || "http://127.0.0.1:5173/legitt/portal/";
const FOTOS = process.env.FOTOS || "";
const st = JSON.parse(execSync("npx supabase status -o json", { stdio: ["ignore", "pipe", "ignore"] }).toString());
const adm = createClient(st.API_URL, st.SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const sql = (q) => execSync(`docker exec -i supabase_db_portal-legitt psql -U postgres -d postgres -tA`, { input: q }).toString().trim();
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

let ok = 0, falhas = 0;
const conferir = (cond, texto) => { if (cond) { ok++; console.log("  ok  ", texto); } else { falhas++; console.log("  FALHOU", texto); } };
async function acessibilidade(p, nome) {
  const r = await new AxeBuilder({ page: p }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  const graves = r.violations.filter((v) => ["serious", "critical"].includes(v.impact));
  conferir(graves.length === 0, `acessibilidade sem problemas graves: ${nome}` + (graves.length ? " → " + graves.map((v) => `${v.id} (${v.nodes.length}) ${v.nodes[0]?.target}`).join("; ") : ""));
}

// --- Apps Script de mentira -------------------------------------------------
const recebidos = [];
let scriptFalha = false;
const SEGREDO = "segredo-de-teste-com-mais-de-24-caracteres";
const script = createServer((req, res) => {
  let corpo = "";
  req.on("data", (d) => (corpo += d));
  req.on("end", () => {
    const d = JSON.parse(corpo || "{}");
    res.setHeader("content-type", "application/json");
    if (d.segredo !== SEGREDO) return res.end(JSON.stringify({ ok: false, erro: "segredo" }));
    if (scriptFalha && d.acao === "enviar") { res.statusCode = 500; return res.end("erro"); }
    recebidos.push(d);
    const drive = d.arquivar || d.acao === "arquivar" ? `https://drive.google.com/file/d/teste-${d.id}/view` : undefined;
    res.end(JSON.stringify({ ok: true, restantes: 90, drive_url: drive }));
  });
});
await new Promise((r) => script.listen(0, "0.0.0.0", r));
const PORTA = script.address().port;
const GATEWAY = execSync(`docker inspect supabase_edge_runtime_portal-legitt --format '{{range .NetworkSettings.Networks}}{{.Gateway}}{{end}}'`).toString().trim();

const PESSOAS = {
  dono: ["dono@teste.legitt", "Davi Lacerda", "admin"],
  aut: ["aut@teste.legitt", "João Vitor Morais", "autenticador"],
  aut2: ["aut2@teste.legitt", "Segundo Autenticador", "autenticador"],
  atend: ["atend@teste.legitt", "Atendimento Teste", "atendimento"],
  loja: ["loja@teste.legitt", "Loja Suez", "loja"],
};
const SENHA = "senha-de-teste-123";

(async () => {
  execSync("npx supabase db reset", { stdio: "ignore" });
  const ids = {};
  for (const [k, [email, nome]] of Object.entries(PESSOAS)) {
    const { data, error } = await adm.auth.admin.createUser({ email, password: SENHA, email_confirm: true, user_metadata: { nome } });
    if (error) throw error;
    ids[k] = data.user.id;
  }
  const suez = sql("select id from clientes where nome = 'Suez Marine Club'");
  for (const k of ["aut", "aut2", "atend", "loja"]) {
    const { error } = await adm.rpc("equipe_alterar", { p_quem: ids.dono, p_alvo: ids[k], p_nome: PESSOAS[k][1], p_papel: PESSOAS[k][2], p_loja: k === "loja" ? suez : null, p_ativo: true, p_motivo: "teste" });
    if (error) throw error;
  }
  const dono = createClient(st.API_URL, st.ANON_KEY, { auth: { persistSession: false } });
  await dono.auth.signInWithPassword({ email: PESSOAS.dono[0], password: SENHA });
  const g = await dono.rpc("guardar_chave", { p_chave: "0f".repeat(32) });
  if (g.error) throw g.error;
  sql(`select public.segredo_gravar('legitt_gmail_url', 'http://${GATEWAY}:${PORTA}/exec', ''); select public.segredo_gravar('legitt_gmail_segredo', '${SEGREDO}', '');`);

  const nav = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
  const erros = [];
  async function entrar(quem, viewport = { width: 1440, height: 900 }) {
    const ctx = await nav.newContext({ viewport, acceptDownloads: true });
    const p = await ctx.newPage();
    p.on("pageerror", (e) => erros.push(`${quem}: ${e.message}`));
    p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|status of 4\d\d|WebSocket/.test(m.text())) erros.push(`${quem}: ${m.text()}`); });
    await p.goto(BASE);
    await p.getByLabel("E-mail").fill(PESSOAS[quem][0]);
    await p.getByLabel("Senha").fill(SENHA);
    await p.getByRole("button", { name: "Entrar" }).click();
    await p.getByRole("heading", { name: /Olá/ }).waitFor();
    return p;
  }

  const atend = await entrar("atend");
  // fotos feitas no navegador: uma nítida (com detalhe) e uma borrada
  const foto = async (texto, borrada = false, lado = 1200) => Buffer.from((await atend.evaluate(([t, b, l]) => {
    const c = document.createElement("canvas"); c.width = l; c.height = Math.round(l * 4 / 3);
    const x = c.getContext("2d");
    x.fillStyle = "#3a3a44"; x.fillRect(0, 0, c.width, c.height);
    for (let i = 0; i < 2600; i++) { x.fillStyle = `hsl(${(i * 37) % 360},40%,${30 + (i % 50)}%)`; x.fillRect((i * 97) % c.width, (i * 53) % c.height, 3 + (i % 9), 3 + (i % 7)); }
    x.fillStyle = "#fff"; x.font = `${Math.round(l / 12)}px sans-serif`; x.fillText(t, l / 10, c.height / 2);
    if (b) { const d = document.createElement("canvas"); d.width = c.width; d.height = c.height; const y = d.getContext("2d"); y.filter = "blur(12px)"; y.drawImage(c, 0, 0); return d.toDataURL("image/jpeg", 0.85).split(",")[1]; }
    return c.toDataURL("image/jpeg", 0.85).split(",")[1];
  }, [texto, borrada, lado])), "base64");
  const arquivo = async (nome, borrada, lado) => ({ name: `${nome}.jpg`, mimeType: "image/jpeg", buffer: await foto(nome, borrada, lado) });

  console.log("\nNova solicitação com conferência automática das fotos");
  await atend.getByRole("button", { name: "Nova solicitação" }).first().click();
  await atend.getByRole("heading", { name: "Nova solicitação" }).waitFor();
  await atend.getByRole("button", { name: /Criar solicitação/ }).click();
  conferir(await atend.getByText("Informe o nome do cliente.", { exact: false }).first().isVisible(), "sem preencher: diz o que falta");
  await atend.getByLabel("Nome do cliente").fill("Maria Cliente");
  conferir(await atend.getByLabel(/Instagram/).count() === 0, "não pede o @ do Instagram");
  await atend.getByLabel("E-mail para receber o certificado").fill("maria@exemplo");
  await atend.getByLabel("Marca").fill("Nike");
  conferir(await atend.getByText("Este e-mail parece incompleto.").isVisible(), "e-mail incompleto é apontado na hora");
  await atend.getByLabel("E-mail para receber o certificado").fill("maria@exemplo.com");
  await atend.getByLabel("Modelo (opcional)").fill("Dunk Low");
  conferir(await atend.getByLabel("Categoria").inputValue() === "Tênis", "a marca preenche a categoria (Nike → Tênis)");
  const slots = ["Lateral de fora", "Lateral de dentro", "Solado", "Etiqueta interna", "Palmilha"];
  conferir((await atend.locator(".slot__rotulo").allInnerTexts()).join("|") === slots.join("|"), "pede as 5 fotos certas para tênis");
  await atend.getByLabel("Adicionar foto: Lateral de fora").setInputFiles(await arquivo("Lateral fora"));
  await atend.getByLabel("Adicionar foto: Lateral de dentro").setInputFiles(await arquivo("Lateral dentro"));
  await atend.getByLabel("Adicionar foto: Solado").setInputFiles(await arquivo("Solado", true));
  await atend.getByLabel("Adicionar foto: Etiqueta interna").setInputFiles(await arquivo("Etiqueta", false, 480));
  await atend.locator(".slot--problema").nth(1).waitFor();
  conferir(await atend.locator(".slot", { hasText: "Solado" }).getByText("pouco nítida").isVisible(), "foto borrada: 'pouco nítida'");
  conferir(await atend.locator(".slot", { hasText: "Etiqueta interna" }).getByText(/pequena demais/).isVisible(), "foto pequena: 'pequena demais'");
  conferir(await atend.locator(".slot--ok").count() === 2, "as nítidas passam na conferência");
  const msg = await atend.locator(".mensagem-pronta__texto").innerText();
  conferir(/Maria/.test(msg) && /Solado \(a enviada ficou pouco nítida\)/.test(msg) && /Palmilha/.test(msg) && !/Lateral de fora/.test(msg), "mensagem pronta pede exatamente o que falta");
  conferir(await atend.locator('a[href^="https://ig.me/m/legitt.br"]').count() === 1, "botão abre o direct da Legitt");
  const semTelefone = await atend.locator("body").innerText();
  conferir(!/whatsapp|telefone/i.test(semTelefone), "nenhuma menção a WhatsApp ou telefone");
  await atend.getByText("Pix já recebido e conferido").click();
  if (FOTOS) await atend.screenshot({ path: `${FOTOS}/fase3-nova-solicitacao.png`, fullPage: true });
  await acessibilidade(atend, "nova solicitação");
  await atend.getByRole("button", { name: "Criar solicitação" }).click();
  await atend.getByRole("heading", { name: /Solicitação #\d+ criada/ }).waitFor({ timeout: 30000 });
  conferir(await atend.getByText(/Ainda não entrou na fila/).isVisible(), "com foto faltando, não entra na fila");
  const solId = sql("select id from solicitacoes order by criado_em desc limit 1");
  conferir(sql(`select count(*) from solicitacao_fotos where solicitacao_id='${solId}'`) === "4", "as 4 fotos foram guardadas");
  conferir(sql(`select count(*) from solicitacao_fotos where solicitacao_id='${solId}' and not ok`) === "2", "as 2 que não passaram ficam marcadas");
  conferir(sql(`select count(*) from storage.objects where bucket_id='fotos' and name like '${solId}/%'`) === "4", "fotos no armazenamento privado, na pasta da solicitação");

  console.log("\nCompletar as fotos libera a fila (prazo do servidor)");
  await atend.getByRole("link", { name: "Abrir solicitação" }).click();
  await atend.locator(".lista-conferencia").waitFor();
  await atend.getByLabel("Enviar foto: Solado").setInputFiles(await arquivo("Solado nítido"));
  await atend.getByText("Foto enviada e conferida.").first().waitFor();
  await atend.getByLabel("Enviar foto: Etiqueta interna").setInputFiles(await arquivo("Etiqueta nítida"));
  await atend.getByText("Foto enviada e conferida.").first().waitFor();
  await atend.getByLabel("Enviar foto: Palmilha").setInputFiles(await arquivo("Palmilha"));
  await atend.locator(".prazo--ok").first().waitFor({ timeout: 15000 });
  conferir(sql(`select estado from solicitacoes where id='${solId}'`) === "na_fila", "fotos completas + pago: entrou na fila");
  const minutos = Number(sql(`select round(extract(epoch from vence_em - liberada_em) / 60) from solicitacoes where id='${solId}'`));
  conferir(minutos === 30, "prazo de 30 minutos contado no servidor");

  console.log("\nFila em cartões, ao vivo, e dois autenticadores ao mesmo tempo");
  const aut = await entrar("aut");
  const aut2 = await entrar("aut2", { width: 390, height: 844 });
  await aut.goto(BASE + "#/fila");
  await aut.locator(".cartao-fila").first().waitFor();
  const cartao = await aut.locator(".cartao-fila").first().innerText();
  conferir(/1º/.test(cartao) && /Nike · Tênis/.test(cartao) && /Maria Cliente/.test(cartao) && /Avulso/.test(cartao) && /restantes/.test(cartao), "cartão: posição, marca · categoria, cliente, pagamento e tempo");
  conferir(await aut.locator(".cartao-fila--ok").count() === 1, "verde com mais de 10 minutos");
  conferir(/Tudo em dia/.test(await aut.locator(".resumos").innerText()), "resumo mostra 'Tudo em dia'");
  await acessibilidade(aut, "fila");
  // ao vivo: a loja manda uma peça e a fila do autenticador mostra sem recarregar
  const loja = await entrar("loja", { width: 360, height: 780 });
  const antes = await aut.locator(".bloco-fila", { hasText: "Na entrada" }).count();
  await loja.getByRole("button", { name: "Enviar peça" }).click();
  await loja.getByLabel("Nome do cliente").fill("Cliente da Loja");
  await loja.getByLabel("E-mail para receber o certificado").fill("cliente.loja@exemplo.com");
  await loja.getByLabel("Marca").fill("Gucci");
  await loja.getByLabel("Categoria").fill("Cinto");
  await loja.getByRole("button", { name: "Enviar para a Legitt" }).click();
  await loja.getByRole("heading", { name: /Solicitação #\d+ criada/ }).waitFor({ timeout: 30000 });
  await aut.locator(".bloco-fila", { hasText: "Na entrada" }).waitFor({ timeout: 10000 });
  conferir(antes === 0 && await aut.locator(".bloco-fila", { hasText: "Na entrada" }).getByText("Gucci · Cinto").isVisible(), "nova peça da loja aparece na fila sem recarregar");
  conferir(sql("select count(*) from avisos a join perfis p on p.id = a.usuario_id where a.titulo = 'Nova solicitação de loja' and p.papel in ('admin','atendimento')") === "2", "admin e atendimento são avisados da peça da loja");

  // mesmo tempo nos dois aparelhos
  await aut.goto(BASE + `#/fila?id=${solId}`);
  await aut2.goto(BASE + `#/fila?id=${solId}`);
  await aut.locator(".analise-prazo .prazo__tempo").waitFor();
  await aut2.locator(".analise-prazo .prazo__tempo").waitFor();
  await espera(1500);
  const [t1, t2] = await Promise.all([aut, aut2].map((p) => p.locator(".analise-prazo .prazo__tempo").innerText()));
  const seg = (t) => { const [m, s] = t.match(/(\d+):(\d+)/).slice(1).map(Number); return m * 60 + s; };
  conferir(Math.abs(seg(t1) - seg(t2)) <= 1, `o mesmo tempo nos dois aparelhos (${t1} e ${t2})`);
  if (FOTOS) await aut.screenshot({ path: `${FOTOS}/fase3-analise-livre.png`, fullPage: true });
  const b1 = aut.getByRole("button", { name: "Assumir" }).first();
  const b2 = aut2.getByRole("button", { name: "Assumir" }).first();
  await Promise.all([b1.click(), b2.click()]);
  await espera(2500);
  conferir(sql(`select count(*) from solicitacao_eventos where solicitacao_id='${solId}' and tipo='assumida'`) === "1", "dois clicam 'Assumir' juntos: só um consegue");
  const dono_do_item = sql(`select autenticador_id from solicitacoes where id='${solId}'`);
  const [vencedor, perdedor] = dono_do_item === ids.aut ? [aut, aut2] : [aut2, aut];
  conferir(await perdedor.getByText(/já assumiu este item|está com outra pessoa/).first().isVisible(), "quem perdeu vê quem está com o item");
  conferir(await vencedor.getByText("seu", { exact: true }).first().isVisible(), "quem ganhou vê a etiqueta 'seu'");
  if (vencedor !== aut) { // o resto do teste segue com o autenticador do computador
    await aut2.getByRole("button", { name: "Devolver para a fila" }).click();
    await aut2.getByRole("dialog").getByRole("button", { name: "Devolver" }).click();
    await aut2.getByText("Item devolvido para a fila.").waitFor();
    await aut.reload();
    await aut.getByRole("button", { name: "Assumir" }).first().click();
    await aut.getByText("Item assumido. Agora ele é seu.").waitFor();
  }

  console.log("\nPausa: pedir foto para o prazo e retomar de onde parou");
  await aut.locator(".item-checklist").first().waitFor();
  const itens = await aut.locator(".item-checklist").allInnerTexts();
  conferir(["Costura", "Tipografia", "Acabamento", "Material"].every((x) => itens.some((i) => i.startsWith(x))) && itens.some((i) => i.startsWith("Solado")), "checklist da marca com costura, tipografia, acabamento e material em destaque");
  conferir(!/autêntic/i.test(await aut.locator(".cartao", { hasText: "Checklist" }).innerText().then((t) => t.replace("O parecer é seu: o portal não sugere resultado.", ""))), "o checklist não sugere parecer");
  await aut.locator(".item-checklist", { hasText: "Costura" }).click();
  await aut.locator(".item-checklist", { hasText: "Solado" }).click();
  await espera(1200);
  conferir(sql(`select conferencia->'pontos' from solicitacoes where id='${solId}'`) === '["costura", "solado"]', "o que foi conferido fica guardado");
  // foto grande: zoom e girar
  await aut.getByRole("button", { name: "Aumentar zoom" }).click();
  conferir(await aut.locator(".visor").getByText("150%").isVisible(), "zoom na foto");
  await aut.getByRole("button", { name: "Comparar lado a lado" }).click();
  conferir(await aut.locator(".visor__duplo .visor__figura").count() === 2, "comparar duas fotos lado a lado");
  if (FOTOS) await aut.screenshot({ path: `${FOTOS}/fase3-analise.png`, fullPage: true });
  await acessibilidade(aut, "análise");
  await aut.getByRole("button", { name: "Fechar comparação" }).click();
  const venceAntes = new Date(sql(`select vence_em from solicitacoes where id='${solId}'`)).getTime();
  await aut.keyboard.press("p");
  await aut.getByRole("dialog", { name: "Pedir foto" }).waitFor();
  await aut.getByLabel("O que falta").fill("Foto da etiqueta da língua, de perto");
  conferir(/etiqueta da língua/.test(await aut.getByRole("dialog").locator(".mensagem-pronta__texto").innerText()), "mensagem pronta para pedir a foto pelo direct");
  await aut.getByRole("button", { name: "Pedir e pausar o prazo" }).click();
  await aut.locator(".analise-prazo .prazo--pausado").waitFor();
  conferir(sql(`select estado from solicitacoes where id='${solId}'`) === "aguardando_cliente", "pedido de foto pausa o prazo");
  const pausado1 = await aut.locator(".analise-prazo .prazo__tempo").innerText();
  await espera(4000);
  const pausado2 = await aut.locator(".analise-prazo .prazo__tempo").innerText();
  conferir(pausado1 === pausado2 && /Pausado com/.test(pausado1), `tempo parado enquanto pausado (${pausado1})`);
  await aut.getByRole("button", { name: /Fotos recebidas/ }).first().click();
  await aut.getByText("Prazo retomado de onde parou.").waitFor();
  const venceDepois = new Date(sql(`select vence_em from solicitacoes where id='${solId}'`)).getTime();
  conferir(venceDepois - venceAntes >= 4000 && venceDepois - venceAntes < 15000, `prazo empurrado pelo tempo da pausa (${Math.round((venceDepois - venceAntes) / 1000)} s)`);
  conferir(sql(`select estado from solicitacoes where id='${solId}'`) === "em_analise", "volta para quem estava com o item");

  console.log("\nParecer, emissão ligada e entrega automática pelo Gmail");
  await aut.getByRole("button", { name: "Parecer e certificado" }).first().click();
  await aut.getByRole("heading", { name: /Emitir · solicitação #/ }).waitFor();
  await aut.locator(".fotos-grade img").first().waitFor({ timeout: 20000 });
  conferir(await aut.getByLabel("Titular").inputValue() === "Maria Cliente", "titular vem da solicitação");
  conferir(await aut.getByLabel("E-mail do cliente").inputValue() === "maria@exemplo.com", "e-mail vem da solicitação");
  conferir(await aut.locator(".fotos-grade img").count() === 5, "as 5 fotos aprovadas vêm para o certificado");
  conferir(await aut.locator('[role="radio"][aria-checked="true"]').count() === 0, "o parecer começa sem escolha");
  conferir(await aut.getByRole("button", { name: "Emitir certificado" }).isDisabled(), "não emite sem a pessoa escolher o parecer");
  await aut.getByRole("radio", { name: "Autêntico", exact: true }).click();
  conferir(await aut.locator(".chips button[aria-pressed='true']", { hasText: "costura" }).count() === 1, "pontos conferidos na análise vêm marcados");
  await aut.locator(".previa-cert img").waitFor();
  await aut.getByRole("button", { name: "Emitir certificado" }).click();
  await aut.getByRole("button", { name: "Emitir agora" }).click();
  await aut.getByRole("heading", { name: "Certificado emitido" }).waitFor({ timeout: 30000 });
  await aut.getByText(/E-mail aceito pelo Gmail para maria@exemplo.com/).waitFor({ timeout: 30000 });
  const certId = sql(`select certificado_id from solicitacoes where id='${solId}'`);
  conferir(/^LGT-\d{4}-[A-Z0-9]{6}$/.test(certId), `certificado ${certId} ligado à solicitação`);
  conferir(sql(`select estado from solicitacoes where id='${solId}'`) === "entregue", "solicitação 'Entregue' quando o Gmail aceitou");
  const enviados = recebidos.filter((r) => r.acao === "enviar" && r.id === certId);
  conferir(enviados.length === 1, "um e-mail só");
  conferir(enviados[0]?.assunto === `Seu certificado Legitt está pronto · ${certId}`, "assunto padrão com o número");
  conferir(/^Olá, Maria Cliente, seu certificado\/LC está pronto!/.test(enviados[0]?.texto ?? ""), "mensagem padrão com o nome da cliente");
  conferir(enviados[0]?.anexo?.tipo === "application/pdf", "PDF anexado");
  if (FOTOS) await aut.screenshot({ path: `${FOTOS}/fase3-emitido-entregue.png`, fullPage: true });
  // repetir sem querer não manda de novo
  const r2 = await aut.evaluate(async ([url, chave, id]) => {
    const s = JSON.parse(localStorage.getItem("legitt-portal") ?? "{}");
    const r = await fetch(`${url}/functions/v1/certificados`, { method: "POST", headers: { "content-type": "application/json", apikey: chave, authorization: `Bearer ${s.access_token}` },
      body: JSON.stringify({ acao: "enviar", id, email: "maria@exemplo.com", pdf: "JVBERi0xLjQK", fotos: [] }) });
    return r.json();
  }, [st.API_URL, st.ANON_KEY, certId]);
  conferir(r2.ja_enviado === true && recebidos.filter((r) => r.acao === "enviar" && r.id === certId).length === 1, "repetir o envio por engano não manda outro e-mail");

  console.log("\nFalha no envio: 'Precisa de você agora' e 'Reenviar'");
  // segunda peça, direto pelo banco (já testamos a tela acima)
  const at = createClient(st.API_URL, st.ANON_KEY, { auth: { persistSession: false } });
  await at.auth.signInWithPassword({ email: PESSOAS.atend[0], password: SENHA });
  const nova2 = await at.rpc("criar_solicitacao", { p: { cliente_nome: "Pedro Cliente", instagram: "pedro", email: "pedro@exemplo.com", marca: "Prada", categoria: "Bolsa", pago: true } });
  const sol2 = nova2.data.id;
  for (const r of ["Frente", "Verso", "Logotipo de perto", "Etiqueta ou gravação interna", "Fecho ou zíper", "Costura de perto"]) {
    const caminho = `${sol2}/${crypto.randomUUID()}.jpg`;
    await at.storage.from("fotos").upload(caminho, await foto(r), { contentType: "image/jpeg" });
    await at.rpc("adicionar_foto", { p_sol: sol2, p_caminho: caminho, p_rotulo: r, p_largura: 1200, p_altura: 1600, p_nitidez: 80, p_ok: true });
  }
  conferir(sql(`select estado from solicitacoes where id='${sol2}'`) === "na_fila", "segunda peça na fila");
  await aut.goto(BASE + `#/fila?id=${sol2}`);
  await aut.getByRole("button", { name: "Assumir" }).first().click();
  await aut.getByText("Item assumido. Agora ele é seu.").waitFor();
  await aut.getByRole("button", { name: "Parecer e certificado" }).first().waitFor();
  await aut.keyboard.press("e");
  await aut.getByRole("heading", { name: /Emitir · solicitação #/ }).waitFor();
  await aut.locator(".fotos-grade img").first().waitFor({ timeout: 20000 });
  await aut.getByRole("radio", { name: "Não autêntico" }).click();
  await aut.getByRole("button", { name: "costura irregular" }).click();
  await aut.locator(".previa-cert img").waitFor();
  scriptFalha = true;
  await aut.getByRole("button", { name: "Emitir certificado" }).click();
  await aut.getByRole("button", { name: "Emitir agora" }).click();
  await aut.getByText(/E-mail não enviado/).waitFor({ timeout: 30000 });
  const cert2 = sql(`select certificado_id from solicitacoes where id='${sol2}'`);
  conferir(sql(`select codigo is null from certificados where id='${cert2}'`) === "t", "não autêntico sem código de validação");
  conferir(sql(`select estado from solicitacoes where id='${sol2}'`) === "emitida" && sql(`select envio_erro is not null from solicitacoes where id='${sol2}'`) === "t", "falha fica registrada; não vira 'Entregue'");
  await atend.goto(BASE + "#/fila");
  await atend.locator(".bloco-fila--erro").waitFor({ timeout: 10000 });
  conferir(/Precisa de você agora/.test(await atend.locator(".bloco-fila--erro").innerText()) && /E-mail não enviado/.test(await atend.locator(".bloco-fila--erro").innerText()), "aparece em 'Precisa de você agora'");
  if (FOTOS) await atend.screenshot({ path: `${FOTOS}/fase3-fila.png`, fullPage: true });
  scriptFalha = false;
  await atend.locator(".bloco-fila--erro .cartao-fila").first().click();
  await atend.getByRole("button", { name: "Reenviar e-mail" }).click();
  await atend.getByText("E-mail enviado para pedro@exemplo.com.").waitFor({ timeout: 30000 });
  conferir(sql(`select estado from solicitacoes where id='${sol2}'`) === "entregue", "'Reenviar' entrega");
  conferir(recebidos.filter((r) => r.acao === "enviar" && r.id === cert2).length === 1, "um e-mail só depois do reenvio");
  conferir(/Resultado|irregularidades/.test(recebidos.find((r) => r.acao === "enviar" && r.id === cert2)?.texto ?? ""), "e-mail do não autêntico fala das irregularidades");

  console.log("\nLoja parceira");
  await loja.goto(BASE + "#/dashboard");
  await loja.locator(".cartao-fila").first().waitFor();
  const daLoja = await loja.locator(".cartao-fila").allInnerTexts();
  conferir(daLoja.length === 1 && /Gucci/.test(daLoja[0]), "a loja vê só a própria solicitação");
  await loja.locator(".cartao-fila").first().click();
  await loja.locator(".lista-conferencia").waitFor();
  conferir(!(await loja.getByText("Observação interna").count()), "a loja não vê campo de observação interna");
  conferir(!(await loja.getByRole("button", { name: /Assumir|Confirmar pagamento|Cancelar/ }).count()), "a loja não tem botões da equipe");
  if (FOTOS) await loja.screenshot({ path: `${FOTOS}/fase3-loja.png`, fullPage: true });
  await acessibilidade(loja, "solicitação da loja");

  console.log("\nTamanhos de tela");
  const telas = [`#/fila`, `#/fila?id=${solId}`, `#/fila?nova=1`];
  for (const w of [360, 390, 768, 1024, 1440]) {
    await aut.setViewportSize({ width: w, height: 860 });
    for (const t of telas) {
      await aut.goto(BASE + t);
      await aut.locator(".titulo-pagina").first().waitFor();
      await espera(400);
      // procura qualquer coisa além da borda direita (fora de faixas que rolam de lado de propósito)
      const fora = await aut.evaluate(() => {
        const W = window.innerWidth;
        const rola = (e) => { for (let x = e.parentElement; x; x = x.parentElement) { const o = getComputedStyle(x).overflowX; if (o === "auto" || o === "scroll") return true; } return false; };
        return [...document.querySelectorAll("body *")].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.right > W + 1 && !rola(e); })
          .slice(0, 3).map((e) => `${e.tagName}.${[...e.classList].join(".")}`);
      });
      conferir(fora.length === 0, `${w}px ${t}: nada sai da tela` + (fora.length ? " → " + fora.join(", ") : ""));
      if (FOTOS && (w === 390 || w === 1440)) await aut.screenshot({ path: `${FOTOS}/fase3-${w}-${t.replace(/[^a-z]+/g, "-").replace(/-$/, "")}.png`, fullPage: true });
    }
  }
  await aut.setViewportSize({ width: 390, height: 844 });
  await aut.goto(BASE + `#/fila?id=${sol2}`);
  await aut.locator(".titulo-pagina").waitFor();
  conferir(await aut.locator(".barra-fixa").count() === 0, "item entregue: sem botão fixo sem função");

  conferir(erros.length === 0, "sem erros no navegador" + (erros.length ? " → " + erros.slice(0, 5).join(" | ") : ""));
  await nav.close();
  script.close();
  console.log(`\n${ok} ok, ${falhas} falha(s)`);
  process.exit(falhas ? 1 : 0);
})().catch((e) => { console.error(e); script.close(); process.exit(1); });
