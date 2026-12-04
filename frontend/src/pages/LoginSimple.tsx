import React, { FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import AccessPage, { GoogleMark } from '../components/AccessPage';
import { useAuth } from '../contexts/AuthContext';
import { logSanitizedClientError } from '../utils/safeClientLog';

const LoginSimple: React.FC = () => {
  const { signIn, signInWithGoogle, user, logout } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showAlreadyLoggedIn, setShowAlreadyLoggedIn] = useState(false);
  const [googleError, setGoogleError] = useState('');
  const navigate = useNavigate();

  // Mostrar advertencia si ya está autenticado, pero permitir acceso
  useEffect(() => {
    if (user) {
      setShowAlreadyLoggedIn(true);

      // Solo redirigir si estamos en la página de login
      const currentPath = window.location.pathname;
      if (currentPath !== '/login') {
        return; // No redirigir si ya estamos en otra página
      }

      // Verificar si el usuario necesita completar su perfil
      const isGoogleUser = user.email && user.username === user.email.split('@')[0];

      // Lógica mejorada: Solo necesita completar perfil si:
      // 1. Es usuario de Google (username = email sin dominio)
      // 2. Y tiene role 'user' (rol por defecto)
      // 3. Y NO tiene displayName personalizado (solo el del email)
      const needsProfileCompletion =
        isGoogleUser && user.role === 'user' && user.displayName === user.email?.split('@')[0];

      if (needsProfileCompletion) {
        // Redirigir a completar perfil
        navigate('/complete-profile');
      } else {
        navigate('/dashboard');
      }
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
        {googleError && <div className='access-notice'>
          <p role='alert' className='access-error'><strong>Error con Google.</strong> {googleError}</p>
          <button type='button' onClick={() => setGoogleError('')} className='access-link'>Cerrar</button>
        </div>}
      </form>
      <div className='access-footer'>
        <Link to='/forgot-password' className='access-link'>¿Olvidaste tu contraseña?</Link>
        <span>¿No tienes cuenta?</span> <Link to='/register' className='access-link'>Crear una cuenta</Link>
      </div>
    </AccessPage>
  );
};

export default LoginSimple;
