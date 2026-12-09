import { useState } from 'react';
import { Link } from 'react-router-dom';
import './FirstRunGuide.css';

// The guide is for accounts created starting with this rollout, not for old
// accounts whose journals happen to be empty.
const ROLLOUT_AT = Date.parse('2026-12-09T02:10:44Z');
const FIRST_WEEK_MS = 7 * 24 * 60 * 60 * 1000;

type Props = { uid: string; creationTime?: string };

function isNewAccount(creationTime?: string) {
  const createdAt = creationTime ? Date.parse(creationTime) : NaN;
  const now = Date.now();
  return createdAt >= ROLLOUT_AT && createdAt <= now && now - createdAt < FIRST_WEEK_MS;
}

export default function FirstRunGuide({ uid, creationTime }: Props) {
  const key = 'mood-log:first-run-guide:v1:' + uid;
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(key) === 'dismissed';
    } catch {
      return false;
    }
  });

  if (dismissed || !isNewAccount(creationTime)) return null;

  function dismiss() {
    setDismissed(true);
    try {
      localStorage.setItem(key, 'dismissed');
    } catch {
      // Some browsers block local storage. The guide still closes for now.
    }
  }

  return (
    <section className="first-run-guide" aria-labelledby="first-run-guide-heading">
      <div className="first-run-guide-header">
        <h2 id="first-run-guide-heading">Empieza a tu ritmo</h2>
        <button type="button" className="diary-link" onClick={dismiss}>Cerrar guía</button>
      </div>
      <p>Tu diario es personal. Prueba lo que te sirva; no hay un orden obligatorio.</p>
      <ul>
        <li><Link className="diary-link" to="/mood-flow">Registra cómo te sientes</Link></li>
        <li><Link className="diary-link" to="/journal">Escribe en tu diario</Link></li>
        <li><Link className="diary-link" to="/settings#recordatorio-diario">Elige cuándo recibir un recordatorio</Link></li>
      </ul>
    </section>
  );
}
