import { normalizeJournalAnalysis } from '../../src/utils/journalAnalysisResult.ts';
import type { JournalAnalysisResult } from '../../src/utils/journalAnalysisResult.ts';
import { normalizeMoodAnalysis } from '../../src/utils/moodAnalysisResult.ts';
import type { MoodAnalysisResult } from '../../src/utils/moodAnalysisResult.ts';

export type AiResponseTask = 'chat' | 'journal-analysis' | 'mood-analysis';
export type NormalizedAiResult = string | JournalAnalysisResult | MoodAnalysisResult;

export const MAX_CHAT_RESPONSE_CHARACTERS = 8_000;

// The chat provider may mirror the JSON envelope used for optional context.
// Show only the reply, never the surrounding context.
const normalizeChatText = (value: string): string => {
  const formatError = () => new Error('La respuesta de chat no tiene un formato válido.');
  let text = value.trim();
  const fencedJson = text.match(/^```(?:json)?\s+(\{[\s\S]*\})\s*```$/i);
  if (fencedJson) text = fencedJson[1].trim();

  if (text.startsWith('{')) {
    let parsed: unknown;
    try { parsed = JSON.parse(text); } catch { throw formatError(); }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw formatError();
    const reply = parsed as Record<string, unknown>;
    const message = typeof reply.mensaje === 'string' ? reply.mensaje : reply.message;
    if (typeof message !== 'string') throw formatError();
    text = message.trim();
  }

  if (!text || /```|^[{\[]|[,{]\s*"(?:contexto|context|nivelesRecientes|recuerdoElegido)"\s*:/i.test(text)) {
    throw formatError();
  }
  return text;
};

export const normalizeAiProviderResult = (
  task: AiResponseTask,
  value: unknown,
): NormalizedAiResult => {
  if (task === 'chat') {
    if (typeof value !== 'string' || !value.trim()) {
      throw new Error('La respuesta de chat no tiene un formato válido.');
    }
    if (value.length > MAX_CHAT_RESPONSE_CHARACTERS) {
      throw new Error('La respuesta de chat supera el tamaño permitido.');
    }
    return normalizeChatText(value);
  }
  if (task === 'journal-analysis') return normalizeJournalAnalysis(value);
  return normalizeMoodAnalysis(value);
};
