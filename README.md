# Campus UG Revamp 2.6.3 — Versión estable

Extensión comunitaria e independiente para Chrome que reúne las actividades del Área personal de Moodle de la Universidad de Guayaquil. Utiliza Manifest V3 y el permiso de almacenamiento local. Este proyecto no es oficial ni está afiliado a la Universidad de Guayaquil o a Moodle. En esta versión, el panel distingue mejor una cancelación de un aviso de tiempo agotado. También actualiza las fechas si cambias de zona horaria y evita repetir avisos o redibujar la lista sin necesidad.

## Instalar o actualizar

Descarga [**Campus-UG-Revamp-2.6.3.zip**](https://github.com/RealMarshy/campus-ug-revamp/releases/download/v2.6.3/Campus-UG-Revamp-2.6.3.zip). Es el único archivo que necesitas. Los archivos **Source code** que también aparecen en [la publicación de GitHub](https://github.com/RealMarshy/campus-ug-revamp/releases/tag/v2.6.3) contienen el código fuente y no sirven para instalar la extensión.

Si quieres verificar la descarga, compara la huella SHA-256 del ZIP con la que figura en [SHA256SUMS](https://github.com/RealMarshy/campus-ug-revamp/releases/download/v2.6.3/SHA256SUMS). Si no coinciden, detente antes de extraerlo.

**Primera instalación.** Extrae el ZIP en una carpeta permanente. Abre `chrome://extensions`, activa **Modo de desarrollador**, elige **Cargar descomprimida** y selecciona la carpeta que contiene `manifest.json`. Comprueba que la versión **2.6.3** esté activa y que haya una sola copia.

**Si ya usas Revamp**, mantén el mismo perfil de Chrome y la carpeta original.

1. Guarda tu trabajo, espera a que termine la sincronización y cierra las pestañas del panel.
2. Sigue los [pasos para respaldar tus archivos y datos](NOTAS-PARA-ESTUDIANTES.md#si-ya-usas-la-extensión). Si no puedes verificar la copia, aplaza la actualización.
3. Extrae el ZIP en una carpeta aparte. Comprueba que el manifiesto indica 2.6.3. Copia el contenido del ZIP en la carpeta original y reemplaza los archivos correspondientes. Deja `manifest.json` en la raíz de esa carpeta.
4. En `chrome://extensions`, pulsa **Recargar** (⟳) en la ficha existente. Comprueba que siga activa en **2.6.3**, con el mismo identificador y sin errores. Mantén una sola copia activa. Compara tus datos con el respaldo antes de volver al Área personal. Si algo difiere, detente y conserva ambas copias.

Cambiar la instalación, el perfil, el sitio o la cuenta puede afectar el acceso a tus datos. Guardar con una versión anterior puede borrar información que volver a 2.6.3 no reconstruye. Para recuperar una copia verificada, pausa las escrituras y guarda aparte los cambios posteriores. Consulta el apartado de recuperación en las notas para estudiantes. No hay restaurador automático.

## Elegir una comprobación

| Acción | Alcance |
|---|---|
| **Actualizar** | Mes actual y dos siguientes. Puede reutilizar datos guardados. |
| **Comprobar todo** | Incluye también los tres meses anteriores. Tras confirmar, revisa tareas, cuestionarios y encuestas elegibles. |
| **Comprobar esta actividad** (⟳) | Una sola fila del calendario cuando esté disponible. |
| **⟳ Comprobar** | Una actividad de **Actividades adicionales del curso**. |

El seguimiento académico de Choice está desactivado. Las consultas de Moodle pueden comprobarse individualmente en la sección de actividades adicionales. Los foros se registran de forma manual. Una entrega o nota puede tardar en aparecer. Abre la **Guía rápida** para recorrer el panel en cinco pasos. Con **Enfoque** puedes priorizar un parcial.

## Uso del panel

Los accesos rápidos **Categorías** y **Tipos de actividad** permiten elegir qué pestañas se muestran y filtrar por Tareas, Cuestionarios, Foros o Encuestas. Puedes seleccionar o deseleccionar todas las opciones y cerrar el menú desde el mismo botón o con **Escape**. En **Personalizar** puedes cambiar de vista y restaurar los valores predeterminados. Los tipos se combinan con el curso en ambas vistas. **Lista simple (Antiguo)** reúne las categorías seleccionadas sin duplicar actividades y recuerda su selección por separado.

**Fecha** filtra por vencimiento con un intervalo manual o con semanas y meses relativos a hoy. Los días inicial y final se incluyen completos. Las actividades sin vencimiento solo aparecen cuando Fecha está desactivado. Pulsa de nuevo el rango rápido activo para quitar el filtro Fecha y conservar los demás filtros. Puedes sustituir un rango rápido por uno manual con Aplicar fechas.

Revamp distingue las tareas que permiten agregar una entrega, las bloqueadas por falta de grupo y las que tienen confirmada la ausencia de una opción para entregar. En tareas entregadas, también informa si Moodle ofrece un control válido para editar la entrega o confirma una restricción. Si el permiso de edición es incierto, solo muestra la entrega confirmada. Una evaluación explícita puede mostrarse como **Calificada sin envío en Moodle**. En cuestionarios, reconoce las tarjetas de intentos de Moove y muestra una apertura futura verificada en **Próximas** y **Pendientes**.

Una encuesta o un cuestionario con cierre confirmado y participación desconocida aparece en **Pendientes** y **Sin verificar**. La incertidumbre por sí sola no lo convierte en una actividad atrasada. Si combinas esas dos categorías en la Lista simple, cada actividad aparece una sola vez.

Usa **Participación** en foros y encuestas elegibles, o **Realización** en cuestionarios cerrados sin historial. En tareas y otros cuestionarios, **✓** sigue disponible para declarar que completaste la actividad cuando Moodle no ha confirmado su realización. El selector permite cambiar o retirar la declaración después. **Sin declarar** recupera el último estado conocido sin consultar Moodle. Una finalización o evaluación verificada conserva prioridad.

Cada fila distingue lo que Moodle confirmó, lo que declaraste y la disponibilidad conocida. Por ejemplo, una tarea sin envío puede decir **No entregada según Moodle · Necesitas pertenecer a un grupo**. Si la vista principal de una tarea entregada está completa y no ofrece edición, indica **No aparece la opción para editar**. La fecha **Verificado el** aparece junto al estado de la actividad cuando el resumen está Arriba o Abajo. Con el resumen Oculto, puedes consultar las fechas guardadas en **Personalizar → Modo desarrollador → Ver diagnóstico → Fechas de comprobación**.

El resumen y el diagnóstico aparecen ocultos si la cuenta todavía no tiene una ubicación guardada. En **Personalizar → Modo desarrollador → Ubicación del estado**, selecciona Arriba, Abajo u Oculto. **Mostrar estado** recupera la última ubicación visible. La selección se guarda por cuenta y **Cancelar comprobación** sigue disponible mientras se ejecuta **Comprobar todo**.

| Vista | Qué muestra |
|---|---|
| Próximas | Actividades pendientes con fecha de entrega futura. |
| Atrasadas | Actividades pendientes cuyo plazo ya pasó. |
| Entregadas | Actividades con entrega reconocida por Moodle o marcada manualmente. |
| Pendientes | Actividades por realizar, foros por confirmar y encuestas o cuestionarios cerrados con participación sin confirmar. |
| Sin verificar | Actividades cuyo estado sigue sin confirmarse. |

Si el panel indica que no pudo comprobar tu sesión, vuelve al Área personal y pulsa **Actualizar**. Si el aviso indica que la sesión está en espera, deja pasar 30 segundos desde la última comprobación manual antes de intentarlo de nuevo.

En **Personalizar → Modo desarrollador** puedes configurar la actualización automática cada 10, 15 o 30 minutos, o desactivarla. Personalizar muestra directamente la apariencia, el tamaño del panel, el tamaño de letra y la vista de categorías. **Diagnóstico de verificaciones** muestra la versión, el alcance de la última ejecución y los motivos de los fallos.

Si falla la actualización de un mes del calendario, abre **Diagnóstico de verificaciones** y busca ese mes. Compara la **última comprobación válida** con el **intento fallido** y revisa cuánto falta para volver a intentarlo. Las fechas guardadas pueden seguir visibles aunque la última consulta haya fallado. Una comprobación pendiente puede aparecer junto a una entrega registrada. Si tienes dudas, abre la actividad en Moodle y revisa el estado del envío.

**Consultar error** aparece si un fallo sigue activo después de agotar su recuperación, si no hay recuperación automática aplicable o si necesitas intervenir, como cuando caduca la sesión. Las comprobaciones pendientes se pueden consultar en **Personalizar → Modo desarrollador → Ver diagnóstico**. Allí puedes copiar el informe técnico. Antes de compartirlo, revisa que no incluya información personal.

## Privacidad y límites

Moodle mantiene el registro oficial de fechas, envíos y calificaciones. La actualización periódica depende de la visibilidad de la pestaña y del temporizador del navegador. El historial y las preferencias quedan guardados localmente por sitio y cuenta.

La extensión consulta páginas con tu sesión de Moodle. Según la configuración del sitio, esas consultas podrían registrar visitas o contar para completar una actividad por vista. Este efecto no se ha confirmado en Moodle UG. La extensión no entrega tareas ni envía respuestas, no inicia intentos de cuestionario ni publica en foros.

Consulta las [notas para estudiantes](NOTAS-PARA-ESTUDIANTES.md), el [historial de cambios](CHANGELOG.md) y el [alcance de las comprobaciones](VERIFICACIONES.md).

## Desarrollo y créditos

Campus UG Revamp se basa en Panel de Tareas UG, creado originalmente por Daniel Abel y Jonathan Peñafiel (Proyecto eliminado).

Kleber Arteaga (RealMarshy) dirigió y optimizó Revamp con asistencia de GPT-6.3 Astra, Claude 5.6 Opus, Gemini 4 Neon.

El código conserva la [licencia MIT y el aviso original](LICENSE). La ilustración original de Créditos se ofrece por separado bajo [CC0 1.0](assets/LICENCIA-ILUSTRACION.md).
