// O QR do certificado traz a informação de formato no lugar certo do padrão
// (no aplicativo antigo ela saía virada e muitos leitores não liam).
import { expect, it } from "vitest";
import { qrMatriz } from "../src/certificado/desenho.js";
import { linkDoQr } from "../src/certificado/modelo";

it("formato do QR: nível M, máscara válida e as duas cópias iguais", () => {
  const q = qrMatriz("https://legittbr.github.io/#/LGT-2026-EXEMPL/444444444444")!;
  const { m, n } = q, b = (l: number, c: number) => (m[l][c] ? 1 : 0);
  // do bit 14 ao 0, como manda o padrão ISO 18004
  const a = [0, 1, 2, 3, 4, 5, 7, 8].map((c) => b(8, c)).concat([7, 5, 4, 3, 2, 1, 0].map((l) => b(l, 8)));
  const c2 = [1, 2, 3, 4, 5, 6, 7].map((i) => b(n - i, 8)).concat([8, 7, 6, 5, 4, 3, 2, 1].map((i) => b(8, n - i)));
  expect(a).toEqual(c2);
  // tabela do padrão para o nível M, máscaras 0 a 7
  expect(["101010000010010", "101000100100101", "101111001111100", "101101101001011", "100010111111001", "100000011001110", "100111110010111", "100101010100000"]).toContain(a.join(""));
  expect(m[n - 8][8]).toBe(true);
});

it("o link leva número e código; no não autêntico, só o número", () => {
  expect(linkDoQr({ id: "LGT-2026-EXEMPL", veredito: "autentico", sig: "5a".repeat(32) })).toMatch(/^https:\/\/legittbr\.github\.io\/#\/LGT-2026-EXEMPL\/[A-Z0-9]{12}$/);
  expect(linkDoQr({ id: "LGT-2026-EXEMPL", veredito: "inautentico", sig: "5a".repeat(32) })).toBe("https://legittbr.github.io/#/LGT-2026-EXEMPL");
});
