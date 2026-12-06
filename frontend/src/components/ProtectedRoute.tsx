import React, { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { hasCurrentAdultEligibility, useAuth } from '../contexts/AuthContext';
import { hasCurrentLegalAcceptance } from '../services/legalAcceptanceService';
import { getProtectedRouteDecision } from '../utils/protectedRouteDecision';

const LoadingState: React.FC = () => (
  <main className='editorial-status mood-canvas' role='status'>
    <p>Verificando acceso…</p>
  </main>
);

const SessionGate = ({ children }: { children: React.ReactNode }) => {
  const { user, loading } = useAuth();
  const [acceptanceState, setAcceptanceState] = useState<'checking' | 'current' | 'required' | 'error'>('checking');
  const [retryCount, setRetryCount] = useState(0);
  const adultEligible = hasCurrentAdultEligibility(user);
  const decision = getProtectedRouteDecision({
    loading,
    isAuthenticated: Boolean(user),
    adultEligible,
    acceptanceState,
  });

  useEffect(() => {
    let cancelled = false;
    if (!user || !adultEligible) {
      setAcceptanceState('checking');
      return () => { cancelled = true; };
    }

    setAcceptanceState('checking');
    void hasCurrentLegalAcceptance()
      .then((accepted) => {
        if (!cancelled) setAcceptanceState(accepted ? 'current' : 'required');
      })
      .catch(() => {
        if (!cancelled) setAcceptanceState('error');
      });

    return () => { cancelled = true; };
  }, [user?.uid, adultEligible, retryCount]);

  if (decision === 'loading' || decision === 'checking-acceptance') return <LoadingState />;
  if (decision === 'login') return <Navigate to='/login' replace />;
  if (decision === 'age-confirmation') return <Navigate to='/age-confirmation' replace />;
  if (decision === 'legal-acceptance') return <Navigate to='/legal-acceptance' replace />;
  if (decision === 'acceptance-error') {
    return (
      <div className='editorial-status mood-canvas'>
        <div role='alert' className='book-paper max-w-md'>
          <h1 className='mb-3 text-xl font-bold text-gray-900'>No se pudo verificar tu aceptación</h1>
          <p className='mb-5 text-gray-600'>No abriremos tus registros hasta comprobar la versión vigente.</p>
          <button
            type='button'
            onClick={() => setRetryCount((current) => current + 1)}
            className='rounded-lg bg-purple-600 px-5 py-3 font-semibold text-white hover:bg-purple-700'
          >
            Reintentar
          </button>
        </div>
      </div>
    );
  }

  return <>{children}</>;
};

export default function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  // A new account starts with its own consent check, never the preceding account's state.
  return <SessionGate key={loading ? 'loading' : user?.uid ?? 'anonymous'}>{children}</SessionGate>;
}
