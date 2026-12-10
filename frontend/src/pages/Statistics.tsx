import AcceptedChoice from '../components/AcceptedChoice';
import { useAiPermission } from '../hooks/useAiPermission';
import {
  Activity,
  AlertTriangle,
  Award,
  CheckCircle,
  Clock,
  Download,
  Heart,
  Info,
  Minus,
  Target,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { toast } from 'react-hot-toast';
import Header from '../components/Header';
import { useAuth } from '../contexts/AuthContext';
import { useJournal } from '../hooks/useJournal';
import { useMood } from '../hooks/useMood';
import { MoodAnalysisResult, moodAnalyzerAgent } from '../services/specializedAgents';
import { getMoodLogsByDateRange } from '../services/moodLogService';
import { AI_CONSENT_VERSION } from '../utils/legalVersions';
import { GROQ_RETENTION_DISCLOSURE } from '../utils/aiProviderDisclosure';
import { createStatisticsPdf, loadStatisticsPdfLogo } from '../services/statisticsPdfService';
import { MoodLog } from '../types';
import { prepareMoodAnalysis } from '../utils/moodAnalysisPayload';
import { toDate } from '../utils/moodMetrics';
import { logSanitizedClientError } from '../utils/safeClientLog';
import logoUrl from '../assets/Logo_Mood_log_app.png';

const Statistics: React.FC = () => {
  const { user } = useAuth();
  const { moodLogs, loading, error, getMoodTrend, getMoodStreak } = useMood();
  const { entries: journalEntries } = useJournal(user?.uid || '');
  const [timeRange, setTimeRange] = useState<'week' | 'month' | 'year'>('month');
  const [periodLogs, setPeriodLogs] = useState<MoodLog[]>([]);
  const [periodLoading, setPeriodLoading] = useState(true);
  const [periodError, setPeriodError] = useState<string | null>(null);
  const [aiAnalysis, setAiAnalysis] = useState<MoodAnalysisResult | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [aiDataConsent, setAiDataConsent] = useAiPermission('statistics');
  const [exportingPdf, setExportingPdf] = useState(false);

  const analysisRequest = useRef(0);

  useLayoutEffect(() => {
    analysisRequest.current += 1;
    setAiAnalysis(null);
    setAnalysisError(null);
    setAnalyzing(false);
    return () => { analysisRequest.current += 1; };
  }, [timeRange, user?.uid, aiDataConsent]);

  // Función para exportar estadísticas como PDF
  const exportStatistics = async () => {
    if (periodError) {
      toast.error('No se puede generar el reporte mientras haya un error al cargar los datos.');
      return;
    }

    setExportingPdf(true);
    try {
      const periodMoodLogs = getLogsInPeriod();
      const { startDate, endDate } = getPeriodData();
      const logo = await loadStatisticsPdfLogo(logoUrl);
      const doc = createStatisticsPdf({
        periodLabel: timeRange === 'week' ? 'Semana' : timeRange === 'month' ? 'Mes' : 'Año',
        periodStart: startDate,
        periodEnd: endDate,
        generatedAt: new Date(),
        userName: user?.displayName ?? undefined,
        averageMood: periodStats.averageMood,
        streak: periodStats.streak,
        trend: getTrendText(periodStats.trend),
        journalEntries: periodStats.journalEntries,
        logs: periodMoodLogs,
        analysis: aiAnalysis,
      }, logo);
      const now = new Date();
      const localDate = [
        now.getFullYear(),
        String(now.getMonth() + 1).padStart(2, '0'),
        String(now.getDate()).padStart(2, '0'),
      ].join('-');
      doc.save(`mood-log-reporte-${timeRange}-${localDate}.pdf`);

      toast.success('Reporte PDF generado exitosamente');
    } catch (error) {
      logSanitizedClientError('Statistics PDF generation failed', error);
      toast.error(error instanceof Error ? error.message : 'Error al generar el reporte PDF');
    } finally {
      setExportingPdf(false);
    }
  };

  // Formato colombiano para fechas y horas
  const formatDateColombian = (date: Date) => {
    return date.toLocaleDateString('es-CO', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  };

  const formatTimeColombian = (date: Date) => {
    return date.toLocaleTimeString('es-CO', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  };

  // Obtener datos del período seleccionado
  const getPeriodData = () => {
    const now = new Date();
    let startDate: Date;

    switch (timeRange) {
      case 'week':
        // Lunes de esta semana
        const monday = new Date(now);
        monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
        monday.setHours(0, 0, 0, 0);
        startDate = monday;
        break;
      case 'month':
        startDate = new Date(now.getFullYear(), now.getMonth(), 1);
        break;
      case 'year':
        startDate = new Date(now.getFullYear(), 0, 1);
        break;
      default:
        startDate = new Date(now.getFullYear(), now.getMonth(), 1);
    }

    return { startDate, endDate: now };
  };

  useEffect(() => {
    if (!user?.uid) {
      setPeriodLogs([]);
      setPeriodLoading(false);
      return;
    }

    let isCurrent = true;
    const { startDate, endDate } = getPeriodData();
    setPeriodLoading(true);
    setPeriodError(null);

    getMoodLogsByDateRange(user.uid, startDate, endDate)
      .then((logs) => {
        if (isCurrent) setPeriodLogs(logs);
      })
      .catch((loadError: unknown) => {
        if (!isCurrent) return;
        setPeriodError(loadError instanceof Error ? loadError.message : 'No se pudieron cargar los registros del período.');
      })
      .finally(() => {
        if (isCurrent) setPeriodLoading(false);
      });

    return () => {
      isCurrent = false;
    };
  }, [timeRange, user?.uid]);

  const generateAIAnalysis = async () => {
    if (!aiDataConsent) {
      toast.error('Confirma el envío de estos datos antes de solicitar el análisis.');
      return;
    }

    if (periodLoading || periodError || analyzing) return;

    if (periodLogs.length === 0) {
      toast.error('No hay registros de ánimo en este período para analizar.');
      return;
    }

    const request = ++analysisRequest.current;
    setAnalysisError(null);
    setAnalyzing(true);
    try {
      const preparedAnalysis = prepareMoodAnalysis(periodLogs, timeRange);
      const analysis = await moodAnalyzerAgent.analyzeMood(preparedAnalysis.moodData, AI_CONSENT_VERSION);
      if (request !== analysisRequest.current) return;
      setAiAnalysis(analysis);
      const countMessage = preparedAnalysis.includedCount < preparedAnalysis.totalCount
        ? ` (${preparedAnalysis.includedCount} de ${preparedAnalysis.totalCount} registros más recientes)`
        : '';
      toast.success(`Análisis generado${countMessage}.`);
    } catch (error) {
      if (request !== analysisRequest.current) return;
      logSanitizedClientError('Mood analysis request failed', error);
      const message = error instanceof Error ? error.message : 'No se pudo generar el análisis.';
      setAnalysisError(message);
      toast.error(message);
    } finally {
      if (request === analysisRequest.current) setAnalyzing(false);
    }
  };

  const getLogsInPeriod = () => periodLogs;

  // Estadísticas del período
  const periodStats = {
    totalMoodLogs: periodLogs.length,
    averageMood: periodLogs.length
      ? periodLogs.reduce((sum, log) => sum + log.mood, 0) / periodLogs.length
      : 0,
    streak: getMoodStreak(),
    trend: getMoodTrend(),
    journalEntries: journalEntries.filter((entry) => {
      const entryDate = new Date(entry.date);
      const { startDate, endDate } = getPeriodData();
      return entryDate >= startDate && entryDate <= endDate;
    }).length,
  };

  const getTrendIcon = (trend: string) => {
    switch (trend) {
      case 'improving':
        return <TrendingUp className='w-5 h-5 text-[var(--book-accent)]' />;
      case 'declining':
        return <TrendingDown className='w-5 h-5 text-red-500' />;
      default:
        return <Minus className='w-5 h-5 text-gray-500' />;
    }
  };

  const getTrendText = (trend: string) => {
    switch (trend) {
      case 'improving':
        return 'Mejorando';
      case 'declining':
        return 'Declinando';
      default:
        return 'Estable';
    }
  };

  const getTrendColor = (trend: string) => {
    switch (trend) {
      case 'improving':
        return 'text-[var(--book-accent)] bg-[var(--editorial-panel)] border-[var(--editorial-control)]';
      case 'declining':
        return 'text-red-600 bg-red-50 border-red-200';
      default:
        return 'text-gray-600 bg-gray-50 border-gray-200';
    }
  };

  const getMoodLevel = (mood: number) => {
    if (mood >= 8) return { level: 'Excelente', color: 'text-[var(--book-accent)]', icon: '😊' };
    if (mood >= 6) return { level: 'Bueno', color: 'text-[var(--book-accent)]', icon: '😌' };
    if (mood >= 4) return { level: 'Regular', color: 'text-[var(--book-accent)]', icon: '😐' };
    if (mood >= 2) return { level: 'Bajo', color: 'text-[var(--book-accent)]', icon: '😔' };
    return { level: 'Muy Bajo', color: 'text-red-600', icon: '😢' };
  };

  const moodLevel = getMoodLevel(periodStats.averageMood);

  if (loading || periodLoading) {
    return (
      <div className='min-h-screen mood-canvas flex items-center justify-center'>
        <div className='text-center'>
          <div className='animate-spin rounded-full h-12 w-12 border-b-2 border-[var(--editorial-control)] mx-auto mb-4'></div>
          <p className='text-gray-600'>Cargando estadísticas...</p>
        </div>
      </div>
    );
  }

  return (
    <div className='min-h-screen mood-canvas'>
      <Header 
        title="Estadísticas de Bienestar"
        subtitle="Análisis de tu progreso emocional"
        backTo="/dashboard"
        backLabel="Volver al Dashboard"
        actions={
          <div className='flex w-full min-w-0 flex-col gap-2 sm:w-auto sm:flex-row sm:items-center sm:gap-3'>
            <div className='grid w-full grid-cols-3 rounded-lg bg-gray-100 p-1 dark:bg-gray-700 sm:w-auto'>
              {(['week', 'month', 'year'] as const).map((range) => (
                <button
                  key={range}
                  onClick={() => setTimeRange(range)}
                  className={`min-h-10 rounded-md px-2 text-xs font-medium transition-colors sm:min-h-9 sm:px-3 sm:text-sm ${
                    timeRange === range 
                      ? 'bg-white dark:bg-gray-600 text-[var(--book-accent)] dark:text-[var(--book-accent)] shadow-sm'
                      : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white'
                  }`}
                >
                  {range === 'week' ? 'Semana' : range === 'month' ? 'Mes' : 'Año'}
                </button>
              ))}
            </div>

            <button 
              onClick={exportStatistics}
              disabled={exportingPdf || periodLoading || Boolean(periodError)}
              className='flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[var(--mood-action)] px-4 text-sm text-white transition-colors hover:bg-[var(--mood-action)] disabled:cursor-not-allowed disabled:opacity-60 sm:min-h-10 sm:w-auto sm:text-base'
            >
              <Download className='w-4 h-4' />
              <span>{exportingPdf ? 'Preparando PDF…' : 'Exportar'}</span>
            </button>
          </div>
        }
      />

      <main className='diary-page diary-trends'>
        {error && (
          <div className='mb-6 rounded-lg border border-red-200 bg-red-50 p-4 text-red-800 dark:border-red-800 dark:bg-red-900/20 dark:text-red-200'>
            No se pudieron cargar todos tus registros: {error}
          </div>
        )}
        {periodError && (
          <div role='alert' className='mb-6 rounded-lg border border-red-200 bg-red-50 p-4 text-red-800 dark:border-red-800 dark:bg-red-900/20 dark:text-red-200'>
            No se pudieron cargar los registros de este período: {periodError}
          </div>
        )}

        {/* Información del Período */}
        <div className='mb-6'>
          <p className='break-words text-sm text-gray-600 dark:text-gray-400'>
            Período: {formatDateColombian(getPeriodData().startDate)} - {formatDateColombian(getPeriodData().endDate)}
          </p>
        </div>

        {/* Métricas Principales */}
        <div className='diary-summary'>
          <div className='rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-800 sm:p-5'>
            <div className='flex items-center justify-between'>
              <div>
                <p className='text-sm font-medium text-gray-600 dark:text-gray-300'>Estado de Ánimo Promedio</p>
                <p className='text-3xl font-bold text-gray-900 dark:text-white'>{periodStats.totalMoodLogs ? periodStats.averageMood.toFixed(1) : '—'}</p>
                <p className={`text-sm font-medium ${periodStats.totalMoodLogs ? moodLevel.color : 'text-gray-500'}`}>
                  {periodStats.totalMoodLogs ? `${moodLevel.icon} ${moodLevel.level}` : 'Sin registros'}
                </p>
              </div>
              <div className='w-12 h-12 bg-[var(--editorial-panel)] dark:bg-[var(--editorial-panel)] rounded-lg flex items-center justify-center'>
                <Heart className='w-6 h-6 text-[var(--book-accent)] dark:text-[var(--book-accent)]' />
              </div>
            </div>
          </div>

          <div className='rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-800 sm:p-5'>
            <div className='flex items-center justify-between'>
              <div>
                <p className='text-sm font-medium text-gray-600 dark:text-gray-300'>Registros de Ánimo</p>
                <p className='text-3xl font-bold text-gray-900 dark:text-white'>{periodStats.totalMoodLogs}</p>
                <p className='text-sm text-gray-500 dark:text-gray-400'>En este período</p>
              </div>
              <div className='w-12 h-12 bg-[var(--editorial-panel)] dark:bg-[var(--editorial-panel)] rounded-lg flex items-center justify-center'>
                <Activity className='w-6 h-6 text-[var(--book-accent)] dark:text-[var(--book-accent)]' />
              </div>
            </div>
          </div>

          <div className='rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-800 sm:p-5'>
            <div className='flex items-center justify-between'>
              <div>
                <p className='text-sm font-medium text-gray-600 dark:text-gray-300'>Racha Actual</p>
                <p className='text-3xl font-bold text-gray-900 dark:text-white'>{periodStats.streak}</p>
                <p className='text-sm text-gray-500 dark:text-gray-400'>Días consecutivos</p>
              </div>
              <div className='w-12 h-12 bg-[var(--editorial-panel)] dark:bg-[var(--editorial-panel)] rounded-lg flex items-center justify-center'>
                <Award className='w-6 h-6 text-[var(--book-accent)] dark:text-[var(--book-accent)]' />
              </div>
            </div>
          </div>

          <div className='rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-800 sm:p-5'>
            <div className='flex items-center justify-between'>
              <div>
                <p className='text-sm font-medium text-gray-600 dark:text-gray-300'>Tendencia</p>
                <div className='flex items-center space-x-2'>
                  {getTrendIcon(periodStats.trend)}
                  <span className={`text-lg font-semibold ${getTrendColor(periodStats.trend).split(' ')[0]}`}>
                    {getTrendText(periodStats.trend)}
                  </span>
                </div>
              </div>
              <div className='w-12 h-12 bg-[var(--editorial-panel)] dark:bg-[var(--editorial-panel)] rounded-lg flex items-center justify-center'>
                <Target className='w-6 h-6 text-[var(--book-accent)] dark:text-[var(--book-accent)]' />
              </div>
            </div>
          </div>
        </div>

        {/* Análisis de IA */}
        <section className='mb-6 rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-800 sm:mb-8 sm:p-6' aria-labelledby='analysis-heading'>
          <div className='mb-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between'>
            <div className='flex min-w-0 items-center gap-3'>
              <div className='flex h-10 w-10 shrink-0 items-center justify-center rounded-xl editorial-solid '>
                <span className='text-lg text-white' aria-hidden='true'>🧠</span>
              </div>
              <div className='min-w-0'>
                <h2 id='analysis-heading' className='text-base font-semibold text-gray-900 dark:text-white sm:text-lg'>Reflexión sobre tu bienestar con IA</h2>
                <p className='text-sm text-gray-600 dark:text-gray-300'>Desde el primer registro puedes reflexionar. Con varios días puedes comparar. No es una evaluación clínica.</p>
              </div>
            </div>

            <button
              onClick={generateAIAnalysis}
              disabled={analyzing || periodLoading || !aiDataConsent || periodLogs.length === 0 || Boolean(periodError)}
              className='flex min-h-11 w-full shrink-0 items-center justify-center gap-2 rounded-lg editorial-solid px-4 py-2 text-sm font-semibold text-white transition   disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto'
            >
              {analyzing ? (
                <span className='h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white' aria-hidden='true' />
              ) : (
                <span aria-hidden='true'>✨</span>
              )}
              <span>{analyzing ? 'Preparando reflexión…' : aiAnalysis ? 'Generar de nuevo' : 'Generar reflexión'}</span>
            </button>
          </div>

          {aiDataConsent ? <AcceptedChoice label="Permiso de Groq marcado" onUndo={() => setAiDataConsent(false)} /> : (
<label className='mb-4 flex cursor-pointer items-start gap-3 rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm leading-5 text-gray-700 dark:border-gray-700 dark:bg-gray-900/50 dark:text-gray-300'>
            <input
              type='checkbox'
              checked={aiDataConsent}
              onChange={(event) => setAiDataConsent(event.target.checked)}
              className='mt-0.5 h-5 w-5 shrink-0 accent-purple-600'
            />
            <span>Autorizo enviar a Groq mis registros de ánimo, energía, estrés, sueño, emociones y actividades de este período; pueden revelar datos sensibles de salud. No se envían fechas, horas ni el texto de mis notas. Si se comparan varios días, Groq recibe solo el orden de los días registrados. El análisis usará como máximo 60 registros recientes. {GROQ_RETENTION_DISCLOSURE} Puedo no solicitarlo. Este permiso se recuerda en este dispositivo.</span>
              </label>
              )}

          {analysisError && (
            <div role='alert' className='mb-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-800 dark:bg-red-900/20 dark:text-red-200'>
              <AlertTriangle className='mt-0.5 h-4 w-4 shrink-0' />
              <p>{analysisError}</p>
            </div>
          )}

          {analyzing ? (
            <div className='rounded-lg bg-[var(--editorial-panel)] px-4 py-10 text-center dark:bg-[var(--editorial-panel)]' role='status' aria-live='polite'>
              <div className='mx-auto mb-4 h-9 w-9 animate-spin rounded-full border-2 border-[var(--editorial-control)] border-t-purple-600 dark:border-[var(--editorial-control)] dark:border-t-purple-300' />
              <p className='font-medium text-gray-800 dark:text-gray-100'>Preparando tu reflexión</p>
              <p className='mt-1 text-sm text-gray-600 dark:text-gray-400'>Estamos organizando los registros del período de forma segura.</p>
            </div>
          ) : aiAnalysis ? (
            <div className='space-y-5 sm:space-y-6'>
              {/* Resumen Principal */}
              {aiAnalysis.summary && (
                <div className='rounded-xl border border-[var(--editorial-control)] editorial-solid p-4 dark:border-[var(--editorial-control)]   sm:p-5'>
                  <h3 className='mb-2 flex items-center font-semibold text-[var(--book-accent)] dark:text-[var(--book-accent)]'>
                    <Info className='w-4 h-4 mr-2' />
                    Para reflexionar
                  </h3>
                  <p className='leading-relaxed text-gray-700 dark:text-gray-200'>{aiAnalysis.summary}</p>
                </div>
              )}

              {/* Patrones Identificados */}
              {aiAnalysis.patterns.length > 0 && (
                <div>
                  <h3 className='mb-3 flex items-center font-semibold text-gray-900 dark:text-white'>
                    <TrendingUp className='w-5 h-5 mr-2 text-[var(--book-accent)]' />
                    Patrones observados
                  </h3>
                  <div className='grid grid-cols-1 gap-3 md:grid-cols-2'>
                    {aiAnalysis.patterns.map((pattern, index) => (
                      <div key={`${index}-${pattern}`} className='rounded-lg border border-[var(--editorial-control)] bg-[var(--editorial-panel)] p-3 dark:border-[var(--editorial-control)] dark:bg-[var(--editorial-panel)]'>
                        <p className='text-sm leading-relaxed text-[var(--book-accent)] dark:text-[var(--book-accent)]'>{pattern}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Insights Clave */}
              {aiAnalysis.insights.length > 0 && (
                <div>
                  <h3 className='mb-3 flex items-center font-semibold text-gray-900 dark:text-white'>
                    <CheckCircle className='w-5 h-5 mr-2 text-[var(--book-accent)]' />
                    Observaciones clave
                  </h3>
                  <div className='space-y-2'>
                    {aiAnalysis.insights.map((insight, index) => (
                      <div
                        key={`${index}-${insight}`}
                        className='flex items-start gap-3 rounded-lg border border-[var(--editorial-control)] bg-[var(--editorial-panel)] p-3 dark:border-[var(--editorial-control)] dark:bg-[var(--editorial-panel)]'
                      >
                        <CheckCircle className='w-4 h-4 text-[var(--book-accent)] mt-0.5 flex-shrink-0' />
                        <p className='text-sm leading-relaxed text-[var(--book-accent)] dark:text-[var(--book-accent)]'>{insight}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Recomendaciones */}
              {aiAnalysis.recommendations.length > 0 && (
                <div>
                  <h3 className='mb-3 flex items-center font-semibold text-gray-900 dark:text-white'>
                    <Target className='w-5 h-5 mr-2 text-[var(--book-accent)]' />
                    Ideas para la autorreflexión
                  </h3>
                  <div className='grid grid-cols-1 gap-3 lg:grid-cols-2'>
                    {aiAnalysis.recommendations.map((recommendation, index) => (
                      <div
                        key={`${index}-${recommendation}`}
                        className='rounded-lg border border-[var(--editorial-control)] bg-[var(--editorial-panel)] p-4 dark:border-[var(--editorial-control)] dark:bg-[var(--editorial-panel)]'
                      >
                        <div className='flex items-start gap-3'>
                          <Target className='mt-0.5 h-5 w-5 shrink-0 text-[var(--book-accent)] dark:text-[var(--book-accent)]' />
                          <p className='text-sm leading-relaxed text-[var(--book-accent)] dark:text-[var(--book-accent)]'>{recommendation}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {aiAnalysis.keyFactors.length > 0 && (
                <div>
                  <h3 className='mb-3 font-semibold text-gray-900 dark:text-white'>Factores que aparecen en tus registros</h3>
                  <div className='flex flex-wrap gap-2'>
                    {aiAnalysis.keyFactors.map((factor, index) => (
                      <span key={`${index}-${factor}`} className='rounded-full bg-gray-100 px-3 py-1.5 text-sm text-gray-700 dark:bg-gray-700 dark:text-gray-200'>
                        {factor}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {aiAnalysis.nextSteps.length > 0 && (
                <div>
                  <h3 className='mb-3 font-semibold text-gray-900 dark:text-white'>Pequeños pasos para considerar</h3>
                  <ol className='space-y-2'>
                    {aiAnalysis.nextSteps.map((step, index) => (
                      <li key={`${index}-${step}`} className='flex items-start gap-3 rounded-lg bg-gray-50 p-3 dark:bg-gray-900/50'>
                        <span className='flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--editorial-panel)] text-xs font-semibold text-[var(--book-accent)] dark:bg-[var(--editorial-panel)] dark:text-[var(--book-accent)]'>{index + 1}</span>
                        <span className='text-sm leading-relaxed text-gray-700 dark:text-gray-200'>{step}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              )}

            </div>
          ) : (
            <div className='rounded-lg bg-gray-50 px-4 py-9 text-center text-gray-600 dark:bg-gray-900/50 dark:text-gray-300 sm:py-10'>
              <div className='mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full editorial-solid text-2xl  ' aria-hidden='true'>
                🧠
              </div>
              <p className='font-medium text-gray-900 dark:text-white'>
                {periodLogs.length ? 'Tu reflexión aparecerá aquí' : 'Aún no hay registros en este período'}
              </p>
              <p className='mt-1 text-sm'>
                {periodLogs.length
                  ? 'Si quieres, autoriza el envío y genera una reflexión. No necesitas esperar a tener varios días.'
                  : 'Registra un estado de ánimo para generar una reflexión sobre este período.'}
              </p>
            </div>
          )}
        </section>

        {/* Actividad Reciente */}
        <div className='rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-800 sm:p-6'>
          <h3 className='text-lg font-semibold text-gray-900 dark:text-white mb-4 flex items-center'>
            <Clock className='w-5 h-5 mr-2 text-gray-600 dark:text-gray-300' />
            Actividad Reciente
          </h3>

          {(() => {
            // Combinar todas las actividades
            const allActivities: Array<{
              type: 'mood' | 'journal' | 'appointment';
              title: string;
              description: string;
              date: Date;
              icon: string;
              color: string;
            }> = [];

            // Agregar registros de estado de ánimo
            if (moodLogs.length) {
              moodLogs.forEach((log: MoodLog) => {
                const date = toDate(log.createdAt);
                if (!date) return;
                allActivities.push({
                  type: 'mood',
                  title: 'Estado de ánimo registrado',
                  description: `Nivel ${log.mood}/10 - ${getMoodLevel(log.mood).level}`,
                  date,
                  icon: getMoodLevel(log.mood).icon,
                  color: 'purple',
                });
              });
            }

            // Agregar entradas de diario
            journalEntries.forEach((entry) => {
              allActivities.push({
                type: 'journal',
                title: 'Entrada de diario creada',
                description: entry.title || 'Sin título',
                date: new Date(entry.date),
                icon: '📝',
                color: 'blue',
              });
            });

            // Ordenar por fecha (más reciente primero)
            allActivities.sort((a, b) => b.date.getTime() - a.date.getTime());

            if (allActivities.length === 0) {
              return (
                <div className='text-center py-8 text-gray-500'>
                  <Activity className='w-12 h-12 mx-auto mb-4 text-gray-300' />
                  <p>No hay actividad reciente</p>
                  <p className='text-sm'>Comienza registrando tu estado de ánimo</p>
                </div>
              );
            }

            return (
              <div className='space-y-3'>
                {allActivities.slice(0, 10).map((activity, index) => (
                  <div key={index} className='flex flex-col gap-3 rounded-lg bg-gray-50 p-3 dark:bg-gray-700 sm:flex-row sm:items-center sm:justify-between'>
                    <div className='flex min-w-0 items-start gap-3'>
                      <div className={`w-8 h-8 rounded-full flex items-center justify-center ${
                        activity.color === 'purple' ? 'bg-[var(--editorial-panel)] dark:bg-[var(--editorial-panel)]' :
                        activity.color === 'blue' ? 'bg-[var(--editorial-panel)] dark:bg-[var(--editorial-panel)]' :
                        'bg-[var(--editorial-panel)] dark:bg-[var(--editorial-panel)]'
                      }`}>
                        <span className='text-sm'>{activity.icon}</span>
                      </div>
                      <div className='min-w-0'>
                        <p className='text-sm font-medium text-gray-900 dark:text-white'>{activity.title}</p>
                        <p className='text-xs text-gray-500 dark:text-gray-400'>{activity.description}</p>
                        <p className='text-xs text-gray-400 dark:text-gray-500'>
                          {formatDateColombian(activity.date)} a las{' '}
                          {formatTimeColombian(activity.date)}
                        </p>
                      </div>
                    </div>
                    <div className={`self-start whitespace-nowrap rounded-full px-2 py-1 text-xs sm:self-auto ${
                      activity.color === 'purple' ? 'bg-[var(--editorial-panel)] dark:bg-[var(--editorial-panel)] text-[var(--book-accent)] dark:text-[var(--book-accent)]' :
                      activity.color === 'blue' ? 'bg-[var(--editorial-panel)] dark:bg-[var(--editorial-panel)] text-[var(--book-accent)] dark:text-[var(--book-accent)]' :
                      'bg-[var(--editorial-panel)] dark:bg-[var(--editorial-panel)] text-[var(--book-accent)] dark:text-[var(--book-accent)]'
                    }`}>
                      {activity.type === 'mood' ? 'Estado de ánimo' :
                       activity.type === 'journal' ? 'Diario' : 'Cita'}
                    </div>
                  </div>
                ))}
              </div>
            );
          })()}
        </div>
      </main>
    </div>
  );
};

export default Statistics;
