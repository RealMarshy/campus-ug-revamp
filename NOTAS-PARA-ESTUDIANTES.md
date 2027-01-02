# Campus UG Revamp 2.6.2 · Notas para estudiantes

Revamp es una extensión comunitaria e independiente para Chrome. Moodle UG mantiene el registro oficial. Si necesitas confirmar una fecha, una entrega o una nota importante, revisa la actividad en Moodle.

## Si una actualización queda a medias

Abre **Diagnóstico de verificaciones**. El aviso abarca todos los cursos, incluso si aplicaste filtros. Busca el mes pendiente y compara la **última comprobación válida** con el **intento fallido**.

| Lo que ves | Qué significa |
|---|---|
| Copia vigente o vencida | El panel conserva fechas. Revisa cuándo se confirmaron por última vez. |
| Sin copia | El panel no tiene fechas guardadas para ese mes. |
| Sin sello válido | Hay datos, pero el panel no puede establecer su antigüedad. Puede ocurrir si retrocede el reloj del equipo. |
| Espera activa | Falta aproximadamente el tiempo indicado para poder volver a intentarlo. |
| Espera cumplida | Ya se puede intentar otra consulta cuando corresponda. Aún falta que Moodle responda. |

Si fallaron dos meses y luego se confirmó uno, el aviso del otro sigue visible. Un ciclo puede terminar sin consultar meses y sin errores nuevos. **Ver fechas guardadas no demuestra que el mes se haya recuperado.** Las pestañas ocultas y las pausas solicitadas por Moodle también pueden retrasar la actualización.

## Qué botón usar

- **Actualizar** busca novedades del mes actual y los dos siguientes. Selecciona actividades por prioridad y puede reutilizar resultados recientes o de otra pestaña. Revisa la fecha de comprobación de cada fila.
- **Comprobar todo** pide confirmación y abarca seis meses, incluidos los tres anteriores. Vuelve a consultar las tareas, los cuestionarios y las encuestas que cumplen los requisitos. Puede tardar más.
- **Comprobar esta actividad** (⟳) revisa solo la fila elegida cuando el botón está disponible. En **Actividades adicionales del curso**, usa **⟳ Comprobar** para revisar una a la vez. El seguimiento académico de las consultas (Choice) sigue desactivado y su comprobación se limita a ese control individual.

Los foros se siguen manualmente. Una nota por sí sola no acredita que se envió una tarea. Abrir una actividad tampoco demuestra que la completaste.

**Sin verificar** indica que falta un resultado suficiente. **Por volver a comprobar** señala una entrega conocida que necesita revisión. Una fila puede pertenecer a más de un grupo. **Mostrar todas** amplía la lista sin quitar los filtros ni cambiar la prioridad del parcial. **Volver a…** recupera el límite guardado.

## Teclado y accesibilidad

Puedes avanzar y retroceder en la **Guía rápida** con el teclado. Si cierras la guía durante el primer recorrido, puedes retomar el paso. En **Personalizar**, pulsa Enter sobre **Créditos**. El foco pasa a **Cerrar créditos** y Escape te devuelve al enlace.

En 2.6.2 se comprobaron el teclado y el foco. El árbol de accesibilidad de Chrome mostró el nombre de Créditos, el botón de cierre, la ayuda de Escape y las cuatro líneas de atribución. El zoom nativo al 200 % se comprobó por separado en la Guía rápida. Esto no acredita una lectura en voz alta. La prueba de NVDA con ese zoom quedó bloqueada. Tampoco se probó NVDA por separado en esta versión, ni se evaluaron la escucha humana u otros lectores.

## Instalar o actualizar en Chrome

La única descarga necesaria es [Campus-UG-Revamp-2.6.2.zip](https://github.com/RealMarshy/campus-ug-revamp/releases/download/v2.6.2/Campus-UG-Revamp-2.6.2.zip). El historial de cambios (`CHANGELOG.md`), las notas (`NOTAS-PARA-ESTUDIANTES.md`), el archivo `SHA256SUMS` y la comprobación manual son opcionales. Los archivos **Source code** de GitHub contienen las fuentes del proyecto y no sirven como paquete de instalación.

Si quieres comprobar el ZIP, su huella SHA-256 es `D6279912EA5BDB07F321DABED09AF90A095BAA3665B442400110A20D522F9E4A`.

### Si es tu primera instalación

Extrae el ZIP en una carpeta permanente. Abre `chrome://extensions` en Chrome, activa el **Modo de desarrollador** y selecciona **Cargar descomprimida**. Elige la carpeta que contiene `manifest.json`. Comprueba que Campus UG Revamp está activa en 2.6.2 y mantén una sola copia.

### Si ya usas la extensión

1. Guarda tus formularios, espera a que terminen las operaciones y cierra las pestañas del panel para detener las escrituras. Conserva el mismo perfil de Chrome, la carpeta y el identificador de la extensión.
2. **Antes de sustituir archivos**, guarda en privado una copia de los archivos actuales y otra de todos los datos de la extensión. Comprueba que las copias se puedan leer y recuperar. Compara los archivos y todas las claves y sus valores con el origen. El ZIP del programa no contiene tus datos. Si no puedes comprobar el respaldo, aplaza la actualización.
3. Extrae el ZIP en una carpeta aparte. Comprueba que `manifest.json` indica 2.6.2 y copia el contenido de ese nivel en la carpeta original de la extensión, sustituyendo los archivos correspondientes. Deja `manifest.json` directamente en esa carpeta. Evita crear una subcarpeta, quitar la extensión o cargar una segunda copia.
4. En `chrome://extensions`, pulsa **Recargar** (⟳) en la ficha existente. Comprueba que sigue activa, en 2.6.2, con el mismo identificador y ruta. Antes de reanudar las escrituras, compara todas las claves y valores con el respaldo. Si aparece un error o hay diferencias, detente y conserva ambas copias.
5. Si todo coincide, vuelve al Área personal del mismo sitio y cuenta. Revisa tus preferencias, historial y declaraciones. Si falta algo, pausa el uso y consulta las indicaciones de recuperación.

## Privacidad y recuperación

Revamp consulta páginas de actividades con tu sesión. Según la configuración de Moodle, esas consultas podrían registrar visitas o contar para una condición de finalización basada en ver la actividad. Este efecto sigue sin confirmarse en Moodle UG. La extensión no envía tareas ni respuestas, no inicia cuestionarios ni publica en foros. Los datos se guardan en el perfil de Chrome, separados por sitio y cuenta. Antes de compartir un diagnóstico, revisa el contenido y oculta nombres, identificadores, notas, enlaces privados y cualquier otro dato personal.

El historial y la caché conservan su formato. Al volver a guardar datos, las versiones 2.5.0 y 2.5.1 pueden borrar la fecha de calificación (`gradeAt`) y el indicador de intento sin confirmar (`quizUnfinished`). Algunas versiones de prueba anteriores también pueden eliminar `quizUnfinished` y, según la versión, las entradas `choice:*` de `discoveredEvidence`. Volver a 2.6.2 no reconstruye lo perdido.

Si necesitas recuperar datos, detén las escrituras y guarda por separado los cambios posteriores. Conserva intacto el respaldo verificado. Recupera la copia en un destino vacío del mismo sitio de Moodle y de la misma cuenta. Comprueba cada clave y su valor antes de volver a usar el panel. No hay restaurador automático.

## Alcance de las comprobaciones

El panel evita trabajo repetido al dibujar la lista. Los tiempos se midieron en Node con una página simulada (DOM). No miden la velocidad de la red, la respuesta de Moodle ni el pintado de Chrome. La extensión se probó descomprimida desde el ZIP con perfiles temporales y datos ficticios. Sigue pendiente comprobar esta versión en Moodle UG, incluida una quinta observación durante el uso habitual. La causa de los incidentes del calendario de diciembre sigue sin determinarse.

## Créditos y licencias

El `README.md` que acompaña a la extensión contiene los créditos. El código mantiene la licencia MIT y el aviso original. CC0 1.0 se aplica únicamente a la ilustración `assets/hagalo-usted-mismo.png`.
