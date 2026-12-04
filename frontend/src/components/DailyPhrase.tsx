import { useEffect, useState } from 'react';

import { phraseForDate } from '../utils/dailyPhrase';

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
