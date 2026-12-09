import { ReactNode, createContext, useCallback, useContext, useEffect, useLayoutEffect, useState } from 'react';
import { useAuth } from './AuthContext';

export const moodPalettes = [
  { id: 'pino', label: 'Verde pino', swatch: '#164e41' },
  { id: 'tinta', label: 'Azul tinta', swatch: '#24518a' },
  { id: 'arcilla', label: 'Terracota', swatch: '#893e29' },
  { id: 'malva', label: 'Malva', swatch: '#71436f' },
] as const;
type MoodPalette = typeof moodPalettes[number]['id'];
const defaultPalette: MoodPalette = 'pino';

const readPalette = (key: string | null): MoodPalette => {
  if (!key) return defaultPalette;
  try {
    const value = localStorage.getItem(key);
    return moodPalettes.find(palette => palette.id === value)?.id ?? defaultPalette;
  } catch { return defaultPalette; }
};

interface ThemeContextType {
  isDarkMode: boolean;
  palette: MoodPalette;
  setPalette: (palette: MoodPalette) => void;
  toggleDarkMode: () => void;
  setDarkMode: (isDark: boolean) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

interface ThemeProviderProps {
  children: ReactNode;
}

const readTheme = (): string | null => {
  try { return localStorage.getItem('theme'); } catch { return null; }
};

const getInitialTheme = (): boolean => {
  const savedTheme = readTheme();
  if (savedTheme === 'dark' || savedTheme === 'light') {
    return savedTheme === 'dark';
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
};

const applyTheme = (isDark: boolean): void => {
  document.documentElement.classList.toggle('dark', isDark);
  document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
};

export const ThemeProvider = ({ children }: ThemeProviderProps) => {
  const [isDarkMode, setIsDarkMode] = useState(getInitialTheme);
  const { user } = useAuth();
  const paletteKey = user ? `mood-log:palette:v1:${user.uid}` : null;
  const [palettePreference, setPalettePreference] = useState(() => ({ key: paletteKey, value: readPalette(paletteKey) }));
  const palette = palettePreference.key === paletteKey ? palettePreference.value : readPalette(paletteKey);

  useLayoutEffect(() => {
    document.documentElement.dataset.moodPalette = palette;
    return () => { delete document.documentElement.dataset.moodPalette; };
  }, [palette]);

  useEffect(() => {
    setPalettePreference(current => current.key === paletteKey ? current : { key: paletteKey, value: readPalette(paletteKey) });
    if (!paletteKey) return;
    const syncPalette = (event: StorageEvent) => {
      if (event.key === paletteKey || event.key === null) {
        setPalettePreference({ key: paletteKey, value: readPalette(paletteKey) });
      }
    };
    window.addEventListener('storage', syncPalette);
    return () => window.removeEventListener('storage', syncPalette);
  }, [paletteKey]);

  const setPalette = useCallback((value: MoodPalette) => {
    if (!paletteKey) return;
    try { localStorage.setItem(paletteKey, value); } catch { /* Keep the choice for this session. */ }
    setPalettePreference({ key: paletteKey, value });
  }, [paletteKey]);


  useLayoutEffect(() => {
    applyTheme(isDarkMode);
  }, [isDarkMode]);

  const setDarkMode = useCallback((isDark: boolean) => {
    try { localStorage.setItem('theme', isDark ? 'dark' : 'light'); } catch { /* Keep the choice for this session. */ }
    setIsDarkMode(isDark);
  }, []);

  const toggleDarkMode = useCallback(() => {
    setDarkMode(!isDarkMode);
  }, [isDarkMode, setDarkMode]);

  useEffect(() => {
    const handleStorageChange = (event: StorageEvent) => {
      if (event.key !== 'theme') return;

      if (event.newValue === 'dark' || event.newValue === 'light') {
        setIsDarkMode(event.newValue === 'dark');
      } else {
        setIsDarkMode(window.matchMedia('(prefers-color-scheme: dark)').matches);
      }
    };

    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const handleSystemThemeChange = (event: MediaQueryListEvent) => {
      if (readTheme() === null) {
        setIsDarkMode(event.matches);
      }
    };

    window.addEventListener('storage', handleStorageChange);
    media.addEventListener('change', handleSystemThemeChange);
    return () => {
      window.removeEventListener('storage', handleStorageChange);
      media.removeEventListener('change', handleSystemThemeChange);
    };
  }, []);

  return (
    <ThemeContext.Provider value={{ isDarkMode, toggleDarkMode, setDarkMode, palette, setPalette }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = (): ThemeContextType => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
};
