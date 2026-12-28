import { leerArchivos, detectarCandidatos } from './extraccion.js';
import { extraerRegistro, aplicarRegistro, crearFuentesPorPersona } from './autocompletar.js';

const PYODIDE = 'https://cdn.jsdelivr.net/pyodide/v0.27.2/full/';
const KEYS = ['regimen_abierto_local', 'st_local', 'la_previa_lc', 'lc', 'la_agotamiento', 'regimen_preparatorio'];
const LABELS = ['Régimen abierto', 'Salidas transitorias', 'Libertad asistida previa a la libertad condicional',
  'Libertad condicional', 'Libertad asistida previa al agotamiento', 'Régimen preparatorio para la liberación'];
const CAMPOS = [['identidad', 'Apellido y nombre'], ['pedidos', '¿Qué beneficios pedir? (automático)'], ['hecho_sentencia', 'Fecha del hecho y de sentencia'],
  ['calificacion', 'Calificación legal'], ['pena_otras_causas', 'Pena / otras causas'], ['unificacion', 'Unificación de condenas'],
  ['detencion_creditos', 'Detenido desde / períodos anteriores'], ['vencimientos', 'Vencimiento judicial / defensa'], ['computo', 'Cómputo'],
  ['juvenil', 'Hecho antes de los 18 años'], ['reincidencia', 'Reincidencia declarada'], ['nuevo_hecho', 'Nuevo hecho'],
  ['antecedente', 'Última condena potencialmente computable'], ['firmeza_cumplimiento', 'Firmeza / cumplimiento del antecedente'],
  ['hecho_posterior_firmeza', '¿Nuevo hecho posterior a la firmeza?'], ['cumplimiento_previo', 'Antes del 08/03/2025: ¿cumplió pena?'],
  ['dos_condenas', 'Desde el 08/03/2025: ¿dos o más condenas?'], ['plazo_art50', 'Plazo art. 50 CP'], ['edad_antecedente', '¿Antecedente antes de los 18?']];
const LISTAS = {
  delitos: [['texto', 'Delito (texto)', 'ancho'], ['ley', 'Ley (CP / 23737 / CA)'], ['art', 'Artículo'], ['inc', 'Inciso'], ['parr', 'Párrafo (1, 2… o anteúltimo)']],
  creditos: [['desde', 'Desde', 'fecha'], ['hasta', 'Hasta (inclusive)', 'fecha'], ['dias_reconocidos', 'Días reconocidos', 'int']],
  interrupciones: [['desde', 'Primer día no computable', 'fecha'], ['hasta', 'Reinicio (exclusivo)', 'fecha']],
};

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hoy = () => new Intl.DateTimeFormat('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date());
const nuevaPersona = () => ({ datos: { delitos: [{ ley: 'CP' }], creditos: [], interrupciones: [], pena: {}, antecedente: {}, creditos_modo: 'no_surge', interrupciones_modo: 'no_surge', reincidencia_declarada: 'no_surge' }, evidencia: {}, analisis: null, calculos: null, escenarioFicha: 0, ficha: null, auditoria: null });

const state = { fuentes: [], candidatos: [], personas: [nuevaPersona()], actual: 0, estadoNormativa: null };
const P = () => state.personas[state.actual];
const resumenesRegistro = new WeakMap();
const fuentesPorPersona = crearFuentesPorPersona();
let py = null, ultimoCampo = null;

function estado(msg, error = false) { const e = $('#estado'); e.textContent = msg; e.classList.toggle('error', error); }
function errorPy(e) { const m = String(e.message || e).trim().split('\n'); return m[m.length - 1]; }
async function tarea(msg, fn) {
  estado(msg);
  try { await fn(); } catch (e) { console.error(e); estado('Error: ' + errorPy(e), true); }
}

// ---------- Python (Pyodide) ----------
async function cargarPython() {
  const { loadPyodide } = await import(PYODIDE + 'pyodide.mjs');
  py = await loadPyodide({ indexURL: PYODIDE });
  await py.loadPackage(['micropip', 'lxml', 'typing-extensions']);
  await py.pyimport('micropip').install(new URL('vendor/python_docx-1.1.2-py3-none-any.whl', location.href).href, { deps: false });
  py.FS.mkdirTree('/app');
  for (const [src, dst] of [['Calculadora_ejecucion_penal.py', 'Calculadora_ejecucion_penal.py'], ['py/reglas.py', 'reglas.py'], ['py/ficha.py', 'ficha.py']]) {
    const r = await fetch(src, { cache: 'no-cache' }); if (!r.ok) throw new Error('No se pudo cargar ' + src);
    py.FS.writeFile('/app/' + dst, await r.text());
  }
  const r = await fetch('fuentes/Formulario_ingreso.docx'); if (!r.ok) throw new Error('Falta el formulario maestro');
  py.FS.writeFile('/app/Formulario_ingreso.docx', new Uint8Array(await r.arrayBuffer()));
  py.runPython("import sys, json\nsys.path.insert(0, '/app')\nimport Calculadora_ejecucion_penal as motor, reglas, ficha\nmotor.autoprueba()");
}
function llamar(fn, ...args) {
  if (!py) throw new Error('El motor todavía se está cargando.');
  py.globals.set('_args', JSON.stringify(args));
  return JSON.parse(py.runPython(`json.dumps(${fn}(*json.loads(_args)), ensure_ascii=False)`));
}

// ---------- Registro ----------
function getPath(o, path) { return path.split('.').reduce((a, k) => (a == null ? undefined : a[k]), o); }
function setPath(o, path, v) { const ks = path.split('.'); const last = ks.pop(); const t = ks.reduce((a, k) => (a[k] ??= {}), o); t[last] = v; }
function convertir(el) {
  const v = el.value.trim(), t = el.dataset.t;
  if (t === 'bool') return v === '' ? null : v === 'true';
  if (t === 'int') return v === '' ? null : parseInt(v, 10);
  return v;
}
function mostrar(v) { return v === null || v === undefined ? '' : String(v); }
function marcarFecha(el) { if (el.classList.contains('fecha')) el.style.borderColor = el.value && !/^\d{2}\/\d{2}\/\d{4}$/.test(el.value.trim()) ? '#c0392b' : ''; }

function pintarListas() {
  for (const [nombre, cols] of Object.entries(LISTAS)) {
    const cont = $('#lista-' + nombre);
    cont.innerHTML = (P().datos[nombre] || []).map((fila, i) => `<div class="lista-fila">${cols.map(([f, l, t]) =>
      `<label${t === 'ancho' ? ' style="flex:1 1 16em"' : ''}>${l}<input data-l="${nombre}" data-i="${i}" data-f="${f}" ${t === 'fecha' ? 'class="fecha"' : ''} ${t === 'int' ? 'type="number" min="0" data-t="int"' : ''} value="${esc(mostrar(fila[f]))}">${evidHtml(nombre + '.' + i + '.' + f)}</label>`).join('')}
      ${nombre === 'creditos' ? `<small class="cal" data-i="${i}"></small>` : ''}<button class="secondary mini" data-quitar="${nombre}" data-i="${i}">Quitar</button></div>`).join('');
  }
  diasCalendario();
}
function diasCalendario() {
  document.querySelectorAll('small.cal').forEach(s => {
    const c = P().datos.creditos[+s.dataset.i] || {};
    const f = t => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t || ''); return m ? Date.UTC(+m[3], m[2] - 1, +m[1]) : null; };
    const a = f(c.desde), b = f(c.hasta);
    s.textContent = a !== null && b !== null && b >= a ? 'Calendario: ' + ((b - a) / 864e5 + 1) + ' días' : '';
  });
}
const evidHtml = k => `<span class="evid" data-ev="${k}">${esc(P().evidencia[k] || '')}</span>`;

function pintarRegistro() {
  document.querySelectorAll('[data-k]').forEach(el => {
    el.value = mostrar(getPath(P().datos, el.dataset.k));
    if (el.tagName === 'SELECT' && el.selectedIndex < 0) el.selectedIndex = 0;
    marcarFecha(el);
    let ev = el.parentElement.querySelector(':scope > .evid');
    if (!ev && el.tagName !== 'TEXTAREA') { ev = document.createElement('span'); ev.className = 'evid'; ev.dataset.ev = el.dataset.k; el.after(ev); }
    if (ev) ev.textContent = P().evidencia[el.dataset.k] || '';
  });
  pintarListas();
  const resumen = resumenesRegistro.get(P());
  $('#autocompletado-resumen').innerHTML = resumen ? '<p>' + esc(resumen.mensaje) + '</p>' + lista(resumen.advertencias) : '';
}
function pintarPersonas() {
  $('#persona').innerHTML = state.personas.map((p, i) => `<option value="${i}">${i + 1}. ${esc(p.datos.nombre || 'Sin nombre')}</option>`).join('');
  $('#persona').value = state.actual;
}
function pintarTodo() { pintarPersonas(); pintarRegistro(); pintarAnalisis(); pintarCalculos(); pintarFicha(); pintarAuditoria(); }

document.addEventListener('focusin', e => { if (e.target.matches('#registro input, #registro select')) ultimoCampo = e.target; });
document.addEventListener('input', e => {
  const el = e.target;
  if (el.dataset.k) { setPath(P().datos, el.dataset.k, convertir(el)); marcarFecha(el); if (el.dataset.k === 'nombre') pintarPersonas(); if (el.dataset.k !== 'constancia') invalidar(); }
  if (el.dataset.l) { const v = el.dataset.t === 'int' ? (el.value === '' ? null : parseInt(el.value, 10)) : el.value.trim(); P().datos[el.dataset.l][+el.dataset.i][el.dataset.f] = v; diasCalendario(); invalidar(); }
  if (el.dataset.fc) { P().ficha.campos[el.dataset.fc] = el.value; }
  if (el.dataset.fi) { const [k, c] = el.dataset.fi.split('.'); P().ficha.institutos[k][c] = el.type === 'checkbox' ? el.checked : el.value; regenerarPedidos(); }
  if (el.id === 'ficha-hecho') P().ficha.fecha_hecho = el.value;
  if (el.id === 'ficha-alertas') P().ficha.alertas = el.value.split('\n').filter(x => x.trim());
  if (el.dataset.reg) { const [i, k] = el.dataset.reg.split('.'); const v = el.value; P().analisis.escenarios[+i].regimen[k] = v === '' ? null : v === 'true' ? true : v === 'false' ? false : /^\d+$/.test(v) ? +v : v; P().calculos = null; P().ficha = null; P().auditoria = null; pintarCalculos(); pintarFicha(); pintarAuditoria(); }
  if (el.dataset.k === 'constancia' || el.dataset.fc || el.dataset.fi) { P().auditoria = null; pintarAuditoria(); }
});
document.addEventListener('change', e => { if (e.target.matches('select[data-k], select[data-reg], input[type=checkbox][data-fi]')) e.target.dispatchEvent(new Event('input', { bubbles: true })); });
function invalidar() { const p = P(); if (p.analisis || p.calculos || p.ficha) { p.analisis = null; p.calculos = null; p.ficha = null; p.auditoria = null; pintarAnalisis(); pintarCalculos(); pintarFicha(); pintarAuditoria(); } }

document.addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.dataset.agregar) { e.preventDefault(); P().datos[t.dataset.agregar].push(t.dataset.agregar === 'delitos' ? { ley: 'CP' } : {}); pintarListas(); invalidar(); }
  if (t.dataset.quitar) {
    e.preventDefault();
    const { quitar: nombre, i } = t.dataset, indice = +i;
    const { datos, evidencia } = P();
    datos[nombre].splice(indice, 1);
    for (let j = indice; j <= datos[nombre].length; j++) {
      for (const [campo] of LISTAS[nombre]) {
        const clave = nombre + '.' + j + '.' + campo;
        const siguiente = evidencia[nombre + '.' + (j + 1) + '.' + campo];
        if (siguiente && j < datos[nombre].length) evidencia[clave] = siguiente;
        else delete evidencia[clave];
      }
    }
    pintarListas(); invalidar();
  }
  if (t.dataset.cand !== undefined) usarCandidato(state.candidatos[+t.dataset.cand]);
  if (t.dataset.fuente !== undefined) usarCandidato({ valor: '', fuente: t.dataset.fuente, contexto: t.dataset.ctx });
});

function usarCandidato(c) {
  const el = ultimoCampo;
  if (!el || !document.body.contains(el)) { estado('Primero hacé foco en un campo del registro.', true); return; }
  if (c.valor) {
    let v = c.valor;
    if (el.dataset.f === 'art' || el.dataset.k?.endsWith('art')) v = (/art\. ([^ ]+(?: (?:bis|ter|quáter|quater|quinquies))?)/.exec(v) || [, v])[1];
    if (el.tagName === 'SELECT') v = null;
    if (v !== null) { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); }
    if (el.dataset.f === 'art') { const inc = /inc\. (\S+)/.exec(c.valor); if (inc) { const fila = P().datos.delitos[+el.dataset.i]; fila.inc = inc[1]; } }
  }
  const k = el.dataset.k || (el.dataset.l + '.' + el.dataset.i + '.' + el.dataset.f);
  P().evidencia[k] = c.fuente + ': «' + c.contexto.slice(0, 160) + '»';
  if (el.dataset.l) pintarListas(); else pintarRegistro();
  estado('Dato y cita documental copiados a «' + (el.closest('label')?.firstChild?.textContent?.trim() || k) + '».');
}

// ---------- Documentos ----------
function pintarFuentes() {
  const q = $('#buscar').value.trim().toLowerCase();
  $('#fuentes-resumen').innerHTML = state.fuentes.length ? `<p class="ok">${state.fuentes.length} unidades leídas (${state.fuentes.filter(f => /OCR/.test(f.metodo)).length} con OCR). ${state.fuentes.filter(f => f.texto.startsWith('[')).length ? '<span class="adv">Hay unidades sin texto o no admitidas: revisar.</span>' : ''}</p>` : '';
  if (q.length >= 3) {
    const hits = [];
    for (const f of state.fuentes) { let i = f.texto.toLowerCase().indexOf(q); while (i >= 0 && hits.length < 200) { hits.push({ f, i }); i = f.texto.toLowerCase().indexOf(q, i + q.length); } }
    $('#fuentes').innerHTML = hits.map(({ f, i }) => { const ctx = f.texto.slice(Math.max(0, i - 80), i + q.length + 80).replace(/\s+/g, ' ');
      return `<button class="cand" data-fuente="${esc(f.fuente)}" data-ctx="${esc(ctx)}"><b>${esc(f.fuente)}</b><small>${esc(ctx).replace(new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), m => '<mark>' + m + '</mark>')}</small></button>`; }).join('') || '<p>Sin resultados.</p>';
  } else {
    $('#fuentes').innerHTML = state.fuentes.map(f => `<details class="fuente"><summary>${esc(f.fuente)} <small>(${esc(f.metodo)})</small></summary><pre>${esc(f.texto)}</pre></details>`).join('');
  }
  const filtro = $('#filtro-cand').value;
  $('#candidatos').innerHTML = state.candidatos.map((c, i) => (!filtro || c.tipo === filtro) ? `<button class="cand" data-cand="${i}"><b>${esc(c.tipo)}: ${esc(c.valor)}</b> <small>${esc(c.fuente)} — «${esc(c.contexto)}»</small></button>` : '').join('') || '<p><small>Sin datos detectados todavía.</small></p>';
}
$('#buscar').addEventListener('input', pintarFuentes);
$('#filtro-cand').addEventListener('change', pintarFuentes);
function autocompletarRegistro() {
  const persona = P();
  const fuentes = fuentesPorPersona.para(persona, state.fuentes);
  const extraido = extraerRegistro(fuentes);
  const citas = new Set(Object.values(extraido.evidencia));
  const nombre = s => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[,\s]+/g, ' ').trim();
  const nombreExtraido = nombre(extraido.datos.nombre);
  const otraPersona = state.personas.some(p => p !== persona &&
    ((nombreExtraido && nombre(p.datos.nombre) === nombreExtraido) ||
      (fuentes === state.fuentes && Object.values(p.evidencia).some(cita => citas.has(cita)))));
  const resultado = otraPersona ? { aplicados: [], omitidos: [], advertencias: [...extraido.advertencias,
    'Los datos extraídos ya están asociados a otra persona. Seleccioná ese registro o separá los documentos.'] } : aplicarRegistro(persona, extraido);
  if (resultado.aplicados.length) invalidar();
  const { aplicados, omitidos, advertencias } = resultado;
  const mensaje = !fuentes.length ? 'No hay documentos procesados.' :
    `Campos autocompletados: ${aplicados.length}.${omitidos.length && !advertencias.length ? ' Se conservaron los datos ya cargados.' : ''} Revisá las citas y completá los faltantes.`;
  resumenesRegistro.set(persona, { mensaje, advertencias });
  pintarTodo();
}
$('#autocompletar').addEventListener('click', autocompletarRegistro);
$('#procesar').addEventListener('click', () => tarea('Procesando documentos…', async () => {
  const files = [...$('#archivos').files];
  if (!files.length) throw new Error('Seleccioná archivos.');
  const persona = P();
  const nuevas = await leerArchivos(files, { ocrTodo: $('#ocr-todo').checked, progreso: m => estado(m) });
  fuentesPorPersona.agregar(persona, nuevas);
  state.fuentes.push(...nuevas);
  state.candidatos = detectarCandidatos(state.fuentes);
  $('#fuentes-detalle').open = true; pintarFuentes();
  if (persona === P()) autocompletarRegistro();
  estado('Documentos procesados: ' + nuevas.length + ' unidades. ' + (persona === P()
    ? 'Revisá el resumen y las citas en el registro.'
    : 'Cambió la persona seleccionada. Verificá el registro antes de autocompletar.'));
}));

// ---------- Análisis ----------
const fechaControl = () => $('#fecha-control').value.trim() || hoy();
const ETQ = { incluido: '<span class="mal">Incluido</span>', no_incluido: '<span class="ok">No incluido</span>', revisar: '<span class="adv">Revisar</span>', null: 'No surge' };
const lista = (xs, cls = 'adv') => xs?.length ? `<ul class="alertas">${xs.map(x => `<li class="${cls}">${esc(x)}</li>`).join('')}</ul>` : '';
$('#analizar').addEventListener('click', () => tarea('Analizando…', async () => {
  const a = llamar('reglas.analizar', P().datos, fechaControl());
  P().analisis = a; P().calculos = null; pintarAnalisis(); pintarCalculos();
  estado(a.errores.length ? 'Análisis con errores de datos: corregir.' : 'Análisis listo. Revisá escenarios y parámetros antes de calcular.', !!a.errores.length);
}));
function selectReg(i, k, v, opciones) {
  return `<select data-reg="${i}.${k}">${opciones.map(([val, txt]) => `<option value="${val}" ${String(v ?? '') === val ? 'selected' : ''}>${txt}</option>`).join('')}</select>`;
}
function pintarAnalisis() {
  const a = P().analisis, el = $('#analisis');
  if (!a) { el.innerHTML = ''; return; }
  const cat = Object.values(a.catalogos).map(c => `<tr><td>${esc(c.nombre)}</td><td>${esc(c.al_hecho.join('; ') || '—')}</td><td>${(c.filas || []).map(f => esc(f.delito) + ': ' + ETQ[f.resultado] + ' <small>' + esc(f.al_hecho.map(x => x.motivo).join('; ')) + '</small>').join('<br>') || '—'}</td><td>${esc(c.posteriores.join('; ') || '—')}</td></tr>`).join('');
  const inst = KEYS.map((k, i) => { const x = a.institutos[k]; return `<tr><td>${LABELS[i]}</td><td>${esc(x.ley_aplicable)}</td><td>${esc(x.obstaculo)}</td><td>${x.excluido === true ? '<span class="mal">Excluido / no corresponde</span>' : x.excluido === false ? '<span class="ok">Sin exclusión</span>' : '<span class="adv">Revisar</span>'}</td></tr>`; }).join('');
  const B = [['', 'No surge'], ['true', 'Sí'], ['false', 'No']];
  const esc_ = a.escenarios.map((s, i) => `<tr><td>${esc(s.nombre)}</td>
    <td>${selectReg(i, 'nacional', s.regimen.nacional, [['', 'Pendiente'], ['anterior_2017', 'Anterior a 2017'], ['desde_2017', 'Desde 2017']])}</td>
    <td>${selectReg(i, 'st_local', s.regimen.st_local, [['', 'Pendiente'], ['moderno', 'Moderno'], ['historico_revisar', 'Histórico (revisar)']])}</td>
    <td>${selectReg(i, 'la_meses', s.regimen.la_meses, [['', 'Pendiente'], ['3', '3 meses'], ['6', '6 meses']])}</td>
    <td>${selectReg(i, 'lc_perpetua_anos', s.regimen.lc_perpetua_anos, [['', '—'], ['20', '20 años'], ['35', '35 años']])}</td>
    <td>${selectReg(i, 'art56bis', s.regimen.art56bis, B)}</td><td>${selectReg(i, 'lc_impedida', s.regimen.lc_impedida, B)}</td></tr>`).join('');
  el.innerHTML = lista(a.errores, 'mal') + lista(a.alertas) +
    `<h3>Catálogos por versión</h3><table><tr><th>Catálogo</th><th>Versión al hecho</th><th>Por delito</th><th>Versiones posteriores</th></tr>${cat}</table>
     <h3>Seis institutos</h3><table><tr><th>Instituto</th><th>Ley aplicable</th><th>Obstáculo</th><th>Catálogo</th></tr>${inst}</table>
     <h3>Escenarios para la calculadora</h3><p><small>Sugeridos por la fecha del hecho y la matriz; modificables con fundamento. Escenarios múltiples solo ante reforma que cruza el intervalo o duda.</small></p>
     <table><tr><th>Escenario</th><th>Régimen nacional</th><th>ST local</th><th>LA agotamiento</th><th>LC perpetua</th><th>Catálogo 56 bis</th><th>LC impedida</th></tr>${esc_}</table>`;
}

// ---------- Cálculo ----------
$('#calcular').addEventListener('click', () => tarea('Calculando…', async () => {
  if (!P().analisis) P().analisis = llamar('reglas.analizar', P().datos, fechaControl()), pintarAnalisis();
  P().calculos = llamar('reglas.calcular_escenarios', P().datos, P().analisis.escenarios, fechaControl());
  P().escenarioFicha = 0; pintarCalculos();
  estado('Cálculo terminado. Las fechas son aritméticas: no deciden procedencia.');
}));
const NOMBRES_CALC = { vencimiento_control: 'Vencimiento (control)', periodo_prueba_nacional: 'Período de prueba nacional', regimen_abierto_local: 'Régimen abierto local', st_local: 'ST local', st_nacional: 'ST nacional', lc: 'Libertad condicional', la_previa_lc: 'LA previa a LC', la_agotamiento: 'LA por agotamiento', regimen_preparatorio: 'Régimen preparatorio' };
function pintarCalculos() {
  const cs = P().calculos, el = $('#calculos');
  if (!cs) { el.innerHTML = ''; return; }
  el.innerHTML = cs.map((c, i) => {
    const r = c.resultado;
    const cab = `<h3><label class="inline"><input type="radio" name="esc" value="${i}" ${P().escenarioFicha === i ? 'checked' : ''}> ${esc(c.nombre)}</label></h3>`;
    if (r.estado === 'revision_requerida') return cab + `<p class="mal">Revisión requerida: ${esc(r.motivo)}</p>`;
    const filas = Object.entries(r.institutos).map(([k, v]) => `<tr><td>${esc(NOMBRES_CALC[k] || k)}</td><td><b>${esc(v.fecha || '—')}</b></td><td>${esc(v.estado)}</td><td>${esc(v.plazo_al_control || '')}${v.proximo_30_dias ? ' <span class="mal">(próximos 30 días)</span>' : ''}</td><td><small>${esc([v.advertencia, v.advertencia_juridica, v.alerta_interrupcion, v.metodo_alternativo_dias_reales && 'Alternativa días reales: ' + v.metodo_alternativo_dias_reales, v.alternativa_vencimiento_judicial && 'Con vencimiento judicial: ' + v.alternativa_vencimiento_judicial].filter(Boolean).join(' · '))}</small></td></tr>`).join('');
    return cab + `<p>Inicio ${esc(r.inicio_base)} · crédito ${esc(r.credito_anterior_dias)} días · vencimiento judicial ${esc(r.vencimiento_judicial || 'no surge')} · control ${esc(r.vencimiento_control || '—')} · cómputo: <b>${esc(r.control_computo)}</b></p>
      <table><tr><th>Instituto</th><th>Fecha</th><th>Estado</th><th>Al control</th><th>Observaciones</th></tr>${filas}</table>${lista(r.alertas)}
      <details><summary>Entrada y resultado completos (JSON)</summary><pre>${esc(JSON.stringify(c, null, 2))}</pre></details>`;
  }).join('');
  el.querySelectorAll('input[name=esc]').forEach(r => r.addEventListener('change', () => { P().escenarioFicha = +r.value; }));
}

// ---------- Ficha ----------
$('#preparar').addEventListener('click', () => tarea('Preparando ficha…', async () => {
  if (!P().calculos) throw new Error('Primero calculá los escenarios.');
  P().ficha = llamar('ficha.preparar', P().datos, P().analisis, P().calculos[P().escenarioFicha]);
  P().auditoria = null; pintarFicha(); pintarAuditoria();
  estado('Ficha preliminar lista. Revisá y corregí solo lo necesario; luego auditá.');
}));
function regenerarPedidos() {
  const f = P().ficha;
  f.campos.pedidos = KEYS.map((k, i) => f.institutos[k].pedido ? LABELS[i] + ': ' + f.institutos[k].fecha : null).filter(Boolean).join('; ') || 'Sin pedidos identificados';
  const el = document.querySelector('[data-fc=pedidos]'); if (el) el.value = f.campos.pedidos;
}
function pintarFicha() {
  const f = P().ficha, el = $('#ficha');
  if (!f) { el.innerHTML = ''; return; }
  el.innerHTML = `<table><tr><th style="width:28%">Campo</th><th>Contenido</th></tr>${CAMPOS.map(([k, l]) => `<tr><td>${l}</td><td><textarea rows="1" data-fc="${k}" ${k === 'pedidos' ? 'readonly' : ''}>${esc(f.campos[k])}</textarea></td></tr>`).join('')}
    <tr><td>Fecha del hecho (cuadro)</td><td><input id="ficha-hecho" value="${esc(f.fecha_hecho)}"></td></tr></table>
    <table><tr><th>Pedir</th><th>Instituto</th><th>Control por beneficio</th><th>Requisito temporal</th><th>Ley aplicable, obstáculo y/o ley más benigna</th></tr>
    ${KEYS.map((k, i) => { const x = f.institutos[k]; return `<tr><td><input type="checkbox" data-fi="${k}.pedido" ${x.pedido ? 'checked' : ''}></td><td>${LABELS[i]}</td>
      <td><textarea rows="3" data-fi="${k}.catalogo">${esc(x.catalogo)}</textarea></td><td><textarea rows="3" data-fi="${k}.fecha">${esc(x.fecha)}</textarea></td><td><textarea rows="3" data-fi="${k}.ley_obstaculo">${esc(x.ley_obstaculo)}</textarea></td></tr>`; }).join('')}</table>
    <label>Alertas breves (una por línea; se descargan aparte)<textarea id="ficha-alertas" rows="5">${esc(f.alertas.join('\n'))}</textarea></label>`;
}
$('#auditar').addEventListener('click', () => tarea('Auditando…', async () => {
  if (!P().ficha) throw new Error('Primero prepará la ficha.');
  P().auditoria = llamar('ficha.auditar', P().ficha, P().datos, P().calculos[P().escenarioFicha], state.estadoNormativa, P().datos.constancia || '');
  pintarAuditoria();
  estado(P().auditoria.ok ? 'Auditoría sin errores bloqueantes.' : 'La auditoría encontró errores: corregir antes de exportar.', !P().auditoria.ok);
}));
function pintarAuditoria() {
  const a = P().auditoria;
  $('#auditoria').innerHTML = a ? `<h3>Auditoría final</h3>${lista(a.errores, 'mal')}${lista(a.advertencias)}${a.ok ? '<p class="ok">Sin errores bloqueantes.</p>' : ''}` : '';
  $('#descargar').disabled = !(a && a.ok && $('#revisado').checked);
}
$('#revisado').addEventListener('change', pintarAuditoria);
function descargar(nombre, datos, tipo) {
  const url = URL.createObjectURL(new Blob([datos], { type: tipo }));
  const a = document.createElement('a'); a.href = url; a.download = nombre; a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
}
const archivoSeguro = s => (s || 'ficha').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '');
$('#descargar').addEventListener('click', () => tarea('Generando Word…', async () => {
  py.globals.set('_args', JSON.stringify([P().ficha, fechaControl()]));
  const prox = py.runPython("_d, _h = json.loads(_args)\nficha.render(_d, '/app/Formulario_ingreso.docx', _h)");
  const bytes = prox.toJs(); prox.destroy?.();
  descargar('Ficha_' + archivoSeguro(P().ficha.campos.identidad) + '.docx', bytes, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  estado('Word generado. Abrilo y verificá que ocupe una carilla legible antes de usarlo.');
}));
$('#descargar-alertas').addEventListener('click', () => {
  const p = P(), n = state.estadoNormativa;
  const txt = ['ALERTAS — ' + (p.datos.nombre || 'sin nombre') + ' — control al ' + fechaControl(), '', ...(p.ficha?.alertas || p.analisis?.alertas || []).map(a => '- ' + a), '',
    'AUDITORÍA', ...(p.auditoria ? [...p.auditoria.errores.map(x => 'ERROR: ' + x), ...p.auditoria.advertencias.map(x => 'ADVERTENCIA: ' + x)] : ['No realizada']), '',
    'CONSTANCIA NORMATIVA DEL INGRESO', p.datos.constancia || 'No consignada', '',
    'MONITOR DE FUENTES OFICIALES', n ? 'Consulta: ' + n.consultado : 'Sin constancia', ...(n?.fuentes || []).map(f => '- ' + f.nombre + ': ' + f.estado + (f.cambio ? ' (CAMBIO DETECTADO)' : '') + ' — ' + f.url)].join('\n');
  descargar('Alertas_' + archivoSeguro(p.datos.nombre) + '.txt', txt, 'text/plain;charset=utf-8');
});

// ---------- Trabajo ----------
$('#persona').addEventListener('change', e => { state.actual = +e.target.value; pintarTodo(); });
$('#agregar-persona').addEventListener('click', () => { state.personas.push(nuevaPersona()); state.actual = state.personas.length - 1; pintarTodo(); estado('Nueva persona: expediente y ficha separados, sin contaminación cruzada.'); });
$('#eliminar-persona').addEventListener('click', () => {
  if (!confirm('¿Eliminar la persona seleccionada y su trabajo?')) return;
  state.personas.splice(state.actual, 1); if (!state.personas.length) state.personas.push(nuevaPersona());
  state.actual = 0; pintarTodo();
});
$('#guardar').addEventListener('click', () => descargar('trabajo_ingresos_' + hoy().replace(/\//g, '-') + '.json', JSON.stringify({ version: 1, fuentes: state.fuentes, personas: state.personas }, null, 1), 'application/json'));
$('#abrir').addEventListener('change', e => tarea('Abriendo…', async () => {
  const j = JSON.parse(await e.target.files[0].text());
  if (!Array.isArray(j.personas)) throw new Error('Archivo de trabajo inválido.');
  state.fuentes = j.fuentes || []; state.personas = j.personas; state.actual = 0;
  state.candidatos = detectarCandidatos(state.fuentes); pintarFuentes(); pintarTodo(); e.target.value = '';
  estado('Trabajo abierto.');
}));
$('#limpiar').addEventListener('click', () => {
  if (!confirm('¿Borrar documentos y personas de esta pestaña?')) return;
  state.fuentes = []; state.candidatos = []; state.personas = [nuevaPersona()]; state.actual = 0; $('#archivos').value = '';
  pintarFuentes(); pintarTodo(); estado('Se borró todo el trabajo de esta pestaña.');
});
$('#ejemplo').addEventListener('click', async () => tarea('Cargando caso ficticio…', async () => {
  const j = await (await fetch('casos/caso_ficticio.json')).json();
  state.personas.push({ ...nuevaPersona(), datos: j.datos, evidencia: j.evidencia || {} });
  state.actual = state.personas.length - 1; pintarTodo(); estado('Caso ficticio cargado (sin datos reales).');
}));
window.addEventListener('beforeunload', e => { if (state.fuentes.length || state.personas.some(p => p.datos.nombre)) { e.preventDefault(); e.returnValue = ''; } });

// ---------- Monitor normativo ----------
async function cargarEstadoNormativo() {
  const el = $('#normativa-estado');
  try {
    const r = await fetch('normativa/estado.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error('sin constancia');
    const n = await r.json(); state.estadoNormativa = n;
    if (!n.consultado) { el.innerHTML = '<p class="adv">El monitor todavía no consultó las fuentes oficiales. Actualización no certificada.</p>'; return; }
    const fallos = n.fuentes.filter(f => f.estado !== 'ok'), cambios = n.fuentes.filter(f => f.cambio);
    el.innerHTML = `<p>Última consulta automática: <b>${esc(n.consultado)}</b> · ${n.fuentes.length - fallos.length}/${n.fuentes.length} fuentes accesibles
      ${cambios.length ? ` · <span class="mal">${cambios.length} con cambios detectados</span>` : ''}${fallos.length ? ` · <span class="adv">${fallos.length} con fallo: no presumir ausencia de reformas</span>` : ''}</p>
      <details><summary>Detalle por fuente</summary><table><tr><th>Fuente</th><th>Estado</th><th>Último cambio detectado</th></tr>${n.fuentes.map(f => `<tr><td><a href="${esc(f.url)}" target="_blank" rel="noopener noreferrer">${esc(f.nombre)}</a></td><td class="${f.estado === 'ok' ? 'ok' : 'adv'}">${esc(f.estado)}${f.cambio ? ' <span class="mal">(cambió)</span>' : ''}</td><td>${esc(f.ultimo_cambio || '—')}</td></tr>`).join('')}</table></details>
      <p><small>El monitor solo usa términos normativos (leyes y portales oficiales), nunca datos personales. Detecta cambios de texto; la pertinencia la evalúa la defensa.</small></p>`;
  } catch { el.innerHTML = '<p class="adv">Sin constancia del monitor normativo: actualización no certificada.</p>'; }
}

$('#fecha-control').value = hoy();
pintarTodo(); pintarFuentes(); cargarEstadoNormativo();
tarea('Cargando motor de cálculo (Python en el navegador, primera vez puede tardar)…', async () => {
  await cargarPython();
  estado('Listo. Motor original verificado (autoprueba correcta). Cargá la documentación del ingreso.');
});
