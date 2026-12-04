import { Link } from 'react-router-dom';
import Logo from '../components/Logo';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';

export default function Home() {
  const { user } = useAuth();
  const { isDarkMode, toggleDarkMode } = useTheme();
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
              <a href='#como-funciona'>Cómo funciona</a>
            </div>
          </div>
          <aside className='book-paper book-cover-guide' aria-labelledby='book-guide'>
            <p className='book-meta'>Tu espacio</p>
            <h2 id='book-guide'>Un diario a tu ritmo.</h2>
            <ul className='book-guide-list'>
              <li>Registra tu ánimo.</li>
              <li>Escribe una nota si quieres.</li>
              <li>Vuelve a tus días cuando lo necesites.</li>
            </ul>
          </aside>
        </section>
        <section id='como-funciona' className='book-wrap book-how'>
          <div>
            <p className='book-meta'>Tu historial</p>
            <h2>Vuelve a lo que sentiste.</h2>
          </div>
          <p>Mira tus registros en orden y vuelve a leer tus notas. Tu historial empieza con tu primera entrada.</p>
        </section>
        <section id='privacidad' className='book-wrap book-close'>
          <h2>Tu diario tiene su lugar.</h2>
          <p>{user ? 'Abre tu diario para ver tus entradas.' : 'Inicia sesión para guardar tus entradas y volver a ellas.'}</p>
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
