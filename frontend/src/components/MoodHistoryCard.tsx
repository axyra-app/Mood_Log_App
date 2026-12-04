import { Calendar, Edit, Heart, Smile, Trash2, TrendingUp } from 'lucide-react';
import React from 'react';
import { logSanitizedClientError } from '../utils/safeClientLog';

interface MoodLog {
  id: string;
  mood: number;
  energy?: number;
  stress?: number;
  sleep?: number;
  notes?: string;
  createdAt: Date;
  date?: Date;
}

interface MoodHistoryCardProps {
  moodLog: MoodLog;
  onEdit?: (moodLog: MoodLog) => void;
  onDelete?: (moodLog: MoodLog) => void;
}

const MoodHistoryCard: React.FC<MoodHistoryCardProps> = ({ moodLog, onEdit, onDelete }) => {

  const getMoodEmoji = (mood: number) => {
    if (mood >= 9) return '😊';
    if (mood >= 7) return '🙂';
    if (mood >= 5) return '😐';
    if (mood >= 3) return '😔';
    return '😢';
  };

  const formatDate = (date: Date) => {
    try {
      let validDate: Date;
      
      // Manejar diferentes tipos de fecha (Firebase Timestamp, Date, string)
      if (date && typeof date === 'object' && 'toDate' in date) {
        // Firebase Timestamp
        validDate = (date as any).toDate();
      } else if (date instanceof Date) {
        validDate = date;
      } else {
        validDate = new Date(date);
      }
      
      if (isNaN(validDate.getTime())) {
        return 'Fecha inválida';
      }

      const today = new Date();
      const yesterday = new Date(today);
      yesterday.setDate(yesterday.getDate() - 1);

      if (validDate.toDateString() === today.toDateString()) {
        return 'Hoy';
      } else if (validDate.toDateString() === yesterday.toDateString()) {
        return 'Ayer';
      } else {
        return validDate.toLocaleDateString('es-ES', {
          day: 'numeric',
          month: 'short',
        });
      }
    } catch (error) {
      logSanitizedClientError('Mood history date formatting failed', error);
      return 'Fecha inválida';
    }
  };

  const formatTime = (date: Date) => {
    try {
      let validDate: Date;
      
      // Manejar diferentes tipos de fecha (Firebase Timestamp, Date, string)
      if (date && typeof date === 'object' && 'toDate' in date) {
        // Firebase Timestamp
        validDate = (date as any).toDate();
      } else if (date instanceof Date) {
        validDate = date;
      } else {
        validDate = new Date(date);
      }
      
      if (isNaN(validDate.getTime())) {
        return 'Hora inválida';
      }

      return validDate.toLocaleTimeString('es-ES', {
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch (error) {
      logSanitizedClientError('Mood history time formatting failed', error);
      return 'Hora inválida';
    }
  };

  const handleEditClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (onEdit) {
      onEdit(moodLog);
    }
  };

  return (
    <div
      className='editorial-mood-record p-4'
    >
      {/* Header con fecha y hora */}
      <div className="editorial-mood-meta flex flex-wrap items-center justify-between gap-1 mb-2">
        <div className="flex items-center space-x-2">
          <Calendar className='w-4 h-4' />
          <span className='text-sm font-medium'>
            {formatDate(moodLog.date || moodLog.createdAt)}
          </span>
          <span className='text-xs'>
            {formatTime(moodLog.createdAt)}
          </span>
        </div>
        <div className='flex items-center gap-1'>
          <button
            onClick={handleEditClick}
            className='editorial-icon'
            title='Editar estado de ánimo'
            aria-label='Editar estado de ánimo'
          >
            <Edit className='w-4 h-4' />
          </button>
          {onDelete && (
            <button
              onClick={(event) => {
                event.stopPropagation();
                onDelete(moodLog);
              }}
              className='editorial-icon'
              title='Eliminar estado de ánimo'
              aria-label='Eliminar estado de ánimo'
            >
              <Trash2 className='w-4 h-4' />
            </button>
          )}
        </div>
      </div>

      {/* Estado de ánimo principal */}
      <div className='editorial-mood-score p-3 mb-3'>
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <span className="text-2xl" aria-hidden="true">{getMoodEmoji(moodLog.mood)}</span>
            <div>
              <div className='editorial-mood-value text-lg font-semibold'>
                {moodLog.mood}/10
              </div>
              <div className='text-sm'>
                Estado de ánimo
              </div>
            </div>
          </div>
          <Heart className='editorial-mood-symbol w-5 h-5' aria-hidden='true' />
        </div>
      </div>

      {/* Métricas adicionales */}
      {(moodLog.energy || moodLog.stress || moodLog.sleep) && (
        <div className="grid grid-cols-3 gap-2 mb-3">
          {moodLog.energy && (
            <div className="text-center">
              <div className='text-sm font-medium'>
                {moodLog.energy}/10
              </div>
              <div className='text-xs'>
                Energía
              </div>
            </div>
          )}
          {moodLog.stress && (
            <div className="text-center">
              <div className='text-sm font-medium'>
                {moodLog.stress}/10
              </div>
              <div className='text-xs'>
                Estrés
              </div>
            </div>
          )}
          {moodLog.sleep && (
            <div className="text-center">
              <div className='text-sm font-medium'>
                {moodLog.sleep}/10
              </div>
              <div className='text-xs'>
                Sueño
              </div>
            </div>
          )}
        </div>
      )}

      {/* Notas si las hay */}
      {moodLog.notes && (
        <div className='text-sm line-clamp-2'>
          {moodLog.notes.length > 100 
            ? moodLog.notes.substring(0, 100) + '...' 
            : moodLog.notes
          }
        </div>
      )}

      {/* Indicador de tendencia */}
      <div className="flex items-center justify-between mt-3">
        <div className="flex items-center space-x-1">
          <TrendingUp className='w-4 h-4' />
          <span className='text-xs'>
            Haz clic en el botón editar
          </span>
        </div>
        <Smile className='editorial-mood-symbol w-4 h-4' aria-hidden='true' />
      </div>
    </div>
  );
};

export default MoodHistoryCard;
