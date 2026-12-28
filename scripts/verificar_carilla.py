#!/usr/bin/env python3
"""Genera la ficha del caso ficticio y verifica con LibreOffice que ocupe una sola carilla."""
import json, re, subprocess, sys, tempfile
from pathlib import Path
RAIZ = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(RAIZ), str(RAIZ / 'py')]
import reglas, ficha

ok = True
for caso in ('caso_ficticio.json', 'caso_ficticio_extenso.json'):
    j = json.loads((RAIZ / 'casos' / caso).read_text())
    d = j.get('datos', j)
    a = reglas.analizar(d, '17/12/2026')
    c = reglas.calcular_escenarios(d, a['escenarios'], '17/12/2026')
    f = ficha.preparar(d, a, c[0])
    with tempfile.TemporaryDirectory() as t:
        p = Path(t) / 'ficha.docx'
        p.write_bytes(ficha.render(f, str(RAIZ / 'fuentes' / 'Formulario_ingreso.docx'), '17/12/2026'))
        subprocess.run(['soffice', '--headless', '--convert-to', 'pdf', '--outdir', t, str(p)], check=True, capture_output=True)
        info = subprocess.run(['pdfinfo', str(Path(t) / 'ficha.pdf')], capture_output=True, text=True, check=True).stdout
        paginas = int(re.search(r'^Pages:\s+(\d+)', info, re.M).group(1))
        print(caso, 'caracteres:', ficha.caracteres(f), 'páginas:', paginas)
        ok &= paginas == 1
sys.exit(0 if ok else 1)
