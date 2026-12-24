// Copia o leitor de texto (Tesseract, gratuito) para public/ocr/, para o portal
// servir tudo do próprio GitHub Pages, sem depender de outro site.
import { copyFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const raiz = join(dirname(new URL(import.meta.url).pathname), "..");
const destino = join(raiz, "public", "ocr");
mkdirSync(destino, { recursive: true });
const tess = dirname(require.resolve("tesseract.js/package.json"));
const core = dirname(require.resolve("tesseract.js-core/package.json"));
const por = dirname(require.resolve("@tesseract.js-data/por/package.json"));
const arquivos = [
  [join(tess, "dist", "worker.min.js"), "worker.min.js"],
  [join(core, "tesseract-core-simd-lstm.wasm.js"), "tesseract-core-simd-lstm.wasm.js"],
  [join(core, "tesseract-core-lstm.wasm.js"), "tesseract-core-lstm.wasm.js"],
  [join(por, "4.0.0_best_int", "por.traineddata.gz"), "por.traineddata.gz"],
];
for (const [de, para] of arquivos) {
  if (!existsSync(de)) throw new Error(`Faltou ${de}`);
  copyFileSync(de, join(destino, para));
}
console.log(`leitor copiado para ${destino}`);
