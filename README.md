# Campus UG Revamp 2.6.0 OFF

Extensión comunitaria e independiente para Chrome que reúne las actividades del Área personal de Moodle de la Universidad de Guayaquil. Utiliza Manifest V3 y el permiso de almacenamiento local. Este proyecto no es oficial ni está afiliado a la Universidad de Guayaquil o a Moodle.

## Instalar o actualizar

En **Releases**, busca la versión **v2.6.0** y el adjunto **Campus-UG-Revamp-2.6.0-OFF.zip**. Los archivos automáticos **Source code** corresponden a las fuentes del repositorio. Comprueba el SHA-256 del ZIP de la extensión con `SHA256SUMS` antes de extraerlo. Si no encuentras el adjunto o la suma no coincide, detente.

- **Primera instalación.** Extrae el ZIP en una carpeta permanente. Abre `chrome://extensions`, activa **Modo de desarrollador**, elige **Cargar descomprimida** y selecciona la carpeta que contiene `manifest.json`. Mantén una sola copia activa.
- **Actualización.** Lee primero [Cambio de versión y recuperación](NOTAS-PARA-ESTUDIANTES.md). Espera a que termine la sincronización, cierra las pestañas del panel y conserva una copia verificada de tus datos locales. Mantén la carpeta y el perfil de Chrome. Reemplaza los archivos, pulsa **Recargar** en la extensión y revisa tus preferencias y declaraciones al volver al Área personal.

Cambiar la instalación, el perfil, el sitio o la cuenta puede afectar el acceso a tus datos. Guardar con una versión anterior puede borrar información que volver a 2.6.0 no reconstruye. No hay restaurador automático.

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

**Consultar error** aparece si un fallo sigue activo después de agotar su recuperación, si no hay recuperación automática aplicable o si necesitas intervenir, como cuando caduca la sesión. Las comprobaciones pendientes se pueden consultar en **Personalizar → Modo desarrollador → Ver diagnóstico**. Allí puedes copiar el informe técnico sanitizado.

## Privacidad y límites

Moodle mantiene el registro oficial de fechas, envíos y calificaciones. La actualización periódica depende de la visibilidad de la pestaña y del temporizador del navegador. El historial y las preferencias quedan guardados localmente por sitio y cuenta.

La extensión consulta páginas con tu sesión de Moodle. Según la configuración del sitio, esas consultas podrían registrar visitas o contar para completar una actividad por vista. Este efecto no se ha confirmado en Moodle UG. La extensión no entrega tareas ni envía respuestas, no inicia intentos de cuestionario ni publica en foros.

Consulta las [notas para estudiantes](NOTAS-PARA-ESTUDIANTES.md), el [historial de cambios](CHANGELOG.md) y el [alcance de las comprobaciones](VERIFICACIONES.md).

## Desarrollo y créditos

Campus UG Revamp se basa en Panel de Tareas UG, creado originalmente por Daniel Abel y Jonathan Peñafiel (Proyecto eliminado).

Kleber Arteaga (RealMarshy) dirigió y optimizó Revamp con asistencia de GPT-6.3 Astra, Claude 5.6 Opus, Gemini 4 Neon.

El código conserva la [licencia MIT y el aviso original](LICENSE). La ilustración original de Créditos se ofrece por separado bajo [CC0 1.0](assets/LICENCIA-ILUSTRACION.md).
