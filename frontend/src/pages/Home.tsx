import { ArrowDown, ArrowRight, ArrowUpRight, Moon, Sun } from 'lucide-react';
import { Link } from 'react-router-dom';
import FieldArtwork from '../components/FieldArtwork';
import BrandMark from '../components/BrandMark';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import './Home.css';

const steps = [
  ['Registra tu ánimo', 'Elige cómo te sientes. Puedes guardar solo eso y seguir con tu día.'],
  ['Escribe si quieres', 'Añade una nota cuando quieras recordar qué pasó o qué te hizo sentir así.'],
  ['Mira tu historial', 'Vuelve a tus registros y observa cómo cambia tu ánimo con el tiempo.'],
];

export default function Home() {
  const { user } = useAuth();
  const { isDarkMode, toggleDarkMode } = useTheme();
  const start = user ? '/journal' : '/register';
  const action = user ? 'Abrir mi diario' : 'Empezar mi diario';
  const ThemeIcon = isDarkMode ? Sun : Moon;

  return (
    <div className="field-home safe-area-top safe-area-bottom">
      <a className="field-skip" href="#contenido">Saltar al contenido</a>
      <header className="field-wrap field-bar">
        <Link to="/" className="field-brand" aria-label="Mood Log, inicio"><BrandMark /> Mood Log</Link>
        <nav className="field-nav" aria-label="Navegación principal">
          <a className="field-nav-how" href="#como-funciona">Cómo funciona</a>
          <Link to={user ? '/journal' : '/login'}>{user ? 'Mi diario' : 'Iniciar sesión'} <ArrowUpRight size={15} aria-hidden="true" /></Link>
          <button type="button" className="field-theme" onClick={toggleDarkMode} aria-label={isDarkMode ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}>
            <ThemeIcon size={18} strokeWidth={1.65} aria-hidden="true" />
          </button>
        </nav>
      </header>
      <main id="contenido" tabIndex={-1}>
        <section className="field-wrap field-hero" aria-labelledby="field-title">
          <div className="field-intro">
            <p className="field-label">Diario personal de ánimo</p>
            <h1 id="field-title">Si hoy solo tienes una palabra, <em>con eso basta.</em></h1>
            <p className="field-description">Registra cómo te sientes, escribe cuando quieras y vuelve a tus días para entenderlos mejor.</p>
            <div className="field-actions">
              <Link className="field-primary" to={start}>{action}<ArrowRight size={18} aria-hidden="true" /></Link>
              <a className="field-text-link" href="#como-funciona" aria-label="Ver cómo funciona">Ver cómo funciona <ArrowDown size={16} aria-hidden="true" /></a>
            </div>
          </div>
          <figure className="field-art">
            <FieldArtwork />
          </figure>
        </section>
        <section id="como-funciona" className="field-wrap field-method" aria-labelledby="field-method-title">
          <div>
            <p className="field-label">Cómo funciona</p>
            <h2 id="field-method-title">Un diario a tu ritmo.</h2>
          </div>
          <ol className="field-steps">
            {steps.map(([title, text], index) => (
              <li key={title}>
                <span aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
                <div><h3>{title}</h3><p>{text}</p></div>
              </li>
            ))}
          </ol>
        </section>
        <section id="privacidad" className="field-privacy" aria-labelledby="field-privacy-title">
          <div className="field-wrap field-privacy-inner">
            <div>
              <p className="field-label">Tu información</p>
              <h2 id="field-privacy-title">Tu diario es personal.</h2>
              <p>Consulta qué datos guarda Mood Log y qué opciones tienes para gestionarlos.</p>
            </div>
            <Link className="field-text-link" to="/privacy">Cómo se usan tus datos <ArrowUpRight size={17} aria-hidden="true" /></Link>
          </div>
        </section>
        <section className="field-wrap field-close" aria-labelledby="field-close-title">
          <h2 id="field-close-title">Tu diario empieza hoy.</h2>
          <Link className="field-primary" to={start}>{action}<ArrowRight size={18} aria-hidden="true" /></Link>
        </section>
      </main>
      <footer className="field-wrap field-bar field-footer">
        <Link className="field-brand" to="/" aria-label="Mood Log, volver al inicio"><BrandMark size={22} /> Mood Log</Link>
        <div><Link to="/terms">Términos</Link><Link to="/privacy">Privacidad</Link></div>
      </footer>
    </div>
  );
}
