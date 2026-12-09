# Google en Mood Log instalado en iPhone
La app conserva el inicio vigente hasta que todo lo siguiente se verifique. Se trata de acceso de cuentas existentes; el registro y correo/contraseña no cambian.

1. En Authentication → Configuración → Dominios autorizados del proyecto mood-log-app-01, conservar mood-log-app-main.vercel.app. Ya se observó en la lista el 9 de diciembre de 2026.
2. En Google Cloud → Google Auth Platform → Clients, abrir el **cliente OAuth web que Firebase usa actualmente** (comparar el ID, no abrir ni compartir el secreto). Agregar, sin reemplazar las otras direcciones, **https://mood-log-app-main.vercel.app/__/auth/handler** a las URI autorizadas de retorno. Acceso a la consola de Google Cloud aún pendiente.
3. Desplegar primero sin VITE_ENABLE_IOS_GOOGLE_REDIRECT. Comprobar que /__/auth/iframe y /__/auth/handler responden con el helper de Firebase, no con index.html ni con un 302 hacia otro dominio. Confirmar que el iframe admite el mismo origen, no admite orígenes ajenos, y no queda en caché; una ruta normal todavía debe enviar X-Frame-Options: DENY. Comprobar con el service worker activo.
4. Solo después configurar VITE_ENABLE_IOS_GOOGLE_REDIRECT=true y volver a desplegar. La opción se limita al iPhone/iPad instalado en el dominio y proyecto exactos. El navegador normal conserva el modo emergente.
5. Probar desde el ícono en un iPhone físico con cuenta de prueba existente. Debe salir Google, volver a /login y abrir el diario del mismo UID. Probar cancelación y reintento, navegador normal y correo/contraseña. No usar entradas privadas para la prueba. Si iOS vuelve a Safari en vez del ícono, o el retorno falla, desactivar la opción y publicar de nuevo.
6. Para revertir, retirar VITE_ENABLE_IOS_GOOGLE_REDIRECT y volver a desplegar. No modificar la política de Safari ni cambiar cuentas.

Referencia: [Firebase: iniciar sesión mediante redirección, opción 3](https://firebase.google.com/docs/auth/web/redirect-best-practices#proxy-requests).
