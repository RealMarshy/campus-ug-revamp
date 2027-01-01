# Comprobaciones de Campus UG Revamp 2.6.1 OFF

Se usaron cuentas ficticias, tráfico local y perfiles temporales. Las pruebas de desarrollo cubrieron el comportamiento del calendario con fechas futuras, los plazos de espera, las respuestas tardías, el diagnóstico, la Guía rápida y la apertura de Créditos.

- En Node se completaron 204 comprobaciones de base y 259 focales, entre ellas 14 de esta versión.
- En el simulador con Chrome se completaron 36 conjuntos con 1.607 comprobaciones, incluidas 24 de Créditos. Con la extensión descomprimida en un entorno temporal se completaron seis sesiones y 44 comprobaciones.
- En cuatro aperturas de Créditos, el visor de voz de NVDA registró «Cerrar créditos», la función de botón y la indicación de Escape. El foco volvió al enlace en las cuatro ocasiones. Al recorrer el contenido se leyeron el encabezado y las cuatro atribuciones. Queda sin acreditar que el lector anunciara por separado el nombre del diálogo al abrirlo.
- El zoom de la Guía al 200 % se comprobó por separado. Quedan pendientes la escucha humana, la pronunciación, otros lectores y la combinación del lector con esa ampliación.

La instalación desde el ZIP final y el comportamiento en Moodle UG real quedan fuera de estas comprobaciones. Las cifras proceden del entorno de desarrollo. La selección pública conserva solo una parte de ese material.

## Para quienes mantienen las fuentes

El repositorio contiene una selección de pruebas para esta edición. Los archivos de código fuente que se ofrecen automáticamente en Releases pueden omitir recursos de desarrollo. Para trabajar con las pruebas usa un árbol completo de la versión etiquetada.

- Las pruebas unitarias utilizan Node y datos sintéticos. El conjunto público se limita a los archivos de prueba incluidos. Hay comprobaciones focales independientes del patrón habitual de pruebas unitarias.
- Las comprobaciones de navegador necesitan un entorno aislado, una instalación compatible de Playwright CLI configurada mediante `UG_PLAYWRIGHT_CLI` y un servidor local de datos ficticios. Las comparaciones históricas requieren además las etiquetas y revisiones de referencia. Algunas revisiones de desarrollo no se distribuyen en esta rama. La ejecución completa predeterminada y la cadena que la incluye dependen de ellas.
- Las fuentes antiguas de `tests/references/` solo permiten comparar comportamientos históricos. No instales esas copias como extensión.
- Mantén el seguimiento académico de Choice desactivado. No utilices un perfil de uso diario, datos personales o una sesión real de Moodle para estas comprobaciones.

Las limitaciones para estudiantes se explican en las [notas de la versión](NOTAS-PARA-ESTUDIANTES.md).
