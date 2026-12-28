# Control jurídico de ingresos — paquete de desarrollo para Devin

**Objetivo:** crear una aplicación web que reproduzca el flujo y los resultados del proyecto de ChatGPT «Ingreso de detenidos, ejecución». Este paquete es una especificación transferible, independiente del sistema operativo de destino.

## Cómo comenzar
1. Descomprimir el archivo en un repositorio de trabajo de acceso restringido.
2. Entregar el contenido a Devin. La instrucción principal está en `AGENTS.md` y el detalle en `ESPECIFICACION.md`.
3. Devin debe revisar los archivos rectores, proponer arquitectura adecuada y completar, probar y documentar la aplicación. No hay obligación de adoptar el prototipo ni su modelo local de IA.
4. Resolver la autorización y seguridad institucional antes de procesar expedientes reales.

## Contenido
- `AGENTS.md`: encargo de desarrollo para Devin.
- `ESPECIFICACION.md`: requisitos funcionales, jurídicos, técnicos y criterios de aceptación.
- `fuentes/Prompt_control_de_ingresos_optimizado.txt`: procedimiento rector.
- `fuentes/Matriz_normativa_ingresos.txt`: reglas jurídicas y criterios de defensa.
- `fuentes/Formulario_ingreso.docx`: maestro Word original.
- PDFs y ZIP de normativa histórica incluidos en `fuentes/`.
- `Calculadora_ejecucion_penal.py`: motor original, preservado byte por byte.
- `app.py`, `index.html`, `requirements.txt`, `tests/`: prototipo opcional y pruebas. Sus decisiones técnicas no son requisitos del producto.

La ficha de ejemplo identificable no se incluye; no se adjuntan expedientes de personas detenidas. El motor conserva su ejemplo preexistente sin nombre exclusivamente para pruebas. El prompt histórico no prevalece sobre el optimizado.

## Estado y uso del prototipo opcional
El prototipo ofrece carga, extracción local, OCR, análisis de escenarios, cómputos y exportación Word, con revisión humana. Requiere Python, dependencias de `requirements.txt`, Poppler, Tesseract con español, LibreOffice y, para realizar inferencia, un modelo local Ollama compatible con JSON configurado a través de OLLAMA_MODEL. Devin puede adaptar o reemplazar estas dependencias. La app solo escucha en localhost; no exponerla a red ni usarla como sistema institucional multiusuario.

Pruebas ejecutables desde el directorio raíz:
```text
python Calculadora_ejecucion_penal.py --autoprueba
python -m unittest discover -s tests
```

La calculadora y cinco pruebas técnicas superaron sus verificaciones. No se verificó end-to-end la inferencia del modelo, el OCR real ni el renderizado final. El módulo de actualización automática de fuentes oficiales y la recuperación contextual de compendios históricos deben completarse. La matriz es una fuente de trabajo del 17/12/2026, no una garantía de vigencia actual. Nunca aprobar el resultado sin control jurídico y prueba con casos anonimizados.

## Seguridad
El diseño definitivo no debe transmitir expedientes a terceros sin autorización institucional, y nunca debe utilizar datos personales en búsquedas web normativas. Definir autenticación, permisos, aislamiento del procesamiento de archivos, cifrado, retención, auditoría y validación del modelo antes de producción.
