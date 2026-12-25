// Lê a mensagem que o cliente mandou (nome, e-mail, peça) para preencher o certificado.
// Só preenche: quem confere e escolhe o parecer é sempre a pessoa.
import { PRESETS } from "./desenho";

const simples = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
// marcas que também são palavras comuns: só valem escritas sozinhas ou depois de "marca:"
const COMUNS = ["on", "veja", "guess", "coach", "social", "fragment"];

export type Lido = { nome?: string; email?: string; marca?: string; modelo?: string };

const contem = (texto: string, alvo: string) => {
  const t = simples(texto), a = simples(alvo);
  for (let i = t.indexOf(a); i >= 0; i = t.indexOf(a, i + 1)) {
    if (!/[a-z0-9]/.test(t[i - 1] ?? " ") && !/[a-z0-9]/.test(t[i + a.length] ?? " ")) return true;
  }
  return false;
};
const maior = (l: string[]) => [...l].sort((a, b) => b.length - a.length)[0];

export function lerMensagem(texto: string): Lido {
  const linhas = texto.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const campo = (nomes: string) => {
    const r = new RegExp(`^[^a-zà-ú]*(?:${nomes})\\s*[:=–-]\\s*(.+)$`, "i");
    for (const l of linhas) { const m = l.match(r); if (m) return m[1].trim(); }
    return undefined;
  };
  const email = texto.match(/[A-Z0-9._%+-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)*\.[A-Z]{2,}/i)?.[0].toLowerCase();
  const marcas = Object.keys(PRESETS);
  const dita = campo("marca");
  const marca = dita ? marcas.find((m) => simples(m) === simples(dita)) ?? dita
    : maior(marcas.filter((m) => (COMUNS.includes(simples(m)) ? linhas.some((l) => simples(l) === simples(m)) : contem(texto, m))));
  const doCatalogo = maior((PRESETS[marca ?? ""]?.modelos ?? []).map((m) => m.split("|")[0]).filter((m) => contem(texto, m)));
  const modelo = campo("modelo") ?? doCatalogo;
  // sem "Nome:", vale a linha que parece nome de pessoa: 2 a 5 palavras com inicial maiúscula
  const pessoa = /^\p{Lu}\p{L}+(?: (?:d[aeo]s?|e|\p{Lu}\p{L}*)){1,4}$/u;
  const nome = campo("nome completo|nome do cliente|nome|cliente|titular")
    ?? linhas.find((l) => pessoa.test(l) && !marcas.some((m) => contem(l, m)) && !(modelo && contem(l, modelo)));
  return Object.fromEntries(Object.entries({ nome, email, marca, modelo }).filter(([, v]) => v)) as Lido;
}
