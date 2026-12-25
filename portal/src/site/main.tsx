import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/poppins/latin-400.css";
import "@fontsource/poppins/latin-500.css";
import "@fontsource/poppins/latin-600.css";
import "../estilo/global.css";
import "./site.css";
import { Site } from "./Site";

createRoot(document.getElementById("raiz")!).render(<StrictMode><Site /></StrictMode>);
