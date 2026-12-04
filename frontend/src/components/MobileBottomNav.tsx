import { useEffect } from 'react';
import { BarChart3, BookOpen, Heart, Home, User } from 'lucide-react';
import { NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';

const tabs = [
  { label: 'Inicio', to: '/dashboard', icon: Home },
  { label: 'Ánimo', to: '/mood-flow', icon: Heart },
  { label: 'Diario', to: '/journal', icon: BookOpen },
  { label: 'Tendencias', to: '/statistics', icon: BarChart3 },
  { label: 'Perfil', to: '/profile', icon: User },
];

const mobileRoutes = new Set([
  '/dashboard',
  '/mood-flow',
  '/journal',
  '/statistics',
  '/reports',
  '/profile',
  '/settings',
]);

const MobileBottomNav = () => {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const isVisible = Boolean(user && mobileRoutes.has(pathname));

  useEffect(() => {
    document.body.classList.toggle('has-mobile-bottom-nav', isVisible);
    return () => document.body.classList.remove('has-mobile-bottom-nav');
  }, [isVisible]);

  if (!isVisible) return null;

  return (
    <nav className='mobile-bottom-nav fixed inset-x-0 bottom-0 z-40 flex items-stretch px-1 md:hidden' aria-label='Navegación principal'>
      {tabs.map(({ label, to, icon: Icon }) => {
        const isCurrent = pathname === to || (to === '/profile' && pathname === '/settings');

        return (
          <NavLink
            key={to}
            to={to}
            aria-current={isCurrent ? 'page' : undefined}
            className='editorial-nav-link'
          >
            <span className='editorial-nav-icon'>
              <Icon aria-hidden='true' className='h-5 w-5' strokeWidth={isCurrent ? 2.4 : 1.9} />
            </span>
            <span className='max-w-full truncate'>{label}</span>
          </NavLink>
        );
      })}
    </nav>
  );
};

export default MobileBottomNav;
