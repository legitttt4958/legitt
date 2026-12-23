import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/poppins/latin-400.css";
import "@fontsource/poppins/latin-500.css";
import "@fontsource/poppins/latin-600.css";
import "./estilo/global.css";
import { App } from "./app/App";
import { CONFIGURADO, MODO_DEMO } from "./config";
import { criarBackendDemo } from "./dados/demo";
import { criarBackendSupabase } from "./dados/supabase";

const api = !CONFIGURADO ? null : MODO_DEMO ? criarBackendDemo() : criarBackendSupabase();

createRoot(document.getElementById("raiz")!).render(
  <StrictMode>
    <App api={api} />
  </StrictMode>,
);

// App instalável: guarda a casca do portal para abrir sem internet
if (import.meta.env.PROD && !MODO_DEMO && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL }).catch(() => undefined);
  });
}
