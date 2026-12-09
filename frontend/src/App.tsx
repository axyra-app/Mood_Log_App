import { Navigate, Route, BrowserRouter as Router, Routes } from 'react-router-dom';
import { lazy, Suspense } from 'react';
import { Toaster } from 'react-hot-toast';

// Contexts
import { AuthProvider } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';

// Components
import ErrorBoundary from './components/ErrorBoundary';
import FloatingChatBubble from './components/FloatingChatBubble';
import MobileBottomNav from './components/MobileBottomNav';
import InstallNotice from './components/InstallNotice';
import ProtectedRoute from './components/ProtectedRoute';
import { AI_FEATURES_ENABLED } from './services/aiApi';

const AdvancedReports = lazy(() => import('./components/AdvancedReports'));
const AgeConfirmation = lazy(() => import('./pages/AgeConfirmation'));
const AiPaused = lazy(() => import('./pages/AiPaused'));
const DashboardSimple = lazy(() => import('./pages/DashboardSimple'));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'));
const AccountAction = lazy(() => import('./pages/AccountAction'));
const AccountDeletionHelp = lazy(() => import('./pages/AccountDeletionHelp'));
const Home = lazy(() => import('./pages/Home'));
const InstallGuide = lazy(() => import('./pages/InstallGuide'));
const Journal = lazy(() => import('./pages/Journal'));
const LegalAcceptance = lazy(() => import('./pages/LegalAcceptance'));
const LoginSimple = lazy(() => import('./pages/LoginSimple'));
const MoodFlowSimple = lazy(() => import('./pages/MoodFlowSimple'));
const PrivacySimple = lazy(() => import('./pages/PrivacySimple'));
const Profile = lazy(() => import('./pages/Profile'));
const RegisterSimple = lazy(() => import('./pages/RegisterSimple'));
const Settings = lazy(() => import('./pages/Settings'));
const ChangePassword = lazy(() => import('./pages/ChangePassword'));
const Statistics = lazy(() => import('./pages/Statistics'));
const SensitiveDataConsent = lazy(() => import('./pages/SensitiveDataConsent'));
const TermsSimple = lazy(() => import('./pages/TermsSimple'));
const HealthContextPrototype = import.meta.env.DEV
  ? lazy(() => import('./pages/dev/HealthContextPrototype'))
  : null;

function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <ThemeProvider>
          <Router>
            <div className='App'>
              <Suspense
                fallback={
                  <div className='min-h-screen flex items-center justify-center text-gray-600'>
                    Cargando...
                  </div>
                }
              >
                <Routes>
                {HealthContextPrototype && (
                  <Route path='/__dev/health-context' element={<HealthContextPrototype />} />
                )}
                {/* Public routes */}
                <Route path='/' element={<Home />} />
                <Route path='/login' element={<LoginSimple />} />
                <Route path='/instalar' element={<InstallGuide />} />
                <Route path='/register' element={<RegisterSimple />} />
                <Route path='/age-confirmation' element={<AgeConfirmation />} />
                <Route path='/legal-acceptance' element={<LegalAcceptance />} />
                <Route path='/sensitive-data-consent' element={<SensitiveDataConsent />} />
                <Route path='/complete-profile' element={<Navigate to='/profile' replace />} />
                <Route path='/forgot-password' element={<ForgotPassword />} />
                <Route path='/account-action' element={<AccountAction />} />
                <Route path='/terms' element={<TermsSimple />} />
                <Route path='/privacy' element={<PrivacySimple />} />
                <Route path='/eliminar-cuenta' element={<AccountDeletionHelp />} />

                {/* Protected routes */}
                <Route
                  path='/dashboard'
                  element={
                    <ProtectedRoute>
                      <DashboardSimple />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path='/mood-flow'
                  element={
                    <ProtectedRoute>
                      <MoodFlowSimple />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path='/journal'
                  element={
                    <ProtectedRoute>
                      <Journal />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path='/statistics'
                  element={
                    <ProtectedRoute>
                      <Statistics />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path='/reports'
                  element={
                    <ProtectedRoute>
                      {AI_FEATURES_ENABLED ? <AdvancedReports /> : <AiPaused />}
                    </ProtectedRoute>
                  }
                />

                <Route path='/chat/*' element={<Navigate to='/dashboard' replace />} />

                {/* Configuración y Perfil */}
                <Route
                  path='/profile'
                  element={
                    <ProtectedRoute>
                      <Profile />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path='/settings/password'
                  element={<ProtectedRoute><ChangePassword /></ProtectedRoute>}
                />
                <Route
                  path='/settings'
                  element={
                    <ProtectedRoute>
                      <Settings />
                    </ProtectedRoute>
                  }
                />

                {/* Catch all route */}
                <Route
                  path='*'
                  element={
                    <div className='mood-canvas auth-book grid place-items-center'>
                      <div className='book-paper'>
                        <h1 className='text-2xl font-bold mb-4'>Página no encontrada</h1>
                        <p className='mb-6'>La página que buscas no existe</p>
                        <a
                          href='/'
                          className='book-primary'
                        >
                          Volver al inicio
                        </a>
                      </div>
                    </div>
                  }
                />
                </Routes>
              </Suspense>

              <Toaster position='top-center' toastOptions={{
                duration: 6000,
                style: { background: 'var(--mood-surface)', color: 'var(--mood-text)', border: '1px solid var(--mood-border)', maxWidth: 'min(420px, calc(100vw - 32px))' },
              }} />
              <MobileBottomNav />
              <InstallNotice />

              {/* Burbuja flotante de chat IA */}
              <FloatingChatBubble />
            </div>
          </Router>
        </ThemeProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}

export default App;
