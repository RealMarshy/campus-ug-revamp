# Campus UG Revamp 2.6.1 · Notas para estudiantes

**Edición OFF** · Extensión comunitaria e independiente para Chrome. Moodle UG mantiene el registro oficial de tus actividades.

## Cómo interpretar lo que ves

Si el reloj del equipo retrocede, el panel puede conservar fechas y avisarte de que faltan por confirmar. Un mes que aparece «sin sello válido» se puede volver a consultar cuando corresponda. Los demás meses mantienen su propia vigencia.

Si una consulta se interrumpe, mira la fecha de comprobación de la actividad. Es posible ver la entrega o nota anterior mientras sigue pendiente una nueva comprobación. Una calificación por sí sola no acredita un envío. Abrir una actividad tampoco demuestra que la completaste. En los foros, el seguimiento sigue siendo manual.

- **Actualizar** revisa el calendario del mes actual y los dos siguientes y selecciona actividades según su prioridad. Puede reutilizar los meses guardados, comprobaciones recientes o resultados de otra pestaña. Revisa la fecha de cada fila.
- **Comprobar todo** pide confirmación y abarca seis meses, incluidos los tres anteriores. Vuelve a consultar las tareas, los cuestionarios y las encuestas que cumplen los requisitos. Puede tardar más.
- **Comprobar esta actividad** (⟳) revisa solo la fila elegida, cuando el botón está disponible. Los foros se siguen de forma manual y carecen de ese botón.
- **Actividades adicionales del curso** reúne actividades encontradas en las páginas consultadas, incluso si aún no figuran en el calendario. Usa **⟳ Comprobar** para revisar una a la vez cuando esté disponible. El seguimiento académico de las consultas (Choice) está desactivado. Su comprobación se limita a ese control individual.
- El **diagnóstico** muestra fallos activos de todos los cursos. «0 iniciales» significa que ese ciclo no inició comprobaciones de actividades. «0 min» indica que se cumplió la espera, aunque todavía no haya un nuevo intento.
- **Sin verificar** indica que falta un resultado suficiente. **Por volver a comprobar** señala una entrega conocida pendiente de revisión. Una fila también puede requerir atención. Evita sumar esos grupos.
- **Mostrar todas** amplía temporalmente la lista con los filtros aplicados. Si priorizaste un parcial, ese orden se mantiene. Con **Volver a…** recuperas el límite que guardaste en Personalizar.

La actualización automática puede esperar si la pestaña queda oculta o Moodle pide una pausa. Los cambios pueden tardar en aparecer. Para confirmar una fecha, una entrega o una calificación importante, revisa la actividad en Moodle.

La Guía rápida permite avanzar y volver con teclado. Al cerrarla durante el primer recorrido puedes retomar el paso. En **Personalizar**, abre **Créditos** con Enter o con un clic. El foco llega al botón **Cerrar créditos**. También puedes cerrar el diálogo con Escape. Al cerrarlo, el foco vuelve al enlace **Créditos**.

En las pruebas con NVDA, su visor de voz mostró el nombre del botón y la indicación de Escape. Puedes recorrer el diálogo para leer las atribuciones. La Guía se comprobó al 200 % por separado. Queda pendiente comprobar el lector con esa ampliación al mismo tiempo.

## Instalación en Chrome

Para instalar Campus UG Revamp solo necesitas descargar Campus-UG-Revamp-2.6.1.zip. Si ya usas la extensión, lee primero las precauciones de actualización que aparecen aquí.

Para una primera instalación, extrae el ZIP en una carpeta permanente. Abre chrome://extensions, activa el modo de desarrollador y elige Cargar descomprimida. Selecciona la carpeta que contiene manifest.json. Mantén una sola copia activa.

Busca el archivo con ese nombre entre los adjuntos de la versión. Los archivos «Source code» que genera GitHub contienen las fuentes del proyecto. Para instalar, elige el ZIP de la extensión.

## Antes de actualizar una copia descomprimida

Espera a que termine la sincronización, guarda tus formularios y cierra las pestañas del panel para detener las escrituras. Anota el perfil de Chrome, la carpeta actual y el identificador de la extensión. Mantén instalada la misma ficha y conserva sus datos.

## Privacidad y recuperación

Revamp consulta páginas de actividades con tu sesión. Según la configuración de Moodle, esas consultas podrían registrar visitas o contar para una condición de finalización basada en ver la actividad. Este efecto sigue sin confirmarse en Moodle UG. La extensión no envía tareas ni respuestas, no inicia cuestionarios ni publica en foros. Los datos se conservan en el perfil de Chrome, separados por sitio y cuenta.

Antes de cambiar de versión, termina las operaciones en curso, guarda tus formularios y pausa las escrituras. Conserva una copia privada de los archivos y otra de los datos de la extensión. Comprueba que puedes leer la copia y que coinciden todas las claves y sus valores con el origen. El ZIP del programa no contiene tus datos. Si no puedes comprobar la copia, aplaza el cambio.

Al guardar otra vez, **2.5.0 y 2.5.1** pueden eliminar la fecha de calificación (`gradeAt`) y el aviso de intento posterior sin confirmar (`quizUnfinished`). **P3-B1** puede borrar `quizUnfinished` y las entradas `choice:*` de `discoveredEvidence`. **P3-B2** puede borrar `quizUnfinished`. Volver a 2.6.0 o 2.6.1 no reconstruye lo perdido.

Si necesitas recuperar datos, pausa las escrituras y resguarda aparte los cambios posteriores. Conserva intacta la copia verificada. Recupera solo en un destino vacío del mismo sitio de Moodle y de la misma cuenta. Antes de reanudar el uso, comprueba cada clave y su contenido. No hay restaurador automático.

## Actualizar después de verificar el respaldo

1. En el mismo equipo, extrae el ZIP en una carpeta aparte. Ubica el nivel que contiene `manifest.json`. Comprueba que corresponde a la versión 2.6.1.
2. Con el panel cerrado, sustituye los archivos de la extensión en su carpeta original por el contenido extraído. Mantén `manifest.json` directamente en esa carpeta. Evita crear una subcarpeta adicional, desinstalar la extensión o cargar otra copia.
3. En el mismo perfil, abre `chrome://extensions` y pulsa **Recargar** (⟳) en la ficha que ya usabas. Comprueba que está activa en 2.6.1, con la misma ruta e identificador. Si algo difiere o aparece un error, detente y conserva los respaldos.
4. Vuelve al Área personal del mismo sitio y cuenta. Revisa tus preferencias, historial y declaraciones. Si faltan datos, pausa el uso y sigue las indicaciones de recuperación.

El historial y la caché mantienen su formato. La extensión se comprobó descomprimida en un entorno temporal con datos ficticios. Queda sin comprobar la instalación a partir del ZIP final.

## Créditos y licencias

Consulta los créditos en el README incluido en la extensión. El código conserva la licencia MIT y el aviso original. CC0 1.0 se aplica exclusivamente a la ilustración `assets/hagalo-usted-mismo.png`, según el aviso que la acompaña.
