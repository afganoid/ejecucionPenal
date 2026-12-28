"""Motor normativo determinista: catálogos por versión, sugerencia de régimen y escenarios.

Sistematiza Matriz_normativa_ingresos.txt (base 17/12/2026). No decide procedencia ni
concesión: identifica inclusión por delito y versión, sugiere parámetros para la
calculadora y marca cuestiones que requieren revisión jurídica. Nunca transforma un
dato ausente en negativo.
"""
from datetime import date
import re
import unicodedata

import Calculadora_ejecucion_penal as motor

F = motor.fecha
FMT = motor.fmt

VIGENCIAS = {
    "P-12.543": date(2000, 12, 23), "P-13.177": date(2004, 4, 29), "N-25.892": date(2004, 6, 4),
    "N-25.948": date(2004, 11, 21), "P-14.296": date(2011, 9, 17), "N-26.813": date(2013, 1, 25),
    "N-27.375": date(2017, 8, 6), "P-15.232": date(2021, 1, 27), "N-27.785": date(2025, 3, 8),
    "N-27.801": date(2026, 9, 5),
}
INICIO = date(1900, 1, 1)
FIN = date(9999, 12, 31)
ORDINALES = {"primero": "1", "primer": "1", "segundo": "2", "tercero": "3", "tercer": "3", "cuarto": "4",
             "quinto": "5", "sexto": "6", "septimo": "7", "octavo": "8", "noveno": "9"}
RELATIVOS = {"ultimo", "anteultimo", "antepenultimo"}
TITULO_III = ["119", "120", "124", "125", "125bis", "126", "127", "128", "129", "130", "131", "133"]


def _sin_acentos(s):
    return "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn")


def norm_ley(v):
    s = _sin_acentos(str(v or "CP")).lower().replace(".", "").strip()
    if s in ("", "cp", "codigo penal", "11179"): return "CP"
    if s in ("ca", "codigo aduanero", "22415"): return "CA"
    return re.sub(r"[^0-9a-z]", "", s)


def norm_art(v):
    s = _sin_acentos(str(v or "")).lower()
    s = re.sub(r"\bart(iculo|s)?\.?", "", s)
    return re.sub(r"[^0-9a-z]", "", s)


def norm_inc(v):
    s = _sin_acentos(str(v or "")).lower()
    s = re.sub(r"\binc(iso)?\.?", "", s)
    s = re.sub(r"[°ºo]$", "", s.strip())
    return re.sub(r"[^0-9a-z]", "", s)


def norm_parr(v):
    s = _sin_acentos(str(v or "")).lower()
    s = re.sub(r"\bparr(afo)?\.?|\bp\.", "", s)
    s = re.sub(r"[^0-9a-z]", "", s)
    return ORDINALES.get(s, s)


def E(art, inc=None, parr=None, ley="CP", excepto_inc=None):
    return {"ley": ley, "art": norm_art(art), "inc": [norm_inc(i) for i in inc] if inc else None,
            "parr": [norm_parr(p) for p in parr] if parr else None,
            "excepto_inc": [norm_inc(i) for i in excepto_inc] if excepto_inc else None}


def cita(e):
    t = ("CP art. " if e["ley"] == "CP" else "C. Aduanero art. " if e["ley"] == "CA" else "Ley " + e["ley"] + " art. ") + e["art"]
    if e["excepto_inc"]: t += " (salvo inc. " + ", ".join(e["excepto_inc"]) + ")"
    if e["inc"]: t += " inc. " + "/".join(e["inc"])
    if e["parr"]: t += " párr. " + "/".join(e["parr"])
    return t


N2017 = ([E("80")] + [E(a) for a in ("119", "120", "124", "125", "125bis", "126", "127")] + [E("128", parr=["1", "2"]), E("130"),
         E("142bis", parr=["anteultimo"]), E("144ter", inc=["2"]), E("165"), E("166", inc=["2"], parr=["2"]),
         E("170", parr=["antepenultimo", "anteultimo"]), E("145bis"), E("145ter"), E("41quinquies"), E("306")]
         + [E(a, ley="23737") for a in ("5", "6", "7")] + [E(a, ley="CA") for a in ("865", "866", "867")])
N2004 = [E("80", inc=["7"]), E("124"), E("142bis", parr=["anteultimo"]), E("165"), E("170", parr=["anteultimo"])]

FAMILIAS = {
    "cp14": {"nombre": "CP art. 14 (libertad condicional)", "versiones": [
        {"id": "CP-14 anterior a Ley 25.892", "desde": INICIO, "historico": True, "entradas": [],
         "nota": "Prohibición por reincidencia; cotejar versión histórica exacta."},
        {"id": "CP-14 según Ley 25.892", "desde": VIGENCIAS["N-25.892"], "entradas": N2004},
        {"id": "CP-14 según Ley 27.375", "desde": VIGENCIAS["N-27.375"], "entradas": N2017}]},
    "ley24660_56bis": {"nombre": "Ley 24.660 art. 56 bis (período de prueba, ST nacional, LA)", "versiones": [
        {"id": "Ley 24.660 original (sin art. 56 bis)", "desde": INICIO, "entradas": [], "sin_catalogo": True},
        {"id": "Art. 56 bis según Ley 25.948", "desde": VIGENCIAS["N-25.948"], "entradas": N2004},
        {"id": "Art. 56 bis según Ley 27.375", "desde": VIGENCIAS["N-27.375"], "entradas": N2017}]},
    "ley12256_100": {"nombre": "Ley 12.256 art. 100 (catálogo provincial)", "versiones": [
        {"id": "Art. 100 original (Ley 12.256)", "desde": INICIO, "historico": True, "entradas": [], "alcance": [],
         "nota": "Versión original de 1999: verificación individual."},
        {"id": "Art. 100 según Ley 12.543", "desde": VIGENCIAS["P-12.543"], "alcance": ["regimen_abierto", "st", "la"],
         "entradas": [E("80"), E("119", parr=["4"]), E("124"), E("142bis", parr=["ultimo"]), E("144ter", inc=["2"]), E("165"), E("186", inc=["5"])]},
        {"id": "Art. 100 según Ley 13.177", "desde": VIGENCIAS["P-13.177"], "alcance": ["regimen_abierto", "st", "la"],
         "entradas": [E("80")] + [E(a) for a in TITULO_III] + [E("142bis", parr=["ultimo"]), E("144ter", inc=["2"]), E("165"), E("186", inc=["5"])]},
        {"id": "Art. 100 según Ley 14.296", "desde": VIGENCIAS["P-14.296"], "alcance": ["st", "la"],
         "entradas": [E("80", excepto_inc=["1"]), E("119", parr=["2", "3", "4"]), E("120", parr=["2"])]
         + [E(a) for a in ("124", "125", "125bis", "126", "127", "128")]
         + [E("142bis", parr=["ultimo"]), E("144ter", inc=["2"]), E("165"), E("170", parr=["anteultimo"])]},
        {"id": "Art. 100 según Ley 15.232", "desde": VIGENCIAS["P-15.232"], "alcance": ["st", "la"],
         "entradas": [E("79"), E("80")] + [E(a) for a in TITULO_III]
         + [E("142bis", parr=["ultimo"]), E("144ter", inc=["2"]), E("165"), E("170", parr=["anteultimo"])]}]},
}
for _fam in FAMILIAS.values():
    vs = _fam["versiones"]
    for i, v in enumerate(vs):
        v["hasta"] = vs[i + 1]["desde"] if i + 1 < len(vs) else FIN


def comparar(d, e):
    if d["ley"] != e["ley"] or d["art"] != e["art"]: return None
    if e["excepto_inc"]:
        if not d["inc"]: return "revisar"
        return "no_incluido" if d["inc"] in e["excepto_inc"] else "incluido"
    if e["inc"]:
        if not d["inc"]: return "revisar"
        if d["inc"] not in e["inc"]: return None
    if e["parr"]:
        if not d["parr"]: return "revisar"
        if d["parr"] in e["parr"]: return "incluido"
        if d["parr"] in RELATIVOS or any(p in RELATIVOS for p in e["parr"]): return "revisar"
        return None
    return "incluido"


def delito_norm(d):
    return {"ley": norm_ley(d.get("ley")), "art": norm_art(d.get("art")), "inc": norm_inc(d.get("inc")),
            "parr": norm_parr(d.get("parr")), "texto": (d.get("texto") or "").strip()}


def evaluar(delito, version):
    if not delito["art"]:
        return {"resultado": "revisar", "norma": version["id"], "motivo": "Falta artículo"}
    if version.get("historico"):
        return {"resultado": "revisar", "norma": version["id"], "motivo": version.get("nota", "Versión histórica")}
    if version.get("sin_catalogo"):
        return {"resultado": "no_incluido", "norma": version["id"], "motivo": "Sin catálogo en esta versión"}
    hits = [(comparar(delito, e), e) for e in version["entradas"]]
    for r, e in hits:
        if r == "incluido": return {"resultado": "incluido", "norma": version["id"], "motivo": cita(e)}
    for r, e in hits:
        if r == "revisar": return {"resultado": "revisar", "norma": version["id"], "motivo": "Precisar inciso/párrafo frente a " + cita(e)}
    for r, e in hits:
        if r == "no_incluido": return {"resultado": "no_incluido", "norma": version["id"], "motivo": "Excepción " + cita(e)}
    return {"resultado": "no_incluido", "norma": version["id"], "motivo": "No enumerado"}


def versiones_en(familia, desde, hasta):
    return [v for v in FAMILIAS[familia]["versiones"] if v["desde"] <= hasta and v["hasta"] > desde]


def combinar(resultados):
    rs = [r["resultado"] for r in resultados]
    if not rs: return None
    if "incluido" in rs: return "incluido"
    if "revisar" in rs: return "revisar"
    return "no_incluido"


def a_bool(r):
    return True if r == "incluido" else False if r == "no_incluido" else None


def regimen_para(f, perpetua):
    if f is None:
        return {"nacional": None, "st_local": None, "la_meses": None, "lc_perpetua_anos": None}
    reg = {"nacional": "desde_2017" if f >= VIGENCIAS["N-27.375"] else "anterior_2017",
           "st_local": "moderno" if f >= VIGENCIAS["P-14.296"] else "historico_revisar",
           "la_meses": 3 if f >= VIGENCIAS["N-27.375"] else 6}
    if perpetua: reg["lc_perpetua_anos"] = 35 if f >= VIGENCIAS["N-25.892"] else 20
    return reg


def _fecha_segura(v, nombre, errores):
    try:
        return F(v) if v else None
    except ValueError as ex:
        errores.append(nombre + ": " + str(ex)); return None


def analizar(datos, fecha_control):
    errores, alertas = [], []

    def alerta(t):
        if t not in alertas: alertas.append(t)
    control = F(fecha_control)
    h0 = _fecha_segura(datos.get("hecho_desde"), "Fecha del hecho", errores)
    h1 = _fecha_segura(datos.get("hecho_hasta"), "Fecha del hecho (hasta)", errores) or h0
    nac = _fecha_segura(datos.get("nacimiento"), "Nacimiento", errores)
    pena = datos.get("pena") or {}
    perpetua = pena.get("tipo") == "perpetua"
    delitos = [delito_norm(d) for d in datos.get("delitos") or [] if any(str(d.get(k) or "").strip() for k in ("art", "texto", "inc", "parr"))]
    if any(not d["art"] for d in delitos): alerta("Delito sin artículo: catálogos en revisión hasta precisar la calificación.")
    if h0 and h1 and h1 < h0: errores.append("Intervalo del hecho invertido."); h1 = h0
    if not h0: alerta("No surge fecha del hecho: no se selecciona versión normativa (no usar fecha de sentencia).")
    if not delitos: alerta("Sin calificación por artículo: no es posible controlar catálogos.")

    cruces = [k for k, v in VIGENCIAS.items() if h0 and h0 < v <= h1]
    if cruces: alerta("El intervalo del hecho cruza " + ", ".join(cruces) + ": evaluar ambas hipótesis sin combinar regímenes.")
    if nac and h0:
        e0, e1 = motor.edad(nac, h0), motor.edad(nac, h1)
        if e0 < 18: alerta("Hecho juvenil o mixto (edad " + str(e0) + ("-" + str(e1) if e1 != e0 else "") + "): revisión intensiva; Ley 27.801, Ley 13.634, Leyes 22.278/22.803.")
    if perpetua: alerta("Pena perpetua: no inventar vencimiento; revisar versión de LC.")
    if pena.get("accesoria_art52") is not False: alerta("Accesoria art. 52 presente o no comprobada: cálculo individual obligatorio.")
    if pena.get("unificacion"): alerta("Unificación: usar pena única firme; distinguir unificación de penas/condenas (art. 58 CP).")
    reinc = datos.get("reincidencia_declarada") or "no_surge"
    if reinc == "no_surge": alerta("Reincidencia: no surge declaración; no transformar en 'no reincidente'.")

    catalogos = {}
    hasta_post = max(control, h1) if h1 else control
    for fam, info in FAMILIAS.items():
        if not h0:
            catalogos[fam] = {"nombre": info["nombre"], "al_hecho": [], "posteriores": [], "resultado": None, "mas_benigna": []}
            continue
        al_hecho = versiones_en(fam, h0, h1)
        posteriores = [v for v in info["versiones"] if h1 < v["desde"] <= hasta_post]
        filas = []
        for d in delitos:
            ev_h = [evaluar(d, v) for v in al_hecho]
            ev_p = [evaluar(d, v) for v in posteriores]
            filas.append({"delito": d, "al_hecho": ev_h, "posteriores": ev_p, "resultado": combinar(ev_h)})
        res = combinar([{"resultado": f["resultado"]} for f in filas]) if filas else None
        benigna = []
        for f in filas:
            if f["resultado"] == "incluido":
                for ev in f["posteriores"]:
                    if ev["resultado"] == "no_incluido":
                        benigna.append(cita_delito(f["delito"]) + ": no incluido en " + ev["norma"] + " (posible ley posterior más benigna, art. 2 CP)")
        catalogos[fam] = {"nombre": info["nombre"], "al_hecho": [v["id"] for v in al_hecho],
                          "posteriores": [v["id"] for v in posteriores], "filas": filas, "resultado": res, "mas_benigna": benigna}
        for b in benigna: alerta(b)

    prov, nac56, cp14 = catalogos["ley12256_100"], catalogos["ley24660_56bis"], catalogos["cp14"]
    if prov.get("resultado") and nac56.get("resultado") and {prov["resultado"], nac56["resultado"]} == {"incluido", "no_incluido"}:
        alerta("Conflicto provincial/nacional de catálogos: cotejar separadamente nivel y ley aplicable.")
    if any(c.get("resultado") == "revisar" for c in catalogos.values()):
        alerta("Algún delito requiere precisar inciso/párrafo o versión histórica para el control de catálogos.")

    lc_imp = True if cp14.get("resultado") == "incluido" or reinc == "si" else False if cp14.get("resultado") == "no_incluido" and reinc == "no" else None
    escenarios = []
    puntos = [("Hipótesis: hecho al " + FMT(h0), h0)] if h0 else [("Sin fecha del hecho", None)]
    if h0 and h1 != h0 and regimen_para(h0, perpetua) != regimen_para(h1, perpetua):
        puntos.append(("Hipótesis: hecho al " + FMT(h1), h1))
    for nombre, f in puntos:
        r = regimen_para(f, perpetua)
        fam_v = versiones_en("ley24660_56bis", f, f) if f else []
        cat = cp_f = None
        if f and delitos:
            cat = a_bool(combinar([evaluar(d, fam_v[0]) for d in delitos]))
            cp_f = combinar([evaluar(d, versiones_en("cp14", f, f)[0]) for d in delitos])
        lc_f = True if cp_f == "incluido" or reinc == "si" else False if cp_f == "no_incluido" and reinc == "no" else None
        r.update(art56bis=cat, lc_impedida=lc_f)
        escenarios.append({"nombre": nombre, "fecha_referencia": FMT(f), "regimen": r})

    institutos = analisis_institutos(datos, catalogos, h0, h1, reinc, lc_imp)
    nuevo_hecho = None
    if h0:
        lim = VIGENCIAS["N-27.785"]
        nuevo_hecho = "desde_2025" if h0 >= lim else "antes_2025" if h1 < lim else "cruza"
    return {"errores": errores, "alertas": alertas, "catalogos": _serializar(catalogos), "escenarios": escenarios,
            "institutos": institutos, "nuevo_hecho": nuevo_hecho, "reformas_cruzadas": cruces,
            "fecha_control": FMT(control)}


def cita_delito(d):
    t = ("CP art. " if d["ley"] == "CP" else "C. Aduanero art. " if d["ley"] == "CA" else "Ley " + d["ley"] + " art. ") + d["art"]
    if d["inc"]: t += " inc. " + d["inc"]
    if d["parr"]: t += " párr. " + d["parr"]
    return t


def _serializar(catalogos):
    out = {}
    for k, c in catalogos.items():
        out[k] = dict(c)
        out[k]["filas"] = [{"delito": cita_delito(f["delito"]), "al_hecho": f["al_hecho"], "posteriores": f["posteriores"],
                            "resultado": f["resultado"]} for f in c.get("filas", [])]
    return out


ETIQ = {"incluido": "Incluido", "no_incluido": "No incluido", "revisar": "Revisar", None: "No surge"}


def norma_corta(nid):
    m = re.search(r"Ley (\d+\.\d+)", nid)
    return "L. " + m.group(1) if m and "según" in nid else "orig."


def cita_corta(d):
    t = ("" if d["ley"] == "CP" else "CA " if d["ley"] == "CA" else "L. " + d["ley"] + " ") + "art. " + d["art"]
    if d["inc"]: t += " inc. " + d["inc"]
    if d["parr"]: t += " párr. " + d["parr"]
    return t


def _texto_catalogo(c):
    if not c.get("filas"): return "No surge"
    partes = []
    for f in c["filas"]:
        normas = "/".join(dict.fromkeys(norma_corta(ev["norma"]) for ev in f["al_hecho"]))
        partes.append(cita_corta(f["delito"]) + ": " + ETIQ[f["resultado"]] + " (" + normas + ")")
    return "; ".join(partes)


def analisis_institutos(datos, cat, h0, h1, reinc, lc_imp):
    prov, nac, cp14 = cat["ley12256_100"], cat["ley24660_56bis"], cat["cp14"]
    prov_v = versiones_en("ley12256_100", h0, h1) if h0 else []
    alcance = set(a for v in prov_v for a in v.get("alcance", []))
    rp, rn, rc = prov.get("resultado"), nac.get("resultado"), cp14.get("resultado")
    reinc_txt = {"si": "Reincidencia declarada", "no": "", "no_surge": "Reincidencia: no surge"}[reinc]
    out = {}

    def fila(k, catalogo, ley, obst, excl, benigna=None):
        out[k] = {"catalogo": catalogo, "ley_aplicable": ley, "obstaculo": obst or "No surge", "excluido": excl,
                  "mas_benigna": benigna or []}
    fecha_ok = h0 is not None
    # 1. Régimen abierto
    excl_ra = (rp == "incluido") if "regimen_abierto" in alcance else False if fecha_ok else None
    if rp == "revisar" and "regimen_abierto" in alcance: excl_ra = None
    fila("regimen_abierto_local", "Prov.: " + _texto_catalogo(prov) if "regimen_abierto" in alcance else
         ("No corresponde (art. 100 " + ", ".join(v["id"].split("según ")[-1] for v in prov_v) + " no enumera ingreso al régimen abierto)" if prov_v else "No surge"),
         "Ley 12.256 arts. 100, 119-122; ref. nacional Ley 24.660 arts. 15 y 56 bis",
         "Prohibición art. 100 (" + ", ".join(v["id"] for v in prov_v) + ")" if excl_ra else "Evaluación criminológica y autorización judicial",
         excl_ra, prov.get("mas_benigna"))
    # 2. Salidas transitorias
    excl_l = a_bool(rp) if fecha_ok else None
    excl_n = a_bool(rn) if fecha_ok else None
    obst = []
    if excl_l: obst.append("art. 100 Ley 12.256")
    if excl_n: obst.append("art. 56 bis Ley 24.660")
    excl_st = True if excl_l and excl_n else False if excl_l is False and excl_n is False else None
    fila("st_local", "Prov.: " + _texto_catalogo(prov) + " · Nac.: " + _texto_catalogo(nac),
         "Ley 12.256 arts. 100, 146-147; Ley 24.660 art. 17",
         ("Catálogo " + " y ".join(obst) + ("; evaluar excepción provincial por trabajo/estudio" if excl_l else "")) if obst else None,
         excl_st, prov.get("mas_benigna", []) + nac.get("mas_benigna", []))
    # 3. LA previa a LC
    art104 = any(v["desde"] >= VIGENCIAS["P-14.296"] for v in prov_v)
    excl = True if (rp == "incluido" or rc == "incluido" or reinc == "si") else False if (rp == "no_incluido" and rc == "no_incluido" and reinc == "no") else None
    o = [x for x in ["art. 100 Ley 12.256" if rp == "incluido" else "", "art. 14 CP" if rc == "incluido" else "", reinc_txt] if x]
    fila("la_previa_lc", "Prov.: " + _texto_catalogo(prov) + " · CP-14: " + _texto_catalogo(cp14),
         "Ley 12.256 arts. 100, 104 y 105" + ("" if art104 or not fecha_ok else " (art. 104 incorporado por Ley 14.296: evaluar ley posterior más benigna)"),
         "; ".join(o) or None, excl)
    # 4. LC
    o = [x for x in ["art. 14 CP (" + ", ".join(cp14.get("al_hecho", [])) + ")" if rc == "incluido" else "", reinc_txt] if x]
    fila("lc", "CP-14: " + _texto_catalogo(cp14), "CP arts. 13, 14, 15 y 50", "; ".join(o) or None, lc_imp, cp14.get("mas_benigna"))
    # 5. LA previa al agotamiento
    antes17 = h1 is not None and h1 < VIGENCIAS["N-27.375"]
    o = [x for x in ["art. 56 bis Ley 24.660" if rn == "incluido" else "", ("art. 100 Ley 12.256" if antes17 else "vía local excluida por art. 100 Ley 12.256") if rp == "incluido" else ""] if x]
    if antes17:
        excl_la = True if (rn == "incluido" and rp == "incluido") else False if (rn == "no_incluido" and rp == "no_incluido") else None
    else:
        excl_la = a_bool(rn)
    fila("la_agotamiento", "Nac.: " + _texto_catalogo(nac) + " · Prov.: " + _texto_catalogo(prov),
         ("Ley 24.660 art. 54 histórico (6 meses) y Ley 12.256 arts. 100, 104, 105 (criterio de defensa)" if antes17 else
          "Ley 24.660 arts. 54 y 229 (3 meses); Ley 12.256 arts. 100, 104, 105") + ". Reincidencia sola no excluye LA nacional",
         "; ".join(o) or None, excl_la, nac.get("mas_benigna"))
    # 6. Régimen preparatorio
    if fecha_ok and h1 < VIGENCIAS["N-27.375"]:
        fila("regimen_preparatorio", "No corresponde", "Ley 24.660 arts. 56 bis y 56 quáter (Ley 27.375)",
             "Régimen no previsto a la fecha del hecho; estudiar régimen anterior favorable", True)
    else:
        fila("regimen_preparatorio", "Nac.: " + _texto_catalogo(nac), "Ley 24.660 arts. 56 bis y 56 quáter",
             "Procede para delitos incluidos en el catálogo nacional" if rn == "no_incluido" else None,
             False if rn == "incluido" else True if rn == "no_incluido" else None)
    return out


def armar_entrada(datos, regimen, fecha_control):
    """Convierte el registro de la persona en la entrada JSON de la calculadora original."""
    pena = datos.get("pena") or {}
    p = {"tipo": pena.get("tipo"), "accesoria_art52": pena.get("accesoria_art52"), "unificacion": pena.get("unificacion")}
    if pena.get("tipo") != "perpetua":
        for k in ("anos", "meses", "dias"): p[k] = int(pena.get(k) or 0)
    e = {"fecha_control": fecha_control, "hecho_desde": datos.get("hecho_desde") or None,
         "hecho_hasta": datos.get("hecho_hasta") or None, "nacimiento": datos.get("nacimiento") or None,
         "inicio": datos.get("inicio") or None, "pena": p, "vencimiento_judicial": datos.get("vencimiento_judicial") or None,
         "regimen": {k: regimen.get(k) for k in ("nacional", "st_local", "la_meses", "lc_perpetua_anos", "art56bis", "lc_impedida") if k in regimen},
         "ingreso_prueba": datos.get("ingreso_prueba") or None, "estimulo_educativo": datos.get("estimulo_educativo")}
    modo = datos.get("creditos_modo", "no_surge")
    if modo == "periodos" and not datos.get("creditos"):
        e["creditos"] = None
    elif modo == "periodos":
        e["creditos"] = [{"desde": c["desde"], "hasta": c["hasta"], "dias_reconocidos": int(c["dias_reconocidos"])} for c in datos.get("creditos", [])]
    elif modo == "global":
        e["creditos"] = []; e["credito_total_sin_fechas"] = int(datos.get("credito_global"))
    elif modo == "ninguno_comprobado":
        e["creditos"] = []
    else:
        e["creditos"] = None
    imodo = datos.get("interrupciones_modo", "no_surge")
    e["interrupciones"] = ([{"desde": i["desde"], "hasta": i["hasta"]} for i in datos.get("interrupciones", [])]
                           if imodo == "periodos" and datos.get("interrupciones") else [] if imodo == "continuidad_comprobada" else None)
    ant = datos.get("antecedente") or {}
    if ant.get("existe") == "si":
        e["antecedente"] = {"anos": int(ant.get("anos") or 0), "meses": int(ant.get("meses") or 0), "dias": int(ant.get("dias") or 0),
                            "cumplimiento": ant.get("cumplimiento") or None, "firmeza": ant.get("firmeza") or None,
                            "hecho": ant.get("hecho") or None}
    return e


def calcular_escenarios(datos, escenarios, fecha_control):
    out = []
    for esc in escenarios:
        try:
            entrada = armar_entrada(datos, esc["regimen"], fecha_control)
            res = motor.calcular(entrada)
        except (ValueError, KeyError, TypeError, OverflowError) as ex:
            entrada = locals().get("entrada")
            res = {"estado": "revision_requerida", "motivo": str(ex)}
        out.append({"nombre": esc["nombre"], "entrada": entrada, "resultado": res})
    return out
