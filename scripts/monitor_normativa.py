#!/usr/bin/env python3
"""Monitor de fuentes normativas oficiales (sin datos personales).

Consulta las URLs de normativa/fuentes.json, normaliza el texto visible y compara su huella
con la consulta anterior. Escribe normativa/estado.json y, si hay cambios, normativa/cambios.md.
Un acceso fallido se registra como tal: nunca se interpreta como ausencia de reformas.
Solo biblioteca estándar.
"""
import hashlib, html, json, re, sys
from datetime import datetime
from pathlib import Path
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

RAIZ = Path(__file__).resolve().parent.parent
FUENTES = RAIZ / 'normativa' / 'fuentes.json'
ESTADO = RAIZ / 'normativa' / 'estado.json'
CAMBIOS = RAIZ / 'normativa' / 'cambios.md'
UA = 'Mozilla/5.0 (compatible; ejecucionPenal-monitor/1.0; +https://github.com/afganoid/ejecucionPenal)'


def texto_visible(raw):
    s = re.sub(r'(?is)<(script|style|noscript|svg|head)\b.*?</\1>', ' ', raw)
    s = re.sub(r'(?s)<!--.*?-->', ' ', s)
    s = re.sub(r'<[^>]+>', ' ', s)
    s = html.unescape(s)
    # Quitar fechas/horas y contadores que cambian en cada visita.
    s = re.sub(r'\b\d{1,2}[:/]\d{2}([:/]\d{2,4})?\b', ' ', s)
    return re.sub(r'\s+', ' ', s).strip()


def consultar(url, timeout=40):
    with urlopen(Request(url, headers={'User-Agent': UA, 'Accept-Language': 'es-AR,es'}), timeout=timeout) as r:
        cuerpo = r.read(15_000_000)
        cs = r.headers.get_content_charset() or 'utf-8'
        return r.status, cuerpo.decode(cs, 'replace')


def main():
    ahora = datetime.now(ZoneInfo('America/Argentina/Buenos_Aires')).strftime('%d/%m/%Y %H:%M')
    fuentes = json.loads(FUENTES.read_text())['fuentes']
    previo = {f['url']: f for f in json.loads(ESTADO.read_text()).get('fuentes', [])} if ESTADO.exists() else {}
    salida, cambios = [], []
    for f in fuentes:
        p = previo.get(f['url'], {})
        reg = {'nombre': f['nombre'], 'url': f['url'], 'tipo': f.get('tipo', 'texto'), 'consultado': ahora,
               'huella': p.get('huella'), 'ultimo_cambio': p.get('ultimo_cambio'), 'cambio': False}
        try:
            status, cuerpo = consultar(f['url'])
            texto = texto_visible(cuerpo)
            if len(texto) < 200: raise ValueError('respuesta sin texto suficiente')
            huella = hashlib.sha256(texto.encode()).hexdigest()
            reg.update(estado='ok', http=status, caracteres=len(texto))
            if f.get('tipo') != 'portal' and p.get('huella') and p['huella'] != huella:
                reg.update(cambio=True, ultimo_cambio=ahora); cambios.append(f)
            reg['huella'] = huella
        except Exception as ex:  # se registra el fallo, no se presume ausencia de novedades
            reg.update(estado='fallo: ' + type(ex).__name__ + ' ' + str(ex)[:120], cambio=False)
        salida.append(reg)
        print(reg['nombre'], reg['estado'], 'CAMBIO' if reg['cambio'] else '')
    ESTADO.write_text(json.dumps({'consultado': ahora, 'nota': 'Detecta cambios de texto en fuentes oficiales; no evalúa pertinencia ni vigencia.', 'fuentes': salida}, ensure_ascii=False, indent=2) + '\n')
    if cambios:
        CAMBIOS.write_text('Cambios detectados el ' + ahora + ' en fuentes oficiales. Revisar texto, vigencia y pertinencia y, si corresponde, actualizar la matriz (solo la fila afectada).\n\n' +
                           '\n'.join('- ' + c['nombre'] + ': ' + c['url'] for c in cambios) + '\n')
    elif CAMBIOS.exists():
        CAMBIOS.unlink()
    return 0


if __name__ == '__main__':
    sys.exit(main())
