export const MIA_CONTEXT_VERSION = 'mia-context-v1';
export const MIA_MEMORY_LIMIT = 500;
export const MIA_MOOD_LOOKBACK_DAYS = 7;
export const MIA_MOOD_SAMPLE_LIMIT = 5;

export const sanitizeMiaMemory = (value: unknown): string => {
  if (typeof value !== 'string') return '';
  const note = value.trim();
  return note.length <= MIA_MEMORY_LIMIT ? note : '';
};

export const getMiaGreeting = (name: unknown): string => {
  const shortName = typeof name === 'string' ? name.trim().split(/\s+/)[0] : '';
  return shortName && shortName.length <= 40 && !shortName.includes('@')
    ? `Hola, ${shortName}. Soy MIA. ¿Cómo va tu ánimo hoy?`
    : 'Hola, soy MIA. Este es un espacio para hablar de cómo te sientes, sin juicios. ¿Cómo va tu ánimo hoy?';
};
