import { sendPasswordResetEmail } from 'firebase/auth';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import AccessPage from '../components/AccessPage';
import { useAuth } from '../contexts/AuthContext';
import { auth } from '../services/firebase';

export default function ChangePassword() {
  const { user } = useAuth();
  const account = auth.currentUser;
  const email = account?.uid === user?.uid && account?.email;
  const canSend = email && account?.providerData.some((provider) => provider.providerId === 'password');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  const sendLink = async () => {
    if (!email || !canSend || sending || sent) return;
    setSending(true);
    setError('');
    try {
      await sendPasswordResetEmail(auth, email, {
        url: new URL('/login', window.location.origin).href,
        handleCodeInApp: false,
      });
      setSent(true);
    } catch {
      setError('No pudimos enviar el enlace. Espera un momento y vuelve a intentarlo.');
    } finally {
      setSending(false);
    }
  };

  return (
    <AccessPage chapter='Seguridad de la cuenta' title='Cambia tu contraseña'>
      <div className='access-content'>
        {canSend ? (
          <>
            <p className='access-muted'>
              Enviaremos un enlace de un solo uso a <strong>{email}</strong>. Ábrelo para crear tu nueva contraseña.
            </p>
            {sent ? <p role='status'>Enlace enviado. Revisa también la carpeta de spam.</p> : (
              <button type='button' className='access-primary' disabled={sending} onClick={() => void sendLink()}>
                {sending ? 'Enviando…' : 'Enviar enlace de confirmación'}
              </button>
            )}
          </>
        ) : <p>Tu proveedor de inicio de sesión gestiona la contraseña de esta cuenta.</p>}
        {error && <p role='alert' className='access-error'>{error}</p>}
        <Link to='/settings' className='access-link'>Volver a configuración</Link>
      </div>
    </AccessPage>
  );
}
