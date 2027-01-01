# Comprobaciones de Campus UG Revamp 2.6.0 OFF

La extensión se comprobó con actividades ficticias, cuentas simuladas y perfiles temporales. Se revisaron por separado la interfaz en un simulador local y el comportamiento de una instalación temporal de la extensión descomprimida. La instalación a partir del ZIP final y una validación integral en Moodle UG quedan sin acreditar.

La Guía rápida se revisó con teclado y con el visor de voz de NVDA en español. El zoom de página al 200 % se comprobó por separado. Quedan sin comprobar la escucha humana, la combinación de ese zoom con un lector de pantalla y la lectura del diálogo actualizado de Créditos.

## Para quienes mantienen las fuentes

El repositorio contiene una selección de pruebas para esta edición. Los archivos de código fuente que se ofrecen automáticamente en Releases pueden omitir recursos de desarrollo. Para trabajar con las pruebas usa un árbol completo de la versión etiquetada.

- Las pruebas unitarias utilizan Node y datos sintéticos. El conjunto público se limita a los archivos de prueba incluidos. Hay comprobaciones focales independientes del patrón habitual de pruebas unitarias.
- Las comprobaciones de navegador necesitan un entorno aislado, una instalación compatible de Playwright CLI configurada mediante `UG_PLAYWRIGHT_CLI` y un servidor local de datos ficticios. Las comparaciones históricas requieren además las etiquetas y revisiones de referencia. Algunas revisiones de desarrollo no se distribuyen en esta rama. La ejecución completa predeterminada y la cadena que la incluye dependen de ellas.
- Las fuentes antiguas de `tests/references/` solo permiten comparar comportamientos históricos. No instales esas copias como extensión.
- Mantén el seguimiento académico de Choice desactivado. No utilices un perfil de uso diario, datos personales o una sesión real de Moodle para estas comprobaciones.

Las limitaciones para estudiantes se explican en las [notas de la versión](NOTAS-PARA-ESTUDIANTES.md).
