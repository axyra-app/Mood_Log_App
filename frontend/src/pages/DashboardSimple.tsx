import { ArrowRight, Menu, Moon, Settings, Sun, X } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import DailyPhrase from '../components/DailyPhrase';
import LateralSidebar from '../components/LateralSidebar';
import FieldMark from '../components/FieldMark';
import MoodHistoryPanel from '../components/MoodHistoryPanel';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { useJournal } from '../hooks/useJournal';
import { useMood } from '../hooks/useMood';
import { toDate } from '../utils/moodMetrics';

const DashboardSimple: React.FC = () => {
  // Dashboard con logo personalizado
  const { user } = useAuth();
  const { isDarkMode, toggleDarkMode } = useTheme();
  const navigate = useNavigate();
  const { moodLogs, loading: moodLoading, error: moodError, getMoodStreak, getAverageMood } = useMood();
  const {
    entries: journalEntries,
    loading: journalLoading,
    error: journalError,
    retryEntries,
  } = useJournal(user?.uid || '');
  const [isLoaded, setIsLoaded] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  useEffect(() => {
    setIsLoaded(true);
  }, []);

  const weekStart = new Date();
  weekStart.setHours(0, 0, 0, 0);
  weekStart.setDate(weekStart.getDate() - 6);
  const weeklyLogs = moodLogs.filter((log) => {
    const logDate = toDate(log.createdAt);
    return logDate !== null && logDate >= weekStart && logDate <= new Date();
  });

  const hasMood = moodLogs.length > 0;
  const hasJournal = journalEntries.length > 0;
  const empty = !hasMood && !hasJournal && !moodLoading && !journalLoading && !moodError && !journalError;

  const averageMood = getAverageMood(7);
  const streak = getMoodStreak();

  if (!isLoaded) {
    return (
      <main className='editorial-status mood-canvas' role='status'>
        <p>Abriendo tu diario…</p>
      </main>
    );
  }

  return (
    <div className='min-h-screen mood-canvas'>
      {/* Header */}
      <header
        className='mood-header border-b sticky top-0 z-40 safe-area-top'
      >
        <div className='max-w-7xl mx-auto mobile-padding'>
          <div className='flex justify-between items-center py-3 sm:py-4'>
            <div className='flex items-center space-x-2 sm:space-x-3'>
              <FieldMark size={26} />
              <h1 className={`text-lg sm:text-xl lg:text-2xl font-bold ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
                Mood Log
              </h1>
            </div>

            <div className='flex shrink-0 items-center gap-2 [&>button]:grid [&>button]:size-11 [&>button]:place-items-center [&>button]:rounded-xl [&>button]:bg-[var(--mood-surface-muted)] [&>button]:text-[var(--mood-text)] [&>button>svg]:size-5'>

              {/* Botón del menú */}
              <button
                onClick={() => setIsMenuOpen(!isMenuOpen)}
                className={`touch-target p-2 rounded-lg transition-colors ${
                  isDarkMode
                    ? 'bg-gray-700 hover:bg-gray-600 text-gray-300'
                    : 'bg-gray-200 hover:bg-gray-300 text-gray-600'
                } ${isMenuOpen ? 'ring-2 ring-purple-500' : ''}`}
                title='Más herramientas'
                aria-expanded={isMenuOpen}
              >
                {isMenuOpen ? <X className='w-4 h-4 sm:w-5 sm:h-5' /> : <Menu className='w-4 h-4 sm:w-5 sm:h-5' />}
              </button>

              <button
                onClick={toggleDarkMode}
                aria-label={isDarkMode ? 'Activar modo claro' : 'Activar modo oscuro'}
                className={`touch-target p-2 rounded-lg transition-colors ${
                  isDarkMode
                    ? 'bg-gray-700 hover:bg-gray-600 text-gray-300'
                    : 'bg-gray-200 hover:bg-gray-300 text-gray-600'
                }`}
              >
                {isDarkMode ? <Sun className='w-4 h-4 sm:w-5 sm:h-5' /> : <Moon className='w-4 h-4 sm:w-5 sm:h-5' />}
              </button>

              <button
                onClick={() => navigate('/settings')}
                className={`touch-target p-2 rounded-lg transition-colors ${
                  isDarkMode
                    ? 'text-gray-300 hover:text-white hover:bg-gray-700'
                    : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100'
                }`}
                title='Configuración'
              >
                <Settings className='w-4 h-4 sm:w-5 sm:h-5' />
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Nuevo Lateral Sidebar */}
      <LateralSidebar isOpen={isMenuOpen} onClose={() => setIsMenuOpen(false)} isDarkMode={isDarkMode} />

      {/* Menú desktop (solo visible en pantallas grandes) - REMOVIDO */}

      {/* Main Content */}
      <main className='diary-page diary-home'>
        {moodError && (
          <div className='mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-800 dark:bg-red-900/20 dark:text-red-200'>
            No se pudieron actualizar tus registros de ánimo: {moodError}
          </div>
        )}

        <section className='diary-opening diary-home-opening' aria-labelledby='today-heading'>
          <div className='diary-today'>
            <p className='diary-today-label'>Hoy · {new Date().toLocaleDateString('es-CO', { day: 'numeric', month: 'long' })}</p>
            <h2 id='today-heading'>¿Cómo te sentiste hoy?</h2>
            <p className='diary-today-copy'>Registra cómo te sientes ahora. Si quieres, también puedes escribir sobre tu día.</p>
            <div className='diary-home-actions'>
              <button type='button' className='btn-primary diary-register' onClick={() => navigate('/mood-flow')}>
                Registrar mi ánimo <ArrowRight size={17} aria-hidden='true' />
              </button>
              <Link to='/journal' className='diary-link'>Ir al diario</Link>
            </div>
          </div>
          <div className='diary-today-note'>
            <DailyPhrase />
            {!empty && <Link to='/settings#recordatorio-diario' className='diary-link'>Configurar recordatorio</Link>}
          </div>
        </section>
        {!hasMood && !hasJournal && (moodLoading || journalLoading) && <p role='status' className='text-sm'>Cargando tus registros…</p>}

        {(hasJournal || journalError) && (
        <section className='diary-recent' aria-labelledby='recent-entries'>
          <div className='diary-recent-heading'>
            <h3 id='recent-entries'>Entradas recientes</h3>
            <Link to='/journal' className='diary-link'>Abrir diario</Link>
          </div>

          <div>
            {journalError ? (
              <div className='py-6 text-center'>
                <p className={`${isDarkMode ? 'text-red-300' : 'text-red-700'}`}>No se pudo cargar el diario.</p>
                <button onClick={retryEntries} className='mt-2 text-sm underline'>Reintentar</button>
              </div>
            ) : journalLoading && journalEntries.length === 0 ? (
              <div className='py-8 text-center text-gray-500'>Cargando el diario...</div>
            ) : journalEntries.length === 0 ? (
              <div className='text-center py-8'>
                <div className='text-6xl mb-4'>📝</div>
                <p className={`text-lg ${isDarkMode ? 'text-gray-400' : 'text-gray-600'}`}>
                  Aún no tienes entradas en tu diario
                </p>
                <p className={`text-sm ${isDarkMode ? 'text-gray-500' : 'text-gray-400'}`}>
                  Comienza escribiendo sobre tu día
                </p>
                <button
                  onClick={() => navigate('/journal')}
                  className='touch-target mt-4 px-6 py-4 sm:px-8 sm:py-4 editorial-solid text-white font-semibold rounded-xl   hover:scale-105 transition-all duration-300 shadow-lg hover:shadow-xl'
                >
                  ✍️ Escribir en el Diario
                </button>
              </div>
            ) : (
              <div className='diary-preview'>
                {journalEntries.slice(0, 6).map((entry: any, index: number) => (
                  <Link
                    to='/journal'
                    key={entry.id || index}
                    className={`p-4 rounded-lg border cursor-pointer hover:shadow-md transition-all duration-200 ${
                      isDarkMode
                        ? 'bg-gray-700 border-gray-600 hover:bg-gray-600'
                        : 'bg-white border-gray-200 hover:bg-gray-50'
                    }`}
                  >
                    <div className='flex items-start justify-between mb-2'>
                      <h4 className={`font-semibold text-sm ${isDarkMode ? 'text-white' : 'text-gray-900'} truncate`}>
                        {entry.title || `Entrada ${index + 1}`}
                      </h4>
                      <span className={`text-xs ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`}>
                        {entry.date
                          ? entry.date.toLocaleDateString('es-ES', {
                              day: 'numeric',
                              month: 'short',
                            })
                          : 'Hoy'}
                      </span>
                    </div>

                    <p className={`text-xs ${isDarkMode ? 'text-gray-300' : 'text-gray-600'} mb-2 line-clamp-2`}>
                      {entry.content
                        ? entry.content.substring(0, 80) + (entry.content.length > 80 ? '...' : '')
                        : 'Sin contenido'}
                    </p>

                    <div className='flex items-center justify-between'>
                      <span className={`text-xs ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`}>
                        {entry.date
                          ? entry.date.toLocaleTimeString('es-ES', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : 'Ahora'}
                      </span>
                      <div className='flex items-center space-x-1'>
                        {entry.mood && (
                          <span className='text-xs'>{entry.mood <= 2 ? '😢' : entry.mood <= 3 ? '😐' : '😊'}</span>
                        )}
                        <span className={`text-xs ${isDarkMode ? 'text-[var(--book-accent)]' : 'text-[var(--book-accent)]'}`}>
                          Ver más →
                        </span>
                      </div>
                    </div>
                  </Link>
                ))}

                {journalEntries.length > 6 && (
                  <div className={`col-span-full text-center pt-4`}>
                    <button
                      onClick={() => navigate('/journal')}
                      className={`text-sm font-medium ${
                        isDarkMode ? 'text-[var(--book-accent)] hover:text-[var(--book-accent)]' : 'text-[var(--book-accent)] hover:text-[var(--book-accent)]'
                      }`}
                    >
                      Ver todas las entradas ({journalEntries.length})
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
        )}
        {hasMood && (
        <>
        {/* Stats Cards */}
        <dl className='diary-home-summary' aria-label='Resumen de tus registros'>
          <div><dt>Registros esta semana</dt><dd>{moodLoading ? '…' : weeklyLogs.length}</dd></div>
          <div><dt>Estado de ánimo promedio</dt><dd>{moodLoading ? '…' : averageMood ? averageMood.toFixed(1) : '—'}</dd></div>
          <div><dt>Días consecutivos</dt><dd>{moodLoading ? '…' : streak}</dd></div>
        </dl>

        {/* Recent Mood Logs */}
        <div
          className={`${isDarkMode ? 'bg-gray-800' : 'bg-white'} rounded-xl shadow-lg border ${
            isDarkMode ? 'border-gray-700' : 'border-gray-200'
          }`}
        >
          <div className='p-6'>
            <MoodHistoryPanel isDarkMode={isDarkMode} />
          </div>
        </div>
        </>
        )}
      </main>
    </div>
  );
};

export default DashboardSimple;
