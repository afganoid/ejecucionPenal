// Lectura local de expedientes: PDF (texto nativo + OCR), DOCX, imágenes, TXT y ZIP.
// Todo se procesa en el navegador; ningún contenido se envía a servidores.
const CDN = 'https://cdn.jsdelivr.net/npm/';
const PDFJS = CDN + 'pdfjs-dist@4.10.38/build/';
export const LIMITES = { bytes: 60 * 1024 * 1024, unidades: 300, archivosZip: 100 };

let pdfjs = null, ocrWorker = null;
async function cargarPdf() {
  if (!pdfjs) {
    pdfjs = await import(PDFJS + 'pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.mjs';
  }
  return pdfjs;
}
function cargarScript(src) {
  return new Promise((ok, mal) => {
    const s = document.createElement('script');
    s.src = src; s.crossOrigin = 'anonymous'; s.onload = ok; s.onerror = () => mal(new Error('No se pudo cargar ' + src));
    document.head.appendChild(s);
  });
}
async function ocr(imagen) {
  if (!ocrWorker) {
    if (!window.Tesseract) await cargarScript(CDN + 'tesseract.js@5.1.1/dist/tesseract.min.js');
    ocrWorker = await window.Tesseract.createWorker('spa');
  }
  const { data } = await ocrWorker.recognize(imagen);
  return data.text || '';
}
async function zipLib() {
  if (!window.JSZip) await cargarScript(CDN + 'jszip@3.10.1/dist/jszip.min.js');
  return window.JSZip;
}

// Tamaño declarado en el directorio central del ZIP: se controla antes de descomprimir.
const declarado = i => (i._data && i._data.uncompressedSize) || 0;

const limpiar = t => String(t || '').replace(/\u0000/g, '').replace(/[ \t]+\n/g, '\n').trim();

function textoXmlWord(xml) {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const txt = n => {
    if (n.nodeType !== 1) return '';
    const l = n.localName;
    if (l === 't') return n.textContent;
    if (l === 'tab') return '\t';
    if (l === 'br' || l === 'cr') return '\n';
    if (l === 'tbl') return [...n.children].filter(c => c.localName === 'tr')
      .map(tr => [...tr.children].filter(c => c.localName === 'tc').map(tc => txt(tc).trim()).join(' | ')).join('\n') + '\n';
    let s = [...n.childNodes].map(txt).join('');
    if (l === 'p') s += '\n';
    return s;
  };
  return txt(doc.documentElement);
}

export async function leerArchivos(files, { ocrTodo = false, progreso = () => {} } = {}) {
  const out = []; let total = 0;
  const ctx = { unidades: 0 };
  for (const f of files) {
    total += f.size;
    if (total > LIMITES.bytes) throw new Error('Máximo 60 MiB por carga: dividir el expediente.');
    await leerUno(f.name, new Uint8Array(await f.arrayBuffer()), out, ctx, { ocrTodo, progreso }, 0);
  }
  if (!out.length) throw new Error('No hay documentos legibles.');
  return out;
}

async function leerUno(nombre, bytes, out, ctx, op, nivel) {
  const ext = (nombre.split('.').pop() || '').toLowerCase();
  const add = (fuente, texto, metodo) => {
    if (++ctx.unidades > LIMITES.unidades) throw new Error('Demasiadas páginas/unidades (máx. ' + LIMITES.unidades + ').');
    out.push({ fuente, texto: limpiar(texto) || '[SIN TEXTO RECONOCIDO: revisión visual obligatoria]', metodo });
  };
  op.progreso('Leyendo ' + nombre + '…');
  if (ext === 'zip') {
    if (nivel > 0) { add(nombre, '[ZIP anidado no procesado: descomprimir y volver a cargar]', 'omitido'); return; }
    const JSZip = await zipLib();
    const z = await JSZip.loadAsync(bytes);
    const items = Object.values(z.files).filter(i => !i.dir && !i.name.startsWith('__MACOSX/') && !i.name.split('/').pop().startsWith('.'));
    if (items.length > LIMITES.archivosZip) throw new Error('ZIP con más de ' + LIMITES.archivosZip + ' archivos.');
    if (items.reduce((s, i) => s + declarado(i), 0) > LIMITES.bytes) throw new Error('ZIP excede 60 MiB descomprimidos.');
    let suma = 0;
    for (const i of items) {
      const b = await i.async('uint8array'); suma += b.length;
      if (suma > LIMITES.bytes) throw new Error('ZIP excede 60 MiB descomprimidos.');
      await leerUno(nombre + '/' + i.name, b, out, ctx, op, nivel + 1);
    }
  } else if (ext === 'pdf') {
    const lib = await cargarPdf();
    let pdf;
    try { pdf = await lib.getDocument({ data: bytes, isEvalSupported: false }).promise; }
    catch (e) { add(nombre, '[PDF dañado o protegido: ' + e.message + ']', 'error'); return; }
    if (ctx.unidades + pdf.numPages > LIMITES.unidades) throw new Error('Demasiadas páginas (máx. ' + LIMITES.unidades + ').');
    for (let p = 1; p <= pdf.numPages; p++) {
      op.progreso(nombre + ': página ' + p + ' de ' + pdf.numPages);
      const page = await pdf.getPage(p);
      const tc = await page.getTextContent();
      let nativo = '', lastY = null;
      for (const it of tc.items) {
        const y = it.transform ? it.transform[5] : null;
        if (lastY !== null && y !== null && Math.abs(y - lastY) > 2) nativo += '\n';
        nativo += it.str; if (it.hasEOL) nativo += '\n'; lastY = y;
      }
      let texto = nativo, metodo = 'texto nativo';
      if (op.ocrTodo || limpiar(nativo).length < 40) {
        const vp = page.getViewport({ scale: 2 });
        const canvas = document.createElement('canvas');
        canvas.width = vp.width; canvas.height = vp.height;
        await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
        op.progreso(nombre + ': OCR página ' + p);
        const o = await ocr(canvas);
        texto = limpiar(nativo).length >= 40 ? 'TEXTO NATIVO:\n' + nativo + '\nOCR (contrastar, no sumar duplicados):\n' + o : o;
        metodo = limpiar(nativo).length >= 40 ? 'nativo + OCR' : 'OCR';
      }
      add(nombre + ' p. ' + p, texto, metodo);
    }
  } else if (ext === 'docx') {
    const JSZip = await zipLib();
    const z = await JSZip.loadAsync(bytes);
    if (Object.values(z.files).reduce((s, i) => s + declarado(i), 0) > LIMITES.bytes) { add(nombre, '[DOCX excede 60 MiB descomprimidos: no procesado]', 'omitido'); return; }
    const partes = Object.keys(z.files).filter(n => /^word\/(document|header\d*|footer\d*|footnotes|endnotes)\.xml$/.test(n)).sort();
    let texto = '';
    for (const n of partes) texto += (n === 'word/document.xml' ? '' : '\n[' + n.replace('word/', '') + ']\n') + textoXmlWord(await z.file(n).async('string'));
    add(nombre + ' (texto, tablas, encabezados y pies; sin paginación)', texto, 'docx');
    const media = Object.keys(z.files).filter(n => n.startsWith('word/media/') && /\.(png|jpe?g|gif|bmp|webp)$/i.test(n));
    for (const m of media) {
      try { add(nombre + ' ' + m, await ocr(new Blob([await z.file(m).async('uint8array')])), 'OCR imagen'); }
      catch { add(nombre + ' ' + m, '[Imagen no extraída; revisar original]', 'error'); }
    }
  } else if (['jpg', 'jpeg', 'png', 'webp', 'bmp', 'gif'].includes(ext)) {
    add(nombre, await ocr(new Blob([bytes])), 'OCR');
  } else if (ext === 'txt') {
    add(nombre, new TextDecoder().decode(bytes), 'texto');
  } else if (['tif', 'tiff', 'doc'].includes(ext)) {
    add(nombre, '[Formato ' + ext.toUpperCase() + ' no admitido en el navegador: convertir a PDF y volver a cargar]', 'omitido');
  } else {
    add(nombre, '[Formato no admitido; convertir a PDF y volver a cargar]', 'omitido');
  }
}

const MESES = { enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8, septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12 };
const NUM = { un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciséis: 16, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20, veinticinco: 25, treinta: 30 };
const pad = n => String(n).padStart(2, '0');
function fechaValida(d, m, y) {
  if (y < 100) y += y > 50 ? 1900 : 2000;
  const f = new Date(Date.UTC(y, m - 1, d));
  return f.getUTCFullYear() === y && f.getUTCMonth() === m - 1 && f.getUTCDate() === d && y > 1900 && y < 2100 ? pad(d) + '/' + pad(m) + '/' + y : null;
}
const contexto = (t, i, n) => t.slice(Math.max(0, i - 70), i + n + 70).replace(/\s+/g, ' ').trim();

// Candidatos detectados por patrones: ayudan a cargar datos, no los deciden.
export function detectarCandidatos(fuentes) {
  const out = [];
  const push = (tipo, valor, f, m) => out.push({ tipo, valor, fuente: f.fuente, contexto: contexto(f.texto, m.index, m[0].length) });
  for (const f of fuentes) {
    const t = f.texto;
    for (const m of t.matchAll(/\b(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})\b/g)) {
      const v = fechaValida(+m[1], +m[2], +m[3]); if (v) push('fecha', v, f, m);
    }
    for (const m of t.matchAll(/\b(\d{1,2}|primero)\s+de\s+(enero|febrero|marzo|abril|mayo|junio|julio|agosto|sept?iembre|octubre|noviembre|diciembre)\s+(?:de|del)\s+(?:año\s+)?(\d{4})\b/gi)) {
      const v = fechaValida(m[1].toLowerCase() === 'primero' ? 1 : +m[1], MESES[m[2].toLowerCase()], +m[3]); if (v) push('fecha', v, f, m);
    }
    for (const m of t.matchAll(/\bart(?:[íi]culos?|s?\.)\s*(\d{1,3}(?:\s*(?:bis|ter|qu[áa]ter|quinquies))?)(?:[^.\n;]{0,30}?inc(?:iso|\.)\s*(\d{1,2}|[a-f])\b)?/gi)) {
      push('artículo', 'art. ' + m[1].replace(/\s+/g, ' ') + (m[2] ? ' inc. ' + m[2] : ''), f, m);
    }
    for (const m of t.matchAll(/\b(?:pena|condena)\s+(?:única\s+)?de\s+(\d{1,2}|[a-záéíóú]+)\s*(?:\(\d+\)\s*)?años?(?:\s+y\s+(\d{1,2}|[a-záéíóú]+)\s*(?:\(\d+\)\s*)?mes(?:es)?)?(?:\s+de\s+(prisi[óo]n|reclusi[óo]n))?/gi)) {
      const a = +m[1] || NUM[m[1].toLowerCase()]; if (!a) continue;
      const me = m[2] ? (+m[2] || NUM[m[2].toLowerCase()] || 0) : 0;
      push('pena', a + ' años' + (me ? ' y ' + me + ' meses' : '') + (m[3] ? ' de ' + m[3].toLowerCase() : ''), f, m);
    }
    for (const m of t.matchAll(/prisi[óo]n\s+perpetua|reclusi[óo]n\s+perpetua/gi)) push('pena', 'perpetua', f, m);
    for (const m of t.matchAll(/\breincident\w*/gi)) push('reincidencia', m[0], f, m);
    for (const m of t.matchAll(/\bD\.?\s?N\.?\s?I\.?\s*(?:N[°ºo.]*\s*)?(\d{1,2}\.?\d{3}\.?\d{3})/g)) push('DNI', m[1], f, m);
  }
  return out;
}
