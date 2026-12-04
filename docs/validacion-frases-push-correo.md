# Validación local de frases, push y correo

## Una frase para hoy

El banco de 31 textos se selecciona por el número de día en America/Bogota. Febrero y los meses de 30 días usan solo sus fechas válidas. La rotación corre dentro de la pantalla abierta, incluso al cortar su conexión. La prueba de recarga conserva la frase durante el mismo día. La verificación offline no promete que una sesión protegida pueda iniciarse desde cero sin Firebase.

## Push

El recordatorio sigue teniendo un dispositivo activo por cuenta, el último que se guardó. Activarlo exige un gesto, permiso del navegador y confirmación expresa en la escritura del servidor. La hora y zona quedan visibles. Desactivar elimina la suscripción aunque falten las claves del emisor. Si ya se reclamó un aviso ese día, solo retiene la fecha y la marca de baja hasta la siguiente limpieza después de 48 horas. Si la suscripción local es la que estaba guardada, también se solicita su baja al navegador. El servidor no devuelve la URL de la suscripción.

El programador existente llama a la API con un secreto independiente. Una transacción reclama la fecha antes del despacho para evitar duplicados si coinciden dos ejecuciones. Permite hasta 29 minutos de atraso. Ante un resultado incierto se evita reintentar ese día. Los endpoints vencidos y las respuestas 404 o 410 se limpian; una respuesta vieja no elimina un registro renovado. Dos filas históricas con el mismo endpoint quedan sin despacho hasta que se retire una. La notificación usa texto fijo en el worker y abre el registro de ánimo, sin enviar datos del diario, ánimo o perfil. Una revocación no puede retirar un aviso ya entregado al proveedor.

### Repetir en local

1. Inicia Auth, Firestore y Storage Emulator para `demo-mood-log-local` y el puente con `npm run dev:api:emulator`. Usa `.env.emulator.example` para Vite y levántalo en `127.0.0.1:3000`.
2. Ejecuta `npm run test:design` para probar activar, guardar horario y desactivar mediante una suscripción de navegador simulada. El worker se registra en un origen loopback y recibe eventos sintéticos. Se comprueba su texto, etiqueta y ruta de apertura.
3. En PowerShell, fija `$env:FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080'` y ejecuta `npm run test:push:local`. El test usa un perfil descartable y substituye el transporte. Verifica autorización, fecha, concurrencia, reemplazo de dispositivo, revocación y expiración. El puente genera claves efímeras y su ruta bloquea el despacho real.

### Una sola entrega en el teléfono, después de autorización

1. Prepara un entorno HTTPS de pruebas separado con su propio proyecto Firebase, configuración de Auth para ese host, credenciales de Admin y un único perfil de prueba del dueño. Configura en variables del servidor `PUSH_PUBLIC_KEY`, `PUSH_PRIVATE_KEY` y `PUSH_SCHEDULER_SECRET`, independientes de producción. Mantén apagado el workflow automático. Comprueba en Firestore de pruebas que la colección `dailyPushReminders` está vacía. Configura `PUSH_VAPID_SUBJECT` con el contacto HTTPS o mailto del operador de pruebas.
2. Escoge un solo teléfono. En Android instala o abre la PWA desde Chrome. En iPhone con iOS 16.4 o superior, agrega la web a Inicio desde Safari y abre el ícono. Inicia sesión en la cuenta de prueba. En Ajustes, selecciona una hora próxima, confirma la activación y acepta el permiso del sistema. Verifica que solo hay una fila de recordatorio y que la zona y la hora coinciden con el teléfono.
3. Cierra la PWA, bloquea la pantalla y espera a la hora elegida. Desde una terminal de confianza con el secreto de pruebas ya cargado en el entorno, haz **un solo POST** al endpoint del entorno aislado durante la ventana de 29 minutos. No uses el workflow apuntado a la URL pública. En PowerShell, con `MOODLOG_STAGING_ORIGIN` ya fijado a ese host de pruebas, el comando es:

   ```powershell
   $uri = [Uri]("$($env:MOODLOG_STAGING_ORIGIN.TrimEnd('/'))/api/push-reminders")
   if ($uri.Scheme -ne 'https' -or $uri.Host -eq 'mood-log-app-main.vercel.app') { throw 'Usa solo el host de pruebas autorizado' }
   Invoke-RestMethod -Method Post -Uri $uri -Headers @{ Authorization = "Bearer $env:PUSH_SCHEDULER_SECRET" }
   ```

4. Registra por separado la hora del POST, el contador `accepted`, la llegada a la pantalla bloqueada y la apertura de «Registrar mi ánimo» al tocar el aviso. Un `accepted: 1` acredita la aceptación por el servicio, no la recepción. Si no llega, conserva ese resultado y revisa permisos, foco y conectividad antes de autorizar otro envío. Desactiva el recordatorio y comprueba que la fila quedó sin suscripción. Si después se autoriza el segundo sistema operativo, repite con un nuevo escenario aislado.

[Web Push en pantallas de inicio de iOS y iPadOS](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)

## Correo de cuenta

| Flujo | Origen actual | Estado |
| --- | --- | --- |
| Recuperación sin sesión | Formulario de recuperación y Firebase Auth | Solicita un enlace de un solo uso. La respuesta de la interfaz es genérica. |
| Cambio de contraseña desde Ajustes | Usuario con proveedor contraseña y Firebase Auth | Solicita el mismo correo a la cuenta autenticada. |
| Verificación de correo | El manejador admite el enlace de Firebase | El alta actual no inicia un envío. La prueba sintética ejercita el manejador. |
| Reversión o confirmación de cambio de correo | Manejador existente para códigos válidos | Mood Log no inicia el cambio por correo desde la interfaz. |
| Reportes, insights y recordatorios por email | Sin emisor activo | Fuera del recorrido de cuenta. |

Firebase Authentication se conserva como emisor. [Plantilla de recuperación](email/reset-password.html) y [plantilla de verificación](email/verify-email.html) están listas para revisar. La prueba solicita un código al Auth Emulator, usa su capturador local para renderizar las plantillas y abre el manejador de Mood Log. Comprueba uso único, contraseña antigua rechazada, contraseña nueva válida y marca de correo verificado. El capturador simula el correo, no la entrega SMTP ni el renderizado en Gmail.

### Correo de prueba para aprobar

**Asunto** · Restablece tu contraseña de Mood Log

> Hola,
>
> Recibimos una solicitud para restablecer la contraseña de tu cuenta de Mood Log.
>
> Crear una nueva contraseña
>
> Usa el enlace más reciente para completar el cambio. Si tú no lo solicitaste, puedes ignorar este mensaje.
>
> Equipo de Mood Log

Para una prueba real autorizada, usa Firebase Authentication del proyecto de pruebas, un buzón del dueño y una cuenta ficticia con contraseña. Publica el manejador `/account-action` solo en ese host autorizado después de resolver las alertas de dependencias. En Firebase Authentication → Templates, edita la plantilla de restablecimiento en español, conserva el enlace `%LINK%`, la identidad de remitente de Firebase y configura la URL de acción `https://HOST-AUTORIZADO/account-action`. Verifica en dominios autorizados el host del enlace de continuación. La URL de acción personalizada se aplica a las plantillas del proyecto. Completa una sola solicitud desde Recuperar contraseña, registra llegada y carpeta, abre el mensaje en el teléfono y confirma nuevo acceso. No guardes capturas con el enlace, el código o la contraseña. No hace falta comprar ni declarar un dominio propio para esta prueba. La confirmación de correo seguiría una aprobación separada si se decide activar ese envío.

[Guía de manejadores de Firebase](https://firebase.google.com/docs/auth/custom-email-handler) · [Captura de acciones en Auth Emulator](https://firebase.google.com/docs/emulator-suite/connect_auth)

## Dependencias y salida a producción

`npm audit --omit=dev` reportó cuatro entradas de producción. Son `websocket-driver@0.7.5` crítica por Firebase Database y `dompurify@3.4.17` alta por jsPDF, más `react-router@7.18.4` y su dependiente `react-router-dom@7.18.4`, altas. Trátalas como condicionantes del despliegue. Resuelve las versiones en una revisión separada y repite las pruebas de rutas, exportación y PWA. La auditoría del árbol instalado no prueba alcanzabilidad en los flujos de la app.

[Aviso de WebSocket](https://github.com/advisories/GHSA-c4gv-fww2-jp3r) · [Avisos de DOMPurify](https://github.com/advisories/GHSA-qm7q-q8h9-jg8q) · [Aviso de React Router](https://github.com/advisories/GHSA-2rq8-3rm6-2w8f)
