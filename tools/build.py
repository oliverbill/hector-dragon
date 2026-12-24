#!/usr/bin/env python3
"""Gera o index.html de um só ficheiro: empacota source/src/main.js e troca o script embutido.

Uso: python3 tools/build.py [caminho do esbuild]
"""
import subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
esbuild = sys.argv[1] if len(sys.argv) > 1 else "esbuild"
js = subprocess.run([esbuild, "src/main.js", "--bundle", "--minify", "--format=iife", "--charset=utf8",
                     "--alias:three=./lib/three.module.min.js"], cwd=ROOT / "source",
                    capture_output=True, text=True, check=True).stdout
js = js.replace("</script", "<\\/script").rstrip("\n")
page = ROOT / "index.html"
html = page.read_text(encoding="utf-8")
start = html.index("<script>") + len("<script>")
end = html.index("</script>", start)
page.write_text(html[:start] + js + "\n" + html[end:], encoding="utf-8")
print("index.html", page.stat().st_size, "bytes")
