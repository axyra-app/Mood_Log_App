import AcceptedChoice from '../components/AcceptedChoice';
import React, { ChangeEvent, FormEvent, useEffect, useState } from 'react';
import { toast } from 'react-hot-toast';
import { Link, useNavigate } from 'react-router-dom';
import AccessPage, { GoogleMark } from '../components/AccessPage';
import { hasCurrentAdultEligibility, useAuth } from '../contexts/AuthContext';
import { auth } from '../services/firebase';
import { useValidation } from '../hooks/useValidation';

const RegisterSimple: React.FC = () => {
  const { signUp, signUpWithGoogle, retryLegalAcceptance, user } = useAuth();
  const { setError, hasError, getError, clearError } = useValidation();
  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    email: '',
    password: '',
    confirmPassword: '',
  });
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const [confirmedAdult, setConfirmedAdult] = useState(false);
  const [loading, setLoading] = useState(false);
  const [registrationState, setRegistrationState] = useState<'idle' | 'pending' | 'acceptance_failed'>('idle');
  const navigate = useNavigate();

  // Redirigir usuarios autenticados
  useEffect(() => {
    if (user && registrationState === 'idle') {
      // Solo redirigir si estamos en la página de registro
      const currentPath = window.location.pathname;
      if (currentPath !== '/register') {
        return; // No redirigir si ya estamos en otra página
      }

      navigate(hasCurrentAdultEligibility(user) ? '/dashboard' : '/age-confirmation');
    }
  }, [user, navigate, registrationState]);

  const handleInputChange = (e: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
    clearError(name);
  };

  const validateForm = () => {
    let isValid = true;

    // Validar nombre sin números
    if (!formData.firstName.trim()) {
      setError('firstName', 'El nombre es requerido');
      isValid = false;
    } else if (!/^[a-zA-ZáéíóúÁÉÍÓÚñÑ\s]+$/.test(formData.firstName)) {
      setError('firstName', 'El nombre no debe contener números ni caracteres especiales');
      isValid = false;
    } else if (formData.firstName.trim().length < 2) {
      setError('firstName', 'El nombre debe tener al menos 2 caracteres');
      isValid = false;
    }

    // Validar apellido sin números
    if (!formData.lastName.trim()) {
      setError('lastName', 'El apellido es requerido');
      isValid = false;
    } else if (!/^[a-zA-ZáéíóúÁÉÍÓÚñÑ\s]+$/.test(formData.lastName)) {
      setError('lastName', 'El apellido no debe contener números ni caracteres especiales');
      isValid = false;
    } else if (formData.lastName.trim().length < 2) {
      setError('lastName', 'El apellido debe tener al menos 2 caracteres');
      isValid = false;
    }

    if (!formData.email.trim()) {
      setError('email', 'El correo electrónico es requerido');
      isValid = false;
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
      setError('email', 'El correo electrónico no es válido');
      isValid = false;
    }

    if (!formData.password) {
      setError('password', 'La contraseña es requerida');
      isValid = false;
    } else if (formData.password.length < 6) {
      setError('password', 'La contraseña debe tener al menos 6 caracteres');
      isValid = false;
    }

    if (formData.password !== formData.confirmPassword) {
      setError('confirmPassword', 'Las contraseñas no coinciden');
      isValid = false;
    }

    if (!agreedToTerms) {
      toast.error('Debes aceptar los términos y condiciones');
      isValid = false;
    }

    if (!confirmedAdult) {
      toast.error('Confirma que tienes 18 años o más para crear una cuenta.');
      isValid = false;
    }

    return isValid;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    if (!validateForm()) return;

    try {
      setLoading(true);
      setRegistrationState('pending');
      await signUp(formData.email, formData.password, confirmedAdult, agreedToTerms);
      setRegistrationState('idle');
      toast.success('¡Cuenta creada! Bienvenido a Mood Log');
      // No navegar manualmente, dejar que onAuthStateChanged maneje la navegación
    } catch (error: any) {
      console.error('Registration failed');
      setRegistrationState(auth.currentUser ? 'acceptance_failed' : 'idle');
      toast.error(error.message || 'Error al crear la cuenta');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignUp = async () => {
    if (!agreedToTerms || !confirmedAdult) {
      toast.error('Acepta los términos y confirma que tienes 18 años o más para continuar.');
      return;
    }

    try {
      setLoading(true);
      setRegistrationState('pending');
      await signUpWithGoogle(confirmedAdult, agreedToTerms);
      setRegistrationState('idle');
      toast.success('¡Cuenta creada con Google! Completa tu perfil para continuar');

      // No navegar manualmente, dejar que onAuthStateChanged maneje la navegación
    } catch (error: any) {
      console.error('Google registration failed');
      setRegistrationState(auth.currentUser ? 'acceptance_failed' : 'idle');
      toast.error(error.message || 'Error al registrarse con Google');
    } finally {
      setLoading(false);
    }
  };

  const retryAcceptance = async () => {
    try {
      setLoading(true);
      await retryLegalAcceptance();
      setRegistrationState('idle');
      toast.success('La aceptación quedó registrada. Continuando…');
    } catch (error: any) {
      toast.error(error.message || 'No fue posible registrar la aceptación.');
    } finally {
      setLoading(false);
    }
  };

  const field = (name: keyof typeof formData, label: string, type: string, autoComplete: string, placeholder?: string) => (
    <div className='access-field'>
      <label htmlFor={name}>{label}</label>
      <input id={name} name={name} type={type} autoComplete={autoComplete} required
        maxLength={type === 'text' ? 100 : undefined} placeholder={placeholder}
        aria-invalid={hasError(name)} aria-describedby={hasError(name) ? name + '-error' : undefined}
        value={formData[name]} onChange={handleInputChange} />
      {hasError(name) && <p id={name + '-error'} className='access-error'>{getError(name)}</p>}
    </div>
  );
  const blocked = loading || registrationState !== 'idle' || !agreedToTerms || !confirmedAdult;

  return (
    <AccessPage chapter='Crear cuenta' title='Empieza tu diario'
      intro='Crea tu cuenta para guardar y volver a tus entradas.' wide>
      {registrationState === 'pending' && (
        <p role='status' className='access-notice'>Guardando la versión aceptada. Espera antes de continuar.</p>
      )}
      {registrationState === 'acceptance_failed' && (
        <div className='access-notice access-content'>
          <p role='alert'>La cuenta puede haberse creado, pero no se confirmó el registro de aceptación. Reinténtalo antes de usar Mood Log.</p>
          <button type='button' onClick={retryAcceptance} disabled={loading} className='access-secondary'>
            {loading ? 'Reintentando…' : 'Reintentar registro'}
          </button>
        </div>
      )}
      <form onSubmit={handleSubmit} className='access-form'>
        <div className='access-grid'>
          {field('firstName', 'Nombre', 'text', 'given-name', 'Tu nombre')}
          {field('lastName', 'Apellido', 'text', 'family-name', 'Tu apellido')}
        </div>
        {field('email', 'Correo electrónico', 'email', 'email', 'tu@correo.com')}
        <div className='access-grid'>
          {field('password', 'Contraseña', 'password', 'new-password', 'Mínimo 6 caracteres')}
          {field('confirmPassword', 'Confirma tu contraseña', 'password', 'new-password')}
        </div>
        {agreedToTerms ? <AcceptedChoice label='Términos marcados' onUndo={() => setAgreedToTerms(false)} /> : (
          <div className='access-choice'>
            <input type='checkbox' id='terms' checked={agreedToTerms} onChange={(event) => setAgreedToTerms(event.target.checked)} />
            <label htmlFor='terms'>
              Acepto los <Link to='/terms' className='access-link'>términos y condiciones</Link>
              {' '}y la <Link to='/privacy' className='access-link'>política de privacidad</Link>.
            </label>
          </div>
        )}
        {confirmedAdult ? <AcceptedChoice label='Mayoría de edad marcada' onUndo={() => setConfirmedAdult(false)} /> : (
          <div className='access-choice'>
            <input type='checkbox' id='adult-eligibility' checked={confirmedAdult} onChange={(event) => setConfirmedAdult(event.target.checked)} />
            <label htmlFor='adult-eligibility'>Confirmo que tengo 18 años o más. Mood Log está disponible inicialmente para personas adultas.</label>
          </div>
        )}
        <button type='submit' disabled={blocked} className='access-primary'>
          {loading ? 'Creando cuenta…' : 'Crear cuenta'}
        </button>
        <button type='button' onClick={handleGoogleSignUp} disabled={blocked} className='access-secondary'>
          <GoogleMark /> Continuar con Google
        </button>
      </form>
      <p className='access-notice text-sm'>
        Si ya tienes un diario, no te registres de nuevo. Entra con tu método original para conservar tu cuenta.
      </p>
      <div className='access-footer'>
        <span>¿Ya tienes una cuenta?</span> <Link to='/login' className='access-link'>Inicia sesión</Link>
      </div>
    </AccessPage>
  );
};

export default RegisterSimple;
