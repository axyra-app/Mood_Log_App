# Incidente de recordatorios del 4 de diciembre de 2026

## Evidencia

El horario reportado de 07:10 en America/Bogota equivale a 12:10 UTC. A las 07:26 local, el aviso todavía estaba dentro de la ventana de 29 minutos. El historial del workflow no registra ciclos entre 12:10:00 y 12:39:59 UTC. La ejecución previa fue a las 09:16:24 UTC y la anterior a las 17:30:14 UTC del día anterior. GitHub marcó la de 09:16 como exitosa, pero el workflow anterior descartaba el cuerpo de respuesta. Ese estado no acredita que hubiera pendientes ni que un dispositivo recibiera un aviso.

El programador de GitHub falló en ofrecer un ciclo en la ventana. El historial no explica por qué omitió ese ciclo ni permite concluir cómo estaba configurado el iPhone. GitHub documenta demoras y omisiones en ejecuciones programadas. [Ejecución anterior](https://github.com/axyra-app/Mood_Log_App/actions/runs/47304976713) · [Eventos programados de GitHub Actions](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)

## Contrato de salud y diagnóstico

- `GET /api/push-reminders?health=1` exige `PUSH_HEALTH_SECRET`, independiente de las credenciales de despacho, y queda cerrado en el modo de piloto. Devuelve solo horas de servidor en milisegundos UTC, estado y contadores agregados por origen reconocido. No devuelve la suscripción, el perfil, el identificador de cuenta, credenciales ni el identificador interno de ejecución. Firestore solo conserva el último ciclo por origen y canal. Las reglas existentes bloquean la lectura directa de la colección.
- `dispatch` vacío significa que todavía no hay un ciclo registrado. `running` indica un ciclo en curso, `incomplete` uno que empezó hace más de un minuto sin finalizar, y `stale` uno que empezó hace más de 12 minutos. `completed` distingue `no-pending`, `accepted`, `rejected`, `mixed`, `unknown` y `error`. Un expirable previamente detectado puede contarse sin intento. `unknown` incluye fallas de transporte sin respuesta HTTP. La aceptación corresponde al proveedor, no al dispositivo.
- El despacho por minuto consulta recordatorios pendientes en cada ejecución. Si la consulta no devuelve registros, actualiza el pulso de salud como máximo cada cinco minutos y no abre un registro en curso. Las consultas fallidas, ejecuciones que encuentran registros y demás fuentes conservan sus resultados. El pulso de salud no modifica la hora, la deduplicación ni el estado de envío.
- `POST /api/push-reminders?probe=1` exige la credencial del programador. Escribe en `probe` y no lee ni reclama recordatorios, ni invoca Web Push. Un ciclo de sondeo nunca cambia el estado de despacho que ve la persona.
- Ajustes muestra por separado la suscripción guardada, si el dispositivo actual reconoce esa suscripción y el estado del programador. En iPhone/iPad pide abrir la PWA desde Inicio antes de activar el aviso y distingue permiso bloqueado de falta de ejecución. [Requisitos Web Push de WebKit](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)
- El filtro inicial evita transacciones para horarios fuera de ventana. La transacción vuelve a comprobar la ventana, expiración y reclamación por día. Un timeout no libera el aviso para reenviarlo. El recorrido todavía lee una vez la colección por ciclo y el proveedor conserva su TTL de 15 minutos para un aviso aceptado. Revisa volumen, lecturas y duración de los ciclos antes de ampliar el piloto.

Un monitor externo separado puede consultar el GET protegido con una credencial exclusiva de lectura. Con cadencia de cinco minutos, alerta si la fuente esperada falta al concluir el periodo de arranque, si su último inicio supera 12 minutos, si figura `incomplete` o si aparece un resultado `error`, `rejected`, `mixed` o `unknown` que requiera revisión. Una caída del monitor o un HTTP 401/5xx también merece atención. El contrato queda listo en código, sin configurar un monitor externo.

## Opciones de programador de servidor

| Opción | Precio y cadencia | Disponibilidad verificada |
| --- | --- | --- |
| GitHub Actions | Mínimo solicitado de cinco minutos. Puede retrasar u omitir ciclos. | Está activo y su historial no cumple esa cadencia. |
| Vercel Cron | Hobby permite una ejecución diaria con precisión de una hora. Pro/Enterprise admiten un minuto. | El equipo actual está en Hobby y el proyecto público no tiene definiciones de Cron. [Límites de cadencia](https://vercel.com/i/event-driven-architecture) · [Planes](https://vercel.com/pricing) |
| Google Cloud Scheduler | Tres jobs gratis al mes por cuenta de facturación. El excedente cuesta USD 0,10 por job en 31 días. Permite llamar un endpoint HTTPS. | Facturación deshabilitada y API de Scheduler deshabilitada en ambos proyectos Firebase de Mood Log. [Requisitos](https://cloud.google.com/scheduler/docs/setup) · [Precios](https://cloud.google.com/scheduler/pricing) |
| Cloudflare Workers Free | Cinco Cron Triggers por cuenta y 10 ms de CPU por ejecución gratuita. Un Worker que solo hace una llamada HTTPS evita el procesamiento de recordatorios en Cloudflare. | No hay acceso configurado a una cuenta Cloudflare de Mood Log en este equipo. Hay que verificar cuota y cadencia observada en una cuenta autorizada. [Cron en UTC](https://developers.cloudflare.com/workers/configuration/cron-triggers/) · [Límites](https://developers.cloudflare.com/workers/platform/limits/) |

## Migración propuesta, con autorización posterior

1. Autoriza una cuenta Cloudflare Workers Free para Mood Log y la publicación del cambio. Mantén el workflow de GitHub intacto. Emplea un Worker sin ruta HTTP pública con el módulo [worker.mjs](../../ops/push-scheduler/worker.mjs). El módulo viene en modo `probe` y no tiene un trigger configurado en el repositorio.
2. En el entorno autorizado, configura un secreto de lectura `PUSH_HEALTH_SECRET` y otro distinto para el candidato. En Vercel fija `PUSH_MIGRATION_SCHEDULER_SOURCE=cloudflare` y guarda la credencial nueva como `PUSH_MIGRATION_SCHEDULER_SECRET`. En el Worker guarda esa misma credencial como secreto `PUSH_SCHEDULER_SECRET`. Deja la credencial de GitHub intacta. Configura `PUSH_ENDPOINT` con la URL HTTPS exacta del endpoint autorizado y `PUSH_MODE=probe`. El Worker rechaza redirecciones y ticks atrasados cinco minutos o más. Programa `*/5 * * * *` en UTC solo después de la aprobación.
3. Verifica en el GET protegido que `probe.cloudflare` avanza con la cadencia solicitada durante varias horas y atraviesa al menos un horario representativo. Cloudflare documenta hasta 15 minutos de propagación de cambios. Si hay huecos, no habilites despacho. Con autorización de notificación separada, verifica primero un envío aislado al dispositivo de prueba. Distingue la aceptación del proveedor de la recepción con el teléfono bloqueado.
4. Tras verificar el piloto y autorizar el cambio a despacho, cambia el Worker a `dispatch`. Mantén un solapamiento breve y vigilado con GitHub. Los dos comparten las mismas reclamaciones por cuenta y día y el límite de 29 minutos. Verifica ciclos recientes de Cloudflare, ausencia de errores y que la carga de Firestore y el tiempo de función sean aceptables. Solo entonces desactiva la programación vieja.
5. Para revertir, vuelve el Worker a `probe` o pausa su trigger, y mantén o reactiva GitHub según el paso alcanzado. Conserva las reclamaciones existentes. No ejecutes manualmente ventanas pasadas ni amplíes el límite para recuperar el incidente.

## Prueba local

- `cd frontend` y `npm run test:push:health` usan Firestore Emulator en loopback, un proyecto demo separado y transporte simulado.
- `npm run test:editorial -- --project webkit --grep "estado de recordatorios"` valida la interfaz con una vista móvil de iPhone y estados simulados de permiso y programador. No acredita entrega física.
- Desde la raíz, `node --test ops/push-scheduler/worker.test.mjs` valida sondeo, despacho explícito y atraso del Worker con una función HTTP falsa.
