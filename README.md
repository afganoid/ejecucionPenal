# ejecucionPenal — Control jurídico de ingresos (ejecución penal bonaerense)

Aplicación web que reproduce el flujo del proyecto «Ingreso de detenidos, ejecución»:
cargar documentación → extraer → registro con citas → análisis normativo → cálculo → ficha preliminar → auditoría → Word.

**App:** https://afganoid.github.io/ejecucionPenal/

## Privacidad por diseño
- Todo el procesamiento ocurre **en el navegador** (GitHub Pages solo sirve archivos estáticos). Los expedientes no se suben a ningún servidor ni a modelos de IA externos.
- La política de seguridad de contenido (CSP) limita las conexiones a este sitio y a `cdn.jsdelivr.net` (librerías: Pyodide, pdf.js, tesseract.js, JSZip).
- Sin cookies, analítica ni almacenamiento persistente: el trabajo se guarda solo si se descarga como `.json`.
- Hasta completar la validación institucional (ver `ESPECIFICACION.md`, criterios de aceptación), usar **solo casos ficticios o anonimizados**.

## Componentes
| Ruta | Función |
|---|---|
| `Calculadora_ejecucion_penal.py` | Motor original de fechas, sin cambios (se ejecuta en el navegador con Pyodide y corre su autoprueba al iniciar). |
| `py/reglas.py` | Catálogos por versión (CP 14, Ley 24.660 art. 56 bis, Ley 12.256 art. 100), sugerencia de régimen, escenarios ante reformas, análisis de los seis institutos. |
| `py/ficha.py` | Ficha preliminar, auditoría final y Word sobre una copia de `fuentes/Formulario_ingreso.docx`. |
| `assets/` | Interfaz, lectura de PDF/DOCX/ZIP/imágenes y OCR en español local. |
| `scripts/monitor_normativa.py` + `.github/workflows/normativa.yml` | Consulta diaria de las fuentes oficiales de la matriz (sin datos personales). Publica `normativa/estado.json` y abre un issue `normativa` si detecta cambios de texto. |
| `fuentes/` | Prompt rector, matriz, formulario maestro y compendios normativos. |
| `prototipo/` | Prototipo original de referencia (no se publica). |

## Desarrollo
```bash
pip install python-docx==1.1.2
python Calculadora_ejecucion_penal.py --autoprueba
python -m unittest discover -s tests -v
python -m http.server 8000   # abrir http://localhost:8000
```

## Límites actuales
- La extracción es asistida (patrones + citas con un clic), no automática por IA: la especificación prohíbe enviar expedientes a proveedores externos sin autorización institucional.
- El monitor detecta cambios de texto en las fuentes oficiales; la evaluación de vigencia y pertinencia sigue siendo jurídica.
- La verificación de una carilla se hace en CI con LibreOffice sobre el caso ficticio; cada ficha debe revisarse al abrirla.
- No declara equivalencia jurídica ni uso productivo hasta cumplir los criterios de aceptación de `ESPECIFICACION.md`.
