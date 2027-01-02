# Comprobaciones de Campus UG Revamp 2.6.2

Las comprobaciones de desarrollo utilizaron datos ficticios, tráfico local o interceptado y perfiles temporales de navegador. Los recuentos corresponden a conjuntos distintos y se presentan por separado.

| Entorno | Resultado | Qué se comprobó |
|---|---|---|
| Node, selección de base | 204 de 204 | Comportamiento de referencia con el seguimiento académico de Choice desactivado. |
| Node, casos focales | 278 de 278 | Recuperación por mes, diagnóstico, plazos de respuesta, turnos de actualización y continuidad entre pestañas, entre otros casos. |
| Simulador local en Chrome | 36 de 36 conjuntos y 1.607 de 1.607 comprobaciones | Interfaz, coordinación, visibilidad y recuperación. Las 24 comprobaciones de Créditos están incluidas. |
| Extensión descomprimida en Chrome for Testing | 6 de 6 sesiones y 44 de 44 comprobaciones | Primera carga en un perfil vacío desde la extracción del ZIP, aislamiento por cuenta, persistencia y Guía rápida. |

La primera carga utilizó los ocho archivos extraídos. Se observó la versión 2.6.2 en Manifest V3, con el único permiso `storage` y sin claves previas. En una vista de control no se mostró el panel y en el Área personal simulada se mostró uno.

## Interpretación de los resultados

- **Calendario.** Se comprobó que los meses se recuperan por separado. Los datos guardados y la ausencia de errores nuevos no acreditan por sí solos que se haya recuperado un mes. No se estableció la causa de los incidentes de diciembre.
- **Tiempos y concurrencia.** Se compararon respuestas tardías en las fases de cabeceras y cuerpo. Los turnos se observaron con poblaciones estables y crecientes. Las secuencias de cambio de cuenta durante la espera y de llegada de una lectura antigua se modelaron en Node. Las pruebas no establecen un plazo de detección ni garantizan el mismo reparto en cualquier escenario.
- **Rendimiento.** Al iniciar la lista y actualizarla dos veces en Node con DOM simulado, las actualizaciones de la vista pasaron de 10 a 8 con una pestaña y de 20 a 16 con dos. Se ensayaron listas de 110 y 500 actividades. Coincidieron las filas, el almacenamiento y la secuencia de consultas. Estas mediciones no cubren red, latencia de Moodle ni pintado de Chrome.
- **Accesibilidad.** En 2.6.2 se comprobaron el teclado y el foco. El árbol de accesibilidad de Chrome mostró el nombre de Créditos, el botón de cierre, la ayuda de Escape y las cuatro líneas de atribución. El zoom nativo al 200 % se comprobó por separado en la Guía rápida. Esto no acredita una lectura en voz alta. La prueba de NVDA con ese zoom quedó bloqueada. Tampoco se probó NVDA por separado en esta versión, ni se evaluaron la escucha humana u otros lectores.

Quedan por comprobar el comportamiento de esta versión en Moodle UG y una quinta observación en condiciones naturales de uso. La simulación no certifica los efectos de una visita en la finalización de actividades.

## Alcance del repositorio

El árbol público contiene una selección de fuentes y pruebas. Los recuentos anteriores proceden del entorno de desarrollo y no pueden reproducirse íntegramente con esta selección.

- El patrón unitario de Node reúne los archivos `tests/*.test.cjs`. `tests/reverification-off.cjs` es una comprobación focal independiente. Utiliza el generador de meses y una función del archivo público de concurrencia.
- Los controles de Créditos y de versión forman parte del simulador de navegador. El ejecutor de navegador del repositorio necesita un entorno aislado, un servidor local de datos ficticios y una instalación compatible de Playwright CLI configurada con `UG_PLAYWRIGHT_CLI`. Algunas comparaciones requieren etiquetas y revisiones históricas que no se distribuyen en la rama. Esto limita el recorrido predeterminado y la cadena que lo incluye.
- Las copias de `tests/references/` son referencias históricas. Evita instalarlas como extensión. Mantén el seguimiento académico de Choice desactivado y utiliza únicamente datos ficticios y perfiles aislados. Los archivos de fuentes generados por GitHub pueden omitir pruebas y recursos de desarrollo.

Para instalar o actualizar la extensión solo necesitas el ZIP de la versión. Consulta las [notas para estudiantes](NOTAS-PARA-ESTUDIANTES.md).
