import React from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';

export type ThemePreference = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

const STORAGE_KEY = 'l2l_theme';

export function isThemePreference(value: unknown): value is ThemePreference {
  return value === 'system' || value === 'light' || value === 'dark';
}

export function getStoredTheme(): ThemePreference {
  try {
    if (typeof localStorage === 'undefined') return 'system';
    const raw = localStorage.getItem(STORAGE_KEY);
    return isThemePreference(raw) ? raw : 'system';
  } catch {
    return 'system';
  }
}

export function getSystemTheme(): ResolvedTheme {
  try {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return 'light';
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function resolveTheme(pref: ThemePreference, system: ResolvedTheme = getSystemTheme()): ResolvedTheme {
  return pref === 'system' ? system : pref;
}

export function applyTheme(pref: ThemePreference, system: ResolvedTheme = getSystemTheme()): ResolvedTheme {
  const resolved = resolveTheme(pref, system);
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.classList.toggle('dark', resolved === 'dark');
    root.style.colorScheme = resolved;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', resolved === 'dark' ? '#05171b' : '#0c343d');
  }
  return resolved;
}

interface ThemeContextValue {
  theme: ThemePreference;
  resolvedTheme: ResolvedTheme;
  setTheme: (next: ThemePreference) => void;
}

const ThemeContext = React.createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = React.useState<ThemePreference>(getStoredTheme);
  const [systemTheme, setSystemTheme] = React.useState<ResolvedTheme>(getSystemTheme);

  React.useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const sync = () => setSystemTheme(mq.matches ? 'dark' : 'light');
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  React.useEffect(() => {
    applyTheme(theme, systemTheme);
  }, [theme, systemTheme]);

  const setTheme = React.useCallback((next: ThemePreference) => {
    setThemeState(next);
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* ignore storage errors */
    }
  }, []);

  const resolvedTheme = resolveTheme(theme, systemTheme);
  const value = React.useMemo(() => ({ theme, resolvedTheme, setTheme }), [theme, resolvedTheme, setTheme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = React.useContext(ThemeContext);
  if (ctx) return ctx;
  return { theme: 'system', resolvedTheme: 'light', setTheme: () => {} };
}

const OPTIONS: Array<{ id: ThemePreference; label: string; Icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'system', label: 'System', Icon: Monitor },
  { id: 'light', label: 'Light', Icon: Sun },
  { id: 'dark', label: 'Dark', Icon: Moon },
];

export function ThemeToggle({ showLabels = false, className = '' }: { showLabels?: boolean; className?: string }) {
  const { theme, resolvedTheme, setTheme } = useTheme();
  return (
    <div
      role="group"
      aria-label="Color theme"
      className={`inline-flex items-center rounded-lg bg-brand-50 p-0.5 ring-1 ring-inset ring-brand-100 dark:bg-brand-950 dark:ring-brand-800 ${className}`}
    >
      {OPTIONS.map(({ id, label, Icon }) => {
        const active = theme === id;
        const title = id === 'system' ? `System (${resolvedTheme})` : `${label} theme`;
        return (
          <button
            key={id}
            type="button"
            onClick={() => setTheme(id)}
            aria-pressed={active}
            aria-label={title}
            title={title}
            className={`inline-flex items-center gap-1.5 rounded-md font-bold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 ${
              showLabels ? 'px-3 py-1.5 text-xs' : 'p-1.5 text-xs'
            } ${
              active
                ? 'bg-white text-brand-800 shadow-sm dark:bg-brand-800 dark:text-brand-50'
                : 'text-brand-400 hover:text-brand-700 dark:text-brand-400 dark:hover:text-brand-100'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {showLabels && <span>{label}</span>}
          </button>
        );
      })}
    </div>
  );
}
