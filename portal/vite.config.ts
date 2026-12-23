import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Produção: legitttt4958.github.io/legitt/portal/
// Demonstração (prévia com dados fictícios): caminhos relativos, pasta própria
export default defineConfig(({ mode }) => ({
  base: mode === "demo" ? "./" : "/legitt/portal/",
  plugins: [react()],
  build: {
    outDir: mode === "demo" ? "dist-demo" : "dist",
    assetsInlineLimit: 0,
    sourcemap: false,
  },
  server: { host: "127.0.0.1", port: 5173, strictPort: true },
  preview: { host: "127.0.0.1", port: 4173, strictPort: true },
}));
