import { Link } from 'react-router-dom';
import AccessPage from '../components/AccessPage';
import { ACCOUNT_DELETION_REQUEST_EMAIL } from '../utils/accountDeletionAvailability';

const requestHref = `mailto:${ACCOUNT_DELETION_REQUEST_EMAIL}?subject=${encodeURIComponent('Solicitud de eliminación de cuenta de Mood Log')}`;

export default function AccountDeletionHelp() {
  return (
    <AccessPage chapter='Tus datos' title='Solicitar la eliminación de mi cuenta'
      intro='Puedes pedir que eliminemos tu cuenta y tus datos de Mood Log sin iniciar sesión.'>
      <ol className='my-5 list-decimal space-y-4 pl-5'>
        <li><strong>Escribe al correo oficial.</strong> Si puedes, usa el mismo correo con el que entras a Mood Log. Si ya no tienes acceso, indícalo en el mensaje.</li>
        <li><strong>Indica qué quieres eliminar.</strong> Puedes pedir que eliminemos tu cuenta completa con sus registros, o especificar qué datos quieres borrar.</li>
        <li><strong>Ten en cuenta la verificación.</strong> Para evitar que alguien solicite borrar tus datos por ti, es posible que necesitemos verificar que la cuenta sea tuya.</li>
      </ol>
      <a className='access-primary w-full sm:w-auto' href={requestHref}>Redactar correo de solicitud</a>
      <p className='mt-2 break-all text-sm'>Correo: <span className='select-all font-semibold'>{ACCOUNT_DELETION_REQUEST_EMAIL}</span></p>
      <p className='access-notice mt-4 text-sm'>
        Este botón abre tu aplicación de correo; no envía nada ni elimina tu cuenta. No incluyas contraseñas, códigos ni entradas del diario.
      </p>
      <p className='mt-3 text-sm text-[var(--mood-text-muted)]'>
        La eliminación de los datos de los sistemas activos no es reversible. Algunas copias de seguridad y registros de operación pueden conservarse por separado.
      </p>
      <div className='access-footer'>
        <Link to='/privacy' className='access-link'>Política de privacidad</Link>
        <Link to='/' className='access-link'>Volver al inicio</Link>
      </div>
    </AccessPage>
  );
}
