export const MIA_CONTEXT_VERSION = 'mia-context-v1';
export const MIA_MEMORY_LIMIT = 500;
export const MIA_MOOD_LOOKBACK_DAYS = 7;
export const MIA_MOOD_SAMPLE_LIMIT = 5;

export const sanitizeMiaMemory = (value: unknown): string => {
  if (typeof value !== 'string') return '';
  const note = value.trim();
  return note.length <= MIA_MEMORY_LIMIT ? note : '';
};

const getMiaProfileName = (name: unknown, email?: string): string => {
  const value = typeof name === 'string' ? name.trim() : '';
  const shortName = value.split(/\s+/)[0];
  const emailPrefix = email?.split('@')[0];
  if (!shortName || shortName.length > 40 || value.includes('@')
    || /[\p{Cc}\p{Cf}]/u.test(shortName)
    || value.toLowerCase() === emailPrefix?.toLowerCase()) return '';
  return shortName;
};

export const getMiaGreeting = (name: unknown, email?: string): string => {
  const shortName = getMiaProfileName(name, email);
  return shortName ? `Hola, ${shortName}. Soy MIA. ¿Cómo va tu ánimo hoy?`
    : 'Hola, soy MIA. Este es un espacio para hablar de cómo te sientes, sin juicios. ¿Cómo va tu ánimo hoy?';
};

const localNameQuestions = new Set([
  'como me llamo', 'cual es mi nombre', 'cual es mi apodo', 'sabes mi nombre',
  'sabes como me llamo', 'recuerdas mi nombre', 'me recuerdas mi nombre', 'como me llamas',
  'me dices como me llamo', 'me puedes decir mi nombre',
]);

export const getMiaLocalNameReply = (message: string, name: unknown, email?: string): string | null => {
  const question = message.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/^[¿¡\s]+|[?!.,\s]+$/g, '').replace(/\s+/g, ' ')
    .replace(/^(?:hola(?:\s*,?\s*mia)?|mia)\s*[,!.:]?\s+/, '')
    .replace(/^[¿¡\s]+/, '');
  if (!localNameQuestions.has(question)) return null;
  const shortName = getMiaProfileName(name, email);
  return shortName ? `En tu perfil apareces como ${shortName}.`
    : 'Todavía no tengo un nombre para llamarte. Puedes agregar tu apodo en Configuración → Perfil.';
};
