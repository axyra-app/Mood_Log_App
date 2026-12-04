import { useState } from 'react';
import { Link } from 'react-router-dom';
import Logo from '../components/Logo';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';

const moods = ['Triste', 'Cansado', 'En calma', 'Contento'];
const previous = [
  { day: 'Ayer', mood: 'En calma', note: 'Salí a caminar antes de volver a casa.' },
  { day: 'Hace dos días', mood: 'Cansado', note: 'Necesitaba apagar el ruido un rato.' },
];

export default function Home() {
  const { user } = useAuth();
  const { isDarkMode, toggleDarkMode } = useTheme();
  const [choice, setChoice] = useState('');
  const [saved, setSaved] = useState('');
  const start = user ? '/journal' : '/register';

  return (
    <div className='open-book'>
      <header className='book-bar book-wrap'>
        <Link to='/' className='book-brand' aria-label='Mood Log, inicio'><Logo size='md' /></Link>
        <div className='book-actions'>
          <button type='button' className='book-theme' onClick={toggleDarkMode}>{isDarkMode ? 'Modo claro' : 'Modo oscuro'}</button>
          <Link to={user ? '/journal' : '/login'}>{user ? 'Mi diario' : 'Iniciar sesión'}</Link>
        </div>
      </header>
      <main id='contenido'>
        <section id='portada' className='book-wrap book-spread'>
          <div className='book-intro'>
            <h1>Si hoy solo tienes una palabra, con eso basta.</h1>
            <p>Guarda cómo te sentiste hoy para volver a ello después.</p>
            <div className='book-actions book-start'>
              <Link className='book-primary' to={start}>Empezar mi diario</Link>
              <a href='#ejemplo'>Probar con un ejemplo</a>
            </div>
          </div>
          <article className='book-paper book-cover-entry' aria-label='Entrada ficticia de ejemplo'>
            <p className='book-meta'>Mi diario <span>Entrada ficticia</span></p>
            <p className='book-date'>Ayer</p>
            <h2>En calma</h2>
            <p>Salí a caminar antes de volver a casa.</p>
          </article>
        </section>
        <section id='ejemplo' className='book-wrap book-demo'>
          <div>
            <p className='book-meta'>Registro de ejemplo</p>
            <h2>¿Cómo te sentiste hoy?</h2>
            <p>Prueba con un ánimo. El ejemplo solo vive en esta página.</p>
          </div>
          <form className='book-paper book-form' onSubmit={(event) => { event.preventDefault(); if (choice) setSaved(choice); }}>
            <fieldset>
              <legend>Elige un ánimo</legend>
              <div className='book-options'>
                {moods.map(mood => (
                  <label key={mood}>
                    <input type='radio' name='demo-mood' value={mood} checked={choice === mood} onChange={() => setChoice(mood)} />
                    {mood}
                  </label>
                ))}
              </div>
            </fieldset>
            <button type='submit' className='book-primary' disabled={!choice}>Guardar ejemplo</button>
            <p className='book-confirmation' role='status'>{saved && 'Ejemplo guardado en el historial como Hoy.'}</p>
          </form>
        </section>
        <section id='historial' className='book-wrap book-history'>
          <div>
            <p className='book-meta'>Historial de ejemplo</p>
            <h2>Vuelve a lo que sentiste.</h2>
            <p>Cada entrada conserva su lugar entre tus días.</p>
          </div>
          <ol className='book-paper book-entries' aria-label='Entradas ficticias'>
            {saved && <li className='book-arrival' key={saved}><p className='book-date'>Hoy</p><h3>{saved}</h3></li>}
            {previous.map(entry => (
              <li key={entry.day}><p className='book-date'>{entry.day}</p><h3>{entry.mood}</h3><p>{entry.note}</p></li>
            ))}
          </ol>
        </section>
        <section id='privacidad' className='book-wrap book-close'>
          <h2>Tu diario tiene su lugar.</h2>
          <p>La demostración no requiere cuenta. Para guardar tus propias entradas y volver a ellas, inicia sesión en Mood Log.</p>
          <Link to='/privacy'>Cómo se usan tus datos</Link>
          <Link className='book-primary' to={start}>Empezar mi diario</Link>
        </section>
      </main>
      <footer id='cierre' className='book-wrap book-bar book-footer'>
        <Logo size='sm' />
        <div className='book-actions'><Link to='/terms'>Términos</Link><Link to='/privacy'>Privacidad</Link></div>
      </footer>
    </div>
  );
}
