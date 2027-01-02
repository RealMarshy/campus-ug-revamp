# Historial de cambios

Campus UG Revamp se basa en Panel de Tareas UG. La atribución completa figura en el README de la extensión.

## 2.6.3 · Versión estable

- **Cancelación y tiempo de espera.** Si cancelas una comprobación antes de que se agote el plazo, se conserva la cancelación. Si se agota primero el plazo, el panel lo indica. Se mantienen las pausas que solicite Moodle.
- **Fechas.** Cuando cambias de zona horaria, el panel actualiza la hora local al volver a dibujar la lista. La hora del campus sigue en la zona de Guayaquil. Las fechas que no se pueden interpretar quedan ocultas.
- **Diagnóstico.** Una comprobación pendiente puede coexistir con una entrega registrada. El aviso se refiere a la consulta del estado. Si el texto del aviso sigue igual, el panel evita volver a escribirlo.
- **Lista de actividades.** El panel evita redibujar la lista cuando la vista ya está al día. En los ensayos hubo menos repintados. Los tiempos variaron según la cantidad de actividades y pestañas.

Se ampliaron las comprobaciones de recuperación tras una desconexión y de cambios simultáneos entre pestañas. Se mantienen las reglas de reintento, el permiso de almacenamiento y los formatos del historial y la caché. **Actualizar** puede reutilizar datos guardados. Cuando aparece **Comprobar esta actividad**, se revisa solo esa fila. En **Actividades adicionales del curso** puedes comprobar una actividad a la vez. Los foros continúan bajo control manual y el seguimiento académico de Choice sigue desactivado.

### Privacidad y recuperación

Revamp consulta páginas de actividades con tu sesión. Según la configuración de Moodle, esas consultas podrían registrar visitas o contar para una condición de finalización basada en ver la actividad. Este efecto sigue sin confirmarse en Moodle UG. La extensión no envía tareas ni respuestas, no inicia cuestionarios ni publica en foros. Los datos se guardan en el perfil de Chrome, separados por sitio y cuenta. Antes de compartir un diagnóstico, revisa el contenido y oculta nombres, identificadores, notas, enlaces privados y cualquier otro dato personal.

Antes de actualizar, guarda tu trabajo, espera a que terminen las operaciones y pausa las escrituras. Guarda copias privadas de los archivos y de los datos de Revamp. Comprueba que puedes recuperarlas y que coinciden todos los archivos, claves y valores. Si no puedes verificarlas, aplaza la actualización. Mantén la misma carpeta, perfil e identificador. El ZIP del programa no contiene tus datos.

Al volver a guardar datos, las versiones 2.5.0 y 2.5.1 pueden borrar la fecha de calificación (`gradeAt`) y el indicador de intento sin confirmar (`quizUnfinished`). La versión de prueba P3-B1 puede borrar `quizUnfinished` y las entradas `choice:*` de `discoveredEvidence`. P3-B2 puede borrar `quizUnfinished`. Volver a 2.6.3 no reconstruye lo perdido.

Si necesitas recuperar datos, detén las escrituras y guarda por separado los cambios posteriores. Conserva intacto el respaldo verificado. Recupera la copia en un destino vacío del mismo sitio de Moodle y de la misma cuenta. Comprueba cada clave y su valor antes de volver a usar el panel. No hay restaurador automático.

## 2.6.2 · Versión estable

- **Calendario.** El diagnóstico distingue la última comprobación válida de cada mes, el intento fallido y la espera aproximada. Indica si la copia está vigente, vencida, ausente o sin una fecha de comprobación válida. También avisa cuando el ciclo termina sin consultar meses.
- **Respuestas tardías.** Si una respuesta se descarta por tardar demasiado, se conserva la fase en que venció el plazo y, si se recibieron las cabeceras, cuánto tardaron en llegar. El diagnóstico mantiene esa información aunque el navegador no indique un motivo de cancelación.
- **Lista de actividades.** Las filas reutilizan los formatos de fecha. El panel evita dibujar la lista dos veces al terminar una actualización. En las comparaciones locales con Node y una página simulada (DOM) se mantuvieron los resultados, las consultas y las escrituras. Esas mediciones no representan la red, los tiempos de Moodle ni el pintado de Chrome.

Que haya fechas guardadas o que no aparezcan errores nuevos no demuestra que un mes se haya recuperado. Cada mes necesita su propia confirmación. Al terminar una espera, el panel puede volver a intentarlo cuando corresponda. La causa de las incidencias de calendario observadas en diciembre sigue sin determinarse. Los cambios pueden tardar en aparecer. Sigue pendiente comprobar esta versión en Moodle UG, incluida una quinta observación durante el uso habitual.

Se mantienen los turnos de **Actualizar**, los foros manuales, las declaraciones del estudiante y la comprobación individual limitada de actividades adicionales. El seguimiento académico de Choice continúa desactivado. Se conservan los permisos, los sitios admitidos y los formatos del historial y de la caché.

### Privacidad y recuperación

Revamp consulta páginas de actividades con tu sesión. Según la configuración de Moodle, esas consultas podrían registrar visitas o contar para una condición de finalización basada en ver la actividad. Este efecto sigue sin confirmarse en Moodle UG. La extensión no envía tareas ni respuestas, no inicia cuestionarios ni publica en foros. Los datos se guardan en el perfil de Chrome, separados por sitio y cuenta. Antes de compartir un diagnóstico, revisa el contenido y oculta nombres, identificadores, notas, enlaces privados y cualquier otro dato personal.

Antes de actualizar, guarda tus formularios, deja que concluyan las operaciones y pausa las escrituras. Conserva copias privadas de los archivos y de los datos de la extensión. Comprueba que puedes leerlas y que coinciden todas las claves y sus valores. Si no puedes verificarlas, aplaza el cambio. Mantén la misma carpeta, perfil e identificador. El ZIP del programa no contiene tus datos.

Al volver a guardar datos, las versiones 2.5.0 y 2.5.1 pueden borrar la fecha de calificación (`gradeAt`) y el indicador de intento sin confirmar (`quizUnfinished`). Algunas versiones de prueba anteriores también pueden eliminar `quizUnfinished` y, según la versión, las entradas `choice:*` de `discoveredEvidence`. Volver a 2.6.2 no reconstruye lo perdido.

Si necesitas recuperar datos, detén las escrituras y guarda por separado los cambios posteriores. Conserva intacto el respaldo verificado. Recupera la copia en un destino vacío del mismo sitio de Moodle y de la misma cuenta. Comprueba cada clave y su valor antes de volver a usar el panel. No hay restaurador automático.

## 2.6.1 · Edición OFF

- El calendario comprueba la antigüedad de cada mes al usarlo y al mostrar su estado. Una fecha de comprobación futura deja de justificar la reutilización como vigente. El panel conserva las fechas conocidas.
- Al retroceder el reloj se vuelve a contar el intervalo automático desde una referencia válida. Una respuesta satisfactoria que llega después de activarse la cancelación por tiempo agotado ya no renueva el resultado.
- Los intentos ordinarios de calendario respetan también el plazo indicado por el servidor al volver a la pestaña. El diagnóstico incorpora esa espera y distingue los fallos activos de los intentos del ciclo.
- Al abrir Créditos, el lector de pantalla puede identificar el botón «Cerrar créditos» y anunciar que también puedes cerrar el diálogo con Escape.
- La Guía rápida aclara la disponibilidad del botón individual y cómo ampliar temporalmente la lista. Se indica cuándo pueden coincidir los recuentos de una actividad.

Se mantienen el permiso de almacenamiento, los sitios admitidos, los foros manuales y la comprobación individual limitada de actividades adicionales. Choice académico permanece desactivado. Se conservan el historial y la caché sin migración. La actualización automática no garantiza detección inmediata. La causa de las incidencias observadas en diciembre sigue sin determinarse.

### Privacidad y recuperación

Revamp consulta páginas de actividades con tu sesión. Según la configuración de Moodle, esas consultas podrían registrar visitas o contar para una condición de finalización basada en ver la actividad. Este efecto sigue sin confirmarse en Moodle UG. La extensión no envía tareas ni respuestas, no inicia cuestionarios ni publica en foros. Los datos se conservan en el perfil de Chrome, separados por sitio y cuenta.

Antes de cambiar de versión, termina las operaciones en curso, guarda tus formularios y pausa las escrituras. Conserva una copia privada de los archivos y otra de los datos de la extensión. Comprueba que puedes leer la copia y que coinciden todas las claves y sus valores con el origen. El ZIP del programa no contiene tus datos. Si no puedes comprobar la copia, aplaza el cambio.

Al guardar otra vez, **2.5.0 y 2.5.1** pueden eliminar la fecha de calificación (`gradeAt`) y el aviso de intento posterior sin confirmar (`quizUnfinished`). **P3-B1** puede borrar `quizUnfinished` y las entradas `choice:*` de `discoveredEvidence`. **P3-B2** puede borrar `quizUnfinished`. Volver a 2.6.0 o 2.6.1 no reconstruye lo perdido.

Si necesitas recuperar datos, pausa las escrituras y resguarda aparte los cambios posteriores. Conserva intacta la copia verificada. Recupera solo en un destino vacío del mismo sitio de Moodle y de la misma cuenta. Antes de reanudar el uso, comprueba cada clave y su contenido. No hay restaurador automático.

## 2.6.0 · Edición OFF

### Actualización y seguimiento

- El panel indica el progreso de la sincronización, el uso del almacenamiento y la antigüedad de las comprobaciones. Distingue lo revisado en el último ciclo de los datos guardados y las verificaciones aplazadas.
- **Actualizar** revisa el mes actual y los dos siguientes del calendario. Puede reutilizar datos guardados y adelantar hasta tres comprobaciones por cuenta y lote. Explica la espera por cupo, intervalo o incidencia. Entre lotes con revisiones adelantadas hay un minuto de espera. Las comprobaciones ordinarias se cuentan aparte. Dos pestañas de la misma cuenta pueden compartir resultados válidos cuando coinciden las condiciones.
- La revisión gradual incluye actividades antiguas, retiradas o verificables sin fecha de vencimiento. Una visita reciente puede dar prioridad a la actividad sin marcarla como realizada.
- Si falla la renovación, la última entrega conocida puede seguir visible con una indicación para volver a comprobarla. El diagnóstico detalla por mes qué se consultó, se reutilizó, quedó en espera, falló o se recuperó. La falta de una fecha de cierre no determina que haya una tarea pendiente.
- En **Actividades adicionales del curso**, el panel aprovecha páginas ya consultadas. El botón **⟳ Comprobar** permite revisar una sola actividad de esa sección. Se da prioridad al calendario cuando hay coincidencias. El panel distingue el último intento del resultado válido y deja de mostrar las esperas vencidas al actualizar la vista.

### Cómo interpretar las actividades

- Se distinguen el envío, la calificación, la disponibilidad y la declaración del estudiante. Moodle puede calificar una tarea sin registrar un envío. Algunas tareas no requieren entrega en línea.
- En cuestionarios se conserva la última nota confirmada y se advierte cuando falta confirmar la finalización de un intento posterior.
- Las encuestas reconocen la confirmación expresa de respuesta. Una vista ambigua o no disponible no basta para deducir participación ni para contar una recuperación.
- Los foros conservan el seguimiento manual. Choice académico sigue desactivado. En **Actividades adicionales del curso** solo se permite comprobar cada consulta de Choice por separado.

### Presentación y accesibilidad

- El enfoque por parciales cambia el orden de la lista y mantiene visibles las actividades urgentes. **Mostrar todas** amplía temporalmente la lista sin cambiar el límite guardado.
- Las categorías admiten navegación con teclado. Si una lista queda vacía, el panel orienta sobre los filtros que podrían recuperar resultados.
- La **Guía rápida** ofrece cinco pasos y guarda el progreso por cuenta. El paso 4 explica las opciones de comprobación. **Comprobar todo** revisa seis meses del calendario, incluidos los tres anteriores, el actual y los dos siguientes. Solo comprueba las tareas, los cuestionarios y las encuestas que cumplen los requisitos de revisión. Puede tardar más que **Actualizar**. Para revisar una fila del calendario, usa **Comprobar esta actividad** (⟳) cuando esté disponible. Los foros se siguen manualmente. Se mejoraron la tabulación, el retorno del foco con zoom y el anuncio de cada paso con NVDA en la configuración comprobada.
- **Créditos** identifica el proyecto original y el trabajo de Revamp sin enlaces a perfiles personales.

La comprobación con NVDA se hizo mediante su visor de voz en español. El zoom al 200 % se comprobó por separado. Quedan sin comprobar la escucha humana, el uso simultáneo de NVDA con ese zoom, la lectura del diálogo actualizado de Créditos y el comportamiento con otros lectores.

### Actualización y privacidad

El historial, la caché y las preferencias locales de cada cuenta mantienen su formato. Las consultas pueden reutilizar datos guardados. Una entrega o nota nueva puede tardar en aparecer. Revisa la fecha de comprobación y, en caso de duda, consulta Moodle, que mantiene el registro oficial.

La extensión consulta páginas de actividades con tu sesión. Según la configuración de Moodle, esas consultas podrían registrar visitas o contar para una condición de finalización basada en ver la actividad. Este efecto no se ha confirmado en Moodle UG. La extensión no envía tareas ni respuestas, no inicia intentos de cuestionario ni publica en foros.

### Precauciones al cambiar de versión

**Antes de cambiar de versión**, espera a que termine la sincronización, cierra las pestañas del panel para detener las escrituras y conserva una copia verificada de los datos locales. Copiar solo los archivos de la extensión deja fuera el historial que guarda Chrome. Si necesitas probar una versión anterior, usa únicamente un duplicado de los datos.

Al volver a guardar datos, las versiones anteriores pueden borrar información aunque al principio parezca que todo sigue en su sitio.

- **2.5.0 y 2.5.1** pueden borrar la fecha de calificación (`gradeAt`) y el aviso de intento posterior sin confirmar (`quizUnfinished`).
- **P3-B1** puede borrar `quizUnfinished` y las entradas `choice:*` de `discoveredEvidence`, donde se guardan datos de actividades adicionales.
- **P3-B2** puede borrar `quizUnfinished`.

**Volver a 2.6.0 no reconstruye lo perdido.** Si sospechas una pérdida, detén las escrituras y guarda por separado el estado actual con los cambios posteriores. Mantén intacta la copia previa. Comprueba su integridad antes de recuperar nada.

Para recuperar los datos, usa un destino vacío del mismo origen de Moodle y de la misma cuenta. Antes de reanudar el uso, compara los datos recuperados con la copia verificada, clave por clave y valor por valor. La recuperación se ensayó con datos ficticios. Revamp no incluye un restaurador automático. Si falta una copia válida o no puedes comprobarla, conserva lo que tengas y pide ayuda antes de sustituir datos.

## 2.5.1

- Organiza Personalizar en tres filas y reúne los controles técnicos en el Modo desarrollador. Añade un ajuste de tamaño de letra.

- Actualizar puede volver a comprobar la sesión tras una redirección bloqueada. Las actualizaciones manuales simultáneas se coordinan entre pestañas. La actualización automática conserva su espera.
- Unifica las etiquetas de tareas sin entrega y distingue las entregas editables de las explícitamente bloqueadas. La señal de edición se comprueba al leer la vista principal de la tarea.
- Presenta de forma coherente los estados de tareas, cuestionarios, encuestas y foros. Distingue las declaraciones del estudiante de la evidencia de Moodle y muestra la fecha de comprobación cuando corresponde. Simplifica los avisos de actualización y conserva los detalles técnicos en Diagnóstico.
- Distingue una vista completa de tarea que no muestra la opción de editar y respeta la ubicación del estado al mostrar las fechas de comprobación. Las fechas se pueden consultar en Diagnóstico con el estado oculto.
- Reserva «Consultar error» para fallos activos que agotaron su recuperación o requieren intervención. Las incidencias pendientes y el informe sanitizado siguen accesibles desde Personalizar.

## 2.5.0

- Las encuestas y los cuestionarios con cierre confirmado y participación desconocida aparecen en Pendientes y Sin verificar. La lista combinada muestra una sola fila por actividad.
- Integra las declaraciones manuales unificadas de la candidata 2.4.1 y conserva el historial, las calificaciones y la prioridad de la evidencia de Moodle.
- Reconoce el cierre de cuestionarios Moove sin historial visible y distingue las tareas bloqueadas por grupo, las disponibles y las que carecen de un control visible de entrega.

## 2.4.1 (candidata)

- Unifica las declaraciones manuales de tareas, cuestionarios, encuestas y foros. Conserva las marcas anteriores y da prioridad a la finalización y evaluación verificadas.
- Reconoce cuestionarios cerrados de Moodle UG cuya vista principal solo ofrece volver al curso. Si Moodle no muestra un historial de intentos, quedan en **Sin verificar** con la etiqueta «Cuestionario cerrado · Participación sin confirmar». Se conservan las finalizaciones verificadas y las marcas manuales.

## 2.4.0

- Añade un filtro visual por vencimiento con dos calendarios y cuatro rangos relativos, combinable con las categorías, tipos y cursos.

- Añade accesos rápidos a Categorías y Tipos de actividad en el panel principal, sincronizados con Personalizar.

- Permite elegir las pestañas rápidas visibles y filtrar por tipo de actividad en ambas vistas.
- Renombra Filtros personalizados a Lista simple (Antiguo) y organiza los controles en dos recuadros.
- Permite desactivar un rango rápido al volver a pulsarlo, con los demás filtros conservados.
- Reconoce intentos finalizados en las tarjetas de Moove, primeros intentos disponibles y aperturas futuras verificadas en el encabezado de Moodle UG. Una apertura programada queda en Próximas y Pendientes sin inferir la participación.
- Distingue tareas disponibles para agregar una entrega y tareas bloqueadas por falta de grupo. Conserva la calificación explícita de tareas evaluadas sin envío registrado y muestra la nota final del cuestionario cuando se puede verificar.

## 2.3.0

- Descubre encuestas a partir de eventos de apertura y cierre. Comprueba su estado en la vista principal y conserva las confirmaciones y marcas manuales.
- Clasifica los foros por confirmar según su vencimiento y los conserva también en Pendientes.

## 2.2.0

- La advertencia de actividades cuenta las recuperaciones automáticas que fallaron y permanece hasta que esas actividades se comprueben con éxito. Los fallos iniciales y aplazados se muestran en Diagnóstico.

- Ocultar y Mostrar estado quedan dentro de Personalizar y comparten la preferencia guardada con Ubicación del estado. Cancelar verificación sigue accesible en el panel.
- El resumen y el diagnóstico empiezan ocultos en las cuentas sin una ubicación guardada. Se conservan las elecciones previas de Arriba, Abajo u Oculto.

- Un primer intento disponible y verificado aparece en Próximas o Atrasadas según el vencimiento. La ausencia de intentos por sí sola sigue en Sin verificar.

- Sin verificar distingue los cuestionarios sin intentos, no disponibles y sin estado reconocible. Un intento finalizado sigue apareciendo en Entregadas.
- Los títulos del calendario se presentan como texto plano con una sola pasada de decodificación de entidades.
- Las tareas entregadas muestran la última calificación numérica explícita que Moodle devolvió dentro del plazo de vigencia. La información sale de la consulta habitual de la tarea.

## 2.1.0 — Recuperación automática de errores transitorios en todas las sincronizaciones aplicables

- La primera carga, las sincronizaciones habituales y Actualizar reutilizan la segunda ronda selectiva de la comprobación completa.
- La recuperación periódica se limita a dos actividades y 25 segundos. Cede ante una acción manual y deja de despachar reintentos cuando se oculta la pestaña.
- El resumen distingue los fallos iniciales, reintentos, recuperaciones y fallos persistentes. La comprobación individual sigue realizando una sola consulta.

## 2.0.9.1

- Automático toma los colores de Moodle y Dark Reader para el panel, sus controles, Personalizar y Créditos. Los cambios visuales se aplican sin reconstruir las filas.
- El paquete de distribución incorpora una ilustración original en Créditos y conserva el comportamiento del diálogo.
- En esta versión, Créditos identificaba a los autores del proyecto original y de Revamp e incluía enlaces a sus perfiles de GitHub.
- Cancelar verificación se muestra en la barra de estado. La cabecera conserva su posición al iniciar, cancelar o terminar la revisión.

## 2.0.9

- Se incorporaron los temas Automático, Claro y Oscuro y la compatibilidad con Dark Reader.

## 2.0.8

- Se añadió la actualización periódica configurable y su coordinación entre pestañas de la misma cuenta.

## 2.0.7

- Actualizar consulta de nuevo el mes actual y los dos siguientes para detectar publicaciones recientes. El resumen indica meses consultados, reutilizados y actividades descubiertas.

## 2.0.6

- Se ampliaron las preferencias de presentación y los filtros. Los cambios visuales se guardan por cuenta.

## 2.0.5

- La comprobación completa pasó a recuperar fallos transitorios elegibles mediante una segunda pasada acotada, incluidos los timeouts.

## 2.0.4

- Se afinó la vigencia de las verificaciones, se incorporó el archivado operativo reversible y se amplió el entorno de Moodle simulado.

## 2.0.3

- Se añadió un historial persistente compatible con los datos anteriores. Los foros pasaron a control manual.
- Se amplió el reconocimiento del primer intento de cuestionario en español.

## 2.0.2

- Se ampliaron las estructuras de Moodle reconocidas y se distinguieron las fases de espera HTTP y los errores de vista.

## 2.0.1

- Se incorporaron diagnósticos de verificaciones, clasificación de fallos y tiempos de espera para los reintentos.

## 2.0.0

- Primera optimización de Revamp con caché, verificaciones acotadas y coordinación de la sincronización.
