#!/usr/bin/env python3
"""Copia, sem mudanças, o desenho do certificado do aplicativo atual para o portal.

Uso:  git show origin/main:index.html > /tmp/app.html
      python3 portal/ferramentas/copiar-desenho.py /tmp/app.html
"""
import sys, pathlib

origem = sys.argv[1] if len(sys.argv) > 1 else str(pathlib.Path(__file__).resolve().parents[2] / "index.html")
destino = pathlib.Path(__file__).resolve().parents[1] / "src/certificado/desenho.js"
L = open(origem, encoding="utf-8").read().split("\n")

def idx(*prefixos, start=0):
    for i in range(start, len(L)):
        if L[i].startswith(prefixos):
            return i
    raise SystemExit("Não achei: " + " / ".join(prefixos))

a = idx('const INK = "#0D0D0C";')
w = idx("/* Logo da interface:", "function Wordmark(", start=a)   # o logo da tela é React: fica de fora
m = idx("function marcaNoCanvas(", start=w)
fim1 = idx("const temConteudo = ", start=m)                         # termina depois de baixar()
b = idx("const fonte = (tam", start=fim1)
c = idx("/* ==========", start=idx("async function gerarImagem(", start=b) + 1)
src = "\n".join(L[a:w] + L[m:fim1] + [""] + L[b:c])

NOMES = ["INK", "PAPER", "HAIR", "MUTED", "OXBLOOD", "VERDE", "IMG_W", "IMG_H", "DPR", "VEREDITOS",
         "CATEGORIAS", "MODELOS", "CONSERVACAO", "PONTOS", "IRREGULARIDADES", "METODOS", "RESPONSAVEIS",
         "PRESETS", "novoId", "hoje", "addMeses", "fmtData", "comprimirImagem", "montarPdf", "montarZip",
         "baixar", "hexParaBytes", "bytesParaHex", "codigoDaAssinatura", "normalizarNome", "msgCodigo",
         "msgCifra", "VERSAO_CERT", "desenharCertificado", "gerarImagem", "dimensoesJpeg"]
faltam = [n for n in NOMES if f"const {n} " not in src and f"function {n}(" not in src]
if faltam:
    raise SystemExit("O aplicativo mudou; faltam: " + ", ".join(faltam))

CAB = """// @ts-nocheck
/* Desenho do certificado da Legitt, copiado SEM MUDANÇAS do aplicativo atual
   (index.html, ramo main). Não redesenhar: os certificados emitidos no portal
   precisam sair idênticos aos do aplicativo. Para atualizar, rode
   portal/ferramentas/copiar-desenho.py. */
"""
destino.write_text(CAB + src + "\n\nexport {\n  " + ",\n  ".join(NOMES) + ",\n};\n", encoding="utf-8")
print(f"Copiado para {destino} ({src.count(chr(10)) + 1} linhas).")
