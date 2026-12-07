# Mood Log · Validación de retención antes de la beta
Revisión técnica: 6 de diciembre de 2026 (Colombia). **No certifica cumplimiento ni verifica la configuración de las cuentas de producción.**

Decisión actual: pausar temporalmente el autoservicio de borrado, manteniendo el canal por correo para atender solicitudes. Reactivar solo con aprobación explícita, después de contrastar la configuración real, ensayar la restauración sin reintroducir datos borrados y revisar la comunicación al titular. La pausa controla la interfaz web y el endpoint del autoservicio; no cambia la conservación ni afecta la exportación o el retiro de autorizaciones. No cambiar retención, activar facturación ni restaurar copias reales como parte de esta revisión.

## Inventario verificable

| Servicio | Lo comprobado o documentado | Evidencia de la cuenta que falta |
|---|---|---|
| Firebase Auth / Firestore | La prueba con dos cuentas ficticias verificó borrado de identidad y documentos de una cuenta, sin afectar a la otra. Esto no purga copias. Google separa [recuperación a un punto en el tiempo](https://docs.cloud.google.com/firestore/native/docs/pitr) de [copias programadas](https://docs.cloud.google.com/firestore/native/docs/backups). | Región, estado y ventana de recuperación, programación/retención de cada backup, exportaciones adicionales y acceso autorizado a restauraciones. |
| Cloud Storage | El borrado actual recorre archivos activos bajo el prefijo de la cuenta; no enumera versiones no vigentes ni archivos borrados recuperables. Google documenta [soft delete](https://docs.cloud.google.com/storage/docs/soft-delete) y [versionado](https://docs.cloud.google.com/storage/docs/object-versioning) como controles independientes. | Región, retención efectiva de archivos borrados, versionado, ciclo de vida y retenciones/bloqueos. Registrar política, no nombres ni contenido de archivos. |
| Groq | El contenido se envía al solicitar IA, no al guardar una entrada; el permiso se pide aparte. La [documentación de datos](https://console.groq.com/docs/your-data) describe hasta 30 días en casos de fiabilidad y abuso, y Zero Data Retention (ZDR) para inferencia elegible. No confundir este ajuste con la conservación de metadatos operativos. | Confirmar en Data Controls el ajuste efectivo de la organización y alcance para inferencia. Revisar región y acuerdo aplicable, incluidos excepciones y metadatos, antes de abrir acceso a terceros. No enviar notas reales para probarlo. |
| Vercel / Cloudflare | Vercel [documenta retenciones de logs según plan](https://vercel.com/docs/logs/runtime). El Worker del repositorio dispara el proceso de recordatorios y anota resultados del horario; no necesita el texto del diario. | En el proyecto que sirve la URL pública, confirmar plan, logs, trazas, integraciones de exportación y sus plazos. Confirmar observabilidad y salidas en Cloudflare. Probar con solicitudes ficticias; no copiar logs crudos al plan. |
| Navegador / notificaciones / descargas | Un archivo que el titular descargó queda fuera del control de Mood Log. El borrado de una cuenta no elimina descargas ni avisos ya mostrados por el sistema. | En iPhone/Android instalados, verificar salida y revocación, que los avisos no muestran textos del diario y que no se restaura una sesión anterior al reabrir. |

## Ensayo de recuperación con datos ficticios

1. Usar un entorno aislado, sin rutas públicas, notificaciones ni IA conectadas a servicios de producción. Tener una cuenta ficticia A y una B, cada una con un marcador distinto. No reutilizar copias de usuarios.
2. Conservar una copia anterior al borrado. Eliminar la cuenta A por su interfaz y confirmar que ya no autentica, que sus registros activos y archivos no están disponibles y que B sigue intacta.
3. Restaurar la copia a un destino aislado, nunca sobre la base operativa. Antes de devolver tráfico, volver a aplicar las supresiones ocurridas después de esa copia, incluidas las de A. No reactivar identidades ni reanudar recordatorios en el destino de prueba.
4. Comprobar de nuevo A y B. Definir antes de habilitar borrado un registro mínimo de supresiones, separado de lo que puede restaurarse: acceso restringido, sin contenido ni correo, identificador protegido y conservación limitada a las ventanas de recuperación y obligaciones aplicables. No crear aún ese registro con usuarios reales. Si A reaparece en algún punto accesible, bloquear salida.
5. Registrar fecha, entorno y resultados resumidos. Descartar el material ficticio cuando ya no sea necesario; no adjuntar claves, cuerpos de solicitudes ni copias.

## Condiciones de salida

- [ ] Ajustes efectivos confirmados y documentados de forma privada, con responsables y fecha.
- [ ] Simulacro de restauración y supresión aprobado; no se recuperan datos de la cuenta A.
- [ ] Mensaje de Configuración y aviso de privacidad coherentes con plazos y excepciones reales; canal de atención y revisión colombiana confirmados. Referencia: [Ley 1581 de 2012, SIC](https://sedeelectronica.sic.gov.co/sites/default/files/normatividad/Ley_1581_2012.pdf).
- [ ] Permisos, ingreso, exportación y recordatorios verificados antes de invitar a una beta reducida, sin cobrar ni publicar datos personales.

## Repetir la prueba de Configuración

Usar el [entorno local aislado](../development/getting-started.md) con el proyecto `demo-mood-log-local`. Antes de arrancar Vite, habilitar `VITE_ACCOUNT_DELETION_ENABLED=true` **solo** para ese proceso; al arrancar la API local, usar `ACCOUNT_DELETION_ENABLED=true` **solo** ahí. No modificar las variables del hosting. Con Vite en `127.0.0.1:3000`, correr desde `frontend/`:

```sh
npm run test:design -- account-deletion-browser.spec.ts
```

La prueba registra dos cuentas ficticias y bloquea solicitudes del navegador fuera del anfitrión local. Antes de habilitar las variables, comprueba que la configuración de Vite apunte a los emuladores. Una ejecución correcta no valida versiones ni retención en Cloud Storage real.
