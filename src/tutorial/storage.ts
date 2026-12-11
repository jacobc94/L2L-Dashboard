import { Role } from '../types';
import { Mode } from '../store';

const SEEN_PREFIX = 'l2l_tutorial_seen_v1';
const SANDBOX_SEEN_PREFIX = 'l2l_tutorial_sandbox_seen_v1';
const PROGRESS_PREFIX = 'l2l_tutorial_progress_v1';
const ACTIVE_SESSION_PREFIX = 'l2l_tutorial_active_v1';

function getBrowserStorage(kind: 'local' | 'session'): Storage | null {
  try {
    if (typeof window === 'undefined') return null;
    const s = kind === 'local' ? window.localStorage : window.sessionStorage;
    if (!s || typeof s.getItem !== 'function') return null;
    return s;
  } catch {
    return null;
  }
}

export interface SeenOptions {
  mode: Mode;
  userId: string;
  serverSeen?: boolean;
  sandbox?: boolean;
}

export function seenStorageKey(mode: Mode, userId: string, sandbox = false): string {
  if (sandbox) return `${SANDBOX_SEEN_PREFIX}:${userId}`;
  return `${SEEN_PREFIX}:${mode}:${userId}`;
}

export function hasSeenTutorial({ mode, userId, serverSeen, sandbox = false }: SeenOptions): boolean {
  if (serverSeen) {
    setTutorialSeenLocal({ mode, userId, sandbox });
    return true;
  }
  const storage = getBrowserStorage(sandbox ? 'session' : 'local');
  if (!storage) return false;
  try {
    return storage.getItem(seenStorageKey(mode, userId, sandbox)) === '1';
  } catch {
    return false;
  }
}

export function setTutorialSeenLocal({ mode, userId, sandbox = false }: Omit<SeenOptions, 'serverSeen'>): void {
  const storage = getBrowserStorage(sandbox ? 'session' : 'local');
  if (!storage) return;
  try {
    storage.setItem(seenStorageKey(mode, userId, sandbox), '1');
  } catch {
    /* ignore quota / private mode */
  }
}

export function getCompletedSteps(role: Role, userId: string): string[] {
  const storage = getBrowserStorage('local');
  if (!storage) return [];
  try {
    const raw = storage.getItem(`${PROGRESS_PREFIX}:${role}:${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function markStepCompleted(role: Role, userId: string, stepId: string): string[] {
  const cur = getCompletedSteps(role, userId);
  if (cur.includes(stepId)) return cur;
  const next = [...cur, stepId];
  const storage = getBrowserStorage('local');
  if (storage) {
    try {
      storage.setItem(`${PROGRESS_PREFIX}:${role}:${userId}`, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  }
  return next;
}

export function resetCompletedSteps(role: Role, userId: string): void {
  const storage = getBrowserStorage('local');
  if (!storage) return;
  try {
    storage.removeItem(`${PROGRESS_PREFIX}:${role}:${userId}`);
  } catch {
    /* ignore */
  }
}

export interface SavedTourSession {
  view: 'hub' | 'tour' | 'minimized';
  stepIndex: number;
  firstLogin?: boolean;
  essentials?: boolean;
}

export function getSavedTourSession(userId: string): SavedTourSession | null {
  const storage = getBrowserStorage('session');
  if (!storage) return null;
  try {
    const raw = storage.getItem(`${ACTIVE_SESSION_PREFIX}:${userId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedTourSession>;
    if (
      (parsed.view === 'hub' || parsed.view === 'tour' || parsed.view === 'minimized') &&
      typeof parsed.stepIndex === 'number' &&
      Number.isInteger(parsed.stepIndex) &&
      parsed.stepIndex >= 0
    ) {
      return {
        view: parsed.view,
        stepIndex: parsed.stepIndex,
        firstLogin: !!parsed.firstLogin,
        // Preserve explicit false so firstLogin alone cannot force essentials on restore
        ...(typeof parsed.essentials === 'boolean' ? { essentials: parsed.essentials } : {}),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function setSavedTourSession(userId: string, session: SavedTourSession | null): void {
  const storage = getBrowserStorage('session');
  if (!storage) return;
  try {
    if (!session) storage.removeItem(`${ACTIVE_SESSION_PREFIX}:${userId}`);
    else storage.setItem(`${ACTIVE_SESSION_PREFIX}:${userId}`, JSON.stringify(session));
  } catch {
    /* ignore */
  }
}
