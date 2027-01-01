# Campus UG Revamp 2.6.0 · Notas para estudiantes

**Edición OFF**

Revamp es una extensión comunitaria e independiente para Chrome. Reúne en el Área personal las actividades que puede identificar en Moodle UG. La universidad mantiene el registro oficial. Consulta allí cualquier plazo, nota o envío del que dependa una decisión.

## Si acabas de entregar una tarea

1. Pulsa **Actualizar** una vez. El panel revisa el calendario del mes actual y los dos siguientes. Según el estado de la sesión y los tiempos de espera, puede reutilizar datos guardados o resultados de otra pestaña.
2. Mira la fecha de comprobación de la fila. «Resultado guardado» indica que ves información anterior. «Pendiente de volver a comprobar» puede acompañar una entrega conocida si la última revisión falló.
3. Para revisar solo esa tarea, pulsa **Comprobar esta actividad** (⟳) cuando esté disponible en su fila. Si aún tienes dudas, abre la actividad en Moodle.
4. Usa **Comprobar todo** para incluir también los tres meses anteriores y revisar seis meses del calendario en total. Tras tu confirmación, el panel vuelve a consultar solo las tareas, los cuestionarios y las encuestas que cumplen los requisitos de revisión. Puede tardar más. Para detener la revisión, pulsa **Cancelar comprobación**.

**Actualizar** puede adelantar hasta tres comprobaciones por cuenta y lote, además de las ordinarias. Entre lotes con adelantos hay un minuto de espera. También influyen la antigüedad de la lectura de cada actividad, su prioridad y las incidencias. Una segunda pulsación puede hacer comprobaciones ordinarias sin adelantar ninguna. Una entrega o una nota nueva puede tardar en aparecer.

Al recargar la página con F5 puedes ver datos guardados mientras se valida la sesión. La actualización periódica depende de la visibilidad de la pestaña y del temporizador de Chrome. Si otra pestaña está actualizando, deja que termine. **Diagnóstico de verificaciones** distingue por mes las copias guardadas o compartidas, la espera, la falta de confirmación, los fallos y las actualizaciones o recuperaciones confirmadas. Reutilizar un mes no demuestra que se haya resuelto un fallo anterior.

## Qué significa el estado de una actividad

- La nota, la entrega registrada y tu declaración son datos distintos. «Entregadas» puede incluir una declaración tuya. Marcar una actividad en Revamp solo cambia el seguimiento local. Los envíos, intentos y publicaciones se realizan en Moodle.
- Una tarea puede estar calificada sin envío registrado o no requerir entrega en línea. En un cuestionario, un resultado anterior puede coexistir con un intento posterior sin confirmar.
- Una encuesta fuera de plazo puede aparecer como no disponible aunque la hayas respondido. Para atribuir la respuesta a Moodle hace falta una confirmación suficiente.
- En los foros, registra tu participación manualmente. Sus filas no tienen el botón de comprobación.
- **Actividades adicionales del curso** aprovecha las páginas consultadas. Puede incluir actividades que aún no figuran en el calendario. Usa el botón **⟳ Comprobar** de esta sección para revisar una sola actividad. Una redirección por sí sola no explica por qué cambió el acceso. Una fecha sin confirmar tampoco demuestra atraso.
- El seguimiento académico de las consultas de Moodle (Choice) está desactivado. Solo puedes comprobarlas una por una en **Actividades adicionales del curso**.

## Cómo encontrar una actividad y usar la guía

Usa **Enfoque** para priorizar un parcial. Si hay más filas que el límite elegido, **Mostrar todas** amplía temporalmente esa vista. Puedes volver al límite sin modificar tus preferencias. Cuando un filtro deja la lista vacía, revisa las alternativas por separado. Una misma actividad puede aparecer en varias de ellas.

En la vista de pestañas, Tab entra por la categoría activa. Usa las flechas izquierda y derecha para cambiarla e Inicio o Fin para ir a los extremos. Tab vuelve a salir del grupo. Abre **Guía rápida** cuando quieras. Puedes avanzar, regresar, cerrar con Escape y retomar el recorrido. Al salir, el foco vuelve al botón de apertura si la sesión sigue activa.

Se comprobó el texto de los anuncios de los cinco pasos y la reanudación en el visor de voz de NVDA en español, con el volumen en cero. Al abrir la guía puede anunciarse primero «Cerrar, botón». El zoom de página al 200 % se verificó por separado. Quedan sin comprobar la escucha humana, el uso simultáneo de NVDA con ese zoom y la lectura con NVDA de los mensajes de error, las pestañas, los filtros y el diálogo actualizado de Créditos. Otros lectores, voces y configuraciones pueden comportarse de manera distinta.

## Privacidad

La extensión consulta páginas de actividades con tu sesión. Según la configuración de Moodle, esas consultas podrían registrar visitas o contar para una condición de finalización basada en ver la actividad. Este efecto no se ha confirmado en Moodle UG. La extensión no envía tareas ni respuestas, no inicia intentos de cuestionario ni publica en foros.

El único permiso declarado es `storage`. El panel se carga en el Área personal de Moodle UG. El historial, las preferencias, las declaraciones y los resultados se guardan localmente, separados por sitio y cuenta. Para dar prioridad a actividades abiertas hace poco, puede conservar hasta cinco marcas por cuenta con la clave de la actividad y la hora. Si navegas en la misma pestaña, también puede usar una marca temporal de sesión. El historial y la caché mantienen su formato.

Para comunicar un problema basta con una descripción y los contadores necesarios. Evita compartir copias de datos, páginas completas, nombres, notas, enlaces personales o información de sesión.

## Instalación y actualización

Estas indicaciones se aplican cuando se autorice la distribución. La instalación temporal se comprobó con los archivos de la extensión en un entorno aislado. La instalación del ZIP final queda sin comprobar.

**Primera instalación.** Compara la suma SHA-256 del ZIP con la que figura junto a su nombre en `SHA256SUMS` del canal autorizado. Si coincide, extrae los archivos en una carpeta permanente. Abre `chrome://extensions`, activa **Modo de desarrollador**, elige **Cargar descomprimida** y selecciona la carpeta que contiene `manifest.json`. Mantén una sola copia activa. Con tu sesión de Moodle iniciada, abre el Área personal y espera la sincronización.

**Si ya usas la extensión descomprimida**, sigue primero las precauciones de la sección siguiente. Comprueba la suma del ZIP y conserva la misma carpeta y el mismo perfil de Chrome. Evita desinstalar la extensión o borrar sus datos. Sustituye los archivos por los de la versión autorizada, pulsa **Recargar** en la tarjeta de la extensión y vuelve a abrir el Área personal. Comprueba que se mantengan tus preferencias y declaraciones.

## Cambio de versión y recuperación

**Antes de cambiar de versión**, espera a que termine la sincronización, cierra las pestañas del panel para detener las escrituras y conserva una copia verificada de los datos locales. Copiar solo los archivos de la extensión deja fuera el historial que guarda Chrome. Si necesitas probar una versión anterior, usa únicamente un duplicado de los datos.

Al volver a guardar datos, las versiones anteriores pueden borrar información aunque al principio parezca que todo sigue en su sitio.

- **2.5.0 y 2.5.1** pueden borrar la fecha de calificación (`gradeAt`) y el aviso de intento posterior sin confirmar (`quizUnfinished`).
- **P3-B1** puede borrar `quizUnfinished` y las entradas `choice:*` de `discoveredEvidence`, donde se guardan datos de actividades adicionales.
- **P3-B2** puede borrar `quizUnfinished`.

**Volver a 2.6.0 no reconstruye lo perdido.** Si sospechas una pérdida, detén las escrituras y guarda por separado el estado actual con los cambios posteriores. Mantén intacta la copia previa. Comprueba su integridad antes de recuperar nada.

Para recuperar los datos, usa un destino vacío del mismo origen de Moodle y de la misma cuenta. Antes de reanudar el uso, compara los datos recuperados con la copia verificada, clave por clave y valor por valor. La recuperación se ensayó con datos ficticios. Revamp no incluye un restaurador automático. Si falta una copia válida o no puedes comprobarla, conserva lo que tengas y pide ayuda antes de sustituir datos.
