import AcceptedChoice from '../components/AcceptedChoice';
import { useAiPermission } from '../hooks/useAiPermission';
import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import LogoutModal from '../components/LogoutModal';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { useMood } from '../hooks/useMood';
import { moodAnalyzerAgent } from '../services/specializedAgents';
import type { MoodAnalysisResult } from '../types/ai';
import { prepareMoodAnalysis } from '../utils/moodAnalysisPayload';
import { AI_CONSENT_VERSION } from '../utils/legalVersions';
import { hasCurrentSensitiveSelfReportConsent } from '../services/sensitiveDataConsentService';
import Logo from '../components/Logo';
import { logSanitizedClientError } from '../utils/safeClientLog';

const MoodFlowSimple: React.FC = () => {
  const { logout, user } = useAuth();
  const { isDarkMode, toggleDarkMode } = useTheme();
  const { createMoodLog } = useMood();
  const [isLoaded, setIsLoaded] = useState(false);
  const [currentMood, setCurrentMood] = useState<number | null>(null);
  const [feelings, setFeelings] = useState('');
  const [activities, setActivities] = useState<string[]>([]);
  const [emotions, setEmotions] = useState<string[]>([]);
  const [energy, setEnergy] = useState(5);
  const [stress, setStress] = useState(5);
  const [sleep, setSleep] = useState(5);
  const [loading, setLoading] = useState(false);
  const [step, setStep] = useState(1); // 1: mood selection, 2: feelings description, 3: additional details, 4: analysis
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [logoutLoading, setLogoutLoading] = useState(false);
  const [showAnalysis, setShowAnalysis] = useState(false);
  const [moodData, setMoodData] = useState<any>(null);
  const [aiAnalysis, setAiAnalysis] = useState<MoodAnalysisResult | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [aiDataConsent, setAiDataConsent] = useAiPermission('mood');
  const [sensitiveConsentStatus, setSensitiveConsentStatus] = useState<'checking' | 'allowed' | 'missing' | 'error'>('checking');

  const refreshSensitiveConsent = async () => {
    setSensitiveConsentStatus('checking');
    try {
      setSensitiveConsentStatus(await hasCurrentSensitiveSelfReportConsent() ? 'allowed' : 'missing');
    } catch {
      setSensitiveConsentStatus('error');
    }
  };

  useEffect(() => {
    void refreshSensitiveConsent();
  }, [user?.uid]);

  const navigate = useNavigate();

  const moodEmojis = ['😢', '😔', '😐', '🙂', '😊', '😄', '🤩', '🥰', '😍', '🌟'];
  const moodLabels = ['Muy mal', 'Mal', 'Regular', 'Bien', 'Muy bien', 'Excelente', 'Fantástico', 'Increíble', 'Perfecto', 'Épico'];

  const activityOptions = [
    'Ejercicio',
    'Trabajo',
    'Estudio',
    'Socializar',
    'Descansar',
    'Cocinar',
    'Leer',
    'Ver películas',
    'Música',
    'Pasear',
    'Meditar',
    'Jugar',
    'Compras',
    'Limpieza',
    'Otro',
  ];

  const emotionOptions = [
    'Felicidad',
    'Tristeza',
    'Ansiedad',
    'Enojo',
    'Miedo',
    'Calma',
    'Excitación',
    'Frustración',
    'Gratitud',
    'Soledad',
    'Amor',
    'Esperanza',
    'Desesperación',
    'Orgullo',
    'Vergüenza',
  ];

  useEffect(() => {
    setIsLoaded(true);
  }, []);

  const handleMoodSelect = (mood: number) => {
    setCurrentMood(mood);
    setStep(2);
  };

  const handleFeelingsSubmit = () => {
    setStep(3);
  };

  const handleAdditionalDetailsSubmit = () => {
    setStep(4);
  };

  const handleSubmit = async () => {
    if (!currentMood) return;

    setLoading(true);
    try {
      const moodLogData = {
        mood: currentMood,
        notes: feelings,
        activities,
        emotions,
        energy,
        stress,
        sleep,
      };

      const result = await createMoodLog(moodLogData);
      setMoodData(result);
      setAiAnalysis(null);
      setShowAnalysis(true);
      toast.success('Estado de ánimo guardado.');
    } catch (error) {
      logSanitizedClientError('Mood check-in save failed', error);
      toast.error(error instanceof Error ? error.message : 'No se pudo guardar el estado de ánimo.');
    } finally {
      setLoading(false);
    }
  };

  const handleAnalyzeMood = async () => {
    if (!aiDataConsent) {
      toast.error('Confirma el envío de estos datos antes de solicitar el análisis.');
      return;
    }
    if (currentMood === null || !moodData) return;

    setAnalyzing(true);
    try {
      const response = await moodAnalyzerAgent.analyzeMood(prepareMoodAnalysis([{
          mood: currentMood,
          energy,
          stress,
          sleep,
          activities,
          emotions,
          notes: feelings,
          createdAt: new Date().toISOString(),
        }], 'registro actual').moodData, AI_CONSENT_VERSION);
      setAiAnalysis({
        summary: response.summary,
        insights: response.insights,
        recommendations: response.recommendations,
        textualAnalysis: {
          title: 'Reflexión sobre tu registro',
          description: response.summary,
          insights: response.insights,
          recommendations: [...response.recommendations, ...response.nextSteps],
        },
      });
      toast.success('Reflexión generada.');
    } catch (error) {
      logSanitizedClientError('Mood analysis request failed', error);
      toast.error(error instanceof Error ? error.message : 'No se pudo generar el análisis.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleLogout = async () => {
    setLogoutLoading(true);
    try {
      await logout();
      navigate('/');
    } catch (error) {
      logSanitizedClientError('Mood flow sign-out failed', error);
    } finally {
      setLogoutLoading(false);
      setShowLogoutModal(false);
    }
  };

  const handleBackToDashboard = () => {
    navigate('/dashboard');
  };

  const toggleActivity = (activity: string) => {
    setActivities((prev) => (prev.includes(activity) ? prev.filter((a) => a !== activity) : [...prev, activity]));
  };

  const toggleEmotion = (emotion: string) => {
    setEmotions((prev) => (prev.includes(emotion) ? prev.filter((e) => e !== emotion) : [...prev, emotion]));
  };

  if (!isLoaded) {
    return (
      <div className={`min-h-screen flex items-center justify-center mood-canvas`}>
        <div className='flex flex-col items-center space-y-4'>
          <div className='animate-spin rounded-full h-12 w-12 border-b-2 border-[var(--editorial-control)]'></div>
          <p className={`text-lg font-medium ${isDarkMode ? 'text-gray-300' : 'text-gray-600'}`}>Cargando...</p>
        </div>
      </div>
    );
  }

  if (sensitiveConsentStatus === 'checking') {
    return <div className='min-h-screen flex items-center justify-center text-gray-600'>Comprobando autorización…</div>;
  }

  if (sensitiveConsentStatus !== 'allowed') {
    return (
      <main className='min-h-screen mood-canvas px-5 py-12'>
        <section className='mx-auto max-w-xl rounded-2xl bg-white p-7 shadow-sm dark:bg-gray-900'>
          <Logo size='sm' />
          <h1 className='mt-6 text-2xl font-bold text-gray-900 dark:text-white'>Antes de registrar tu ánimo</h1>
          <p className='mt-3 text-sm leading-6 text-gray-700 dark:text-gray-300'>Guardar registros requiere una autorización opcional separada. Puedes leer los detalles, decidir y retirarla más adelante desde Ajustes.</p>
          {sensitiveConsentStatus === 'error' && <p role='alert' className='mt-3 text-sm text-red-700'>No pudimos comprobar el estado. Comprueba tu conexión e inténtalo otra vez.</p>}
          <div className='mt-6 flex flex-wrap gap-3'>
            <button type='button' onClick={() => navigate('/sensitive-data-consent', { state: { returnTo: '/mood-flow' } })} className='rounded-lg bg-[var(--mood-action)] px-4 py-2.5 text-sm font-semibold text-white'>Revisar autorización</button>
            {sensitiveConsentStatus === 'error' && <button type='button' onClick={() => void refreshSensitiveConsent()} className='rounded-lg border px-4 py-2.5 text-sm'>Reintentar</button>}
            <button type='button' onClick={() => navigate('/dashboard')} className='rounded-lg border px-4 py-2.5 text-sm text-gray-700 dark:text-gray-200'>Volver</button>
          </div>
        </section>
      </main>
    );
  }

  return (
    <div className={`min-h-screen mood-canvas`}>

      {/* Header */}
      <header
        className={`${isDarkMode ? 'bg-gray-800' : 'bg-white'} shadow-sm border-b ${
          isDarkMode ? 'border-gray-700' : 'border-gray-200'
        }`}
      >
        <div className='max-w-4xl mx-auto px-4 sm:px-6 lg:px-8'>
          <div className='flex justify-between items-center h-16'>
            <div className='flex items-center'>
              <Logo size="sm" />
            </div>

            <div className='flex items-center space-x-2 sm:space-x-4'>
              {/* Modo oscuro */}
              <button
                onClick={toggleDarkMode}
                aria-label={isDarkMode ? 'Activar modo claro' : 'Activar modo oscuro'}
                className={`touch-target rounded-lg p-2 ${
                  isDarkMode ? 'text-[var(--book-accent)] hover:bg-gray-700' : 'text-gray-600 hover:bg-gray-100'
                }`}
              >
                {isDarkMode ? '☀️' : '🌙'}
              </button>

              {/* Volver al Dashboard */}
              <button
                onClick={() => navigate('/dashboard')}
                className={`px-2 sm:px-4 py-2 rounded-lg font-medium transition-colors text-sm sm:text-base ${
                  isDarkMode 
                    ? 'bg-[var(--mood-action)] hover:bg-[var(--mood-action)] text-white'
                    : 'bg-[var(--mood-action)] hover:bg-[var(--mood-action)] text-white'
                }`}
              >
                <span>← Volver al tablero</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Progress Indicator */}
      <div className='max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-4'>
        <div className='flex items-center justify-center gap-1 sm:gap-4'>
          {[1, 2, 3, 4].map((stepNumber) => (
            <div key={stepNumber} className='flex items-center'>
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium ${
                  step >= stepNumber
                    ? 'bg-[var(--mood-action)] text-white'
                    : isDarkMode
                    ? 'bg-gray-700 text-gray-400'
                    : 'bg-gray-200 text-gray-500'
                }`}
              >
                {stepNumber}
              </div>
              {stepNumber < 4 && (
                <div
                  className={`mx-1 h-1 w-5 sm:mx-2 sm:w-12 ${
                    step > stepNumber ? 'bg-[var(--mood-action)]' : isDarkMode ? 'bg-gray-700' : 'bg-gray-200'
                  }`}
                />
              )}
            </div>
          ))}
        </div>
        <div className='text-center mt-2'>
          <p className={`text-sm ${isDarkMode ? 'text-gray-400' : 'text-gray-600'}`}>
            {step === 1 && 'Selecciona tu estado de ánimo'}
            {step === 2 && 'Describe tus sentimientos'}
            {step === 3 && 'Detalles adicionales'}
            {step === 4 && 'Análisis completo'}
          </p>
        </div>
      </div>

      {/* Main Content */}
      <main className='diary-page diary-flow'>
        {/* Step 1: Mood Selection */}
        {step === 1 && (
          <div className={`${isDarkMode ? 'bg-gray-800' : 'bg-white'} rounded-2xl shadow-xl p-8 border ${isDarkMode ? 'border-gray-700' : 'border-gray-200'}`}>
            <div className="text-center mb-8">
              <div className={`w-16 h-16 mx-auto mb-4 rounded-full flex items-center justify-center ${isDarkMode ? 'bg-[var(--mood-action)]' : 'bg-[var(--editorial-panel)]'}`}>
                <span className="text-2xl">😊</span>
              </div>
              <h2 className={`text-3xl font-bold ${isDarkMode ? 'text-white' : 'text-gray-900'} mb-2`}>
                ¿Cómo te sientes hoy?
              </h2>
              <p className={`text-lg ${isDarkMode ? 'text-gray-300' : 'text-gray-600'}`}>
                Selecciona tu estado de ánimo actual
              </p>
            </div>
            
            <div className='diary-mood-choices' role='group' aria-label='Estados de ánimo'>
              {moodEmojis.map((emoji, index) => (
                <button
                  key={index}
                  aria-pressed={currentMood === index + 1}
                  onClick={() => handleMoodSelect(index + 1)}
                  className={`diary-mood-choice ${
                    currentMood === index + 1
                      ? 'diary-mood-choice-selected'
                      : isDarkMode
                      ? 'border-gray-600 hover:border-[var(--editorial-control)] hover:bg-gray-700 hover:shadow-md'
                      : 'border-gray-200 hover:border-[var(--editorial-control)] hover:bg-gray-50 hover:shadow-md'
                  }`}
                >
                  <div className='text-xl'>{emoji}</div>
                  <div className={`text-sm font-medium leading-tight ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                    {moodLabels[index]}
                  </div>
                  <div className={`ms-auto text-xs font-semibold ${isDarkMode ? 'text-[var(--book-accent)]' : 'text-[var(--book-accent)]'}`}>
                    {index + 1}/10
                  </div>
                </button>
              ))}
            </div>
            
            {currentMood && (
              <div className={`text-center p-4 rounded-lg ${isDarkMode ? 'bg-[var(--editorial-panel)] border border-[var(--editorial-control)]' : 'bg-[var(--editorial-panel)] border border-[var(--editorial-control)]'}`}>
                <p className={`text-lg font-semibold ${isDarkMode ? 'text-[var(--book-accent)]' : 'text-[var(--book-accent)]'}`}>
                  Seleccionaste: {moodLabels[currentMood - 1]} ({currentMood}/10)
                </p>
                <p className={`text-sm ${isDarkMode ? 'text-[var(--book-accent)]' : 'text-[var(--book-accent)]'}`}>
                  ¡Perfecto! Ahora vamos a conocer más detalles
                </p>
              </div>
            )}
          </div>
        )}

        {/* Step 2: Feelings Description */}
        {step === 2 && (
          <div className={`${isDarkMode ? 'bg-gray-800' : 'bg-white'} rounded-xl shadow-sm p-8`}>
            <h2 className={`text-2xl font-bold text-center ${isDarkMode ? 'text-white' : 'text-gray-900'} mb-8`}>
              ¿Qué quieres recordar de este momento?
            </h2>
            <div className='space-y-6'>
              <div>
                <label htmlFor='mood-note' className={`block text-sm font-medium ${isDarkMode ? 'text-gray-300' : 'text-gray-700'} mb-2`}>
                  Una frase, si quieres
                </label>
                <textarea
                  id='mood-note'
                  value={feelings}
                  onChange={(e) => setFeelings(e.target.value)}
                  maxLength={5000}
                  placeholder='Escribe aquí cómo te sientes, qué pensamientos tienes, qué te preocupa o qué te hace feliz...'
                  className={`w-full h-32 p-4 rounded-lg border ${
                    isDarkMode
                      ? 'bg-gray-700 border-gray-600 text-white placeholder-gray-400'
                      : 'bg-white border-gray-300 text-gray-900 placeholder-gray-500'
                  } focus:ring-2 focus:ring-[var(--editorial-control)] focus:border-transparent`}
                />
              </div>
              <div className='flex justify-between'>
                <button
                  onClick={() => setStep(1)}
                  className={`px-6 py-3 rounded-lg font-medium ${
                    isDarkMode
                      ? 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                      : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
                  }`}
                >
                  ← Atrás
                </button>
                <button
                  onClick={handleFeelingsSubmit}
                  className='btn-primary'
                >
                  Continuar →
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Step 3: Additional Details */}
        {step === 3 && (
          <div className={`${isDarkMode ? 'bg-gray-800' : 'bg-white'} rounded-xl shadow-sm p-8`}>
            <h2 className={`text-2xl font-bold text-center ${isDarkMode ? 'text-white' : 'text-gray-900'} mb-8`}>
              Detalles adicionales
            </h2>
            <div className='space-y-8'>
              {/* Activities */}
              <div>
                <label className={`block text-sm font-medium ${isDarkMode ? 'text-gray-300' : 'text-gray-700'} mb-4`}>
                  ¿Qué actividades realizaste hoy?
                </label>
                <div className='grid grid-cols-3 sm:grid-cols-5 gap-3'>
                  {activityOptions.map((activity) => (
                    <button
                      key={activity}
                      onClick={() => toggleActivity(activity)}
                      className={`p-3 rounded-lg text-sm font-medium transition-all ${
                        activities.includes(activity)
                          ? 'bg-[var(--mood-action)] text-white'
                          : isDarkMode
                          ? 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                          : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                      }`}
                    >
                      {activity}
                    </button>
                  ))}
                </div>
              </div>

              {/* Emotions */}
              <div>
                <label className={`block text-sm font-medium ${isDarkMode ? 'text-gray-300' : 'text-gray-700'} mb-4`}>
                  ¿Qué emociones experimentaste?
                </label>
                <div className='grid grid-cols-3 sm:grid-cols-5 gap-3'>
                  {emotionOptions.map((emotion) => (
                    <button
                      key={emotion}
                      onClick={() => toggleEmotion(emotion)}
                      className={`p-3 rounded-lg text-sm font-medium transition-all ${
                        emotions.includes(emotion)
                          ? 'bg-[var(--mood-action)] text-white'
                          : isDarkMode
                          ? 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                          : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                      }`}
                    >
                      {emotion}
                    </button>
                  ))}
                </div>
              </div>

              {/* Energy, Stress, Sleep */}
              <div className='grid grid-cols-1 md:grid-cols-3 gap-6'>
                <div>
                  <label className={`block text-sm font-medium ${isDarkMode ? 'text-gray-300' : 'text-gray-700'} mb-2`}>
                    Energía (1-10)
                  </label>
                  <input
                    type='range'
                    min='1'
                    max='10'
                    value={energy}
                    onChange={(e) => setEnergy(Number(e.target.value))}
                    className='w-full'
                  />
                  <div className='text-center mt-1'>
                    <span className={`text-lg font-bold ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>{energy}</span>
                  </div>
                </div>

                <div>
                  <label className={`block text-sm font-medium ${isDarkMode ? 'text-gray-300' : 'text-gray-700'} mb-2`}>
                    Estrés (1-10)
                  </label>
                  <input
                    type='range'
                    min='1'
                    max='10'
                    value={stress}
                    onChange={(e) => setStress(Number(e.target.value))}
                    className='w-full'
                  />
                  <div className='text-center mt-1'>
                    <span className={`text-lg font-bold ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>{stress}</span>
                  </div>
                </div>

                <div>
                  <label className={`block text-sm font-medium ${isDarkMode ? 'text-gray-300' : 'text-gray-700'} mb-2`}>
                    Calidad del sueño (1-10)
                  </label>
                  <input
                    type='range'
                    min='1'
                    max='10'
                    value={sleep}
                    onChange={(e) => setSleep(Number(e.target.value))}
                    className='w-full'
                  />
                  <div className='text-center mt-1'>
                    <span className={`text-lg font-bold ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>{sleep}</span>
                  </div>
                </div>
              </div>

              <div className='flex justify-between'>
                <button
                  onClick={() => setStep(2)}
                  className={`px-6 py-3 rounded-lg font-medium ${
                    isDarkMode
                      ? 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                      : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
                  }`}
                >
                  ← Atrás
                </button>
                <button
                  onClick={handleAdditionalDetailsSubmit}
                  className='px-6 py-3 rounded-lg font-medium bg-[var(--mood-action)] text-white hover:bg-[var(--mood-action)]'
                >
                  Continuar →
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Step 4: Analysis */}
        {step === 4 && (
          <div className={`${isDarkMode ? 'bg-gray-800' : 'bg-white'} rounded-xl shadow-sm p-8`}>
            <h2 className={`text-2xl font-bold text-center ${isDarkMode ? 'text-white' : 'text-gray-900'} mb-8`}>
              Análisis de tu estado de ánimo
            </h2>
            <div className='space-y-6'>
              <div className={`p-6 rounded-lg ${isDarkMode ? 'bg-gray-700' : 'bg-gray-50'}`}>
                <h3 className={`text-lg font-semibold ${isDarkMode ? 'text-white' : 'text-gray-900'} mb-4`}>
                  Resumen de tu registro
                </h3>
                <div className='grid grid-cols-1 md:grid-cols-2 gap-4'>
                  <div>
                    <p className={`text-sm ${isDarkMode ? 'text-gray-300' : 'text-gray-600'}`}>
                      Estado de ánimo: <span className='font-medium'>{moodLabels[currentMood! - 1]}</span>
                    </p>
                    <p className={`text-sm ${isDarkMode ? 'text-gray-300' : 'text-gray-600'}`}>
                      Energía: <span className='font-medium'>{energy}/10</span>
                    </p>
                    <p className={`text-sm ${isDarkMode ? 'text-gray-300' : 'text-gray-600'}`}>
                      Estrés: <span className='font-medium'>{stress}/10</span>
                    </p>
                  </div>
                  <div>
                    <p className={`text-sm ${isDarkMode ? 'text-gray-300' : 'text-gray-600'}`}>
                      Sueño: <span className='font-medium'>{sleep}/10</span>
                    </p>
                    <p className={`text-sm ${isDarkMode ? 'text-gray-300' : 'text-gray-600'}`}>
                      Actividades: <span className='font-medium'>{activities.length}</span>
                    </p>
                    <p className={`text-sm ${isDarkMode ? 'text-gray-300' : 'text-gray-600'}`}>
                      Emociones: <span className='font-medium'>{emotions.length}</span>
                    </p>
                  </div>
                </div>
              </div>

              <div className='flex justify-between'>
                <button
                  onClick={() => setStep(3)}
                  className={`px-6 py-3 rounded-lg font-medium ${
                    isDarkMode
                      ? 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                      : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
                  }`}
                >
                  ← Atrás
                </button>
                <button
                  onClick={handleSubmit}
                  disabled={loading}
                  className={`px-6 py-3 rounded-lg font-medium ${
                    loading ? 'bg-gray-400 cursor-not-allowed' : 'bg-[var(--mood-action)] text-white hover:bg-[var(--mood-action)]'
                  }`}
                >
                  {loading ? 'Guardando...' : 'Guardar registro'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Analysis Panel */}
        {showAnalysis && moodData && (
          <div
            className={`${isDarkMode ? 'bg-gray-800' : 'bg-white'} rounded-lg p-6 shadow-sm border ${
              isDarkMode ? 'border-gray-700' : 'border-gray-200'
            }`}
          >
            <h3 className={`text-lg font-semibold mb-4 ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
              ✅ Mood Log Guardado Exitosamente
            </h3>

            <div className='space-y-4'>
              <div
                className={`p-4 rounded-lg ${isDarkMode ? 'bg-[var(--editorial-panel)]' : 'bg-[var(--editorial-panel)]'} border ${
                  isDarkMode ? 'border-[var(--editorial-control)]' : 'border-[var(--editorial-control)]'
                }`}
              >
                <h4 className={`font-medium ${isDarkMode ? 'text-[var(--book-accent)]' : 'text-[var(--book-accent)]'}`}>
                  📊 Análisis de tu Estado de Ánimo
                </h4>
                <div className='mt-2 space-y-2'>
                  <p className={`text-sm ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                    <strong>Estado:</strong> {moodLabels[currentMood! - 1]} ({currentMood}/10)
                  </p>
                  <p className={`text-sm ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                    <strong>Energía:</strong> {energy}/10 {energy >= 7 ? '🔋' : energy >= 4 ? '⚡' : '🔋'}
                  </p>
                  <p className={`text-sm ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                    <strong>Estrés:</strong> {stress}/10 {stress <= 3 ? '😌' : stress <= 6 ? '😐' : '😰'}
                  </p>
                  <p className={`text-sm ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                    <strong>Sueño:</strong> {sleep}/10 {sleep >= 7 ? '😴' : sleep >= 4 ? '😑' : '😵'}
                  </p>
                </div>
              </div>

              {aiDataConsent ? <AcceptedChoice label="Permiso de Groq marcado" onUndo={() => setAiDataConsent(false)} /> : (
<label className='flex items-start gap-2 text-sm text-gray-600 dark:text-gray-300'>
                <input
                  type='checkbox'
                  checked={aiDataConsent}
                  onChange={(event) => setAiDataConsent(event.target.checked)}
                  className='mt-1'
                />
                <span>Si solicito una reflexión, autorizo enviar a Groq mis datos de estado de ánimo, medidas, actividades, emociones y notas, que pueden revelar datos sensibles de salud. Puedo guardar el registro sin solicitar IA. Este permiso se recuerda en este dispositivo.</span>
              </label>
              )}
              {!aiAnalysis && (
                <button
                  type='button'
                  onClick={handleAnalyzeMood}
                  disabled={analyzing || !aiDataConsent}
                  className='px-4 py-2 rounded-lg bg-[var(--mood-action)] text-white hover:bg-[var(--mood-action)] disabled:opacity-50'
                >
                  {analyzing ? 'Analizando...' : 'Solicitar reflexión con IA'}
                </button>
              )}

              {/* Análisis 3: Análisis de Reflexión Personal (Texto) */}
              {aiAnalysis?.textualAnalysis && (
                <div
                  className={`p-4 rounded-lg ${isDarkMode ? 'bg-[var(--editorial-panel)]' : 'bg-[var(--editorial-panel)]'} border ${
                    isDarkMode ? 'border-[var(--editorial-control)]' : 'border-[var(--editorial-control)]'
                  }`}
                >
                  <h4 className={`font-semibold text-base mb-2 ${isDarkMode ? 'text-[var(--book-accent)]' : 'text-[var(--book-accent)]'}`}>
                    📝 {aiAnalysis.textualAnalysis.title}
                  </h4>
                  <p className={`text-sm mb-3 ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                    {aiAnalysis.textualAnalysis.description}
                  </p>
                  
                  {/* Insights */}
                  {aiAnalysis.textualAnalysis.insights.length > 0 && (
                    <div className="mb-3">
                      <h5 className={`font-medium text-sm mb-2 ${isDarkMode ? 'text-[var(--book-accent)]' : 'text-[var(--book-accent)]'}`}>
                        Insights:
                      </h5>
                      <div className="space-y-1">
                        {aiAnalysis.textualAnalysis.insights.map((insight, index) => (
                          <div key={index} className={`p-2 rounded ${isDarkMode ? 'bg-gray-700/50' : 'bg-white'} border-l-2 border-[var(--editorial-control)]`}>
                            <p className={`text-xs ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                              💡 {insight}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Recomendaciones */}
                  {aiAnalysis.textualAnalysis.recommendations.length > 0 && (
                    <div>
                      <h5 className={`font-medium text-sm mb-2 ${isDarkMode ? 'text-[var(--book-accent)]' : 'text-[var(--book-accent)]'}`}>
                        Recomendaciones:
                      </h5>
                      <div className="space-y-1">
                        {aiAnalysis.textualAnalysis.recommendations.map((recommendation, index) => (
                          <div key={index} className={`p-2 rounded ${isDarkMode ? 'bg-gray-700/50' : 'bg-white'} border-l-2 border-[var(--editorial-control)]`}>
                            <p className={`text-xs ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                              → {recommendation}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Recomendaciones generales (si no hay análisis específicos) */}
              {analyzing && (
                <div
                  className={`p-4 rounded-lg ${isDarkMode ? 'bg-[var(--editorial-panel)]' : 'bg-[var(--editorial-panel)]'} border ${
                    isDarkMode ? 'border-[var(--editorial-control)]' : 'border-[var(--editorial-control)]'
                  }`}
                >
                  <div className="flex items-center space-x-2">
                    <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-[var(--editorial-control)]"></div>
                    <p className={`text-sm ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                      Generando análisis personalizados...
                    </p>
                  </div>
                </div>
              )}

              {/* Fallback si no hay análisis pero hay recomendaciones generales */}

              <div className='flex justify-center pt-4'>
                <button
                  onClick={handleBackToDashboard}
                  className='px-6 py-3 editorial-solid text-white rounded-lg hover:scale-105 transition-transform duration-200 font-medium'
                >
                  🏠 Ir al tablero
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Logout Modal */}
      {showLogoutModal && (
        <LogoutModal
          isOpen={showLogoutModal}
          onConfirm={handleLogout}
          onClose={() => setShowLogoutModal(false)}
          loading={logoutLoading}
          isDarkMode={isDarkMode}
        />
      )}
    </div>
  );
};

export default MoodFlowSimple;
