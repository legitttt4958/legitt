import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Site público (verificação e pedido). Caminhos relativos: funciona em qualquer endereço.
export default defineConfig(({ mode }) => ({
  root: "site",
  envDir: "..",
  base: "./",
  plugins: [react()],
  build: { outDir: mode === "development" ? "../dist-site-local" : "../dist-site", emptyOutDir: true, assetsInlineLimit: 0, sourcemap: false },
  preview: { host: "127.0.0.1", port: 5174, strictPort: true },
}));
