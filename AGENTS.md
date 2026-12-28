# Instrucciones para Devin — Control de ingresos de detenidos

Desarrollá una aplicación web que reproduzca el proceso jurídico y documental definido en este paquete. No hay un sistema operativo, proveedor, infraestructura ni modelo de IA impuesto. Elegí arquitectura e infraestructura compatibles con los requisitos institucionales de privacidad y seguridad. El prototipo entregado es una referencia opcional; no es el producto definitivo.

## Archivos rectores
1. `fuentes/Prompt_control_de_ingresos_optimizado.txt`: flujo obligatorio, prevalece sobre el prompt histórico.
2. `fuentes/Matriz_normativa_ingresos.txt`: reglas, criterios de defensa y base normativa.
3. `Calculadora_ejecucion_penal.py`: motor determinista original de fechas; conservar y verificar sus pruebas.
4. `fuentes/Formulario_ingreso.docx`: formulario maestro, conservar orden, seis institutos, una carilla editable.
5. `ESPECIFICACION.md`: arquitectura, requisitos y criterios de aceptación.
6. Compendios PDF y ZIP de normativa histórica como fuentes de respaldo.

## Entrega esperada
- Carga de expedientes en crudo: PDFs, Word, ZIP e imágenes.
- OCR y extracción estructurada por persona, con trazabilidad documental.
- Actualización normativa de fuentes oficiales por ingreso, versiones temporales, ley más benigna, catálogos y triple comprobación de texto, vigencia y pertinencia.
- Cálculos deterministas; preservar créditos, discrepancias, excepciones y alertas.
- Los seis institutos de ejecución penal aun cuando no correspondan.
- Word editable en una carilla, más alertas breves; auditoría final automática y revisión humana focalizada.
- Pruebas integrales contra resultados jurídicos aprobados, documentación operativa y de despliegue.
- Privacidad por diseño: ningún dato personal del expediente se usa en consultas web. No transmitir expedientes a proveedores externos sin autorización institucional. No usar datos reales en pruebas o demostraciones.

El prototipo incluye una integración de IA local opcional y una interfaz técnica. No fuerces esas elecciones en el producto final. No declares equivalencia jurídica ni despliegue productivo hasta completar los criterios de aceptación. Si una fuente oficial falla o un caso exige razonamiento alto, advertí y derivá a revisión sin inventar datos ni normas.
