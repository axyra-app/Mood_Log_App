# Verificación de recordatorios en Android y iPhone

El alcance es la app web instalable de Mood Log en su URL pública. No certifica las compilaciones nativas de Capacitor. La aceptación del proveedor de push no demuestra que el teléfono mostró el aviso. El estado de configuración, el avance del programador y la recepción física son comprobaciones distintas.

## Pruebas automáticas sin teléfonos reales

- En una cuenta ficticia registra dos suscripciones válidas, una de Apple Web Push y otra de FCM. Guardar una no debe borrar la otra. Programa una hora de Colombia y comprueba un intento por dispositivo, incluso si dos ciclos coinciden.
- Parte también del formato anterior de un solo dispositivo. Comprueba que conserva la suscripción y que una hora ya reclamada no causa otro aviso ese día. Revoca un dispositivo y deja el otro activo. Una suscripción vencida o rechazada con 404/410 debe dejar de contar sin afectar la otra.
- Comprueba que no se puede mover una suscripción activa entre cuentas sin autorización, que no se exponen direcciones o claves, y que borrar una cuenta impide que su perfil reciba avisos.
- En la interfaz, distingue permiso del navegador, registro de ese dispositivo y estado del programador. No prometas entrega cuando únicamente se guardó el permiso.

## Piloto físico controlado y sin envíos generales

1. Usa una cuenta de prueba verificada con autorización para ambos dispositivos. No uses una cuenta de otra persona ni cambies los planes. Confirma que no está activo el envío general desde el nuevo programador.
2. En iPhone usa Mood Log desde el icono de la pantalla de inicio y activa el permiso tocando el botón de la app. Si está abierto como pestaña normal, usa Agregar a pantalla de inicio. En Android usa Chrome o la app web instalada y permite las notificaciones de la app y del sistema.
3. En ambos entra a **Configuración → Recordatorio diario** con la misma cuenta y guarda este dispositivo. Después de guardar el segundo, vuelve al primero y verifica que sigue registrado. Antes de cada prueba, confirma qué dispositivo se seleccionó. Usa un disparo limitado a una sola suscripción por plataforma.
4. Bloquea el dispositivo antes del disparo. Anota la hora local, si el proveedor aceptó el intento, si el aviso apareció y si al tocarlo abre Mood Log. No guardes contenido del diario, dirección de suscripción, claves ni datos de otros usuarios en la evidencia.
5. Desactiva el aviso en uno y confirma que el otro sigue activo. Si el resultado de transporte es incierto, no repitas automáticamente el envío. Una vez terminadas las pruebas, desarma el piloto temporal.

## Activación del programador

Mantén GitHub Actions como está hasta tener evidencia del flujo completo. Con Cloudflare Workers Free, comprueba varios ciclos conectados a la ruta de **sondeo sin envíos**, no solo que corre el cron. Antes de habilitar el envío general, valida la recepción en ambos teléfonos. Monitoriza la hora del último ciclo y los contadores de aceptaciones/rechazos, y conserva la opción de volver a sondeo sin cambiar preferencias, horarios ni DNS. No utilices los teléfonos de usuarios reales como prueba masiva.

Fuentes de compatibilidad: [Web Push en iOS y iPadOS](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/) · [Notificaciones Web Push según Apple](https://developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers) · [Push API en Chrome](https://developer.chrome.com/blog/push-notifications-on-the-open-web) · [Cron Triggers de Cloudflare](https://developers.cloudflare.com/workers/configuration/cron-triggers/).
