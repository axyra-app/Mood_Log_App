import { ArrowLeft, ChevronDown, LogOut } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { toast } from 'react-hot-toast';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { logSanitizedClientError } from '../utils/safeClientLog';
import Masthead from './Masthead';

interface HeaderProps {
  title?: string;
  subtitle?: string;
  showBackButton?: boolean;
  backTo?: string;
  backLabel?: string;
  actions?: ReactNode;
}

export default function Header({
  title,
  subtitle,
  showBackButton = true,
  backTo = '/dashboard',
  backLabel = 'Volver al inicio',
  actions,
}: HeaderProps) {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [showUserMenu, setShowUserMenu] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  async function handleLogout() {
    setShowUserMenu(false);
    try {
      await logout();
      navigate('/');
      toast.success('Sesión cerrada exitosamente');
    } catch (error) {
      logSanitizedClientError('Header sign-out failed', error);
      toast.error('Error al cerrar sesión');
    }
  }

  return (
    <Masthead inside context={(showBackButton || title || subtitle || actions) && (
      <div className="field-wrap field-masthead-context">
        {showBackButton && (
          <button type="button" className="field-masthead-back" aria-label={backLabel} title={backLabel}
            onClick={() => backTo ? navigate(backTo) : navigate(-1)}>
            <ArrowLeft size={19} aria-hidden="true" />
          </button>
        )}
        {(title || subtitle) && (
          <div className="min-w-0 flex-1">
            {title && <h1>{title}</h1>}
            {subtitle && <p>{subtitle}</p>}
          </div>
        )}
        {actions && <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">{actions}</div>}
      </div>
    )}>
      <div className="field-account" onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setShowUserMenu(false);
      }} onKeyDown={(event) => {
        if (event.key === 'Escape' && showUserMenu) {
          setShowUserMenu(false);
          menuButton.current?.focus();
        }
      }}>
        <button type="button" ref={menuButton} className="field-nav-link" aria-label="Menú de mi cuenta"
          aria-expanded={showUserMenu} aria-controls={menuId} onClick={() => setShowUserMenu(!showUserMenu)}>
          Mi cuenta <ChevronDown size={15} aria-hidden="true" />
        </button>
        <div id={menuId} className="field-account-panel" hidden={!showUserMenu}>
          <Link to="/settings" onClick={() => setShowUserMenu(false)}>Configuración</Link>
          <Link to="/profile" onClick={() => setShowUserMenu(false)}>Mi perfil</Link>
          <button type="button" onClick={handleLogout}>
            <LogOut size={16} aria-hidden="true" /> Cerrar sesión
          </button>
        </div>
      </div>
    </Masthead>
  );
}
