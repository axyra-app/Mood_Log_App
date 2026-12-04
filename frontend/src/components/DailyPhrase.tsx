import { useEffect, useState } from 'react';

const bogotaDate = new Intl.DateTimeFormat('es-CO', {
  timeZone: 'America/Bogota',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
});

const phrases = [
  'No tienes que resolverlo todo hoy. Un paso pequeño también cuenta.',
  'Puedes recordar un momento sin sacar una conclusión sobre todo el día.',
  'Una palabra basta para dejar constancia de este momento.',
  'Si hoy no encuentras las palabras, puedes dejar la página abierta.',
  'A veces dos cosas distintas se sienten ciertas al mismo tiempo.',
  'Lo que sentiste merece un lugar, incluso si todavía no sabes cómo nombrarlo.',
  'Puedes poner un punto aquí y volver a esta página cuando quieras.',
  'Un día puede tener de todo. Puedes elegir qué momento guardar.',
  'Tu nota puede ser tan sencilla como lo que dirías en voz baja.',
  'Puedes escribir lo que pasó sin decidir todavía qué significa.',
  'Una página puede guardar algo que nadie más vio.',
  'Hay días que caben en una frase y otros que se quedan en una palabra.',
  'Si hoy se sintió distinto a ayer, puedes anotar esa diferencia.',
  'Puedes dejar una pregunta abierta en tu diario.',
];

function phraseForDate(now: Date) {
  const parts = bogotaDate.formatToParts(now);
  const year = Number(parts.find(part => part.type === 'year')?.value);
  const month = Number(parts.find(part => part.type === 'month')?.value);
  const day = Number(parts.find(part => part.type === 'day')?.value);
  const dayIndex = Date.UTC(year, month - 1, day) / 86_400_000;
  return phrases[((dayIndex % phrases.length) + phrases.length) % phrases.length];
}

export default function DailyPhrase() {
  const [phrase, setPhrase] = useState(() => phraseForDate(new Date()));

  useEffect(() => {
    const update = () => setPhrase(phraseForDate(new Date()));
    const timer = window.setInterval(update, 60_000);
    document.addEventListener('visibilitychange', update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);

  return phrase ? (
    <aside className='diary-daily-phrase' aria-label='Una frase para hoy'>
      <p className='diary-daily-label'>Una frase para hoy</p>
      <p>{phrase}</p>
    </aside>
  ) : null;
}
