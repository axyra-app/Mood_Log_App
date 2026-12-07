# Mood Log: plan de trabajo para una beta impecable

**Fecha:** 5 de diciembre de 2026 (Colombia)

**Decisión de producto:** Mood Log es un diario personal para adultos. Sirve para escribir, registrar cómo te sientes y encontrar tus propias entradas. No conecta con psicólogos, no diagnostica y no sustituye atención profesional.

**Mi recomendación:** no haría otro rediseño completo ni sumaría IA, relojes o pagos ahora. Primero cuidaría lo que la persona ya confía a Mood Log; luego haría más agradable volver a escribir.

## Punto de partida

- **Publicado:** rediseño en verde pino con el logo original, perfil de nombre/apodo editable y correo de acceso separado. Los campos de biografía, teléfono y ubicación salieron del formulario; eso no borró los datos anteriores.
- **Probado:** las reglas de Firestore comprobadas en CI aíslan el perfil y el diario entre cuentas. Los avisos llegaron en Android y iPhone; una prueba en iPhone confirmó el horario de las 2:37 p. m. Eso no sustituye las próximas pruebas de cambios de hora, permisos o reinstalación.
- **Publicado y probado en laboratorio:** verificación reciente al exportar; descarga exclusiva de la cuenta activa y rechazo de sesiones antiguas. Se probó contraseña con Firebase local y Google simulado. Falta repetir con Google real y en la app instalada.
- **Por validar:** revisión de privacidad en Colombia, recuperación de acceso con correo real, [retención y restauración](../privacy/retencion-y-restauracion-beta.md) y recorridos en dispositivos reales. El borrado de cuenta se probó con datos ficticios y sigue deshabilitado en producción. No se afirma cifrado de extremo a extremo ni certificación de seguridad.

## P0 · Antes de ampliar la distribución

| Prioridad | Trabajo | Cómo sabemos que quedó |
|---|---|---|
| **1. Identidad, exportación y sesión** | Confirmar identidad antes de exportar mediante el método de inicio compatible con la cuenta. Comprobar en el servidor que la autenticación sea válida y reciente. Mantener separado el cierre de sesión del control de avisos del dispositivo. | Con cuentas sintéticas, una sesión antigua, ausente o revocada no obtiene datos; una cuenta verificada descarga solo los suyos. Cancelar o fallar no genera archivo. Al salir en un equipo compartido no quedan visibles registros de la cuenta anterior al volver atrás. |
| **2. Privacidad que se pueda explicar** | Revisar con asesoría colombiana el aviso, las autorizaciones, el responsable y el canal de contacto ya acordado. Evitar publicar la dirección residencial o el teléfono personal sin autorización específica. Inventariar qué reciben Firebase, Vercel, el servicio de correo y el proveedor de IA; fijar retención, borrado y respuesta a incidentes. Revisar si aún se necesitan los campos antiguos, sin eliminarlos masivamente sin una decisión expresa. | El texto público coincide con el comportamiento; se ensayan acceso, exportación, retiro de permisos y borrado con datos sintéticos. Queda trazado qué se elimina de inmediato, qué puede permanecer en copias o proveedores y quién atiende cada solicitud. El diario y los registros no aparecen en logs ni métricas de soporte. |
| **3. Confiabilidad y cuenta** | Probar alta, reingreso, recuperación y cambio de contraseña; crear, editar y borrar entradas; guardar con red inestable; activar, reprogramar y desactivar recordatorios. Mantener pruebas de reglas y API en CI. Documentar cómo revertir una publicación sin reabrir un riesgo de privacidad. | Cada recorrido pasa en la matriz de abajo. Si falla un guardado, se informa y el texto permanece en el formulario mientras sigue abierto. La recuperación termina con una nueva sesión válida. Los recordatorios respetan la hora configurada, no revelan el contenido del diario en la pantalla bloqueada y no se duplican al combinar mecanismos de envío. |

**Puerta de salida:** ninguna pérdida de datos, exposición entre cuentas ni bloqueo crítico de acceso pendiente. El responsable aprueba el aviso aplicable, se ensaya un incidente y se conserva evidencia de las pruebas. Hasta entonces, pruebas controladas con cuentas ficticias; que la web ya esté pública no significa que esté lista para una campaña amplia.

## P1 · Pulir el diario después de cerrar P0

| Mejora | Por qué vale la pena | Criterio de salida |
|---|---|---|
| **Escribir y encontrar más fácil** | Una entrada rápida y un historial fácil de buscar aportan más que otra pantalla de resumen. | Llegar a escribir desde Inicio en un toque. Buscar por texto y filtrar por fecha o etiqueta dentro de la propia cuenta, sin mandar el contenido a un indexador externo. Manejar resultados vacíos, red lenta y texto largo. No persistir borradores sensibles en equipos compartidos sin decidir cómo protegerlos. |
| **Diseño consistente, no otro cambio de marca** | Mantener el logo, el verde pino y el carácter editorial. Priorizar legibilidad al escribir, guardar y volver al historial. | Modo claro y oscuro legibles; zoom al 200 %, teclado, VoiceOver y TalkBack; foco visible; sin desborde horizontal en móvil; botones cómodos de tocar. La primera entrada guía sin simular datos ni presionar con rachas. |
| **Tendencias que se entiendan** | Permitir revisar lo que uno anotó, sin sacar conclusiones clínicas. | Mostrar periodo, número de registros y días sin datos; no convertir días sin entradas en ceros. Probar cambios de mes, zona horaria y varios registros en un día con ejemplos conocidos. |

## P2 · Evaluar después de la beta

- Estudiar un **bloqueo opcional del diario** para equipos compartidos, con recuperación clara. No vender un bloqueo de pantalla como cifrado ni confundirlo con la verificación de identidad para exportar.
- Medir con un grupo pequeño de adultos si escribir y encontrar entradas ya resuelve el problema. Recoger fricciones y fallas, no diarios ni contenido emocional. Mantener la IA como apoyo opcional, sin envíos automáticos; no ampliar usos mientras no estén claros alcance, retención y costo.
- **Dominio al final:** cuando el enlace actual esté estable y se apruebe el gasto. Antes de cambiarlo, comprobar recuperación por correo, Google, instalación y avisos en el nuevo origen; verificar el destino del programador antes de redirigir el enlace anterior.
- **Fuera de este plan:** conexión con psicólogos, red social, publicidad basada en emociones, sincronización biométrica real, diagnósticos, detección de crisis, adjuntos y suscripción. No contratar servicios ni activar cobros sin aprobación.

## Matriz mínima antes de publicar

| Entorno | Qué se prueba |
|---|---|
| **iPhone** | Safari y app instalada: inicio, edición, verificación previa a exportar, descarga/guardado del archivo y recordatorio con la pantalla bloqueada. Probar cancelación de la ventana de Google. |
| **Android** | Chrome y app instalada: los mismos recorridos; permisos bloqueados, activar/desactivar avisos y cambiar horario. |
| **Escritorio** | Chrome y Safari cuando esté disponible: teclado, zoom, recuperación, exportación y cambio de cuenta, incluidos volver atrás y recargar. |
| **CI y entorno aislado** | Dos cuentas ficticias y una sesión anónima: reglas, API, aislamiento, datos de ejemplo, consentimiento, respuestas denegadas, guardado, reloj del programador, auditoría de dependencias y compilación PWA. |

**Ritmo recomendado:** un cambio pequeño por PR. Registrar quién lo probó, el dispositivo, el resultado y la manera de revertirlo. Hacer una beta corta por invitación después de P0; si aparece una falla de privacidad o pérdida de registros, pausar la ampliación y corregir antes de sumar funciones.

Referencias del proyecto: [visión de producto](vision-and-roadmap.md), [inventario y trazabilidad de datos](../privacy/inventario-y-trazabilidad-de-datos.md) y [procedimiento de derechos e incidentes](../legal/colombia-rights-and-incident-runbook.md).
