# Comprobaciones de Campus UG Revamp 2.6.3

## Qué se puede comprobar con el repositorio

Las pruebas públicas usan datos ficticios. Para reproducirlas, necesitas los archivos del repositorio. Los archivos de código fuente que genera GitHub pueden omitir las pruebas. Para instalar la extensión solo necesitas el ZIP indicado en las [notas para estudiantes](NOTAS-PARA-ESTUDIANTES.md).

- **Node.** El patrón `tests/*.test.cjs` reúne las pruebas unitarias públicas. Los archivos de comprobación focal se seleccionan aparte. Por ejemplo, `tests/reverification-off.cjs` cubre cancelaciones, fechas, avisos y cambios entre pestañas. Utiliza el generador de meses y la función de bloqueo de la prueba pública de concurrencia. Las comprobaciones de tareas y cuestionarios comparten ejemplos de páginas ficticias.
- **Navegador.** Los controles de diagnóstico y versión se encuentran en `tests/diagnostic-check.js` y `tests/migration-check.js`. El ejecutor público depende del servidor local de simulación y de una versión compatible de Playwright CLI indicada mediante `UG_PLAYWRIGHT_CLI`. Algunas comparaciones del recorrido completo necesitan etiquetas y revisiones históricas que no se distribuyen en la rama. Usa únicamente un entorno aislado, datos ficticios y perfiles temporales. Las copias de `tests/references/` son referencias históricas.

## Resultados del entorno de desarrollo

Los resultados siguientes proceden de ejecuciones previas con datos sintéticos, tráfico local o interceptado y el seguimiento académico de Choice desactivado. El laboratorio usó una selección específica de pruebas, herramientas privadas y controles de cierre. El conjunto público por sí solo no reproduce estos totales.

| Entorno | Resultado | Qué se comprobó |
|---|---|---|
| Node, selección de base | 204 de 204 | Comportamiento de referencia. |
| Node, casos focales | 303 de 303 | Incluyen los 278 casos previos y 25 nuevos. |
| Simulador local en Chrome | 36 de 36 conjuntos y 1.607 de 1.607 comprobaciones | Interfaz, diagnóstico, navegación por teclado y zonas horarias emuladas. |
| Extensión descomprimida en Chrome for Testing | 6 de 6 sesiones y 44 de 44 comprobaciones | Carga inicial, aislamiento por cuenta, persistencia, Guía rápida y diagnóstico. |

La primera carga utilizó los ocho archivos del ZIP en un perfil temporal vacío. Se observó la versión 2.6.3 en Manifest V3, sin datos previos y con el único permiso `storage`. El ejecutable de Chrome for Testing 158.0.8127.88 figuró como `NotSigned`. El recuento de sesiones se mantiene separado del de las comprobaciones.

## Cómo interpretar los resultados

- **Cambios en el panel.** Con los mismos 25 casos nuevos pasaron 16 en 2.6.2 y los 25 en 2.6.3. Las nueve diferencias correspondían a cuatro cambios de comportamiento. Se corrigió el orden entre cancelación y vencimiento, se actualizaron los formatos de fecha, se evitó una actualización redundante de la lista y se dejó de reescribir el mismo aviso. Una comprobación pendiente puede coincidir con una entrega registrada.
- **Recuperación y concurrencia.** Se amplió la cobertura de la recuperación por mes, las declaraciones manuales y la coordinación entre pestañas. Se mantuvieron las reglas de reintento. Ver una copia guardada no demuestra que el mes se haya recuperado.
- **Rendimiento.** En 40 ejecuciones con 110 y 500 actividades en una página simulada en Node, los repintados pasaron de 10 a 8 con una pestaña y de 18 a 16 con dos. Coincidieron los resultados, las consultas y las escrituras. Comprobar la zona horaria también tiene un coste. Con 110 actividades y dos pestañas, la mediana subió de 119,963 a 134,186 ms. Estas cifras no predicen la velocidad en Chrome o en Moodle ni permiten descartar todas las fugas de recursos.
- **Accesibilidad.** Se comprobaron el teclado, el foco y la información accesible que expone Chrome. Se revisaron por separado los pasos de la Guía rápida y el diagnóstico con zoom nativo al 200 %. Quedan pendientes NVDA con ese zoom y por separado, el visor de voz, la escucha humana, otros lectores, el portapapeles físico y el cambio efectivo de zona horaria del sistema.

El laboratorio no acredita el uso cotidiano en Moodle UG, la desconexión y recuperación reales, la simultaneidad entre cuentas o dispositivos ni los posibles efectos de las visitas en la finalización de actividades. Se conservan cuatro observaciones previas y queda pendiente una quinta durante el uso habitual. La causa de las incidencias del calendario de diciembre sigue sin determinarse.
