import test from 'node:test';
import assert from 'node:assert/strict';
import { extraerRegistro, aplicarRegistro, crearFuentesPorPersona, registroDeOtraPersona } from '../assets/autocompletar.js';

const doc = (fuente, texto, metodo = 'texto') => ({ fuente, texto, metodo });
const sentencia = doc('Sentencia ficticia.pdf p. 1', `Apellido y nombre: Ejemplo, Alma Imaginaria
Fecha de nacimiento: 2 de abril de 1990
Hecho: desde 01/06/2024 hasta el 04-06-2024
Fecha de sentencia: 10.10.2025
Calificación legal: robo agravado (art. 166, inciso 2, segundo párrafo del Código Penal)
Pena única firme: cinco (5) años, dos meses y diez días de prisión.
Con accesoria del art. 52 CP.
Unificación de condenas, suma aritmética art. 58 CP.
Otras causas: ninguna según certificación ficticia.
Reincidencia declarada: sí.`);
const computo = doc('Cómputo ficticio.pdf p. 2', `Detenida desde el 05/06/2024.
Período anterior reconocido: del 01/05/2024 al 04/05/2024, cuatro días.
Período anterior reconocido: del 11/05/2024 al 13/05/2024, 3 días.
Interrupción: desde 01/07/2024; reinicio el 05/07/2024.
Vencimiento judicial: 13 de septiembre de 2029.
Ingreso efectivo al período de prueba: 01/02/2026.
Estímulo educativo: concedido.`);
const antecedentes = doc('Informe de antecedentes ficticio.pdf p. 1', `Nombre: EJEMPLO, ALMA IMAGINARIA
Última condena
Fecha de condena: 15/03/2018.
Pena: un año, tres meses y cinco días de prisión.
Fecha del hecho anterior: 21/03/2017.
Firmeza: 01/05/2018.
Cumplimiento: 12/06/2019.
Cumplimiento previo al nuevo hecho: total.
Dos o más condenas privativas de libertad: sí.`);
const nuevaPersona = () => ({
  datos: { delitos: [{ ley: 'CP' }], pena: {}, antecedente: {}, creditos: [], interrupciones: [],
    creditos_modo: 'no_surge', interrupciones_modo: 'no_surge', reincidencia_declarada: 'no_surge' },
  evidencia: {},
});
function comprobarCitas(datos, evidencia, fuentes, ruta = '') {
  for (const [k, v] of Object.entries(datos)) {
    const clave = ruta ? ruta + '.' + k : k;
    if (v && typeof v === 'object') comprobarCitas(v, evidencia, fuentes, clave);
    else {
      const cita = evidencia[clave];
      const fuente = fuentes.find(f => cita?.startsWith(f.fuente + ': «'));
      assert.ok(fuente, clave + ': ' + cita);
      const contexto = cita.slice(fuente.fuente.length + 3, -1);
      assert.ok(contexto.length && contexto.length <= 160 && cita.endsWith('»'), clave + ': ' + cita);
      assert.ok(fuente.texto.replace(/\s+/g, ' ').includes(contexto), clave + ': ' + contexto);
    }
  }
}

test('extrae un expediente ficticio completo y conserva una cita por campo, incluso en las filas', () => {
  const fuentes = [sentencia, computo, antecedentes];
  const resultado = extraerRegistro(fuentes);
  assert.deepEqual(resultado.datos, {
    nombre: 'Ejemplo, Alma Imaginaria', nacimiento: '02/04/1990',
    hecho_desde: '01/06/2024', hecho_hasta: '04/06/2024', sentencia_fecha: '10/10/2025',
    delitos: [{ texto: 'robo agravado', ley: 'CP', art: '166', inc: '2', parr: '2' }],
    pena: { tipo: 'prision', anos: 5, meses: 2, dias: 10, accesoria_art52: true, unificacion: true,
      unificacion_tipo: 'unificación de condenas, suma aritmética art. 58 CP' },
    otras_causas: 'ninguna según certificación ficticia.',
    inicio: '05/06/2024', creditos_modo: 'periodos', creditos: [
      { desde: '01/05/2024', hasta: '04/05/2024', dias_reconocidos: 4 },
      { desde: '11/05/2024', hasta: '13/05/2024', dias_reconocidos: 3 },
    ],
    interrupciones_modo: 'periodos', interrupciones: [{ desde: '01/07/2024', hasta: '05/07/2024' }],
    vencimiento_judicial: '13/09/2029', ingreso_prueba: '01/02/2026', estimulo_educativo: true,
    reincidencia_declarada: 'si',
    antecedente: { existe: 'si', fecha_condena: '15/03/2018', pena_texto: 'un año, tres meses y cinco días de prisión',
      anos: 1, meses: 3, dias: 5, hecho: '21/03/2017', firmeza: '01/05/2018', cumplimiento: '12/06/2019',
      cumplimiento_previo: 'total', dos_condenas: 'si' },
  });
  assert.deepEqual(resultado.advertencias, []);
  comprobarCitas(resultado.datos, resultado.evidencia, fuentes);
  const persona = nuevaPersona();
  const aplicacion = aplicarRegistro(persona, resultado);
  assert.deepEqual(persona.datos, resultado.datos);
  assert.deepEqual(persona.evidencia, resultado.evidencia);
  assert.equal(aplicacion.aplicados.length, resultado.completados);
});

test('el silencio y «no surge» no se convierten en un dato; un lote vacío no altera el registro', () => {
  const resultado = extraerRegistro([doc('Nota ficticia.txt', `Sentencia: 01/10/2025
Reincidencia declarada: no surge
Estímulo educativo: no consta
Pena: tres años de reclusión
Se solicitó el ingreso al período de prueba el 01/01/2026.`)]);
  assert.deepEqual(resultado.datos, { sentencia_fecha: '01/10/2025', pena: { tipo: 'reclusion', anos: 3 } });
  for (const fuentes of [[], [doc('sin texto', ''), doc('error', 'Pena: tres años de prisión', 'error')]]) {
    const vacio = extraerRegistro(fuentes), persona = nuevaPersona();
    assert.deepEqual(vacio, { datos: {}, evidencia: {}, completados: 0, advertencias: [] });
    assert.deepEqual(aplicarRegistro(persona, vacio).aplicados, []);
    assert.deepEqual(persona, nuevaPersona());
  }
});

test('los calificadores de desconocimiento no convierten «no» en una respuesta negativa', () => {
  const etiquetas = ['Accesoria art. 52', 'Unificación', 'Estímulo educativo', 'Reincidencia declarada',
    'Antecedentes\nCondena anterior', 'Cumplimiento previo', 'Dos o más condenas privativas'];
  for (const valor of ['no se informa', 'no surge', 'no consta', 'no obra', 'no informado', 'no acreditado',
    'no surge de las actuaciones', 'sin datos', 'se desconoce', 'no, se desconoce']) {
    const resultado = extraerRegistro([doc('Informe ficticio.txt', etiquetas.map(k => k + ': ' + valor + '.').join('\n'))]);
    assert.deepEqual(resultado.datos, {}, valor);
    assert.deepEqual(resultado.evidencia, {}, valor);
  }
  const fuentes = [doc('Informe ficticio.txt', etiquetas.map(k => k + ': No.').join('\n'))];
  const resultado = extraerRegistro(fuentes);
  assert.deepEqual(resultado.datos, { pena: { accesoria_art52: false, unificacion: false }, estimulo_educativo: false,
    reincidencia_declarada: 'no', antecedente: { existe: 'no', cumplimiento_previo: 'no', dos_condenas: 'no' } });
  comprobarCitas(resultado.datos, resultado.evidencia, fuentes);
});

test('la aplicación conserva valores manuales, incluidos false y cero, y no reemplaza delitos reales', () => {
  const persona = nuevaPersona(), resultado = extraerRegistro([sentencia, computo]);
  persona.datos.nombre = 'Ejemplo, Alma Imaginaria';
  persona.datos.nacimiento = '01/01/1991';
  persona.datos.pena = { anos: 0, meses: null, accesoria_art52: false };
  persona.datos.delitos = [{ ley: 'CP', art: '123' }];
  persona.datos.creditos_modo = 'ninguno_comprobado';
  persona.evidencia.nacimiento = 'Certificación manual ficticia';
  const aplicacion = aplicarRegistro(persona, resultado);
  assert.equal(persona.datos.nacimiento, '01/01/1991');
  assert.equal(persona.evidencia.nacimiento, 'Certificación manual ficticia');
  assert.equal(persona.datos.pena.anos, 0);
  assert.equal(persona.datos.pena.accesoria_art52, false);
  assert.equal(persona.datos.pena.meses, null);
  assert.equal(persona.datos.reincidencia_declarada, 'si');
  assert.deepEqual(persona.datos.delitos, [{ ley: 'CP', art: '123' }]);
  assert.deepEqual(persona.datos.creditos, []);
  assert.ok(aplicacion.omitidos.includes('delitos.0.art'));
  assert.ok(aplicacion.omitidos.includes('creditos.0.desde'));
  aplicarRegistro(persona, resultado, { sobrescribir: true });
  assert.deepEqual(persona.datos.pena, resultado.datos.pena);
  assert.deepEqual(persona.datos.delitos, resultado.datos.delitos);
  assert.deepEqual(persona.datos.creditos, resultado.datos.creditos);
});

test('no mezcla una duración cargada con componentes documentados de la pena o del antecedente', () => {
  const resultado = extraerRegistro([
    doc('Sentencia ficticia.txt', 'Pena: cinco años y seis meses de prisión.\nAccesoria art. 52: Sí.'),
    doc('Antecedentes ficticios.txt', 'Pena anterior: dos años, diez meses y tres días de reclusión.'),
  ]);
  const persona = nuevaPersona();
  persona.datos.pena = { anos: 3 };
  persona.datos.antecedente = { meses: 0 };
  persona.evidencia['pena.anos'] = 'Constancia manual ficticia';
  const { aplicados, omitidos, advertencias } = aplicarRegistro(persona, resultado);
  assert.deepEqual(persona.datos.pena, { anos: 3, accesoria_art52: true });
  assert.equal(persona.datos.antecedente.meses, 0);
  assert.equal(persona.datos.antecedente.anos, undefined);
  assert.equal(persona.datos.antecedente.dias, undefined);
  assert.equal(persona.evidencia['pena.anos'], 'Constancia manual ficticia');
  assert.equal(persona.evidencia['pena.meses'], undefined);
  assert.equal(persona.evidencia['antecedente.anos'], undefined);
  assert.ok(aplicados.includes('pena.accesoria_art52'));
  assert.ok(omitidos.includes('pena.tipo') && omitidos.includes('pena.meses') && omitidos.includes('antecedente.dias'));
  assert.match(advertencias[0], /duración de la pena cargada no coincide/);
  assert.match(advertencias[1], /duración de la pena del antecedente cargada no coincide/);

  const coincidente = nuevaPersona();
  coincidente.datos.pena.anos = 5;
  assert.deepEqual(aplicarRegistro(coincidente, resultado).advertencias, []);
  assert.equal(coincidente.datos.pena.meses, undefined);
  assert.equal(coincidente.datos.antecedente.meses, 10);

  aplicarRegistro(persona, resultado, { sobrescribir: true });
  assert.deepEqual(persona.datos.pena, resultado.datos.pena);
  assert.deepEqual(persona.datos.antecedente, resultado.datos.antecedente);
});

test('advierte fechas contrapuestas y lotes de varias personas sin copiar datos dudosos', () => {
  const otroComputo = doc('Cómputo alternativo ficticio.pdf p. 1', 'Vencimiento judicial: 14/09/2029');
  const resultado = extraerRegistro([sentencia, computo, otroComputo]);
  assert.equal(resultado.datos.vencimiento_judicial, undefined);
  assert.equal(resultado.evidencia.vencimiento_judicial, undefined);
  assert.equal(resultado.datos.inicio, '05/06/2024');
  assert.match(resultado.advertencias[0], /Conflicto en vencimiento_judicial.*Cómputo ficticio.*Cómputo alternativo/);
  const mezcla = extraerRegistro([sentencia, doc('Otra sentencia ficticia.txt', 'Condenar a Persona Inventada a la pena de tres años de prisión.')]);
  assert.deepEqual(mezcla.datos, {});
  assert.match(mezcla.advertencias.join(' '), /Conflicto en nombre.*separá los documentos/);
  const persona = nuevaPersona();
  persona.datos.nombre = 'Persona Inventada';
  assert.match(aplicarRegistro(persona, resultado).advertencias.join(' '), /no coincide/);
  assert.deepEqual(persona.evidencia, {});
});

test('cada persona se autocompleta con sus propias cargas y los registros sin asociación usan el lote guardado', () => {
  const fuentesPorPersona = crearFuentesPorPersona();
  const primera = nuevaPersona(), segunda = nuevaPersona(), abierta = nuevaPersona();
  const otraSentencia = doc('Segunda sentencia ficticia.txt', 'Nombre: Bruno Ficticio\nPena: cinco años de prisión.');
  const otroComputo = doc('Segundo cómputo ficticio.txt', 'Vencimiento judicial: 15/08/2030');
  const todas = [sentencia, computo, otraSentencia, otroComputo];
  fuentesPorPersona.agregar(primera, [sentencia, computo]);
  fuentesPorPersona.agregar(segunda, [otraSentencia]);
  fuentesPorPersona.agregar(segunda, [otroComputo]);

  aplicarRegistro(primera, extraerRegistro(fuentesPorPersona.para(primera, todas)));
  aplicarRegistro(segunda, extraerRegistro(fuentesPorPersona.para(segunda, todas)));
  assert.equal(primera.datos.nombre, 'Ejemplo, Alma Imaginaria');
  assert.equal(primera.datos.vencimiento_judicial, '13/09/2029');
  assert.equal(segunda.datos.nombre, 'Bruno Ficticio');
  assert.equal(segunda.datos.vencimiento_judicial, '15/08/2030');
  assert.equal(segunda.datos.nacimiento, undefined);
  assert.equal(fuentesPorPersona.para(abierta, todas), todas);
});

test('detecta citas de otro registro al volver a subir el mismo documento sin nombre', () => {
  const fuentesPorPersona = crearFuentesPorPersona();
  const primera = nuevaPersona(), segunda = nuevaPersona(), personas = [primera, segunda];
  fuentesPorPersona.agregar(primera, [computo]);
  fuentesPorPersona.agregar(segunda, [{ ...computo }]);
  const todas = [computo, { ...computo }];

  aplicarRegistro(primera, extraerRegistro(fuentesPorPersona.para(primera, todas)));
  const resultado = extraerRegistro(fuentesPorPersona.para(segunda, todas));
  assert.equal(resultado.datos.nombre, undefined);
  assert.equal(resultado.datos.vencimiento_judicial, primera.datos.vencimiento_judicial);
  assert.equal(registroDeOtraPersona(personas, segunda, resultado), true);
  assert.equal(registroDeOtraPersona(personas, primera, resultado), false);
  const otroComputo = extraerRegistro([{ ...computo, fuente: 'Distinto cómputo ficticio.pdf p. 2' }]);
  assert.equal(registroDeOtraPersona(personas, segunda, otroComputo), false);
});

test('una cita genérica compartida no bloquea dos registros con nombres distintos', () => {
  const primera = nuevaPersona(), segunda = nuevaPersona(), personas = [primera, segunda];
  const fuente = 'sentencia ficticia.pdf p. 1';
  const pena = 'Pena de cuatro años de prisión.';
  aplicarRegistro(primera, extraerRegistro([doc(fuente, 'Nombre: Ágata Ficticia\n' + pena)]));

  const resultado = extraerRegistro([doc(fuente, 'Nombre: Bruno Ficticio\n' + pena)]);
  assert.ok(resultado.evidencia['pena.anos']);
  assert.equal(resultado.evidencia['pena.anos'], primera.evidencia['pena.anos']);
  assert.equal(registroDeOtraPersona(personas, segunda, resultado), false);

  const mismoNombre = extraerRegistro([doc('Otra sentencia ficticia.pdf', 'Nombre: AGATA FICTICIA')]);
  assert.equal(registroDeOtraPersona(personas, segunda, mismoNombre), true);
  assert.equal(registroDeOtraPersona(personas, segunda, extraerRegistro([doc(fuente, pena)])), true);
  delete primera.datos.nombre;
  assert.equal(registroDeOtraPersona(personas, segunda, resultado), true);
});

test('identifica a la persona en el dispositivo y no copia su pena a otro registro', () => {
  const dispositivos = [
    'Condenar a Bruno Ficticio a cinco años de prisión.',
    'Condenar a Bruno Ficticio a la pena de cinco años de prisión.',
    'Condenar a Bruno Ficticio como autor del delito a cinco años de prisión.',
    'Condenar a Bruno Ficticio por el delito a cinco años de prisión.',
    'Condenar a Bruno Ficticio, como autor, a cinco años de prisión.',
    'Imponer a Bruno Ficticio la pena de cinco años de prisión.',
  ];
  for (const texto of dispositivos) {
    const fuentes = [doc('Dispositivo ficticio.txt', texto)];
    const resultado = extraerRegistro(fuentes);
    assert.equal(resultado.datos.nombre, 'Bruno Ficticio', texto);
    comprobarCitas(resultado.datos, resultado.evidencia, fuentes);
    const persona = nuevaPersona();
    persona.datos.nombre = 'Alma Imaginaria';
    assert.match(aplicarRegistro(persona, resultado).advertencias.join(' '), /no coincide/);
    assert.deepEqual(persona.datos.pena, {});
    assert.deepEqual(persona.evidencia, {});
  }
  assert.equal(extraerRegistro([doc('Dispositivo ficticio.txt', dispositivos[0])]).datos.pena.anos, 5);
});

test('el dispositivo conserva «Apellido, Nombre» y distingue las cláusulas después de una coma', () => {
  for (const [nombre, dispositivo] of [
    ['Pérez García, Juan Carlos', 'Condenar a Pérez García, Juan Carlos a la pena de cinco años de prisión.'],
    ['Pérez, Juan Carlos', 'Imponer a Pérez, Juan Carlos la pena de cinco años de prisión.'],
    ['Pérez García, Juan Carlos', 'Condenar a Pérez García, Juan Carlos, DNI ficticio, a cinco años de prisión.'],
    ...['DNI ficticio', 'D.N.I. ficticio', 'argentino', 'nacido en una localidad ficticia',
      'alias Otro Nombre', 'titular de un documento ficticio', 'de nacionalidad argentina']
      .map(clausula => ['Juan Carlos Pérez García', `Condenar a Juan Carlos Pérez García, ${clausula}, a cinco años de prisión.`]),
    ['Juan Carlos Pérez García', 'Condenar a Juan Carlos Pérez García a cinco años de prisión, con costas.'],
  ]) {
    const fuente = doc('Dispositivo ficticio.txt', dispositivo);
    const sinEncabezado = extraerRegistro([fuente]);
    assert.equal(sinEncabezado.datos.nombre, nombre, dispositivo);
    comprobarCitas(sinEncabezado.datos, sinEncabezado.evidencia, [fuente]);
    const conEncabezado = extraerRegistro([doc('Encabezado ficticio.txt', 'Apellido y nombre: ' + nombre), fuente]);
    assert.equal(conEncabezado.datos.nombre, nombre, dispositivo);
    assert.deepEqual(conEncabezado.advertencias, [], dispositivo);
  }
});

test('solo interpreta como nombres de pila las palabras que empiezan con mayúscula tras la coma', () => {
  for (const clausula of ['mayor de edad', 'Mayor de edad', 'soltero', 'argentino', 'domiciliado']) {
    const fuente = doc('Sentencia ficticia.txt', `Condenar a Pérez García, ${clausula}, a la pena de cinco años de prisión.`);
    assert.equal(extraerRegistro([fuente]).datos.nombre, 'Pérez García', clausula);
  }
  const fuentes = [doc('Sentencia ficticia.txt', 'imponer a Pérez García, Ángel José la pena de cinco años de prisión.')];
  const resultado = extraerRegistro(fuentes);
  assert.equal(resultado.datos.nombre, 'Pérez García, Ángel José');
  comprobarCitas(resultado.datos, resultado.evidencia, fuentes);
});

test('conserva las partículas en minúscula entre nombres de pila después de la coma', () => {
  for (const nombre of ['Pérez García, María del Carmen', 'Gómez, José de la Cruz',
    'Pérez García, María de las Mercedes', 'Gómez, José de los Santos', 'Gómez, María y José']) {
    const fuentes = [doc('Sentencia ficticia.txt', `Condenar a ${nombre} a la pena de cinco años de prisión.`)];
    const resultado = extraerRegistro(fuentes);
    assert.equal(resultado.datos.nombre, nombre);
    comprobarCitas(resultado.datos, resultado.evidencia, fuentes);
  }
  const incompleto = doc('Sentencia ficticia.txt', 'Condenar a Pérez García, María del, a la pena de cinco años de prisión.');
  assert.equal(extraerRegistro([incompleto]).datos.nombre, 'Pérez García');
});

test('lee identidad y fechas de una tabla extraída de Word', () => {
  const fuentes = [doc('Sentencia ficticia.docx', 'Apellido y nombre | Persona Inventada\nFecha de nacimiento | 1.1.1990 | Fecha de sentencia | 14/12/2025', 'docx')];
  const { datos, evidencia } = extraerRegistro(fuentes);
  assert.deepEqual(datos, { nombre: 'Persona Inventada', nacimiento: '01/01/1990', sentencia_fecha: '14/12/2025' });
  comprobarCitas(datos, evidencia, fuentes);
});

test('reconoce fechas en letras, pena perpetua, crédito global y leyes especiales sin duplicados', () => {
  const fuentes = [doc('Resolución ficticia.txt', `Sentencia: primero de diciembre de 2025
Hecho: 3 de setiembre del año 2024
Pena firme: reclusión perpetua.
Delito: comercio de estupefacientes (artículo 5, inciso c de la Ley 23.737)
Delito: contrabando agravado (art. 865, inc. a del Código Aduanero)
Delito: contrabando agravado (art. 865, inc. a de la Ley 22.415)
Crédito global judicial: cuarenta y dos (42) días.
Sin interrupciones.
Sin accesoria del art. 52.
Sin unificación.
Reincidencia declarada: no.`)];
  const { datos, evidencia, advertencias } = extraerRegistro(fuentes);
  assert.deepEqual(datos, {
    sentencia_fecha: '01/12/2025', hecho_desde: '03/09/2024',
    pena: { tipo: 'perpetua', accesoria_art52: false, unificacion: false },
    delitos: [
      { texto: 'comercio de estupefacientes', ley: '23737', art: '5', inc: 'c' },
      { texto: 'contrabando agravado', ley: 'CA', art: '865', inc: 'a' },
    ],
    credito_global: 42, creditos_modo: 'global', interrupciones_modo: 'continuidad_comprobada', reincidencia_declarada: 'no',
  });
  comprobarCitas(datos, evidencia, fuentes);
  assert.deepEqual(advertencias, []);
});

test('advierte fechas imposibles, cifras discrepantes y créditos solapados sin sumarlos', () => {
  const resultado = extraerRegistro([doc('Cómputo ficticio con errores.txt', `Sentencia: 31/02/2025
Pena: tres (4) años de prisión.
Período anterior reconocido: del 01/03/2024 al 04/03/2024, 4 días.
Crédito reconocido: del 03/03/2024 al 06/03/2024, 4 días.`)]);
  assert.deepEqual(resultado.datos, {});
  assert.match(resultado.advertencias.join(' '), /sentencia_fecha.*Duración de pena ambigua.*superpuestos/);
});

test('la edición del registro quita la cita anterior y un candidato puede volver a citar el campo', async t => {
  const listeners = new Map(), nodos = new Map();
  const escuchar = id => (tipo, fn) => listeners.set(id + ':' + tipo, fn);
  const evento = (id, tipo, target) => listeners.get(id + ':' + tipo)({ target });
  const nodo = id => {
    if (!nodos.has(id)) nodos.set(id, { value: '', classList: { toggle() {} }, addEventListener: escuchar(id) });
    return nodos.get(id);
  };
  const campo = dataset => {
    const cita = { textContent: '' };
    return { dataset, cita, tagName: 'INPUT', classList: { contains: () => false },
      parentElement: { querySelector: () => cita }, matches: () => true, closest: () => null,
      dispatchEvent(e) { evento('document', e.type, this); } };
  };
  const vencimiento = campo({ k: 'vencimiento_judicial' });
  const abono = campo({ l: 'creditos', i: '0', f: 'desde' });
  const sinCita = campo({ k: 'constancia' });
  sinCita.parentElement.querySelector = () => null;
  sinCita.tagName = 'TEXTAREA';
  globalThis.document = { querySelector: nodo, querySelectorAll: sel => sel === '[data-k]' ? [vencimiento, sinCita] : [],
    body: { contains: () => true }, addEventListener: escuchar('document') };
  globalThis.window = { addEventListener() {} };
  t.after(() => { delete globalThis.document; delete globalThis.window; });
  t.mock.method(globalThis, 'fetch', async () => ({ ok: false }));
  let terminarArranque;
  const arranque = new Promise(resolve => { terminarArranque = resolve; });
  t.mock.method(console, 'error', e => {
    assert.equal(e.code, 'ERR_UNSUPPORTED_ESM_URL_SCHEME');
    terminarArranque();
  });
  await import('../assets/app.js');
  await arranque;

  const texto = 'Vencimiento judicial: 15/03/2030.\nPeríodo anterior reconocido: del 01/05/2024 al 04/05/2024, cuatro días.';
  nodo('#archivos').files = [new File([texto], 'Cómputo ficticio.txt')];
  await evento('#procesar', 'click');
  const citaOriginal = vencimiento.cita.textContent;
  assert.match(citaOriginal, /Cómputo ficticio.*15\/03\/2030/);
  assert.match(nodo('#lista-creditos').innerHTML, /data-ev="creditos\.0\.desde">Cómputo ficticio/);
  abono.cita.textContent = 'Cómputo ficticio: «01/05/2024»';

  vencimiento.value = '16/03/2030';
  abono.value = '02/05/2024';
  sinCita.value = 'Constancia ficticia';
  for (const el of [vencimiento, abono, sinCita]) evento('document', 'input', el);
  assert.equal(vencimiento.cita.textContent, '');
  assert.equal(abono.cita.textContent, '');
  evento('#persona', 'change', { value: '0' });
  assert.equal(vencimiento.value, '16/03/2030');
  assert.equal(vencimiento.cita.textContent, '');
  assert.match(nodo('#lista-creditos').innerHTML, /data-ev="creditos\.0\.desde"><\/span>/);
  assert.match(nodo('#lista-creditos').innerHTML, /data-ev="creditos\.0\.hasta">Cómputo ficticio/);

  evento('document', 'focusin', vencimiento);
  evento('document', 'click', { closest: () => ({ dataset: { cand: '0' } }) });
  assert.equal(vencimiento.value, '15/03/2030');
  assert.match(vencimiento.cita.textContent, /Cómputo ficticio.*15\/03\/2030/);
});
