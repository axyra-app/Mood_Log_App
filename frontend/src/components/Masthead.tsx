import { Moon, Sun } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useTheme } from '../contexts/ThemeContext';
import BrandMark from './BrandMark';
import './Masthead.css';

export default function Masthead({ inside = false, children, context }: {
  inside?: boolean;
  children: ReactNode;
  context?: ReactNode;
}) {
  const { isDarkMode, toggleDarkMode } = useTheme();
  const ThemeIcon = isDarkMode ? Sun : Moon;

  return (
    <header className={inside ? 'field-masthead-inside safe-area-top' : undefined}>
      <div className="field-wrap field-bar">
        <Link to={inside ? '/dashboard' : '/'} className="field-brand" aria-label="Mood Log, inicio">
          <BrandMark /> Mood Log
        </Link>
        <nav className="field-nav" aria-label={inside ? "Controles del diario" : "Navegación principal"}>
          {children}
          <button type="button" className="field-theme" onClick={toggleDarkMode} aria-label={isDarkMode ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}>
            <ThemeIcon size={18} strokeWidth={1.65} aria-hidden="true" />
          </button>
        </nav>
      </div>
      {context}
    </header>
  );
}
