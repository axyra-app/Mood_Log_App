import { sendPasswordResetEmail } from 'firebase/auth';
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import AccessPage from '../components/AccessPage';
import { auth } from '../services/firebase';
import { getPasswordResetErrorMessage } from '../utils/errorMessages';

const ForgotPassword: React.FC = () => {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [countdown, setCountdown] = useState(60);

  useEffect(() => {
    let timer: NodeJS.Timeout;
    if (success && countdown > 0) {
      timer = setTimeout(() => {
        setCountdown(countdown - 1);
      }, 1000);
    }
    return () => clearTimeout(timer);
  }, [success, countdown]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!email) {
      setError('Escribe tu correo electrónico');
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      setError('Escribe un correo electrónico válido');
      return;
    }

    try {
      setError('');
      setLoading(true);

      // Enviar email de recuperación usando Firebase
      await sendPasswordResetEmail(auth, email.trim(), {
        url: `${window.location.origin}/login`,
        handleCodeInApp: false,
      });
      setSuccess(true);
    } catch (error: any) {
      if (error?.code === 'auth/user-not-found') {
        setSuccess(true);
      } else {
        setError(getPasswordResetErrorMessage(error));
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <AccessPage chapter='Recuperar acceso' title={success ? 'Revisa tu correo' : 'Recupera tu contraseña'}
      intro={success ? undefined : 'Te enviaremos un enlace para volver a entrar a tu diario.'}>
      {success ? (
        <div className='access-content'>
          <p role='status' className='access-notice'>Si hay una cuenta asociada a <strong>{email}</strong>, recibirás un enlace para crear una contraseña nueva.</p>
          <p className='access-muted'>Si no lo encuentras, revisa la carpeta de spam o confirma que escribiste bien el correo.</p>
          <Link to='/login' className='access-primary'>Volver a iniciar sesión</Link>
          <button type='button' disabled={countdown > 0} className='access-secondary' onClick={() => {
            setSuccess(false);
            setEmail('');
            setCountdown(60);
          }}>
            {countdown > 0 ? 'Vuelve a intentarlo en ' + countdown + ' s' : 'Solicitar otro enlace'}
          </button>
        </div>
      ) : (
        <>
          <form className='access-form' onSubmit={handleSubmit}>
            <div className='access-field'>
              <label htmlFor='email'>Correo electrónico</label>
              <input type='email' id='email' value={email} onChange={(event) => setEmail(event.target.value)}
                required autoComplete='email' placeholder='tu@correo.com' aria-invalid={Boolean(error)}
                aria-describedby={error ? 'recover-error' : undefined} />
              {error && <p id='recover-error' role='alert' className='access-error'>{error}</p>}
            </div>
            <button type='submit' disabled={loading} className='access-primary'>
              {loading ? 'Enviando…' : 'Enviar enlace de recuperación'}
            </button>
          </form>
          <div className='access-footer'>
            <Link to='/login' className='access-link'>Volver a iniciar sesión</Link>
          </div>
        </>
      )}
    </AccessPage>
  );
};

export default ForgotPassword;
