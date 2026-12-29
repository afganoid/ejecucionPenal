const plegar = s => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
const canon = s => plegar(s.normalize('NFC')).replace(/[,\s]+/g, ' ').trim();
const meses = 'enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre'.split(' ');
const unidades = 'cero uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciseis diecisiete dieciocho diecinueve'.split(' ');
const decenas = 'veinte treinta cuarenta cincuenta sesenta setenta ochenta noventa'.split(' ');
const num = String.raw`(?:\d{1,6}|veinti(?:un[oa]?|dos|tres|cuatro|cinco|seis|siete|ocho|nueve)|(?:${decenas.join('|')})(?: y (?:${unidades.slice(1, 10).join('|')}|un|una))?|${unidades.slice().reverse().join('|')}|un|una)`;
const cantidad = String.raw`${num}(?:\s*\(\s*\d{1,6}\s*\))?`;
const fecha = String.raw`(?:\d{1,2}[/.-]\d{1,2}[/.-]\d{4}|(?:\d{1,2}|primero)\s+de\s+(?:${meses.join('|')}|setiembre)\s+(?:de|del)\s+(?:ano\s+)?\d{4})`;
const rango = String.raw`(?:desde|del|de)\s+(${fecha})\s+(?:hasta(?:\s+el)?|al|a)\s+(\b${fecha})\b`;
const prefijo = String.raw`(?:^|[;.!?]\s+|[\n|])\s*`;
const separador = String.raw`\s*[:|]\s*`;
const finRespuesta = String.raw`(?=[ \t]*(?:[.;!?\n|]|$))`;
const noExplicito = 'no' + finRespuesta;
const vacio = v => v == null || v === 'no_surge' || (typeof v === 'string' && !v.trim());
const porRuta = (o, k) => k.split('.').reduce((p, q) => p?.[q], o);
function guardar(o, k, valor) {
  const partes = k.split('.');
  const hoja = partes.pop();
  partes.reduce((p, q) => p[q] ??= {}, o)[hoja] = valor;
}

function numero(texto) {
  let [palabra, cifra] = texto.split(/\s*\(\s*/);
  if (/^\d+$/.test(palabra)) palabra = +palabra;
  else {
    const valor = s => /^(?:un|una)$/.test(s) ? 1 : unidades.indexOf(s);
    const [decena, unidad] = palabra.split(' y ');
    if (palabra.startsWith('veinti')) palabra = 20 + valor(palabra.slice(6));
    else if (decenas.includes(decena)) palabra = 20 + 10 * decenas.indexOf(decena) + (unidad ? valor(unidad) : 0);
    else palabra = valor(palabra);
  }
  return cifra && palabra !== parseInt(cifra, 10) ? null : palabra;
}

function fechaValida(texto) {
  const a = /^(\d{1,2})([/.-])(\d{1,2})\2(\d{4})$/.exec(texto);
  let d, m, y;
  if (a) [, d, , m, y] = a.map(Number);
  else {
    const [, dia, mes, ano] = /^(\d{1,2}|primero) de (\w+) (?:de|del) (?:ano )?(\d{4})$/.exec(texto.replace(/\s+/g, ' ')) || [];
    d = dia === 'primero' ? 1 : +dia;
    m = meses.indexOf(mes === 'setiembre' ? 'septiembre' : mes) + 1;
    y = +ano;
  }
  const f = new Date(Date.UTC(y, m - 1, d));
  return f.getUTCFullYear() === y && f.getUTCMonth() === m - 1 && f.getUTCDate() === d
    ? [d, m, y].map(n => String(n).padStart(2, '0')).join('/') : null;
}
const orden = fecha => fecha.split('/').reverse().join('');

const fechasActuales = [
  ['nacimiento', 'fecha de nacimiento|nacimiento|nacid[oa] (?:el|en fecha)'],
  ['hecho_desde', 'fecha (?:del|de los) hechos?|hecho(?: desde)?|(?:el )?hecho (?:ocurrio|se cometio) el'],
  ['hecho_hasta', 'hecho hasta|fecha de fin del hecho'],
  ['sentencia_fecha', 'fecha de (?:la )?sentencia|sentencia(?: firme)?(?: (?:del|de fecha|dictada el))?'],
  ['inicio', 'fecha base(?: del computo)?|(?:detenid[oa]|detencion)(?: ininterrumpid[oa])? desde(?: el)?|inicio (?:de la detencion|del computo)'],
  ['vencimiento_judicial', 'vencimiento(?: (?:judicial|de (?:la )?pena))?|(?:la )?pena vence(?:ra)? el'],
  ['ingreso_prueba', 'ingreso efectivo (?:al?|en el) periodo de prueba|ingreso efectivamente al? periodo de prueba(?: el)?'],
];
const fechasAntecedente = [
  ['fecha_condena', 'fecha de (?:la )?(?:condena|sentencia)(?: anterior)?|condena anterior(?: (?:del|de fecha))?'],
  ['hecho', 'fecha del hecho(?: anterior)?|hecho anterior'],
  ['firmeza', 'fecha de firmeza|firmeza(?: de (?:la )?condena anterior)?|quedo firme el'],
  ['cumplimiento', 'fecha de cumplimiento|cumplimiento(?: de (?:la )?pena anterior)?|cumplio (?:la )?pena el'],
];
const pena = String.raw`(?:(prision|reclusion)\s+(perpetua)|((?:${cantidad}\s+(?:anos?|mes(?:es)?|dias?))(?:\s*(?:,\s*(?:y\s+)?|y\s+)\s*${cantidad}\s+(?:anos?|mes(?:es)?|dias?)){0,2})\s+de\s+(prision|reclusion))\b`;
const ley = String.raw`ley\s+(?:n[.º°o]*\s*)?(?:23[. ]?737|22[. ]?415|11[. ]?179)|codigo (?:penal|aduanero)|c\.?\s*[pa]\b\.?`;
const articulo = String.raw`art(?:iculo|\.)\s*(\d{1,4}(?:\s+(?:bis|ter|quater|quinquies))?)\b`;
const inciso = String.raw`(?:\s*,?\s+inc(?:iso|\.)\s*(\d{1,2}|[a-z])\b)?`;
const ordinales = ['primer', 'segundo', 'tercer', 'cuarto', 'quinto', 'sexto', 'septimo', 'octavo', 'noveno', 'decimo'];
const ordinal = String.raw`(?:\d{1,2}[°º]?|${ordinales.join('|')}|primero|tercero|anteultimo|ultimo)`;
const parrafo = String.raw`(?:\s*,?\s+(?:(?:parr(?:afo|\.)\s*(${ordinal}))|(${ordinal})\s+parrafo)\b)?`;

export function crearFuentesPorPersona() {
  const fuentes = new WeakMap();
  return {
    agregar(persona, nuevas) {
      if (!fuentes.has(persona)) fuentes.set(persona, []);
      fuentes.get(persona).push(...nuevas);
    },
    para: (persona, todas) => fuentes.get(persona) ?? todas,
  };
}

export function registroDeOtraPersona(personas, persona, resultado) {
  const citas = new Set(Object.values(resultado.evidencia));
  const normalizarNombre = valor => vacio(valor) ? '' : canon(String(valor));
  const nombreExtraido = normalizarNombre(resultado.datos.nombre);
  return personas.some(p => {
    if (p === persona) return false;
    const nombre = normalizarNombre(p.datos.nombre);
    return nombreExtraido && nombre ? nombreExtraido === nombre
      : Object.values(p.evidencia).some(cita => citas.has(cita));
  });
}

export function extraerRegistro(fuentes) {
  const advertencias = new Set();
  const valores = new Map(), listas = new Map();
  const anotar = (k, v, cita) => {
    if (v == null) { advertencias.add(`Dato inválido o discrepante en ${k}: ${cita}`); return; }
    if (!valores.has(k)) valores.set(k, new Map());
    const opciones = valores.get(k);
    const clave = k === 'nombre' ? canon(v) : v;
    if (!opciones.has(clave)) opciones.set(clave, { v, cita });
  };
  const fila = (k, v, cita) => {
    if (!listas.has(k)) listas.set(k, new Map());
    const clave = JSON.stringify(k === 'delitos' ? [v.ley, v.art, v.inc, v.parr] : v);
    const filas = listas.get(k);
    if (!filas.has(clave)) filas.set(clave, { v, cita });
  };
  for (const { fuente, texto, metodo } of fuentes) {
    if (!texto?.trim() || ['error', 'omitido'].includes(metodo)) continue;
    const original = texto.normalize('NFC');
    const t = plegar(original);
    const citar = m => fuente + ': «' + original.slice(m.index, m.index + m[0].length).trim().replace(/\s+/g, ' ').slice(0, 160) + '»';
    const literal = (m, sub) => {
      const i = m.index + m[0].lastIndexOf(sub);
      return original.slice(i, i + sub.length).trim();
    };
    const extraer = (claves, patron, interpretar = m => m[1], texto = t) => {
      for (const m of texto.matchAll(new RegExp(prefijo + patron, 'g'))) {
        const v = interpretar(m), cita = citar(m);
        if (typeof claves === 'function') claves(v, cita, m);
        else anotar(claves, v, cita);
      }
    };
    const nombre = String.raw`([a-z][a-z'’-]+(?:[ ,]+[a-z][a-z'’-]+){1,9}?)`;
    extraer('nombre', String.raw`(?:apellido y nombre|nombre(?: y apellido)?|(?:persona )?(?:condenad[oa]|imputad[oa]))${separador}${nombre}(?=[ \t]*(?:[.;\n(|]|$))`, m => literal(m, m[1]));
    extraer((_, cita) => advertencias.add('Múltiples personas mencionadas: ' + cita),
      String.raw`(?:condenados|imputados)\s*:[^\n;]+`);

    const inicioAntecedente = /(?:^|\n)[ \t]*(?:ultima condena(?: anterior| potencialmente computable)?|informe de antecedentes|antecedentes(?: penales)?|registro nacional de reincidencia)(?=[ \t]*(?:[:\n;]|$))/.exec(t);
    const esAntecedente = /\b(?:rnr|antecedentes)\b/.test(plegar(fuente).replace(/_/g, ' '));
    const actual = esAntecedente ? '' : t.slice(0, inicioAntecedente?.index ?? t.length);
    const anterior = esAntecedente ? t : inicioAntecedente ? ' '.repeat(inicioAntecedente.index) + t.slice(inicioAntecedente.index) : '';
    const inicioPena = String.raw`(?:${cantidad}\s+(?:anos?|mes(?:es)?|dias?)|(?:prision|reclusion)\s+perpetua)\b`;
    const continuacion = String.raw`(?:como autor[a]?\b|por el delito\b|(?:a\s+)?(?:(?:la|una)\s+pena\b|${inicioPena}))`;
    const palabraNombre = String.raw`(?!${continuacion})[a-z][a-z'’-]+`;
    const palabrasNombre = String.raw`(?:[ \t]+${palabraNombre})`;
    const clausula = String.raw`(?:d\.?[ \t]*n\.?[ \t]*i|documento|argentin[oa]|nacid[oa]|alias|titular|de|con|sin|en|identificad[oa]|domiciliad[oa]|hij[oa]|quien)\b`;
    const palabrasPila = String.raw`(?:[ \t]+(?:${palabraNombre}|y\b))`;
    const invertido = String.raw`${palabraNombre}${palabrasNombre}{0,9}?[ \t]*,[ \t]*(?!${clausula})${palabraNombre}${palabrasPila}{0,9}?`;
    extraer('nombre', String.raw`(?:condenar|imponer)\s+a\s+(${invertido}|${palabraNombre}${palabrasNombre}{1,9}?)(?=[ \t]*[,.;]|\s+${continuacion})`, m => {
      const candidato = literal(m, m[1]);
      const [apellido, nombres] = candidato.split(',');
      const nombreDePila = /^\p{Lu}\S*(?:[ \t]+(?:(?:de|del|la|las|los|y)[ \t]+)*\p{Lu}\S*)*$/u;
      return nombres && !nombreDePila.test(nombres.trim()) ? apellido.trim() : candidato;
    }, actual);
    const fechaCampo = (k, etiqueta, parte = actual) => extraer(k, String.raw`(?:${etiqueta})\s*[:|]?\s*(${fecha})\b`, m => fechaValida(m[1]), parte);
    for (const [k, etiqueta] of fechasActuales) fechaCampo(k, etiqueta);
    // El nacimiento también puede estar identificado en el informe de antecedentes.
    fechaCampo('nacimiento', fechasActuales[0][1], anterior);
    for (const [k, etiqueta] of fechasAntecedente) fechaCampo('antecedente.' + k, etiqueta, anterior);
    extraer((_, cita, m) => {
      const a = fechaValida(m[1]), b = fechaValida(m[2]);
      if (!a || !b || orden(a) > orden(b)) { advertencias.add('Intervalo del hecho inválido: ' + cita); return; }
      anotar('hecho_desde', a, cita); anotar('hecho_hasta', b, cita);
    }, String.raw`(?:fecha (?:del|de los) hechos?|hechos?(?: ocurridos?)?)\s*:?\s*${rango}`, undefined, actual);

    const leerPena = (ant, parte) => {
      const etiqueta = ant ? '(?:pena(?: anterior)?|condena anterior)\\s*(?::|de)\\s*'
        : '(?:(?:pena|condena)(?: unica)?(?: firme)?\\s*(?::|de)\\s*|condenar a [^;\\n]{1,95}? a (?:la pena de )?|imponer (?:la )?pena (?:unica )?de )';
      extraer((_, cita, m) => {
        if (/^\s+en suspenso\b/.test(parte.slice(m.index + m[0].length))) {
          advertencias.add('Pena en suspenso: verificar antes de trasladarla al registro. ' + cita); return;
        }
        const tipo = m[2] || m[4], duracion = {};
        for (const u of (m[3] || '').matchAll(new RegExp(String.raw`(${cantidad})\s+(anos?|mes(?:es)?|dias?)\b`, 'g'))) {
          const k = u[2].startsWith('mes') ? 'meses' : u[2].startsWith('dia') ? 'dias' : 'anos';
          const v = numero(u[1]);
          if (v == null || k in duracion) { advertencias.add('Duración de pena ambigua: ' + cita); return; }
          duracion[k] = v;
        }
        const i = m.index + m[0].lastIndexOf(m[3] || m[1]);
        anotar(ant ? 'antecedente.pena_texto' : 'pena.tipo', ant ? original.slice(i, m.index + m[0].length) : tipo, cita);
        if (ant) anotar('antecedente.existe', 'si', cita);
        else anotar('duración de la pena', JSON.stringify([tipo, duracion.anos, duracion.meses, duracion.dias]), cita);
        for (const [k, v] of Object.entries(duracion)) anotar((ant ? 'antecedente.' : 'pena.') + k, v, cita);
      }, etiqueta + pena, undefined, parte);
    };
    leerPena(false, actual);
    leerPena(true, anterior);
    const opciones = (k, casos, parte = actual) => {
      for (const [patron, valor] of casos) extraer(k, '(?:' + patron + ')\\b(?!\\s+(?:surge|consta|informad[oa]|determinad[oa])\\b)', () => valor, parte);
    };
    opciones('pena.accesoria_art52', [
      ['(?:con (?:la )?|(?:se impone|imponer) (?:la )?)accesoria (?:del )?art(?:iculo|\\.)\\s*52|accesoria (?:del )?art(?:iculo|\\.)\\s*52\\s*:\\s*si', true],
      [String.raw`sin (?:la )?accesoria (?:del )?art(?:iculo|\.)\s*52|accesoria (?:del )?art(?:iculo|\.)\s*52\s*:\s*${noExplicito}`, false],
    ]);
    opciones('pena.unificacion', [['unificacion\\s*:\\s*si|unificacion de (?:penas|condenas)', true], [String.raw`unificacion\s*:\s*${noExplicito}|sin unificacion`, false]]);
    opciones('pena.unificacion_tipo', [['unificacion de penas', 'unificación de penas'],
      ['unificacion de condenas[^;\\n]{0,90}?suma aritmetica', 'unificación de condenas, suma aritmética art. 58 CP']]);
    extraer('otras_causas', 'otras causas(?: o detenciones)?\\s*:[ \\t]*([^\\n;]+)', m => literal(m, m[1]), actual);
    opciones('estimulo_educativo', [['estimulo educativo\\s*:\\s*(?:si|concedido)|se concede (?:el )?estimulo educativo', true],
      [String.raw`estimulo educativo\s*:\s*(?:${noExplicito}|denegado)|se deniega (?:el )?estimulo educativo`, false]]);
    opciones('reincidencia_declarada', [['reincidencia declarada\\s*:\\s*si|se declara (?:la )?reincidencia|declarar(?:lo|la)? reincidente', 'si'],
      [String.raw`reincidencia declarada\s*:\s*${noExplicito}|no se declara (?:la )?reincidencia`, 'no']]);
    opciones('antecedente.existe', [['(?:ultima )?condena(?: anterior)?\\s*:\\s*si', 'si'],
      [String.raw`sin (?:condenas anteriores|antecedentes penales)|(?:ultima )?condena(?: anterior)?\s*:\s*${noExplicito}`, 'no']], anterior);
    opciones('antecedente.cumplimiento_previo', [['cumplimiento previo(?: al nuevo hecho)?\\s*:\\s*total', 'total'],
      ['cumplimiento previo(?: al nuevo hecho)?\\s*:\\s*parcial', 'parcial'],
      [String.raw`cumplimiento previo(?: al nuevo hecho)?\s*:\s*(?:no|ninguno)${finRespuesta}`, 'no']], anterior);
    opciones('antecedente.dos_condenas', [['dos o mas condenas privativas(?: de (?:la )?libertad)?\\s*:\\s*si', 'si'],
      [String.raw`dos o mas condenas privativas(?: de (?:la )?libertad)?\s*:\s*${noExplicito}`, 'no']], anterior);

    extraer((_, cita, m) => {
      const [, descripcion, art, inc, p1, p2, norma] = m;
      const parr = (p1 || p2 || '').replace(/[°º]$/, '');
      const n = ordinales.indexOf(parr.replace(/^(primer|tercer)o$/, '$1'));
      fila('delitos', {
        ...(descripcion ? { texto: literal(m, descripcion) } : {}),
        ley: /23737/.test(norma.replace(/[. ]/g, '')) ? '23737' : /aduanero|22415|^ca$/.test(norma.replace(/[. ]/g, '')) ? 'CA' : 'CP',
        art: art.replace(/\s+/g, ' '), ...(inc ? { inc } : {}), ...(parr ? { parr: n >= 0 ? String(n + 1) : parr } : {}),
      }, cita);
    }, String.raw`(?:calificacion legal\s*:|delito\s*:|como autor[a]? de(?:l delito de)?)\s*(?:([^;\n()]{1,95}?)\s*[,(-]\s*)?${articulo}${inciso}${parrafo}\s*(?:,\s*|(?:del?|de la)\s+)?(${ley})(?!\w)`, undefined, actual);

    opciones('creditos_modo', [['sin (?:periodos anteriores reconocidos|creditos previos reconocidos)|periodos anteriores\\s*:\\s*ninguno', 'ninguno_comprobado']]);
    extraer((_, cita, m) => {
      const dias = numero(m[1]);
      anotar('credito_global', dias, cita);
      if (dias != null) anotar('creditos_modo', 'global', cita);
    }, String.raw`(?:credito global(?: judicial)?|total judicial sin fechas|total (?:de dias )?reconocido sin fechas)\s*:\s*(${cantidad})\s+dias?\b`, undefined, actual);
    extraer((_, cita, m) => {
      const [desde, hasta] = [m[1], m[2]].map(fechaValida), dias = numero(m[3]);
      if (!desde || !hasta || orden(desde) > orden(hasta) || dias == null) { advertencias.add('Período de crédito inválido: ' + cita); return; }
      fila('creditos', { desde, hasta, dias_reconocidos: dias }, cita);
      anotar('creditos_modo', 'periodos', cita);
    }, String.raw`(?:periodo anterior reconocido|periodo de detencion reconocido|credito reconocido)\s*:?\s*${rango}\s*(?:\(\s*|[:,–-]\s*)?(${cantidad})\s+dias?(?:\s+reconocidos)?\b`, undefined, actual);
    opciones('interrupciones_modo', [['sin interrupciones|detencion ininterrumpida|continuidad comprobada', 'continuidad_comprobada']]);
    extraer((_, cita, m) => {
      const [desde, hasta] = [m[1], m[2] || m[3]].map(fechaValida);
      if (!desde || !hasta || orden(desde) >= orden(hasta)) { advertencias.add('Interrupción inválida: ' + cita); return; }
      fila('interrupciones', { desde, hasta }, cita);
      anotar('interrupciones_modo', 'periodos', cita);
    }, String.raw`interrupcion(?: de la detencion)?\s*:?\s*(?:desde(?: el)?\s+)?(${fecha})\s*(?:[,;–-]\s*|\s+)(?:reinicio(?: el)?\s*:?\s*(${fecha})|hasta(?: el)?\s+(${fecha})\s*\(exclusiv[oa]\))`, undefined, actual);
  }

  const datos = {}, evidencia = {};
  const salida = () => ({ datos, evidencia, completados: Object.keys(evidencia).length, advertencias: [...advertencias] });
  for (const [k, opciones] of valores) if (opciones.size > 1) {
    advertencias.add(`Conflicto en ${k}: ${[...opciones.values()].map(o => o.cita).join(' / ')}. Revisá los documentos.`);
  }
  if (valores.get('nombre')?.size > 1 || [...advertencias].some(a => a.startsWith('Múltiples personas'))) {
    advertencias.add('No se completó el registro: separá los documentos de cada persona.');
    return salida();
  }
  const conflicto = k => valores.get(k)?.size > 1;
  for (const k of ['creditos', 'interrupciones']) {
    const registros = [...(listas.get(k)?.values() || [])];
    const solapados = registros.some(({ v }, i) => registros.slice(i + 1).some(({ v: w }) =>
      k === 'creditos' ? orden(v.desde) <= orden(w.hasta) && orden(w.desde) <= orden(v.hasta)
        : orden(v.desde) < orden(w.hasta) && orden(w.desde) < orden(v.hasta)));
    if (solapados || conflicto(k + '_modo') || (k === 'creditos' && conflicto('credito_global'))) {
      if (solapados) advertencias.add(`Períodos de ${k} superpuestos: ${registros.map(o => o.cita).join(' / ')}. Revisá los documentos.`);
      listas.delete(k); valores.delete(k + '_modo');
      if (k === 'creditos') valores.delete('credito_global');
    }
  }
  if (conflicto('duración de la pena')) {
    for (const k of ['tipo', 'anos', 'meses', 'dias']) valores.delete('pena.' + k);
  }
  valores.delete('duración de la pena');
  if (conflicto('pena.unificacion')) valores.delete('pena.unificacion_tipo');
  const antecedente = ['fecha_condena', 'pena_texto', 'anos', 'meses', 'dias', 'hecho', 'firmeza', 'cumplimiento'];
  const discordancia = valores.get('antecedente.existe')?.has('no') && antecedente.some(k => valores.has('antecedente.' + k));
  if (discordancia) advertencias.add('El informe niega antecedentes, pero también consigna datos de una condena. Revisá los documentos.');
  if (discordancia || ['existe', ...antecedente].some(k => conflicto('antecedente.' + k))) {
    for (const k of valores.keys()) if (k.startsWith('antecedente.') && k !== 'antecedente.dos_condenas') valores.delete(k);
  }
  for (const [k, opciones] of valores) if (opciones.size === 1) {
    const [{ v, cita }] = opciones.values();
    guardar(datos, k, v); evidencia[k] = cita;
  }
  for (const [k, registros] of listas) {
    datos[k] = [...registros.values()].map(({ v, cita }, i) => {
      for (const campo of Object.keys(v)) evidencia[`${k}.${i}.${campo}`] = cita;
      return v;
    });
  }
  return salida();
}

export function aplicarRegistro(persona, resultado, { sobrescribir = false } = {}) {
  const aplicados = [], omitidos = [], advertencias = [...resultado.advertencias];
  const { datos, evidencia } = persona;
  if (resultado.datos.nombre && !vacio(datos.nombre) && canon(resultado.datos.nombre) !== canon(datos.nombre)) {
    advertencias.push('El nombre extraído no coincide con la persona del registro. Verificá la identidad y los documentos antes de copiar datos.');
    return { aplicados, omitidos: Object.keys(resultado.evidencia), advertencias };
  }
  const duracionOmitida = new Set();
  if (!sobrescribir) {
    for (const [grupo, campos, etiqueta] of [
      ['pena', ['tipo', 'anos', 'meses', 'dias'], 'la pena'],
      ['antecedente', ['anos', 'meses', 'dias'], 'la pena del antecedente'],
    ]) {
      const claves = campos.map(campo => grupo + '.' + campo);
      const extraidas = claves.filter(k => Object.hasOwn(resultado.evidencia, k));
      if (!extraidas.length || claves.every(k => vacio(porRuta(datos, k)))) continue;
      extraidas.forEach(k => duracionOmitida.add(k));
      const contradicePerpetua = grupo === 'pena' &&
        ((resultado.datos.pena.tipo === 'perpetua' && campos.slice(1).some(k => datos.pena?.[k] > 0)) ||
         (datos.pena?.tipo === 'perpetua' && campos.slice(1).some(k => resultado.datos.pena[k] > 0)));
      if (contradicePerpetua || extraidas.some(k => !vacio(porRuta(datos, k)) && porRuta(datos, k) !== porRuta(resultado.datos, k))) {
        advertencias.push(`La duración de ${etiqueta} cargada no coincide con la documentada. No se mezclaron sus componentes.`);
      }
    }
  }
  for (const k of Object.keys(resultado.datos)) {
    const v = resultado.datos[k], actual = datos[k];
    if (!Array.isArray(v)) continue;
    const claves = Object.keys(resultado.evidencia).filter(c => c.startsWith(k + '.'));
    const placeholder = k === 'delitos' && actual?.length === 1 && actual[0].ley === 'CP' &&
      Object.entries(actual[0]).every(([c, val]) => c === 'ley' || vacio(val));
    const modo = datos[k + '_modo'];
    if (!sobrescribir && ((!vacio(actual) && actual.length !== 0 && !placeholder) || (!vacio(modo) && modo !== 'periodos'))) {
      omitidos.push(...claves); continue;
    }
    datos[k] = v.map(f => ({ ...f }));
    for (const c of Object.keys(evidencia)) if (c.startsWith(k + '.')) delete evidencia[c];
    for (const c of claves) { evidencia[c] = resultado.evidencia[c]; aplicados.push(c); }
  }
  for (const [k, cita] of Object.entries(resultado.evidencia)) {
    if (/\.\d+\./.test(k)) continue;
    const v = porRuta(resultado.datos, k);
    const actual = porRuta(datos, k);
    if (!sobrescribir && (duracionOmitida.has(k) || !vacio(actual) ||
      (k === 'credito_global' && !vacio(datos.creditos_modo) && datos.creditos_modo !== 'global') ||
      (k === 'creditos_modo' && ((v !== 'periodos' && datos.creditos?.length) || (v !== 'global' && !vacio(datos.credito_global)))) ||
      (k === 'interrupciones_modo' && v !== 'periodos' && datos.interrupciones?.length))) {
      omitidos.push(k); continue;
    }
    guardar(datos, k, v); evidencia[k] = cita; aplicados.push(k);
  }
  return { aplicados, omitidos, advertencias };
}
