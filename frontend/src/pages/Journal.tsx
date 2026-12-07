import { Edit, Plus, Search, Sparkles, Trash2 } from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'react-hot-toast';
import { useLocation, useNavigate } from 'react-router-dom';
import Header from '../components/Header';
import JournalEditor from '../components/JournalEditor';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { useJournal } from '../hooks/useJournal';
import { useJournalHistory } from '../hooks/useJournalHistory';
import { hasCurrentSensitiveSelfReportConsent } from '../services/sensitiveDataConsentService';
import { JournalEntry, JournalTemplate } from '../types';
import { availableJournalTags, filterJournalEntries } from '../utils/journalFilters';
import { logSanitizedClientError } from '../utils/safeClientLog';

const Journal: React.FC = () => {
  const { user } = useAuth();
  const { isDarkMode } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const { templates, deleteEntry } = useJournal(user?.uid || '', false);

  const [showEditor, setShowEditor] = useState(false);
  const [editingEntry, setEditingEntry] = useState<JournalEntry | undefined>(undefined);
  const [selectedTemplate, setSelectedTemplate] = useState<JournalTemplate | undefined>(undefined);
  const [searchTerm, setSearchTerm] = useState('');
  const searchInput = useRef<HTMLInputElement>(null);
  const [filterDay, setFilterDay] = useState('');
  const [filterTag, setFilterTag] = useState('');
  const history = useJournalHistory(user?.uid || '', filterDay);
  const { entries, loading, error } = history;
  const [showTemplates, setShowTemplates] = useState(false);
  const [sensitiveConsentStatus, setSensitiveConsentStatus] = useState<'checking' | 'allowed' | 'missing' | 'error'>('checking');

  useEffect(() => {
    let cancelled = false;
    void hasCurrentSensitiveSelfReportConsent()
      .then((accepted) => { if (!cancelled) setSensitiveConsentStatus(accepted ? 'allowed' : 'missing'); })
      .catch(() => { if (!cancelled) setSensitiveConsentStatus('error'); });
    return () => { cancelled = true; };
  }, [user?.uid]);

  // Manejar estado de ánimo seleccionado desde el historial
  const selectedMoodLog = location.state?.selectedMoodLog;
  const editMode = location.state?.editMode;

  // Efecto para manejar la selección de estado de ánimo desde el historial
  useEffect(() => {
    if (selectedMoodLog && editMode) {
      // Crear una entrada de diario basada en el estado de ánimo seleccionado
      const moodEntry: JournalEntry = {
        id: `mood-${selectedMoodLog.id}`,
        userId: user?.uid || '',
        title: `Estado de ánimo - ${selectedMoodLog.mood}/10`,
        content: `Estado de ánimo: ${selectedMoodLog.mood}/10${selectedMoodLog.notes ? `\n\nNotas: ${selectedMoodLog.notes}` : ''}${selectedMoodLog.energy ? `\nEnergía: ${selectedMoodLog.energy}/10` : ''}${selectedMoodLog.stress ? `\nEstrés: ${selectedMoodLog.stress}/10` : ''}${selectedMoodLog.sleep ? `\nSueño: ${selectedMoodLog.sleep}/10` : ''}`,
        date: selectedMoodLog.date || selectedMoodLog.createdAt,
        tags: ['estado-ánimo', 'mood-log'],
        activities: [],
        emotions: [],
        isPrivate: false,
        aiAnalysis: undefined,
        createdAt: selectedMoodLog.createdAt,
        updatedAt: selectedMoodLog.createdAt
      };
      
      setEditingEntry(moodEntry);
      setShowEditor(true);
      
      // Limpiar el estado de navegación
      navigate('/journal', { replace: true });
    }
  }, [selectedMoodLog, editMode, navigate, user?.uid]);


  useEffect(() => {
    if (error) {
      toast.error(error);
    }
  }, [error]);

  const tags = useMemo(() => availableJournalTags(entries), [entries]);
  const filteredEntries = useMemo(() => filterJournalEntries(entries, {
    text: searchTerm, tag: filterTag, day: filterDay,
  }), [entries, searchTerm, filterTag, filterDay]);
  const hasFilters = Boolean(searchTerm.trim() || filterDay || filterTag);
  const clearFilters = () => {
    setSearchTerm('');
    setFilterDay('');
    setFilterTag('');
    searchInput.current?.focus();
  };

  const handleCreateEntry = () => {
    if (sensitiveConsentStatus !== 'allowed') {
      navigate('/sensitive-data-consent', { state: { returnTo: '/journal' } });
      return;
    }
    setEditingEntry(undefined);
    setSelectedTemplate(undefined);
    setShowEditor(true);
    setShowTemplates(false);
  };

  const handleEditEntry = (entry: JournalEntry) => {
    if (sensitiveConsentStatus !== 'allowed') {
      navigate('/sensitive-data-consent', { state: { returnTo: '/journal' } });
      return;
    }
    setEditingEntry(entry);
    setSelectedTemplate(undefined);
    setShowEditor(true);
    setShowTemplates(false);
  };

  const handleDeleteEntry = async (entryId: string) => {
    if (window.confirm('¿Estás seguro de que quieres eliminar esta entrada?')) {
      try {
        await deleteEntry(entryId);
        history.forgetArchived(entryId);
        toast.success('Entrada eliminada exitosamente');
      } catch (error) {
        logSanitizedClientError('Journal delete action failed', error);
        toast.error('Error al eliminar la entrada');
      }
    }
  };

  const handleTemplateSelect = (template: JournalTemplate) => {
    setSelectedTemplate(template);
    setEditingEntry(undefined);
    setShowEditor(true);
    setShowTemplates(false);
  };

  const formatDate = (date: Date) => {
    return new Intl.DateTimeFormat('es-ES', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  };

  const getMoodEmoji = (mood?: number) => {
    if (!mood) return '😐';
    if (mood <= 2) return '😢';
    if (mood <= 4) return '😐';
    if (mood <= 6) return '🙂';
    if (mood <= 8) return '😊';
    return '😄';
  };

  return (
    <div className={`min-h-screen mood-canvas`}>
      <Header
        title='Mi Diario'
        subtitle='Lo que elegiste recordar'
        backTo='/dashboard'
        backLabel='Volver al inicio'
      />

      {/* Contenido Principal */}
      <div className='diary-page diary-journal'>
        {sensitiveConsentStatus !== 'allowed' && (
          <div className='mb-5 rounded-xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-900 dark:bg-amber-950/30'>
            <p className='text-sm leading-6 text-amber-950 dark:text-amber-100'>
              {sensitiveConsentStatus === 'checking'
                ? 'Comprobando autorización para crear o editar entradas…'
                : sensitiveConsentStatus === 'error'
                  ? 'No se pudo comprobar tu autorización. Tus entradas existentes siguen disponibles; inténtalo de nuevo.'
                  : 'Tus entradas existentes siguen disponibles. Para crear o editar una, revisa primero la autorización opcional para ánimo y diario.'}
            </p>
            <button type='button' onClick={() => navigate('/sensitive-data-consent', { state: { returnTo: '/journal' } })} className='mt-2 text-sm font-semibold text-purple-800 underline dark:text-purple-200'>Gestionar autorización</button>
            {sensitiveConsentStatus === 'error' && <button type='button' onClick={() => { setSensitiveConsentStatus('checking'); void hasCurrentSensitiveSelfReportConsent().then((accepted) => setSensitiveConsentStatus(accepted ? 'allowed' : 'missing')).catch(() => setSensitiveConsentStatus('error')); }} className='ml-4 text-sm font-semibold underline'>Reintentar</button>}
          </div>
        )}
        {/* Barra de herramientas */}
        <div className='mb-6 sm:mb-8'>
          <div className='flex flex-col sm:flex-row sm:items-center sm:justify-between space-y-4 sm:space-y-0'>
            {/* Botones de acción - Responsive */}
            <div className='flex flex-col sm:flex-row gap-2 sm:gap-3'>
              <button
                onClick={handleCreateEntry}
                className='flex items-center justify-center space-x-2 px-4 py-2 editorial-solid rounded-lg transition-all duration-200 w-full sm:w-auto'
              >
                <Plus className='w-4 h-4' />
                <span className='text-sm sm:text-base'>Nueva Entrada</span>
              </button>

              <button
                onClick={() => setShowTemplates(!showTemplates)}
                className={`flex items-center justify-center space-x-2 px-4 py-2 ${
                  isDarkMode
                    ? 'bg-gray-800 text-gray-300 border-gray-600 hover:bg-gray-700'
                    : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
                } border rounded-lg transition-colors w-full sm:w-auto`}
              >
                <Sparkles className='w-4 h-4' />
                <span className='text-sm sm:text-base'>Plantillas</span>
              </button>

            </div>

          </div>

          <section className='diary-filters' aria-label='Buscar y filtrar entradas'>
            <div className='diary-filter-fields'>
              <label>
                <span>Buscar entradas</span>
                <span className='diary-search-field'>
                  <Search size={18} aria-hidden='true' />
                  <input
                    type='search'
                    ref={searchInput}
                    placeholder='Título, contenido o etiqueta'
                    value={searchTerm}
                    onChange={(event) => setSearchTerm(event.target.value)}
                  />
                </span>
              </label>
              <label>
                <span>Fecha</span>
                <input type='date' value={filterDay} onChange={(event) => setFilterDay(event.target.value)} />
              </label>
              <label>
                <span>Etiqueta</span>
                <select value={filterTag} onChange={(event) => setFilterTag(event.target.value)}>
                  <option value=''>Todas las etiquetas</option>
                  {filterTag && !tags.includes(filterTag) && <option value={filterTag}>{filterTag}</option>}
                  {tags.map(tag => <option key={tag} value={tag}>{tag}</option>)}
                </select>
              </label>
            </div>
            <div className='diary-filter-footer'>
              <p role='status'>
                {hasFilters && !error && !loading ? `${filteredEntries.length} ${filteredEntries.length === 1 ? 'entrada encontrada' : 'entradas encontradas'}` : ''}
              </p>
              {history.canLoadMore && <p>El texto y la etiqueta buscan en las entradas cargadas.</p>}
              {hasFilters && <button type='button' onClick={clearFilters}>Limpiar filtros</button>}
            </div>
          </section>

          {/* Plantillas */}
          {showTemplates && (
            <div
              className={`mt-4 p-4 ${
                isDarkMode ? 'bg-gray-800 border-gray-700' : 'bg-white border-gray-200'
              } rounded-lg border shadow-sm`}
            >
              <h3 className={`text-lg font-semibold ${isDarkMode ? 'text-white' : 'text-gray-900'} mb-3`}>
                Plantillas
              </h3>
              <div className='grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3'>
                {templates.map((template) => (
                  <button
                    key={template.id}
                    onClick={() => handleTemplateSelect(template)}
                    className={`p-3 text-left border ${
                      isDarkMode
                        ? 'border-gray-600 hover:border-purple-400 hover:bg-gray-700'
                        : 'border-gray-200 hover:border-purple-300 hover:bg-purple-50'
                    } rounded-lg transition-colors`}
                  >
                    <h4 className={`font-medium ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>{template.title}</h4>
                    <p className={`text-sm ${isDarkMode ? 'text-gray-300' : 'text-gray-600'} mt-1`}>
                      {template.description}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}

        </div>

        {/* Lista de entradas */}
        {error && (
          <div className='mb-6 rounded-lg border border-red-200 bg-red-50 p-4 text-red-800 dark:border-red-800 dark:bg-red-900/20 dark:text-red-200'>
            <p>No se pudo cargar o actualizar el diario: {error}</p>
            <button onClick={history.retry} className='mt-2 underline'>Reintentar carga</button>
          </div>
        )}

        {loading && <p role='status' className='py-4 text-[var(--mood-text-muted)]'>Buscando entradas…</p>}
        {!loading && !error && filteredEntries.length === 0 ? (
          <section className='diary-empty'>
            <h3 className={`text-xl font-semibold ${isDarkMode ? 'text-white' : 'text-gray-900'} mb-2`}>
              {hasFilters ? 'No se encontraron entradas' : 'Tu diario está vacío'}
            </h3>
            <p className={`${isDarkMode ? 'text-gray-300' : 'text-gray-600'} mb-6`}>
              {hasFilters
                ? 'Prueba otra búsqueda o cambia los filtros.'
                : 'Cuando escribas tu primera entrada, podrás volver a leerla aquí.'}
            </p>
            {!hasFilters && (
              <button
                onClick={handleCreateEntry}
                className='px-6 py-3 editorial-solid rounded-lg transition-all duration-200'
              >
                Crear Primera Entrada
              </button>
            )}
          </section>
        ) : !loading && !error ? (
          <div className='diary-entry-list'>
            {filteredEntries.map((entry) => (
              <div
                key={entry.id}
                className={`${
                  isDarkMode ? 'bg-gray-800 border-gray-700' : 'bg-white border-gray-200'
                } rounded-lg shadow-sm border p-4 sm:p-6 hover:shadow-md transition-shadow`}
              >
                <div className='flex items-start justify-between mb-4'>
                  <div className='flex-1'>
                    <div className='flex items-center space-x-2 mb-2'>
                      <h3 className={`text-lg font-semibold ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
                        {entry.title}
                      </h3>
                      {entry.mood && (
                        <span className='text-lg' title={`Estado de ánimo: ${entry.mood}/10`}>
                          {getMoodEmoji(entry.mood)}
                        </span>
                      )}
                    </div>
                    <p className={`text-sm ${isDarkMode ? 'text-gray-400' : 'text-gray-500'} mb-2`}>
                      {formatDate(entry.date)}
                    </p>
                  </div>

                  <div className='flex items-center space-x-2'>
                    <button
                      onClick={() => handleEditEntry(entry)}
                      className='editorial-icon' aria-label='Editar entrada'
                      title='Editar entrada'
                    >
                      <Edit className='w-4 h-4' />
                    </button>
                    <button
                      onClick={() => handleDeleteEntry(entry.id)}
                      className='editorial-icon' aria-label='Eliminar entrada'
                      title='Eliminar entrada'
                    >
                      <Trash2 className='w-4 h-4' />
                    </button>
                  </div>
                </div>

                <div className='mb-4'>
                  <p className={`${isDarkMode ? 'text-gray-300' : 'text-gray-700'} line-clamp-3`}>
                    {entry.content.length > 200 ? entry.content.substring(0, 200) + '...' : entry.content}
                  </p>
                </div>

                {entry.tags.length > 0 && (
                  <div className='flex flex-wrap gap-2 mb-4'>
                    {entry.tags.map((tag, index) => (
                      <span
                        key={index}
                        className='editorial-tag'
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}

                {entry.aiAnalysis && (
                  <section className='editorial-analysis space-y-3' aria-label='Análisis de IA'>
                    <h4 className='flex items-center gap-2 font-semibold'>
                      <Sparkles className='size-5' aria-hidden='true' />
                      Análisis de IA
                    </h4>

                    {entry.aiAnalysis.summary && (
                      <div className='editorial-analysis-summary'>
                        <h5>Resumen</h5>
                        <p>{entry.aiAnalysis.summary}</p>
                      </div>
                    )}

                    <div className='flex flex-wrap items-center gap-2'>
                      <h5>Sentimiento</h5>
                      <span className='editorial-tag'>
                        {entry.aiAnalysis.sentiment === 'positive'
                          ? 'Positivo'
                          : entry.aiAnalysis.sentiment === 'negative' ? 'Negativo' : 'Neutral'}
                      </span>
                    </div>

                    {Boolean(entry.aiAnalysis.themes?.length) && (
                      <div>
                        <h5>Temas</h5>
                        <div className='mt-1 flex flex-wrap gap-1.5'>
                          {entry.aiAnalysis.themes.map((theme, index) => (
                            <span key={index} className='editorial-tag'>{theme}</span>
                          ))}
                        </div>
                      </div>
                    )}

                    {([
                      ['Insights', entry.aiAnalysis.insights],
                      ['Recomendaciones', entry.aiAnalysis.recommendations],
                    ] as const).map(([label, items]) => items?.length ? (
                      <div key={label}>
                        <h5>{label}</h5>
                        <ul className='mt-1 list-disc space-y-1 ps-5'>
                          {items.map((item, index) => <li key={index}>{item}</li>)}
                        </ul>
                      </div>
                    ) : null)}
                  </section>
                )}
              </div>
            ))}
          </div>
        ) : null}

        {!loading && !error && (history.canLoadMore || history.pageError) && (
          <div className='mt-6 flex flex-wrap items-center gap-3 border-t border-[var(--mood-border)] pt-4'>
            {history.canLoadMore && (
              <button type='button' onClick={() => void history.loadMore()} disabled={history.paging || !history.stable}
                className='editorial-solid min-h-[44px] rounded-lg px-4 py-2 disabled:opacity-60'>
                {history.paging ? 'Cargando más…' : 'Cargar más'}
              </button>
            )}
            {history.canLoadMore && !history.stable && !history.paging && <p role='status'>Espera a que se sincronice el diario para cargar más.</p>}
            {history.pageError && (
              <div role='status'>
                <p>{history.pageError}</p>
                <button type='button' className='min-h-[44px] underline' onClick={history.retry}>Recargar historial</button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Editor de Diario */}
      {showEditor && (
        <JournalEditor
          onClose={() => {
            setShowEditor(false);
            setEditingEntry(undefined);
            setSelectedTemplate(undefined);
          }}
          onSaved={entryId => { void history.refreshArchived(entryId); }}
          entry={editingEntry}
          template={selectedTemplate}
        />
      )}
    </div>
  );
};

export default Journal;
