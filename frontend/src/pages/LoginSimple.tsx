import React, { FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import AccessPage, { GoogleMark } from '../components/AccessPage';
import { useAuth } from '../contexts/AuthContext';
import { logSanitizedClientError } from '../utils/safeClientLog';

const LoginSimple: React.FC = () => {
  const { signIn, signInWithGoogle, googleRedirectError, user, logout } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showAlreadyLoggedIn, setShowAlreadyLoggedIn] = useState(false);
  const [googleError, setGoogleError] = useState('');
  const navigate = useNavigate();
  const installed = window.matchMedia('(display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;

  // Mostrar advertencia si ya está autenticado, pero permitir acceso
  useEffect(() => {
    if (user) {
      setShowAlreadyLoggedIn(true);

      // Solo redirigir si estamos en la página de login
      const currentPath = window.location.pathname;
      if (currentPath !== '/login') {
        return; // No redirigir si ya estamos en otra página
      }

      navigate('/dashboard', { replace: true });
    } else {
      setShowAlreadyLoggedIn(false);
    }
  }, [user, navigate]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    if (!email || !password) {
      setError('Por favor completa todos los campos');
      return;
    }

    try {
      setError('');
      setLoading(true);

      await signIn(email, password);
      // La redirección se maneja en el useEffect
    } catch (error: any) {
      setError(error.message);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    try {
      setError('');
      setGoogleError('');
      setLoading(true);

      await signInWithGoogle();
      // La redirección se maneja en el useEffect
    } catch (error: any) {
      logSanitizedClientError('Google sign-in failed', error);
      setGoogleError(error.message);
    } finally {
      setLoading(false);
    }
  };

  const PasswordIcon = showPassword ? EyeOff : Eye;
  return (
    <AccessPage chapter='Iniciar sesión' title='Vuelve a tu diario' intro='Inicia sesión para continuar donde quedaste.'>
      {showAlreadyLoggedIn && user && (
        <div className='access-notice access-content'>
          <p>Ya iniciaste sesión como <strong>{user.email}</strong>.</p>
          <button type='button' onClick={() => navigate('/dashboard')} className='access-primary'>Ir a mi diario</button>
          <button type='button' onClick={logout} className='access-secondary'>Cerrar sesión</button>
        </div>
      )}
      {installed && !user && (
        <p className='access-notice text-sm'>
          Si ya tenías cuenta en el navegador, entra con el mismo correo y el mismo método.
          No tienes que registrarte otra vez. Puedes vincular Google desde Configuración en el navegador.
        </p>
      )}
      {!installed && !user && <p className='access-notice text-sm'>
        Si creaste tu cuenta con correo y contraseña, usa ese método. Después puedes vincular Google desde Configuración sin crear otro diario.
      </p>}
      <form onSubmit={handleSubmit} className='access-form'>
        <div className='access-field'>
          <label htmlFor='login-email'>Correo electrónico</label>
          <input id='login-email' type='email' value={email} onChange={(event) => setEmail(event.target.value)}
            autoComplete='email' placeholder='tu@correo.com' />
        </div>
        <div className='access-field'>
          <label htmlFor='login-password'>Contraseña</label>
          <div className='access-password'>
            <input id='login-password' type={showPassword ? 'text' : 'password'} value={password}
              onChange={(event) => setPassword(event.target.value)} autoComplete='current-password' />
            <button type='button' className='access-icon' aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              aria-pressed={showPassword} onClick={() => setShowPassword(!showPassword)}>
              <PasswordIcon size={19} strokeWidth={1.75} aria-hidden='true' />
            </button>
          </div>
        </div>
        {error && <p role={error.includes('exitoso') ? 'status' : 'alert'} className='access-error'>{error}</p>}
        <button type='submit' disabled={loading} className='access-primary'>
          {loading ? 'Iniciando sesión…' : 'Iniciar sesión'}
        </button>
        <button type='button' onClick={handleGoogleSignIn} disabled={loading} className='access-secondary'>
          <GoogleMark /> Continuar con Google
        </button>
        {(googleError || googleRedirectError) && <div className='access-notice'>
          <p role='alert' className='access-error'><strong>Error con Google.</strong> {googleError || googleRedirectError}</p>
          {googleError && <button type='button' onClick={() => setGoogleError('')} className='access-link'>Cerrar</button>}
        </div>}
      </form>
      <div className='access-footer'>
        <Link to='/forgot-password' className='access-link'>¿Olvidaste tu contraseña?</Link>
        {!installed && <Link to='/instalar' className='access-link'>Cómo instalar Mood Log</Link>}
        <span>¿No tienes cuenta?</span> <Link to='/register' className='access-link'>Crear una cuenta</Link>
      </div>
    </AccessPage>
  );
};

export default LoginSimple;
