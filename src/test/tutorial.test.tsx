import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildSeed } from '../data/seed';
import { emptyState, StoreProvider } from '../store';
import { Shell } from '../components/Shell';
import {
  getCompletedSteps,
  getSavedTourSession,
  hasSeenTutorial,
  markStepCompleted,
  resetCompletedSteps,
  setSavedTourSession,
  setTutorialSeenLocal,
} from '../tutorial/storage';
import { ADMIN_STEPS, CLIENT_STEPS, COACH_STEPS, CURRICULA, essentialsSteps, groupStepsByChapter } from '../tutorial/tutorialData';

function createFakeStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() { return map.size; },
    clear: () => map.clear(),
    getItem: (k: string) => map.get(k) ?? null,
    key: (i: number) => [...map.keys()][i] ?? null,
    removeItem: (k: string) => { map.delete(k); },
    setItem: (k: string, v: string) => { map.set(k, String(v)); },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('in-app interactive tutorial curricula', () => {
  it('defines comprehensive, non-overlapping steps and FAQs for client, admin, and coach', () => {
    expect(CLIENT_STEPS.length).toBeGreaterThanOrEqual(14);
    expect(ADMIN_STEPS.length).toBeGreaterThanOrEqual(18);
    expect(COACH_STEPS.length).toBeGreaterThanOrEqual(10);

    for (const role of ['client', 'admin', 'coach'] as const) {
      const c = CURRICULA[role];
      const ids = new Set(c.steps.map((s) => s.id));
      expect(ids.size).toBe(c.steps.length);
      expect(c.faqs.length).toBeGreaterThanOrEqual(6);
      for (const step of c.steps) {
        expect(step.title.length).toBeGreaterThan(5);
        expect(step.summary.length).toBeGreaterThan(20);
        expect(step.highlights.length).toBeGreaterThanOrEqual(3);
        expect(step.tip.length).toBeGreaterThan(15);
      }
      const chapters = groupStepsByChapter(c.steps);
      expect(chapters.length).toBeGreaterThanOrEqual(4);
      expect(chapters.reduce((sum, g) => sum + g.items.length, 0)).toBe(c.steps.length);
    }
  });

  it('offers a short essentials tour for each role', () => {
    for (const role of ['client', 'admin', 'coach'] as const) {
      const ess = essentialsSteps(role);
      expect(ess.length).toBeGreaterThanOrEqual(5);
      expect(ess.length).toBeLessThan(CURRICULA[role].steps.length);
      expect(ess.every((s) => s.essentials)).toBe(true);
    }
  });

  it('resolves dynamic workspace routes for populated and empty states', () => {
    const populated = buildSeed('2026-11-04');
    const empty = emptyState();
    const workspaceStep = ADMIN_STEPS.find((s) => s.id === 'admin-workspace-tabs')!;
    const sessionsStep = ADMIN_STEPS.find((s) => s.id === 'admin-workspace-sessions')!;

    expect(workspaceStep.getRoute!(populated, 'st_lynne')).toBe('/engagements/e_maria');
    expect(sessionsStep.getRoute!(populated, 'st_lynne')).toBe('/engagements/e_maria/sessions');
    expect(workspaceStep.getRoute!(empty, 'st_lynne')).toBe('/engagements');
    expect(sessionsStep.getRoute!(empty, 'st_lynne')).toBe('/engagements');
  });
});

describe('tutorial storage & first-login state', () => {
  it('safely defaults when window storage is unavailable (SSR)', () => {
    expect(hasSeenTutorial({ mode: 'demo', userId: 'c_maria' })).toBe(false);
    expect(getCompletedSteps('client', 'c_maria')).toBeInstanceOf(Array);
    expect(getSavedTourSession('c_maria')).toBeNull();
  });

  it('tracks first-login seen flags, step completion, and active tour session per user', () => {
    const localStorage = createFakeStorage();
    const sessionStorage = createFakeStorage();
    vi.stubGlobal('window', { localStorage, sessionStorage });

    expect(hasSeenTutorial({ mode: 'demo', userId: 'c_maria' })).toBe(false);
    setTutorialSeenLocal({ mode: 'demo', userId: 'c_maria' });
    expect(hasSeenTutorial({ mode: 'demo', userId: 'c_maria' })).toBe(true);
    // Another user has still not seen their first-login tutorial
    expect(hasSeenTutorial({ mode: 'demo', userId: 'st_lynne' })).toBe(false);
    // Server-reported seen flag syncs to local storage in cloud mode
    expect(hasSeenTutorial({ mode: 'cloud', userId: 'st_lynne', serverSeen: true })).toBe(true);
    expect(hasSeenTutorial({ mode: 'cloud', userId: 'st_lynne', serverSeen: false })).toBe(true);

    // Step progress
    expect(markStepCompleted('client', 'c_maria', 'client-welcome')).toEqual(['client-welcome']);
    expect(markStepCompleted('client', 'c_maria', 'client-sidebar')).toEqual(['client-welcome', 'client-sidebar']);
    expect(markStepCompleted('client', 'c_maria', 'client-welcome')).toEqual(['client-welcome', 'client-sidebar']);
    resetCompletedSteps('client', 'c_maria');
    expect(getCompletedSteps('client', 'c_maria')).toEqual([]);

    // Active session across reloads
    setSavedTourSession('c_maria', { view: 'tour', stepIndex: 4, firstLogin: true, essentials: true });
    expect(getSavedTourSession('c_maria')).toEqual({ view: 'tour', stepIndex: 4, firstLogin: true, essentials: true });
    // Explicit essentials:false must survive even when firstLogin is true
    setSavedTourSession('c_maria', { view: 'tour', stepIndex: 8, firstLogin: true, essentials: false });
    expect(getSavedTourSession('c_maria')).toEqual({ view: 'tour', stepIndex: 8, firstLogin: true, essentials: false });
    setSavedTourSession('c_maria', null);
    expect(getSavedTourSession('c_maria')).toBeNull();
  });
});

describe('Shell help button & tutorial UI rendering', () => {
  it('places the Help & tutorial icon button directly next to Sign out for both clients and admins', () => {
    const seed = buildSeed('2026-11-04');
    for (const auth of [
      { role: 'client' as const, id: 'c_maria' },
      { role: 'admin' as const, id: 'st_lynne' },
    ]) {
      const html = renderToStaticMarkup(
        <StoreProvider initial={seed} initialAuth={auth}>
          <Shell active={auth.role === 'client' ? 'home' : 'dashboard'}><div /></Shell>
        </StoreProvider>,
      );
      const helpIdx = html.indexOf('aria-label="Help &amp; tutorial"');
      const logoutIdx = html.indexOf('aria-label="Sign out"');
      expect(helpIdx).toBeGreaterThan(-1);
      expect(logoutIdx).toBeGreaterThan(helpIdx);
      expect(logoutIdx - helpIdx).toBeLessThan(600);
    }
  });

  it('renders first-login interactive tour for clients and admins', () => {
    const seed = buildSeed('2026-11-04');
    const clientHtml = renderToStaticMarkup(
      <StoreProvider initial={seed} initialAuth={{ role: 'client', id: 'c_maria' }}>
        <Shell active="home" initialTutorial={{ view: 'tour', stepIndex: 0, firstLogin: true }}>
          <div />
        </Shell>
      </StoreProvider>,
    );
    expect(clientHtml).toContain('Welcome aboard, Maria! First-time walkthrough');
    expect(clientHtml).toContain('Welcome to Your L2L Coaching Portal');
    expect(clientHtml).toContain(`1 / ${essentialsSteps('client').length}`);
    expect(clientHtml).toContain('Try page');
    expect(clientHtml).toContain('Skip tour');

    const adminHtml = renderToStaticMarkup(
      <StoreProvider initial={seed} initialAuth={{ role: 'admin', id: 'st_lynne' }}>
        <Shell active="dashboard" initialTutorial={{ view: 'tour', stepIndex: 0, firstLogin: true }}>
          <div />
        </Shell>
      </StoreProvider>,
    );
    expect(adminHtml).toContain('Welcome aboard, Lynne! First-time walkthrough');
    expect(adminHtml).toContain('Welcome to the L2L Admin &amp; Practice Portal');
    expect(adminHtml).toContain(`1 / ${essentialsSteps('admin').length}`);
  });

  it('renders the Help Hub modal with chapters, FAQs, and Admin role switcher, plus minimized pill', () => {
    const seed = buildSeed('2026-11-04');
    const hubHtml = renderToStaticMarkup(
      <StoreProvider initial={seed} initialAuth={{ role: 'admin', id: 'st_lynne' }}>
        <Shell active="dashboard" initialTutorial={{ view: 'hub' }}>
          <div />
        </Shell>
      </StoreProvider>,
    );
    expect(hubHtml).toContain('Admin &amp; Practice Guide');
    expect(hubHtml).toContain('Guide for:');
    expect(hubHtml).toContain('Quick Reference &amp; Rules');
    expect(hubHtml).toContain('What Clients See: Custom Portal &amp; Check-in Builder');

    const pillHtml = renderToStaticMarkup(
      <StoreProvider initial={seed} initialAuth={{ role: 'client', id: 'c_maria' }}>
        <Shell active="sessions" initialTutorial={{ view: 'minimized', stepIndex: 7 }}>
          <div />
        </Shell>
      </StoreProvider>,
    );
    expect(pillHtml).toContain('Paused interactive tutorial');
    expect(pillHtml).toContain('Exploring page freely');
    expect(pillHtml).toContain('Resume');
  });
});
