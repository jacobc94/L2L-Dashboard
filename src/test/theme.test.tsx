import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ThemeToggle, getStoredTheme, isThemePreference, resolveTheme } from '../theme';
import { StoreProvider } from '../store';
import { buildSeed } from '../data/seed';
import { Shell } from '../components/Shell';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('theme utilities', () => {
  it('validates theme preferences', () => {
    expect(isThemePreference('system')).toBe(true);
    expect(isThemePreference('light')).toBe(true);
    expect(isThemePreference('dark')).toBe(true);
    expect(isThemePreference('sepia')).toBe(false);
    expect(isThemePreference(null)).toBe(false);
  });

  it('resolves system and explicit themes', () => {
    expect(resolveTheme('system', 'dark')).toBe('dark');
    expect(resolveTheme('system', 'light')).toBe('light');
    expect(resolveTheme('dark', 'light')).toBe('dark');
    expect(resolveTheme('light', 'dark')).toBe('light');
  });

  it('defaults stored theme to system when unavailable or invalid', () => {
    expect(getStoredTheme()).toBe('system');
    vi.stubGlobal('localStorage', { getItem: () => 'dark' });
    expect(getStoredTheme()).toBe('dark');
    vi.stubGlobal('localStorage', { getItem: () => 'invalid' });
    expect(getStoredTheme()).toBe('system');
  });

  it('renders ThemeToggle in Shell header', () => {
    const html = renderToStaticMarkup(
      <StoreProvider initial={buildSeed('2026-11-04')} initialAuth={{ role: 'client', id: 'c_maria' }}>
        <Shell active="home"><div /></Shell>
      </StoreProvider>,
    );
    expect(html).toContain('aria-label="Color theme"');
    expect(html).toContain('Light theme');
    expect(html).toContain('Dark theme');
  });

  it('renders labeled ThemeToggle when showLabels is true', () => {
    const html = renderToStaticMarkup(<ThemeToggle showLabels />);
    expect(html).toContain('System');
    expect(html).toContain('Light');
    expect(html).toContain('Dark');
  });
});
