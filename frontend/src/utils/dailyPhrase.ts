import dailyPhrases from '../content/dailyPhrases.json' with { type: 'json' };

const bogotaDate = new Intl.DateTimeFormat('es-CO', {
  timeZone: 'America/Bogota',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const legacyMonthlyPhrases = [
  'Empieza por lo que sí puedes hacer. Lo demás no tiene que quedar resuelto esta mañana.',
  'Antes de abrir otro chat, pregúntate qué necesitas tú.',
  'Que algo te importe no significa que tengas que cargar con todo.',
  'Si hoy el día se te hace pesado, no tienes que cargarlo solo.',
  'No hace falta tener ganas para dar el primer paso. Hazlo lo bastante pequeño.',
  'Si el plan ya no te sirve, cambiarlo también es avanzar.',
  'Tomarte diez minutos para respirar no le quita valor a lo que haces.',
  'No le pidas a un mal rato que te diga cómo va toda tu vida.',
  'Hay conversaciones que empiezan con un simple «¿tienes un minuto?».',
  'Antes de exigirte más, revisa si has comido, dormido o descansado.',
  'Puedes alegrarte por algo pequeño aunque lo demás siga complicado.',
  'Si necesitas decir que no, no tienes que preparar un discurso.',
  'Una vuelta a la cuadra no cambia el día entero, pero puede cambiar la próxima media hora.',
  'Hoy también vale terminar algo en vez de dejarlo perfecto.',
  'Esa tarea que llevas aplazando quizá solo necesita cinco minutos para arrancar.',
  'No tienes que estar al día con todo para sacar un rato para ti.',
  'Si hoy vas más lento, haz lo importante primero y deja espacio para lo demás.',
  'Date el mismo margen de equivocarte que le darías a alguien que quieres.',
  'Cuando extrañes a alguien, decirle «me acordé de ti» puede ser suficiente.',
  'Si no sabes qué hacer con todo lo que sientes, empieza por reconocer una sola cosa.',
  'No compares lo que te costó el día con lo fácil que le pareció a otra persona.',
  'Si algo salió mal, puedes corregirlo sin pasar el resto del día castigándote.',
  'También merece atención lo que salió bien y nadie vio.',
  'Pedir compañía no te obliga a explicar todo lo que te pasa.',
  'Si todo parece urgente, elige qué necesita de ti en los próximos diez minutos.',
  'Cuando cambies de opinión, vale la pena preguntarte qué aprendiste, no qué perdiste.',
  'Una pausa a tiempo puede evitar que termines respondiendo desde el cansancio.',
  'Prueba hoy con un plan que te deje un poco de energía al final.',
  'No hace falta recuperar todo el tiempo perdido. Empieza por la próxima hora.',
  'Antes de pensar en lo que faltó, reconoce una cosa que sí sacaste adelante.',
  'Quédate con algo que te hizo bien este mes. No necesita ser un gran logro.',
];

const cierre2026: Readonly<Record<string, string>> = dailyPhrases.cierre2026;
const annualPhrases: Readonly<Record<string, string>> = dailyPhrases.calendario2027;

export function phraseForDate(now: Date): string {
  if (!Number.isFinite(now.getTime())) return '';
  const parts = bogotaDate.formatToParts(now);
  const year = Number(parts.find(part => part.type === 'year')?.value);
  const month = parts.find(part => part.type === 'month')?.value;
  const day = parts.find(part => part.type === 'day')?.value;
  const dateKey = `${month}-${day}`;

  if (year === 2026 && cierre2026[dateKey]) return cierre2026[dateKey];
  if (year >= 2027) return dateKey === '02-29' ? dailyPhrases.diaBisiesto : annualPhrases[dateKey] ?? '';
  return legacyMonthlyPhrases[Number(day) - 1] ?? '';
}
