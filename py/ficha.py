"""Ficha preliminar, auditoría final y renderizado Word sobre una copia de Formulario_ingreso.docx."""
import io
from docx import Document

KEYS = ['regimen_abierto_local', 'st_local', 'la_previa_lc', 'lc', 'la_agotamiento', 'regimen_preparatorio']
LABELS = ['Régimen abierto', 'Salidas transitorias', 'Libertad asistida previa a la libertad condicional',
          'Libertad condicional', 'Libertad asistida previa al agotamiento', 'Régimen preparatorio para la liberación']
FIELDS = ['identidad', 'pedidos', 'hecho_sentencia', 'calificacion', 'pena_otras_causas', 'unificacion', 'detencion_creditos',
          'vencimientos', 'computo', 'juvenil', 'reincidencia', 'nuevo_hecho', 'antecedente', 'firmeza_cumplimiento',
          'hecho_posterior_firmeza', 'cumplimiento_previo', 'dos_condenas', 'plazo_art50', 'edad_antecedente']
HEADERS = ['Apellido y nombre', '¿Qué beneficios pedir?', 'Fecha del hecho y de sentencia', 'Calificación legal',
           'Pena / otras causas o detenciones', 'Unificación de condenas', 'Detenido desde / períodos anteriores computados',
           'Vencimiento judicial / según la defensa', 'Cómputo', 'Hecho antes de los 18 años', 'Reincidencia declarada',
           'Nuevo hecho', 'Última condena potencialmente computable', 'Firmeza del antecedente / cumplimiento de la pena',
           '¿El nuevo hecho fue posterior a esa firmeza?', 'Antes del 08/03/2025: ¿cumplió pena antes del nuevo hecho?',
           'Desde el 08/03/2025: ¿dos o más condenas a pena privativa de libertad?',
           'Plazo art. 50 CP (pena anterior, mín. 5 y máx. 10 años)', '¿Antecedente por hecho antes de los 18 años?']
VALIDAS_SIN_FECHA = ('Sin mínimo general local',)
SN = {"si": "Sí", "no": "No", "no_surge": "No surge", None: "No surge", "": "No surge"}


def _v(x, defecto="No surge"):
    return x if x not in (None, "") else defecto


def fecha_texto(k, inst, calc_inst):
    if k == 'regimen_abierto_local':
        t = "Sin mínimo general local"
        p = calc_inst.get('periodo_prueba_nacional', {})
        if p.get('fecha'): t += "; período de prueba nacional " + p['fecha'] + " (referencia)"
        return t
    c = calc_inst.get(k, {})
    f, est = c.get('fecha'), c.get('estado', '')
    if f:
        cal = ''
        if 'provisional' in est: cal = ' (provisional: fracción no entera)'
        elif 'escenario' in est: cal = ' (escenario por divergencia)'
        elif 'impedimento' in est or inst.get('excluido') is True: cal = ' (teórica)'
        t = f + cal
        if k == 'st_local':
            n = calc_inst.get('st_nacional', {})
            if n.get('fecha') and n['fecha'] != f: t += "; ST nacional " + n['fecha'] + (" (teórica, condicionada a ingreso)" if 'teorico' in n.get('estado', '') else "")
        if k == 'regimen_preparatorio' and c.get('salidas_acompanadas_desde'):
            t += "; acompañadas " + c['salidas_acompanadas_desde'] + "; sin supervisión " + c['salidas_sin_supervision_desde']
        return t
    if est.startswith('no_corresponde') or est.startswith('regimen_no_previsto'): return "No corresponde"
    if est.startswith('revision'): return "Revisión jurídica (" + est.replace('_', ' ') + ")"
    return "No surge"


def definitiva(texto):
    t = texto.lower()
    return not any(x in t for x in ('no corresponde', 'no surge', 'teórica', 'provisional', 'revisión', 'escenario'))


def preparar(datos, analisis, calculo):
    """Ficha preliminar editable a partir de datos, análisis normativo y un escenario de cálculo."""
    res = calculo.get('resultado', {}) if calculo else {}
    ci = res.get('institutos', {})
    ai = analisis.get('institutos', {})
    pena = datos.get('pena') or {}
    ant = datos.get('antecedente') or {}
    inst = {}
    for k in KEYS:
        a = ai.get(k, {})
        f = fecha_texto(k, a, ci)
        obst = a.get('obstaculo', 'No surge')
        benigna = "; ".join(a.get('mas_benigna') or [])
        ley = "Ley aplicable: " + a.get('ley_aplicable', 'No surge') + ". Obstáculo: " + obst + ". Más benigna: " + (benigna or "No surge")
        pedido = a.get('excluido') is False and definitiva(f) and k != 'regimen_abierto_local'
        inst[k] = {'pedido': bool(pedido), 'catalogo': a.get('catalogo', 'No surge'), 'fecha': f, 'ley_obstaculo': ley}
    delitos = "; ".join((d.get('texto') + " (" if d.get('texto') else "") + "art. " + str(d.get('art', '')) +
                        (" inc. " + str(d['inc']) if d.get('inc') else "") + (" párr. " + str(d['parr']) if d.get('parr') else "") +
                        ("" if (d.get('ley') or 'CP').upper() in ('CP', '') else " Ley " + str(d['ley'])) + (")" if d.get('texto') else "")
                        for d in datos.get('delitos') or []) or "No surge"
    if pena.get('tipo') == 'perpetua': pena_t = "Perpetua"
    elif pena.get('tipo'):
        pena_t = "%s de %s año(s), %s mes(es) y %s día(s)" % ({"prision": "Prisión", "reclusion": "Reclusión"}.get(pena["tipo"], pena["tipo"]), pena.get("anos") or 0, pena.get("meses") or 0, pena.get("dias") or 0)
    else: pena_t = "No surge"
    cred = res.get('credito_anterior_dias')
    det = res.get('creditos_detalle') or []
    cred_t = ("; ".join(c['desde'] + " a " + c['hasta_inclusive'] + " (" + str(c['dias']) + " días)" for c in det) +
              ". Total " + str(cred) + " días descontados una vez") if det else ("Total " + str(cred) + " días" if cred else
              "Sin períodos anteriores (comprobado)" if datos.get('creditos_modo') == 'ninguno_comprobado' else "No surge")
    edad0 = res.get('edad_hecho_desde')
    juv = "No surge" if edad0 is None else ("Sí (" + str(edad0) + " años)" if edad0 < 18 else "No")
    ctrl = res.get('control_computo')
    comp = {"correcto_conservar_judicial": "Correcto (incluye diferencia de 1 día)",
            "revisar": "Revisar: diferencia de %s días" % res.get('diferencia_dias_control_menos_judicial'),
            "sin_contraste": "Sin vencimiento judicial para contrastar"}.get(ctrl, "No surge")
    ca = res.get('control_antecedente') or {}
    nh = {"desde_2025": "Desde el 08/03/2025 (Ley 27.785)", "antes_2025": "Antes del 08/03/2025", "cruza": "Intervalo cruza 08/03/2025: ambas hipótesis"}.get(analisis.get('nuevo_hecho'), "No surge")
    tri = {True: "Sí", False: "No", None: "No surge"}
    edad_ant = ca.get('edad_hecho_anterior')
    campos = {
        'identidad': _v(datos.get('nombre')),
        'pedidos': '',
        'hecho_sentencia': "Hecho: " + (_v(datos.get('hecho_desde')) + ((" a " + datos['hecho_hasta']) if datos.get('hecho_hasta') and datos.get('hecho_hasta') != datos.get('hecho_desde') else "")) + ". Sentencia: " + _v(datos.get('sentencia_fecha')),
        'calificacion': delitos,
        'pena_otras_causas': pena_t + ". Otras causas: " + _v(datos.get('otras_causas')),
        'unificacion': {True: "Sí" + (" (" + pena.get('unificacion_tipo') + ")" if pena.get('unificacion_tipo') else ""), False: "No"}.get(pena.get('unificacion'), "No surge"),
        'detencion_creditos': _v(datos.get('inicio')) + ". Períodos anteriores: " + cred_t,
        'vencimientos': "Judicial " + _v(res.get('vencimiento_judicial')) + "; defensa " + _v(res.get('vencimiento_control')),
        'computo': comp,
        'juvenil': juv,
        'reincidencia': SN.get(datos.get('reincidencia_declarada')),
        'nuevo_hecho': nh,
        'antecedente': "No" if ant.get('existe') == 'no' else ("Fecha " + _v(ant.get('fecha_condena')) + "; pena " + _v(ant.get('pena_texto'))) if ant.get('existe') == 'si' else "No surge",
        'firmeza_cumplimiento': "Firmeza " + _v(ant.get('firmeza')) + "; cumplimiento " + _v(ant.get('cumplimiento')) if ant.get('existe') == 'si' else "No corresponde" if ant.get('existe') == 'no' else "No surge",
        'hecho_posterior_firmeza': tri[ca.get('hecho_posterior_firmeza')] if ant.get('existe') == 'si' else "No corresponde" if ant.get('existe') == 'no' else "No surge",
        'cumplimiento_previo': {"total": "Total", "parcial": "Parcial", "no": "No"}.get(ant.get('cumplimiento_previo'), "No surge"),
        'dos_condenas': SN.get(ant.get('dos_condenas')),
        'plazo_art50': tri[ca.get('plazo_transcurrido_al_hecho')] if ant.get('existe') == 'si' else "No corresponde" if ant.get('existe') == 'no' else "No surge",
        'edad_antecedente': "No surge" if edad_ant is None else ("Sí" if edad_ant < 18 else "No"),
    }
    alertas = list(dict.fromkeys((analisis.get('alertas') or []) + (res.get('alertas') or []) +
                                 ([res['motivo']] if res.get('estado') == 'revision_requerida' else [])))
    d = {'campos': campos, 'fecha_hecho': _v(datos.get('hecho_desde')), 'institutos': inst, 'alertas': alertas}
    d['campos']['pedidos'] = pedidos_texto(d)
    return d


def pedidos_texto(d):
    picks = [label + ": " + d['institutos'][k]['fecha'] for k, label in zip(KEYS, LABELS) if d['institutos'][k]['pedido']]
    return "; ".join(picks) or "Sin pedidos identificados"


def auditar(d, datos=None, calculo=None, estado_normativa=None, constancia=""):
    errores, adv = [], []
    if set(d.get('campos', {})) != set(FIELDS): errores.append("Faltan campos del formulario.")
    if set(d.get('institutos', {})) != set(KEYS): errores.append("Faltan filas de institutos: deben ser seis.")
    for k, v in d.get('campos', {}).items():
        if not isinstance(v, str) or not v.strip(): errores.append("Campo vacío (usar 'No surge'): " + k)
    if d.get('campos', {}).get('identidad', 'No surge') in ('No surge', ''): errores.append("Falta apellido y nombre.")
    for k, label in zip(KEYS, LABELS):
        v = d.get('institutos', {}).get(k)
        if not v: continue
        for x in ('catalogo', 'fecha', 'ley_obstaculo'):
            if not str(v.get(x, '')).strip(): errores.append(label + ": columna vacía (" + x + ").")
        if v.get('pedido') and not (definitiva(v.get('fecha', '')) or v.get('fecha', '').startswith(VALIDAS_SIN_FECHA)):
            errores.append(label + ": se pide con fecha no definitiva (" + v.get('fecha', '') + ").")
    if d.get('campos') and d.get('institutos') and set(d['institutos']) == set(KEYS) and d['campos'].get('pedidos') != pedidos_texto(d):
        errores.append("Encabezado de pedidos no coincide con el cuadro: regenerar pedidos.")
    if datos is not None and d.get('fecha_hecho') != (datos.get('hecho_desde') or 'No surge'):
        adv.append("La fecha del hecho de la ficha difiere del registro.")
    res = (calculo or {}).get('resultado', {})
    if res.get('estado') == 'revision_requerida': errores.append("Cálculo no automatizable: " + res.get('motivo', ''))
    if res.get('control_computo') == 'revisar': adv.append("Cómputo divergente respecto del judicial: revisar.")
    total = sum(len(v) for v in d.get('campos', {}).values()) + sum(len(x) for v in d.get('institutos', {}).values() for x in (v.get('catalogo', ''), v.get('fecha', ''), v.get('ley_obstaculo', '')))
    if total > 3600: adv.append("Texto extenso (%d caracteres): verificar que la ficha entre en una carilla." % total)
    if not estado_normativa or not estado_normativa.get('consultado'):
        adv.append("Sin constancia del monitor normativo oficial: actualización no certificada (ficha pendiente).")
    else:
        fallos = [f['nombre'] for f in estado_normativa.get('fuentes', []) if f.get('estado') != 'ok']
        cambios = [f['nombre'] for f in estado_normativa.get('fuentes', []) if f.get('cambio')]
        if fallos: adv.append("Fuentes oficiales con consulta fallida (" + ", ".join(fallos) + "): no presumir ausencia de reformas.")
        if cambios: adv.append("Cambios detectados en fuentes oficiales (" + ", ".join(cambios) + "): revisar pertinencia.")
    if not (constancia or '').strip(): adv.append("Falta constancia del contraste normativo para este ingreso.")
    return {"errores": errores, "advertencias": adv, "ok": not errores}


def _replace_para(p, txt):
    if p.runs:
        p.runs[0].text = txt
        for r in p.runs[1:]: r.text = ''
    else: p.add_run(txt)


def _replace_cell(c, txt):
    _replace_para(c.paragraphs[0], txt)
    for p in c.paragraphs[1:]: _replace_para(p, '')


def render(d, plantilla, hoy):
    """Devuelve bytes .docx. `plantilla` es la ruta o bytes del maestro; nunca se sobreescribe."""
    a = auditar(d, estado_normativa={"consultado": True}, constancia="-")
    if a['errores']: raise ValueError("; ".join(a['errores']))
    doc = Document(io.BytesIO(plantilla) if isinstance(plantilla, (bytes, bytearray)) else plantilla)
    for i, (k, label) in enumerate(zip(FIELDS, HEADERS)):
        _replace_para(doc.paragraphs[i], label + ": " + d['campos'][k])
    _replace_para(doc.paragraphs[20], 'Pedidos y fechas | Ley penal más benigna (art. 2 CP) — control al ' + hoy)
    t = doc.tables[0]
    _replace_cell(t.cell(0, 0), 'Instituto y vigencias\nFecha del hecho: ' + d['fecha_hecho'])
    _replace_cell(t.cell(0, 1), 'Control por beneficio\nDelito de condena: ' + d['campos']['calificacion'])
    for i, k in enumerate(KEYS, 1):
        v = d['institutos'][k]
        original = t.cell(i, 0).text
        _replace_cell(t.cell(i, 0), ('☒ ' if v['pedido'] else '☐ ') + original.strip())
        for j, key in enumerate(('catalogo', 'fecha', 'ley_obstaculo'), 1): _replace_cell(t.cell(i, j), v[key])
    b = io.BytesIO(); doc.save(b); return b.getvalue()
