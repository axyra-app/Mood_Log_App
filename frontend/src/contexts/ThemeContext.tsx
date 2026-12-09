import { ReactNode, createContext, useCallback, useContext, useEffect, useLayoutEffect, useState } from 'react';
import { useAuth } from './AuthContext';
import { customAccentTokens, DEFAULT_CUSTOM_ACCENT, isCustomAccent } from '../utils/customAccent';

export const moodPalettes = [
  { id: 'pino', label: 'Verde pino', swatch: '#164e41' },
  { id: 'tinta', label: 'Azul tinta', swatch: '#24518a' },
  { id: 'arcilla', label: 'Terracota', swatch: '#893e29' },
  { id: 'malva', label: 'Malva', swatch: '#71436f' },
] as const;
type MoodPalette = typeof moodPalettes[number]['id'] | 'custom';
const defaultPalette: MoodPalette = 'pino';

const defaultPaletteValue = { palette: defaultPalette, customAccent: DEFAULT_CUSTOM_ACCENT };

const readPalette = (key: string | null): { palette: MoodPalette; customAccent: string } => {
  if (!key) return defaultPaletteValue;
  try {
    const value = localStorage.getItem(key);
    const accent = localStorage.getItem(`${key}:accent`);
    return {
      palette: value === 'custom' ? 'custom' : moodPalettes.find(palette => palette.id === value)?.id ?? defaultPalette,
      customAccent: isCustomAccent(accent) ? accent.toLowerCase() : DEFAULT_CUSTOM_ACCENT,
    };
  } catch { return defaultPaletteValue; }
};

interface ThemeContextType {
  isDarkMode: boolean;
  palette: MoodPalette;
  setPalette: (palette: MoodPalette) => void;
  customAccent: string;
  setCustomAccent: (accent: string) => void;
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
  const { palette, customAccent } = palettePreference.key === paletteKey ? palettePreference.value : readPalette(paletteKey);

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.moodPalette = palette;
    if (palette === 'custom') {
      const { color, hover } = customAccentTokens(customAccent, isDarkMode);
      root.style.setProperty('--mood-custom-accent', color);
      root.style.setProperty('--mood-custom-hover', hover);
    }
    return () => {
      delete root.dataset.moodPalette;
      root.style.removeProperty('--mood-custom-accent');
      root.style.removeProperty('--mood-custom-hover');
    };
  }, [palette, customAccent, isDarkMode]);

  useEffect(() => {
    setPalettePreference(current => current.key === paletteKey ? current : { key: paletteKey, value: readPalette(paletteKey) });
    if (!paletteKey) return;
    const syncPalette = (event: StorageEvent) => {
      if (event.key === paletteKey || event.key === `${paletteKey}:accent` || event.key === null) {
        setPalettePreference({ key: paletteKey, value: readPalette(paletteKey) });
      }
    };
    window.addEventListener('storage', syncPalette);
    return () => window.removeEventListener('storage', syncPalette);
  }, [paletteKey]);

  const setPalette = useCallback((value: MoodPalette) => {
    if (!paletteKey) return;
    try { localStorage.setItem(paletteKey, value); } catch { /* Keep the choice for this session. */ }
    setPalettePreference(current => ({
      key: paletteKey,
      value: { ...(current.key === paletteKey ? current.value : readPalette(paletteKey)), palette: value },
    }));
  }, [paletteKey]);

  const setCustomAccent = useCallback((value: string) => {
    if (!paletteKey || !isCustomAccent(value)) return;
    const accent = value.toLowerCase();
    try { localStorage.setItem(`${paletteKey}:accent`, accent); } catch { /* Keep the choice for this session. */ }
    setPalettePreference(current => ({
      key: paletteKey,
      value: { ...(current.key === paletteKey ? current.value : readPalette(paletteKey)), customAccent: accent },
    }));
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
    <ThemeContext.Provider value={{ isDarkMode, toggleDarkMode, setDarkMode, palette, setPalette, customAccent, setCustomAccent }}>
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
