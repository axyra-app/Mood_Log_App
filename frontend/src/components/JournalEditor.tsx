import AcceptedChoice from './AcceptedChoice';
import { useAiPermission } from '../hooks/useAiPermission';
import { BookOpen, Lightbulb, Plus, Save, Sparkles, X } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { toast } from 'react-hot-toast';
import { useAuth } from '../contexts/AuthContext';
import { JournalEntry, JournalTemplate, JournalPrompt } from '../types';
import { useJournal } from '../hooks/useJournal';
import { AI_CONSENT_VERSION } from '../utils/legalVersions';
import { GROQ_RETENTION_DISCLOSURE } from '../utils/aiProviderDisclosure';
import { logSanitizedClientError } from '../utils/safeClientLog';

interface JournalEditorProps {
  entry?: JournalEntry;
  template?: JournalTemplate;
  prompt?: JournalPrompt;
  onClose: () => void;
  onSaved?: (entryId: string) => void;
}

const JournalEditor: React.FC<JournalEditorProps> = ({ entry, template, prompt, onClose, onSaved }) => {
  const { user } = useAuth();
  const { createEntry, updateEntry, analyzeEntry } = useJournal(user?.uid || '', false);
  
  const [title, setTitle] = useState(entry?.title || template?.title || prompt?.title || '');
  const [content, setContent] = useState(entry?.content || template?.content || prompt?.content || '');
  const [mood, setMood] = useState<number | undefined>(entry?.mood);
  const [energy, setEnergy] = useState<number | undefined>(entry?.energy);
  const [stress, setStress] = useState<number | undefined>(entry?.stress);
  const [sleep, setSleep] = useState<number | undefined>(entry?.sleep);
  const [tags, setTags] = useState<string[]>(entry?.tags || []);
  const [activities, setActivities] = useState<string[]>(entry?.activities || []);
  const [emotions, setEmotions] = useState<string[]>(entry?.emotions || []);
  const [aiAnalysis, setAiAnalysis] = useState<any>(entry?.aiAnalysis || null);
  const [showAIAnalysis, setShowAIAnalysis] = useState(false);
  const [aiDataConsent, setAiDataConsent] = useAiPermission('journal');
  const [isSaving, setIsSaving] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  
  const [newTag, setNewTag] = useState('');
  const [newActivity, setNewActivity] = useState('');
  const [newEmotion, setNewEmotion] = useState('');
  
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const saveInFlight = useRef(false);

  useEffect(() => {
    if (textareaRef.current && window.matchMedia('(pointer: fine)').matches) {
      textareaRef.current.focus();
    }
  }, []);


  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  useEffect(() => {
    if (!isSaving) return;
    const warnAboutPendingSave = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warnAboutPendingSave);
    return () => window.removeEventListener('beforeunload', warnAboutPendingSave);
  }, [isSaving]);

  const handleSave = async () => {
    if (saveInFlight.current || isAnalyzing) return;
    if (!title.trim() || !content.trim()) {
      toast.error('Por favor completa el título y contenido');
      return;
    }

    if (!user?.uid) {
      toast.error('Debes iniciar sesión para guardar en tu diario');
      return;
    }

    if (!navigator.onLine) {
      toast.error('No hay conexión. Tu texto sigue aquí; cuando vuelva, pulsa Guardar.');
      return;
    }

    saveInFlight.current = true;
    setIsSaving(true);
    try {
      const entryData = {
        userId: user.uid,
        title: title.trim(),
        content: content.trim(),
        mood,
        energy,
        stress,
        sleep,
        tags,
        activities,
        emotions,
        aiAnalysis,
        isPrivate: entry?.isPrivate ?? true,
        date: entry?.date || new Date(),
      };

      if (entry) {
        // En actualización no debe cambiar el userId
        const { userId, ...updates } = entryData;
        await updateEntry(entry.id, updates);
        toast.success('Entrada actualizada exitosamente');
      } else {
        await createEntry(entryData);
        toast.success('Entrada creada exitosamente');
      }
      
      if (entry) onSaved?.(entry.id);
      onClose();
    } catch (error) {
      logSanitizedClientError('Journal save action failed', error);
      toast.error('No se pudo guardar. Tu texto sigue aquí; inténtalo de nuevo.');
    } finally {
      saveInFlight.current = false;
      setIsSaving(false);
    }
  };

  const handleAnalyze = async () => {
    if (saveInFlight.current || isAnalyzing) return;
    if (!content.trim()) {
      toast.error('Por favor escribe algo antes de analizar');
      return;
    }

    if (!aiDataConsent) {
      toast.error('Confirma el envío del contenido a Groq antes de solicitar el análisis.');
      return;
    }

    setIsAnalyzing(true);
    try {
      const analysis = await analyzeEntry(content, AI_CONSENT_VERSION);
      setAiAnalysis(analysis);
      setShowAIAnalysis(true);
      toast.success('Análisis completado');
    } catch (error) {
      logSanitizedClientError('Journal analysis request failed', error);
      toast.error(error instanceof Error ? error.message : 'Error al analizar la entrada');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && e.ctrlKey) {
      e.preventDefault();
      void handleSave();
    } else if (e.key === ' ' && e.ctrlKey) {
      e.preventDefault();
      void handleAnalyze();
    }
  };

  const addTag = () => {
    if (newTag.trim() && !tags.includes(newTag.trim())) {
      if (tags.length >= 50) {
        toast.error('Una entrada puede tener como máximo 50 etiquetas.');
        return;
      }
      setTags([...tags, newTag.trim()]);
      setNewTag('');
    }
  };

  const removeTag = (tagToRemove: string) => {
    setTags(tags.filter(tag => tag !== tagToRemove));
  };

  const addActivity = () => {
    if (newActivity.trim() && !activities.includes(newActivity.trim())) {
      if (activities.length >= 50) {
        toast.error('Una entrada puede tener como máximo 50 actividades.');
        return;
      }
      setActivities([...activities, newActivity.trim()]);
      setNewActivity('');
    }
  };

  const removeActivity = (activityToRemove: string) => {
    setActivities(activities.filter(activity => activity !== activityToRemove));
  };

  const addEmotion = () => {
    if (newEmotion.trim() && !emotions.includes(newEmotion.trim())) {
      if (emotions.length >= 50) {
        toast.error('Una entrada puede tener como máximo 50 emociones.');
        return;
      }
      setEmotions([...emotions, newEmotion.trim()]);
      setNewEmotion('');
    }
  };

  const removeEmotion = (emotionToRemove: string) => {
    setEmotions(emotions.filter(emotion => emotion !== emotionToRemove));
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-2 sm:p-4">
      <div className="bg-white rounded-none sm:rounded-lg w-full max-w-6xl min-w-0 h-full sm:h-auto sm:max-h-[95vh] overflow-x-hidden overflow-y-auto overscroll-contain">
        {/* Header */}
        <div className="p-4 sm:p-6 border-b border-gray-200 sticky top-0 bg-white z-10">
          <div className="grid grid-cols-[1fr_auto] items-center gap-3 sm:flex sm:justify-between">
            <div className="col-span-2 flex min-w-0 items-center gap-3 sm:col-span-1">
              <BookOpen className="h-6 w-6 shrink-0 text-purple-600" />
              <h2 className="min-w-0 text-lg font-semibold text-gray-900 sm:text-xl">
                {entry ? 'Editar Entrada' : 'Nueva Entrada del Diario'}
              </h2>
            </div>
            <div className="col-span-2 flex items-center justify-end gap-2 sm:col-span-1 sm:gap-3">
              <button
                onClick={handleAnalyze}
                disabled={isSaving || isAnalyzing || !content.trim() || !aiDataConsent}
                className="flex items-center space-x-2 px-4 py-2 bg-purple-100 text-purple-700 rounded-lg hover:bg-purple-200 disabled:opacity-50 transition-colors"
              >
                <Sparkles className="w-4 h-4" />
                <span>{isAnalyzing ? 'Analizando...' : 'IA'}</span>
              </button>
              <button
                onClick={handleSave}
                disabled={isSaving || isAnalyzing || !title.trim() || !content.trim()}
                className="flex items-center space-x-2 px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 disabled:opacity-50 transition-colors"
              >
                <Save className="w-4 h-4" />
                <span>{isSaving ? 'Guardando...' : 'Guardar'}</span>
              </button>
              <button 
                onClick={() => { if (!saveInFlight.current) onClose(); }}
                disabled={isSaving}
                aria-label="Cerrar editor"
                className="p-2 text-gray-400 hover:text-gray-600 transition-colors"
              >
                <X className="w-6 h-6" />
              </button>
            </div>
          </div>
          <p role="status" className={isSaving ? 'mt-2 text-sm text-gray-700' : 'sr-only'}>
            {isSaving ? 'Guardado pendiente de confirmación. Mantén el diario abierto.' : ''}
          </p>
        </div>

        {/* Content */}
        <fieldset disabled={isSaving} className="min-w-0 border-0 p-4 sm:p-6">
          <div className="grid min-w-0 grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-3">
            {/* Main Editor - Takes 2 columns */}
            <div className="lg:col-span-2 space-y-6">
              {aiDataConsent ? <AcceptedChoice label="Permiso de Groq marcado" onUndo={() => setAiDataConsent(false)} /> : (
<label className="flex items-start gap-3 rounded-lg border border-purple-200 bg-purple-50 p-3 text-sm text-purple-900">
                <input
                  type="checkbox"
                  checked={aiDataConsent}
                  onChange={(event) => setAiDataConsent(event.target.checked)}
                  className="mt-1 h-4 w-4 accent-purple-600"
                />
                <span>
                  Autorizo enviar el contenido de esta entrada a Groq si solicito el análisis. Puede revelar datos sensibles sobre mi salud o estado de ánimo. {GROQ_RETENTION_DISCLOSURE} Puedo guardar la entrada sin solicitar IA y evitar incluir información que no quiera compartir con un proveedor externo. Este permiso se recuerda en este dispositivo.</span>
              </label>
              )}

              {/* Title */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Título de la entrada
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={200}
                  placeholder="Escribe un título para tu entrada..."
                  className="w-full px-3 sm:px-4 py-3 text-base sm:text-lg font-semibold border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                  onKeyDown={handleKeyPress}
                />
              </div>

              {/* Content Editor */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Contenido
                </label>
                <textarea
                  ref={textareaRef}
                  value={content}
                  onChange={(e) => {
                    setContent(e.target.value);
                    setAiAnalysis(null);
                    setShowAIAnalysis(false);
                  }}
                  maxLength={20000}
                  placeholder="Escribe aquí tu entrada del diario... (Ctrl+Enter para guardar, Ctrl+Espacio para IA)"
                  className="w-full min-h-[300px] sm:min-h-[400px] px-3 sm:px-4 py-3 text-base leading-relaxed border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent resize-none"
                  onKeyDown={handleKeyPress}
                />
              </div>

              {/* AI Analysis */}
              {aiAnalysis && showAIAnalysis && (
                <div className="editorial-analysis">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center space-x-2">
                      <Lightbulb className="w-5 h-5" />
                      <h3 className="font-semibold">Análisis de IA</h3>
                    </div>
                    <button
                      onClick={() => setShowAIAnalysis(false)}
                      className="editorial-icon" aria-label="Ocultar análisis"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div>
                    {typeof aiAnalysis === 'string' ? (
                      <p className="whitespace-pre-wrap">{aiAnalysis}</p>
                    ) : (
                      <div className="space-y-3">
                        <div>
                          <h4 className="font-semibold mb-1">Resumen:</h4>
                          <p>{aiAnalysis?.summary || 'Análisis generado'}</p>
                        </div>
                        <div>
                          <h4 className="font-semibold mb-1">Sentimiento:</h4>
                          <span className="editorial-tag">
                            {(aiAnalysis?.sentiment || 'neutral') === 'positive' ? 'Positivo' :
                             (aiAnalysis?.sentiment || 'neutral') === 'negative' ? 'Negativo' : 'Neutral'}
                          </span>
                        </div>
                        {(() => {
                          const themes = Array.isArray(aiAnalysis?.themes)
                            ? aiAnalysis.themes
                            : aiAnalysis?.themes
                            ? [String(aiAnalysis.themes)]
                            : [];
                          return themes.length > 0 ? (
                            <div>
                              <h4 className="font-semibold mb-1">Temas:</h4>
                              <div className="flex flex-wrap gap-1">
                                {themes.map((theme: string, index: number) => (
                                  <span key={index} className="editorial-tag">
                                    {theme}
                                  </span>
                                ))}
                              </div>
                            </div>
                          ) : null;
                        })()}
                        {(() => {
                          const insights = Array.isArray(aiAnalysis?.insights)
                            ? aiAnalysis.insights
                            : aiAnalysis?.insights
                            ? [String(aiAnalysis.insights)]
                            : [];
                          return insights.length > 0 ? (
                            <div>
                              <h4 className="font-semibold mb-1">Insights:</h4>
                              <ul className="list-disc list-inside space-y-1">
                                {insights.map((insight: string, index: number) => (
                                  <li key={index}>{insight}</li>
                                ))}
                              </ul>
                            </div>
                          ) : null;
                        })()}
                        {(() => {
                          const recommendations = Array.isArray(aiAnalysis?.recommendations)
                            ? aiAnalysis.recommendations
                            : aiAnalysis?.recommendations
                            ? [String(aiAnalysis.recommendations)]
                            : [];
                          return recommendations.length > 0 ? (
                            <div>
                              <h4 className="font-semibold mb-1">Recomendaciones:</h4>
                              <ul className="list-disc list-inside space-y-1">
                                {recommendations.map((recommendation: string, index: number) => (
                                  <li key={index}>{recommendation}</li>
                                ))}
                              </ul>
                            </div>
                          ) : null;
                        })()}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Sidebar - Takes 1 column */}
            <div className="space-y-4 sm:space-y-6">
              {/* Mood & Metrics */}
              <div className="bg-gray-50 p-3 sm:p-4 rounded-lg">
                <h3 className="font-semibold text-gray-900 mb-4">Estado de Ánimo</h3>
                <div className="grid grid-cols-2 gap-3 sm:gap-4">
                  <div>
                    <label className="block text-sm text-gray-600 mb-1">Estado de Ánimo (1-10)</label>
                    <input
                      type="number"
                      min="1"
                      max="10"
                      value={mood || ''}
                      onChange={(e) => setMood(e.target.value ? Number(e.target.value) : undefined)}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                    />
                  </div>
                  <div>
                    <label className="block text-sm text-gray-600 mb-1">Energía (1-10)</label>
                    <input
                      type="number"
                      min="1"
                      max="10"
                      value={energy || ''}
                      onChange={(e) => setEnergy(e.target.value ? Number(e.target.value) : undefined)}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                    />
                  </div>
                  <div>
                    <label className="block text-sm text-gray-600 mb-1">Estrés (1-10)</label>
                    <input
                      type="number"
                      min="1"
                      max="10"
                      value={stress || ''}
                      onChange={(e) => setStress(e.target.value ? Number(e.target.value) : undefined)}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                    />
                  </div>
                  <div>
                    <label className="block text-sm text-gray-600 mb-1">Sueño (1-10)</label>
                    <input
                      type="number"
                      min="1"
                      max="10"
                      value={sleep || ''}
                      onChange={(e) => setSleep(e.target.value ? Number(e.target.value) : undefined)}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                    />
                  </div>
                </div>
              </div>

              {/* Tags */}
              <div className="bg-gray-50 p-3 sm:p-4 rounded-lg">
                <h3 className="font-semibold text-gray-900 mb-4">Etiquetas</h3>
                <div className="flex flex-wrap gap-2 mb-3">
                  {tags.map((tag, index) => (
                    <span
                      key={index}
                      className="flex items-center space-x-1 px-3 py-1 bg-purple-100 text-purple-700 rounded-full text-sm"
                    >
                      <span>{tag}</span>
                      <button onClick={() => removeTag(tag)} className="text-purple-400 hover:text-purple-600">
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
                <div className="flex space-x-2">
                  <input
                    type="text"
                    value={newTag}
                    onChange={(e) => setNewTag(e.target.value)}
                    maxLength={100}
                    placeholder="Nueva etiqueta"
                    className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                    onKeyPress={(e) => e.key === 'Enter' && addTag()}
                  />
                  <button 
                    onClick={addTag} 
                    className="px-3 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Activities */}
              <div className="bg-gray-50 p-3 sm:p-4 rounded-lg">
                <h3 className="font-semibold text-gray-900 mb-4">Actividades</h3>
                <div className="space-y-2 mb-3">
                  {activities.map((activity, index) => (
                    <div
                      key={index}
                      className="flex items-center justify-between px-3 py-2 bg-green-50 text-green-700 rounded-lg"
                    >
                      <span className="text-sm">{activity}</span>
                      <button onClick={() => removeActivity(activity)} className="text-green-400 hover:text-green-600">
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
                <div className="flex space-x-2">
                  <input
                    type="text"
                    value={newActivity}
                    onChange={(e) => setNewActivity(e.target.value)}
                    maxLength={100}
                    placeholder="Nueva actividad"
                    className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                    onKeyPress={(e) => e.key === 'Enter' && addActivity()}
                  />
                  <button
                    onClick={addActivity}
                    className="px-3 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Emotions */}
              <div className="bg-gray-50 p-3 sm:p-4 rounded-lg">
                <h3 className="font-semibold text-gray-900 mb-4">Emociones</h3>
                <div className="space-y-2 mb-3">
                  {emotions.map((emotion, index) => (
                    <div
                      key={index}
                      className="flex items-center justify-between px-3 py-2 bg-pink-50 text-pink-700 rounded-lg"
                    >
                      <span className="text-sm">{emotion}</span>
                      <button onClick={() => removeEmotion(emotion)} className="text-pink-400 hover:text-pink-600">
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
                <div className="flex space-x-2">
                  <input
                    type="text"
                    value={newEmotion}
                    onChange={(e) => setNewEmotion(e.target.value)}
                    maxLength={100}
                    placeholder="Nueva emoción"
                    className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                    onKeyPress={(e) => e.key === 'Enter' && addEmotion()}
                  />
                  <button 
                    onClick={addEmotion} 
                    className="px-3 py-2 bg-pink-600 text-white rounded-lg hover:bg-pink-700"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </fieldset>
      </div>
    </div>
  );
};

export default JournalEditor;
