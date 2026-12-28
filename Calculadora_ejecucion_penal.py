#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
CALCULADORA DE EJECUCIÓN PENAL — Defensa pública BA, versión 1.0 (17/12/2026).
Fuente de proyecto: Matriz_normativa_ingresos.txt + Prompt_control_de_ingresos_actualizado.txt.
Uso por el asistente, NO por la usuaria: extraer los datos del expediente y ejecutar
  python Calculadora_ejecucion_penal.py entrada.json
  python Calculadora_ejecucion_penal.py --ejemplo
  python Calculadora_ejecucion_penal.py --autoprueba
También admite JSON por stdin: python Calculadora_ejecucion_penal.py -
El archivo de entrada y el resultado son temporales por caso; no incorporar datos
personales al archivo maestro ni enviar a servicios externos. Biblioteca estándar.
Es un motor de aritmética verificable, no decide ley más benigna, catálogos,
reincidencia ni concesión. Ejecutar una vez en cada ingreso; revisar alertas.

ENTRADA: ver --ejemplo. Fechas ISO (AAAA-MM-DD) o DD/MM/AAAA.
- pena: total de la pena firme, incluida pena única si corresponde. Tipo prision,
  reclusion o perpetua. Para perpetua no consignar duración. Accesoria art. 52:
  no automatizar, derivar a análisis. No reconstruir suma nominal de condenas.
- inicio: fecha base de la detención actual en el cómputo. Cada crédito anterior
  debe estar judicialmente reconocido o jurídicamente comprobado por el operador.
- creditos: lista de intervalos anteriores al inicio, desde inclusive y hasta
  inclusive (último día reconocido); dias reconocidos debe coincidir. Para un
  total judicial sin fechas usar credito_total_sin_fechas, NO ambas vías.
  [] significa que se comprobó ausencia de otros créditos; null significa desconocido.
- interrupciones: lista de intervalos desde (primer día NO computable) inclusive
  hasta (fecha de reinicio) EXCLUSIVA. [] implica continuidad comprobada. Solo
  intervalos completos acreditados; sin fechas de reinicio, cálculo manual.
- regimen: el asistente confirma la versión mediante la matriz y controles oficiales.
  nacional: anterior_2017 o desde_2017; st_local: moderno o historico_revisar;
  lc_perpetua_anos: 20 o 35 si corresponde; la_meses: 3 o 6 (criterio de defensa).
  art56bis: true/false/null según catálogo aplicable; lc_impedida: true/false/null
  según análisis del caso, no inferido por la calculadora. Puede ejecutar escenarios
  explícitos distintos si hay reforma o duda. No combinar regímenes incompatibles.
- vencimiento_judicial: fecha o null. Si diferencia +/- 1, seguir fecha judicial
  para anticipaciones al vencimiento; fracciones siempre se calculan sobre pena base.
- ingreso_prueba: fecha de ingreso efectivo, no su fecha teórica. Opcional.
- fechas_judiciales: comparación voluntaria de fechas por clave (st_local, lc, etc.).
  fecha_control: explícita (no usa reloj del equipo). alertar próximos 30 días.
- Convención aritmética: sumar meses calendario directamente al inicio, preservando
  el día o último del mes si no existe. Fracción: dividir meses totales + días;
  si queda fracción de mes, 30 días por mes fraccionario y redondeo hacia arriba
  de fracción de día como referencia conservadora (criterio técnico NO regla legal
  confirmada); se marca revisión y método alternativo. La ficha no debe tratar
  resultados fraccionarios dudosos como definitivos. Si el crédito alcanza el
  umbral antes de la fecha base, el desplazamiento es referencia, no fecha histórica
  acreditada. Nunca volver a restar créditos en anticipaciones sobre fechas ajustadas.
- Condena de corta duración, discontinuidad, prisión perpetua, estímulo educativo,
  art. 52, regímenes anteriores a 2011, períodos sin reconocimiento, discrepancias
  judiciales y hechos juveniles: requieren revisar las alertas específicas.
"""
from datetime import date, timedelta
from calendar import monthrange
from fractions import Fraction
import json, sys

REFORMAS = {
    "Ley 25.892":"2004-06-04", "Ley 25.948":"2004-11-21",
    "Ley 12.543":"2000-12-23", "Ley 13.177":"2004-04-29",
    "Ley 14.296":"2011-09-17", "Ley 26.813":"2013-01-25",
    "Ley 27.375":"2017-08-06", "Ley 15.232":"2021-01-27",
    "Ley 27.785":"2025-03-08", "Ley 27.801":"2026-09-05",
}
F2017 = date(2017,8,6)
F2011 = date(2011,9,17)
F2004 = date(2004,6,4)

def fecha(v):
    if v is None: return None
    if not isinstance(v,str): raise ValueError("Fecha debe ser texto o null")
    try:
        if "/" in v:
            d,m,y=map(int,v.split("/")); return date(y,m,d)
        return date.fromisoformat(v)
    except Exception as e: raise ValueError("Fecha inválida: "+str(v)) from e

def fmt(d):
    return d.strftime("%d/%m/%Y") if d else None

def entero(v, nombre):
    if type(v) is not int or v<0: raise ValueError(nombre+": entero no negativo requerido")
    return v

def sumar_meses(d, n):
    i=d.year*12+d.month-1+n
    y,m=divmod(i,12); m+=1
    return date(y,m,min(d.day,monthrange(y,m)[1]))

def sumar(d, m=0, dias=0):
    return sumar_meses(d,m)+timedelta(days=dias)

def techo(x):
    return -(-x.numerator//x.denominator)

def edad(nacimiento, hecho):
    if not nacimiento or not hecho: return None
    if nacimiento>hecho: raise ValueError("Nacimiento posterior al hecho")
    return hecho.year-nacimiento.year-((hecho.month,hecho.day)<(nacimiento.month,nacimiento.day))

def intervalos(lista, *, anteriores, base):
    if not isinstance(lista,list):
        raise ValueError("No surge continuidad o créditos: indicar lista comprobada o revisar")
    filas=[]
    for p in lista:
        a,b=fecha(p["desde"]),fecha(p["hasta"])
        if not a or not b: raise ValueError("Período sin ambos extremos: no automatizable")
        # Créditos: hasta inclusive. Interrupción: hasta = reinicio exclusivo.
        if anteriores: b+=timedelta(days=1)
        if b<=a: raise ValueError("Intervalo invertido o vacío: "+str(p))
        if anteriores and b>base: raise ValueError("Crédito anterior invade fecha base")
        if not anteriores and a<base: raise ValueError("Interrupción previa a fecha base")
        dias=(b-a).days
        if anteriores and entero(p["dias_reconocidos"],"días reconocidos")!=dias:
            raise ValueError("Días reconocidos no coinciden con período calendario. Revisar cómputo especial.")
        filas.append((a,b,dias))
    filas.sort()
    for x,y in zip(filas,filas[1:]):
        if y[0]<x[1]: raise ValueError("Intervalos superpuestos; no sumar dos veces")
    return filas

def ajustar(base_sin_credito, credito, brechas):
    # Las interrupciones posteriores al inicio se trasladan solo si impiden alcanzar
    # el umbral: si el objetivo coincide con primer día no computable, ya se alcanzó.
    d=base_sin_credito-timedelta(days=credito)
    sumados=0
    for a,b,n in brechas:
        if a<d:
            d+=timedelta(days=n); sumados+=n
        else: break
    return d,sumados

def calcular(e):
    a=[]; resultado={}
    def alerta(t):
        if t not in a: a.append(t)
    base=fecha(e.get("inicio")); control=fecha(e.get("fecha_control"))
    if not base or not control: raise ValueError("Faltan fecha base o fecha de control")
    if base>control: alerta("Inicio de detención posterior al control: revisar cronología.")
    h0=fecha(e.get("hecho_desde")); h1=fecha(e.get("hecho_hasta")) or h0
    if h0 and h1<h0: raise ValueError("Intervalo de hecho invertido")
    n=fecha(e.get("nacimiento")); edad0=edad(n,h0); edad1=edad(n,h1)
    if edad0 is not None and edad0<18: alerta("Hecho juvenil o mixto: revisar régimen específico; fechas ordinarias son solo referencias.")
    if h0 is None: alerta("No surge fecha del hecho; no elegir versión normativa por sentencia.")
    reformas=[{"ley":k,"vigencia":fmt(fecha(v)),"situacion":"posterior" if h1<fecha(v) else "cruza_intervalo" if h0<fecha(v)<=h1 else "anterior_o_al_hecho"} for k,v in sorted(REFORMAS.items(),key=lambda kv:kv[1])] if h0 else []
    if any(x["situacion"]=="cruza_intervalo" for x in reformas): alerta("El intervalo del hecho cruza reforma: ejecutar escenarios completos y comparar.")
    pena=e["pena"]; tipo=pena["tipo"]
    if tipo not in ("prision","reclusion","perpetua"): raise ValueError("Tipo de pena no reconocido")
    perpetua=tipo=="perpetua"
    meses=12*entero(pena.get("anos",0),"años")+entero(pena.get("meses",0),"meses")
    dias=entero(pena.get("dias",0),"días")
    if dias>=30: alerta("Duración con 30 o más días adicionales: verificar expresión y normalización judicial antes de aplicar umbrales por años.")
    if perpetua and (meses or dias): raise ValueError("Pena perpetua no tiene duración temporal")
    if not perpetua and not (meses or dias): raise ValueError("Pena temporal sin duración")
    if pena.get("accesoria_art52") is not False:
        raise ValueError("Accesoria art. 52 presente/no comprobada; cálculo individual obligatorio")
    if pena.get("unificacion") is True: alerta("Usada la pena única firme; cotejar art. 58 y tipo de unificación, no recalcular pena nominal.")
    if e.get("estimulo_educativo") not in (False,None): alerta("Estímulo educativo: no aplicado automáticamente; revisar alcance y fechas del beneficio.")
    creditos=e.get("creditos")
    global_c=e.get("credito_total_sin_fechas")
    if global_c is not None:
        if creditos: raise ValueError("No combinar crédito global con períodos individuales")
        credito=entero(global_c,"total global")
        filas=[]
        alerta("Crédito global reconocido sin fechas: verificar procedencia y superposición antes de dar fechas definitivas.")
    else:
        filas=intervalos(creditos,anteriores=True,base=base)
        credito=sum(x[2] for x in filas)
    brechas=intervalos(e.get("interrupciones"),anteriores=False,base=base)
    if brechas: alerta("Detenciones discontinuas: contrastar fechas con reconstrucción y cómputo judicial.")
    if perpetua: alerta("Pena perpetua: no inventar vencimiento; revisar versión de LC y condiciones.")
    if not isinstance(e.get("regimen"),dict): raise ValueError("Confirmar regímenes mediante matriz normativa")
    r=e["regimen"]; reg=r.get("nacional"); st=r.get("st_local"); lam=r.get("la_meses")
    if reg not in ("anterior_2017","desde_2017",None): raise ValueError("Régimen nacional inválido")
    if st not in ("moderno","historico_revisar",None): raise ValueError("Régimen ST local inválido")
    if lam is not None and (type(lam) is not int or lam not in (3,6)): raise ValueError("LA: seleccionar 3 o 6 meses, no inferir")
    cat=r.get("art56bis"); lc_imp=r.get("lc_impedida")
    if any(x is not None and type(x) is not bool for x in (cat,lc_imp)): raise ValueError("Catálogo y obstáculo LC: true/false/null")
    if h0 and h1 and (h1<F2017 or h0>=F2017):
        esperado=6 if h1<F2017 else 3
        if lam is not None and lam!=esperado: alerta("LA: versión distinta del criterio cronológico habitual; fundamentar ley más benigna.")
    if h0 and h0<F2011 and st=="moderno": alerta("ST local moderna aplicada a hecho anterior: fundamentar versión más favorable.")
    if reg is None or st is None or lam is None: alerta("Versión normativa pendiente: no completar fechas faltantes por intuición.")
    def punto(nombre, d, estado="referencia_temporal", **extras):
        f={"fecha":fmt(d),"estado":estado,**extras}
        if d and d<=base and credito:
            f["advertencia"]="Fecha ajustada cae antes/en inicio actual: reconstruir períodos para fijar día histórico exacto."
            alerta(nombre+": crédito alcanza o antecede al inicio de detención actual.")
        if d and d>control and (d-control).days<=30: f["proximo_30_dias"]=True
        if d: f["plazo_al_control"]="cumplido" if d<=control else "pendiente"
        if d and any(x[0]<=d<x[1] for x in brechas):
            f["alerta_interrupcion"]="Fecha cae durante una interrupción conocida; revisar posibilidad real e individual."
            alerta(nombre+": fecha durante interrupción de detención.")
        resultado[nombre]=f
        return d
    def umbral(nombre,m=0,dd=0,fraccion=None,estado="referencia_temporal"):
        extra={}
        if fraccion is not None:
            mf=Fraction(meses)*fraccion
            m=mf.numerator//mf.denominator
            dt=(mf-m)*30+Fraction(dias)*fraccion
            dd=techo(dt)
            if mf!=m or dt.denominator!=1:
                # Comparación en días efectivos del intervalo nominal, no sustitución.
                nominal=(sumar(base,meses,dias)-base).days
                alt=base+timedelta(days=techo(Fraction(nominal)*fraccion))
                alt,_=ajustar(alt,credito,brechas)
                extra["metodo_alternativo_dias_reales"]=fmt(alt)
                extra["convencion"]="Fracción de mes a 30 días / fracción de día hacia arriba: confirmar."
                estado="provisional_fraccion_no_entera"
                alerta(nombre+": fracción no entera; revisar convención con cómputo judicial.")
        sin=sumar(base,m,dd); d,g=ajustar(sin,credito,brechas)
        return punto(nombre,d,estado,fecha_sin_credito=fmt(sin),meses_base=m,dias_base=dd,dias_credito_aplicado=credito,dias_interrupciones_sumados=g,**extra)
    ven=None; oficial=fecha(e.get("vencimiento_judicial")); diferencia=None; ven_usado=None
    if not perpetua:
        ven=umbral("vencimiento_control",meses,dias)
        if ven<=base: alerta("Crédito igual o mayor que pena temporal: revisar urgente, no afirmar fecha histórica.")
        if oficial:
            diferencia=(ven-oficial).days
            ven_usado=oficial if abs(diferencia)<=1 else ven
            if abs(diferencia)>1: alerta("Vencimiento divergente: "+str(diferencia)+" días (control menos judicial); fechas de agotamiento son escenarios, no definitivas.")
        else:
            ven_usado=ven; alerta("No surge vencimiento judicial: control aritmético sin confrontación.")
        if ven_usado<=control: alerta("Vencimiento según referencia ya alcanzado: comprobar situación actual y urgencia.")
        elif (ven_usado-control).days<=30: alerta("Vencimiento en próximos 30 días: priorizar control.")
        if brechas and brechas[-1][0]>=ven: alerta("Interrupciones sitúan alguna fecha fuera del vencimiento estimado; revisar cronología.")
    elif oficial:
        alerta("Fecha judicial de vencimiento pese a pena perpetua: cotejar documentación.")
    # 1. Régimen abierto y referencia período de prueba nacional
    punto("regimen_abierto_local",None,"sin_minimo_general_local")
    if reg=="desde_2017":
        prueba=umbral("periodo_prueba_nacional",180) if perpetua else umbral("periodo_prueba_nacional",fraccion=Fraction(1,2))
    else:
        prueba=None
        punto("periodo_prueba_nacional",None,"sin_minimo_expreso_art15_anterior" if reg=="anterior_2017" else "version_pendiente")
    # 2. Salidas transitorias: nacional y provincial no se equiparan.
    if st=="moderno":
        if perpetua or (meses>360 or meses==360 and dias>0):
            umbral("st_local",180)
        else: umbral("st_local",fraccion=Fraction(1,2))
    else: punto("st_local",None,"revision_version_historica" if st=="historico_revisar" else "version_pendiente")
    if reg=="anterior_2017":
        if perpetua: umbral("st_nacional",180)
        else: umbral("st_nacional",fraccion=Fraction(1,2))
    elif reg=="desde_2017":
        ingreso=fecha(e.get("ingreso_prueba"))
        if not perpetua and meses==60 and dias==0:
            punto("st_nacional",None,"revision_exactamente_cinco_anos")
            alerta("Art. 17 nacional: pena de exactamente 5 años, revisar interpretación; no cálculo automático.")
        else:
            espera=12 if perpetua or meses>120 or meses==120 and dias>0 else 6 if meses>60 or meses==60 and dias>0 else 0
            if ingreso and prueba and ingreso<prueba: alerta("Ingreso efectivo a prueba anterior a mínimo teórico: contrastar acto y créditos especiales.")
            d=sumar(ingreso or prueba,espera) if ingreso or prueba else None
            punto("st_nacional",d,"desde_ingreso_efectivo" if ingreso else "minimo_teorico_condicionado_a_ingreso",espera_meses=espera,ingreso_prueba=fmt(ingreso))
    else: punto("st_nacional",None,"version_pendiente")
    # 4. LC se calcula antes de 3. LA previa LC
    lc=None
    if perpetua:
        anos=r.get("lc_perpetua_anos")
        if anos not in (20,35): punto("lc",None,"version_perpetua_pendiente")
        else: lc=umbral("lc",anos*12)
    elif meses>36 or meses==36 and dias>0: lc=umbral("lc",fraccion=Fraction(2,3))
    else: lc=umbral("lc",12 if tipo=="reclusion" else 8)
    resultado["lc"]["obstaculo_juridico_informado"]=lc_imp
    if lc and ven_usado and lc>=ven_usado:
        resultado["lc"]["advertencia"]="Fecha temporal igual/posterior a agotamiento; no egreso anticipado por este cálculo."
        alerta("LC no se anticipa al vencimiento.")
    if lc_imp is True: resultado["lc"]["viabilidad"]="impedimento_sustantivo_informado; fecha solo de referencia"
    if not perpetua and (meses<36 or meses==36 and dias==0):
        punto("la_previa_lc",None,"no_corresponde_por_duracion")
    elif lc is None: punto("la_previa_lc",None,"fecha_lc_pendiente")
    else: punto("la_previa_lc",sumar_meses(lc,-6),"referencia_con_impedimento_lc" if lc_imp is True else "referencia_condicionada",origen=fmt(lc),credito_adicional=0)
    # 5. LA por agotamiento. Se parte de vencimiento ya ajustado, no de fecha base.
    if ven_usado and lam:
        d=sumar_meses(ven_usado,-lam)
        estado="escenario_por_divergencia" if diferencia is not None and abs(diferencia)>1 else "referencia_temporal"
        extra={"meses_anticipacion":lam,"vencimiento_base":fmt(ven_usado),"credito_adicional":0,"catalogo_nacional_informado":cat if lam==3 else None}
        if lam==3 and cat is True: extra["advertencia_juridica"]="Incluido en catálogo informado; fecha solo teórica, evaluar exclusión y régimen preparatorio."
        if estado=="escenario_por_divergencia": extra["alternativa_vencimiento_judicial"]=fmt(sumar_meses(oficial,-lam))
        punto("la_agotamiento",d,estado,**extra)
        if d<base: alerta("LA por agotamiento teórica anterior a inicio actual; verificar historia y régimen de pena corta.")
    else: punto("la_agotamiento",None,"sin_vencimiento_determinable" if perpetua else "version_o_fecha_pendiente")
    # 6. Régimen preparatorio. Catálogo y versión aportados por el análisis.
    if reg=="anterior_2017": punto("regimen_preparatorio",None,"regimen_no_previsto_en_version_seleccionada")
    elif cat is False: punto("regimen_preparatorio",None,"no_corresponde_catalogo_informado")
    elif reg=="desde_2017" and cat is True and ven_usado:
        inicio=sumar_meses(ven_usado,-12)
        # Hitos anclados al vencimiento: 12, 9 y 3 meses antes; evita deriva de fin de mes.
        extra={"salidas_acompanadas_desde":fmt(sumar_meses(ven_usado,-9)),"salidas_sin_supervision_desde":fmt(sumar_meses(ven_usado,-3)),"credito_adicional":0}
        if diferencia is not None and abs(diferencia)>1:
            extra["alternativa_vencimiento_judicial"]=fmt(sumar_meses(oficial,-12))
        punto("regimen_preparatorio",inicio,"escenario_por_divergencia" if diferencia is not None and abs(diferencia)>1 else "referencia_temporal_condicionada",**extra)
    else: punto("regimen_preparatorio",None,"sin_vencimiento_o_catalogo_version_pendiente")
    # Control de fechas judiciales independientes. No normalizar diferencias silenciosamente.
    comparacion={}
    for clave,v in e.get("fechas_judiciales",{}).items():
        if clave not in resultado: raise ValueError("Clave de fecha judicial desconocida: "+clave)
        calc=fecha(resultado[clave]["fecha"]); j=fecha(v)
        delta=(calc-j).days if calc and j else None
        comparacion[clave]={"judicial":fmt(j),"calculada":fmt(calc),"diferencia_dias":delta}
        if delta and abs(delta)>1: alerta(clave+": divergencia temporal relevante de "+str(delta)+" días.")
    # Reincidencia: cálculo de plazo solamente, no determinación de antecedente apto.
    ant=e.get("antecedente")
    control_ant=None
    if ant:
        agot=fecha(ant.get("cumplimiento")); firma=fecha(ant.get("firmeza")); hecho_ant=fecha(ant.get("hecho"))
        ea=edad(n,hecho_ant)
        plazo_m=12*entero(ant.get("anos",0),"años antecedente")+entero(ant.get("meses",0),"meses antecedente")
        plazo_d=entero(ant.get("dias",0),"días antecedente")
        limite=None
        if agot and (plazo_m or plazo_d):
            limite=max(sumar(agot,60),min(sumar(agot,120),sumar(agot,plazo_m,plazo_d)))
        control_ant={"edad_hecho_anterior":ea,"firmeza":fmt(firma),"hecho_posterior_firmeza":None if not firma or not h0 or not h1 else True if h0>firma else False if h1<=firma else None,"limite_plazo_art50":fmt(limite),"plazo_transcurrido_al_hecho":None if not limite or not h0 or not h1 else True if h0>=limite else False if h1<limite else None,"nota":"No determina aptitud: revisar edad, tipo de condena, cumplimiento efectivo según versión y art. 2 CP."}
        if not firma: alerta("Antecedente sin fecha de firmeza; no inferir del registro o cumplimiento.")
    return {"fecha_control":fmt(control),"hecho_desde":fmt(h0),"hecho_hasta":fmt(h1),"edad_hecho_desde":edad0,"edad_hecho_hasta":edad1,"reformas_matriz":reformas,"pena_total_meses":None if perpetua else meses,"pena_total_dias_adicionales":None if perpetua else dias,"inicio_base":fmt(base),"credito_anterior_dias":credito,"creditos_detalle":[{"desde":fmt(x[0]),"hasta_inclusive":fmt(x[1]-timedelta(days=1)),"dias":x[2]} for x in filas],"interrupciones_detalle":[{"desde":fmt(x[0]),"reinicio":fmt(x[1]),"dias_no_computables":x[2]} for x in brechas],"vencimiento_judicial":fmt(oficial),"vencimiento_control":fmt(ven),"diferencia_dias_control_menos_judicial":diferencia,"vencimiento_referencia_anticipaciones":fmt(ven_usado),"control_computo":"sin_contraste" if diferencia is None else "correcto_conservar_judicial" if abs(diferencia)<=1 else "revisar","institutos":resultado,"comparacion_fechas_judiciales":comparacion,"control_antecedente":control_ant,"alertas":a,"nota":"Fechas aritméticas, no decisiones de procedencia. Verificar norma actual, catálogos y ley más benigna."}

def ejemplo():
    # Caso-modelo: fechas de Ficha_Justo.docx, sin nombre ni identificadores.
    return {"fecha_control":"17/12/2026","hecho_desde":"30/08/2025","hecho_hasta":"13/09/2025","nacimiento":"28/11/1997","inicio":"13/09/2025","pena":{"tipo":"prision","anos":1,"meses":4,"dias":0,"accesoria_art52":False,"unificacion":False},"creditos":[],"interrupciones":[],"vencimiento_judicial":"13/01/2027","regimen":{"nacional":"desde_2017","st_local":"moderno","la_meses":3,"art56bis":False,"lc_impedida":True},"ingreso_prueba":None,"estimulo_educativo":False}

def autoprueba():
    from copy import deepcopy
    e=ejemplo(); z=calcular(e)
    assert z["vencimiento_control"]=="13/01/2027"
    assert z["institutos"]["st_local"]["fecha"]=="13/05/2026"
    assert z["institutos"]["lc"]["fecha"]=="13/05/2026"
    assert z["institutos"]["la_agotamiento"]["fecha"]=="13/10/2026"
    assert z["institutos"]["la_previa_lc"]["estado"]=="no_corresponde_por_duracion"
    assert z["institutos"]["regimen_preparatorio"]["estado"]=="no_corresponde_catalogo_informado"
    assert z["edad_hecho_desde"]==27
    # Caso simulado: pena única 6 años, 31 días previos acreditados.
    t=deepcopy(e); t.update(inicio="01/01/2020",hecho_desde="01/01/2020",hecho_hasta="01/01/2020",vencimiento_judicial="01/12/2025",creditos=[{"desde":"01/10/2019","hasta":"31/10/2019","dias_reconocidos":31}])
    t["pena"].update(anos=6,meses=0,unificacion=True); t["regimen"].update(art56bis=True,lc_impedida=False)
    z=calcular(t)
    assert z["credito_anterior_dias"]==31 and z["vencimiento_control"]=="01/12/2025"
    assert z["institutos"]["st_local"]["fecha"]=="01/12/2022"
    assert z["institutos"]["lc"]["fecha"]=="01/12/2023"
    assert z["institutos"]["la_previa_lc"]["fecha"]=="01/06/2023"
    assert z["institutos"]["la_agotamiento"]["fecha"]=="01/09/2025"
    assert z["institutos"]["regimen_preparatorio"]["fecha"]=="01/12/2024"
    assert z["institutos"]["regimen_preparatorio"]["salidas_acompanadas_desde"]=="01/03/2025"
    assert z["institutos"]["regimen_preparatorio"]["salidas_sin_supervision_desde"]=="01/09/2025"
    # Diferencia tolerada.
    v=deepcopy(t); v["vencimiento_judicial"]="02/12/2025"; z=calcular(v)
    assert z["control_computo"]=="correcto_conservar_judicial"
    assert z["institutos"]["la_agotamiento"]["fecha"]=="02/09/2025"
    assert z["institutos"]["lc"]["fecha"]=="01/12/2023"
    # Divergencia mayor muestra dos escenarios.
    v["vencimiento_judicial"]="10/12/2025"; z=calcular(v)
    assert z["control_computo"]=="revisar"
    assert z["institutos"]["la_agotamiento"]["alternativa_vencimiento_judicial"]=="10/09/2025"
    # Brecha desde 1/2/20 a reinicio 1/3/20: 29 días.
    v=deepcopy(t); v["vencimiento_judicial"]=None; v["interrupciones"]=[{"desde":"01/02/2020","hasta":"01/03/2020"}]; z=calcular(v)
    assert z["vencimiento_control"]=="30/12/2025"
    assert z["institutos"]["lc"]["fecha"]=="30/12/2023"
    # No solapamientos.
    v=deepcopy(t); v["creditos"].append({"desde":"20/10/2019","hasta":"31/10/2019","dias_reconocidos":12})
    try: calcular(v)
    except ValueError as ex: assert "superpuestos" in str(ex)
    else: raise AssertionError("Debió rechazar duplicación")
    # Fracción impar, exactamente 5 años, fin de mes, años bisiestos.
    v=deepcopy(e); v["pena"].update(anos=5,meses=0); z=calcular(v)
    assert z["institutos"]["st_nacional"]["estado"]=="revision_exactamente_cinco_anos"
    v["pena"].update(anos=4,meses=1); z=calcular(v)
    assert z["institutos"]["st_local"]["estado"]=="provisional_fraccion_no_entera"
    assert sumar_meses(date(2024,1,31),1)==date(2024,2,29)
    assert sumar_meses(date(2023,1,31),1)==date(2023,2,28)
    # Fecha de antecedente no inferida; límite mínimo de 5 años.
    v=deepcopy(e); v["antecedente"]={"anos":1,"meses":1,"cumplimiento":"20/02/2025","firmeza":None,"hecho":"21/01/2024"}
    z=calcular(v); assert z["control_antecedente"]["limite_plazo_art50"]=="20/02/2030"
    assert z["control_antecedente"]["hecho_posterior_firmeza"] is None
    # Perpetua, sin vencimiento inventado.
    v=deepcopy(e); v["pena"]={"tipo":"perpetua","accesoria_art52":False}; v["vencimiento_judicial"]=None; v["regimen"]["lc_perpetua_anos"]=35
    z=calcular(v); assert z["vencimiento_control"] is None and z["institutos"]["lc"]["fecha"]=="13/09/2060"
    print("AUTOPRUEBA CORRECTA: ficha modelo, crédito único, pena única, tolerancia, divergencia, interrupción, solapamiento, fracciones, fin de mes, reincidencia y perpetua.")

def main():
    if len(sys.argv)!=2: raise SystemExit("Uso: archivo.json | - | --ejemplo | --autoprueba")
    arg=sys.argv[1]
    if arg=="--autoprueba": autoprueba(); return
    if arg=="--ejemplo": print(json.dumps(ejemplo(),ensure_ascii=False,indent=2)); return
    try:
        if arg=="-": e=json.load(sys.stdin)
        else:
            with open(arg,encoding="utf-8") as f: e=json.load(f)
        print(json.dumps(calcular(e),ensure_ascii=False,indent=2))
    except (ValueError,KeyError,TypeError,OverflowError) as ex:
        print(json.dumps({"estado":"revision_requerida","motivo":str(ex)},ensure_ascii=False,indent=2))
        raise SystemExit(2)

if __name__=="__main__": main()
