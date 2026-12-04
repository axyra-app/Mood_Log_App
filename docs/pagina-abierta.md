# Página abierta: composición móvil y recursos

La portada móvil empieza con la promesa de guardar cómo te sentiste, seguida por «Empezar mi diario» y un enlace hacia la demo. El registro y el historial son una sola columna. Los controles se pueden tocar con una mano. La entrada ficticia pasa a «Hoy» al guardar. El desplazamiento lo maneja la persona y el movimiento reducido conserva la misma confirmación.

En escritorio, la portada funciona como una doble página editorial. En la app diaria, se conserva la tipografía, el tono marfil y la ciruela sólida, con una jerarquía estable de títulos, formularios e historial.

Luz tibia y difusa, textura mate casi lisa y encuadres a ras de página. La entrada se muestra como interfaz legible, con fechas y contenido de demostración. El logo actual se usa como firma. El fondo es una superficie de CSS separada del producto. No se necesita fotografía para esta propuesta. Ninguna imagen contiene titulares, botones ni información real.

## Frase diaria

El inicio muestra una línea debajo de «Registrar mi ánimo». Un banco editorial de 14 frases gira por día calendario en America/Bogota. El selector lee la fecha del dispositivo y recalcula mientras la pantalla está abierta y al volver a ella. No necesita cuenta adicional, persistencia, solicitudes de red ni acceso a los datos de la persona. El chat de MIA conserva su flujo. La integración actual de Groq sirve solicitudes ligadas a cuenta, consentimiento y cuota. Una frase compartida generada en vivo requeriría otro flujo de generación y almacenamiento.

## Validación local

Desde `frontend`, arranca Firebase Emulator con `npm run emulators:local`, el puente local con `npm run dev:api:emulator` y Vite con `npm run dev -- --host 127.0.0.1 --port 3000 --strictPort`. Usa la configuración de `.env.emulator.example` para el cliente. Luego ejecuta `npx playwright install chromium` si aún falta Chromium y `npm run test:design`. Puedes fijar `MOOD_LOG_DESIGN_OUTPUT` para enviar las capturas fuera del repositorio. Las pruebas bloquean destinos externos en el navegador.

La revisión manual de Impeccable cubrió jerarquía, legibilidad, densidad, foco, cortes y el orden de las acciones. Se usaron las referencias locales de Taste, Scroll Craft, Emil Kowalski e Impeccable. La automatización de Impeccable quedó sin ejecutar.

Se verificaron seis posiciones de la portada por tamaño, 375 y 1440 px, y las seis pantallas principales autenticadas en ambos tamaños. La prueba privada usa registros ficticios. El resultado de producción del build y la PWA se comprobó con identificadores de compilación ficticios. El entorno local no prueba la entrega de notificaciones push ni el correo real de recuperación.
