import React from 'react';
import {
  Award,
  Bell,
  BookOpen,
  Briefcase,
  Building2,
  CalendarDays,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  FileSignature,
  FlaskConical,
  HeartPulse,
  HelpCircle,
  History,
  Home,
  Layout,
  LayoutDashboard,
  List,
  Mail,
  MessageSquare,
  MousePointerClick,
  Play,
  Receipt,
  RotateCcw,
  Route,
  Search,
  Settings,
  Sparkles,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import { enterSandbox, sandboxActive } from '../components/DemoSandbox';
import { Badge, Btn, Input, Segmented, cx } from '../components/ui';
import { useViewer } from '../hooks';
import { go, useStore } from '../store';
import { Role } from '../types';
import {
  getCompletedSteps,
  getSavedTourSession,
  hasSeenTutorial,
  markStepCompleted,
  resetCompletedSteps,
  setSavedTourSession,
  setTutorialSeenLocal,
} from './storage';
import { CURRICULA, essentialsSteps, groupStepsByChapter, TutorialIconKey, TutorialStep } from './tutorialData';
import { mailtoHref } from '../utils/safeUrl';

export type TutorialView = 'closed' | 'hub' | 'tour' | 'minimized';

interface TutorialContextValue {
  view: TutorialView;
  stepIndex: number;
  openHub: () => void;
  startTour: (index?: number, opts?: { essentials?: boolean }) => void;
  minimizeTour: () => void;
  resumeTour: () => void;
  closeTutorial: () => void;
}

const TutorialContext = React.createContext<TutorialContextValue | null>(null);

export function useTutorial(): TutorialContextValue {
  const ctx = React.useContext(TutorialContext);
  if (ctx) return ctx;
  return {
    view: 'closed',
    stepIndex: 0,
    openHub: () => {},
    startTour: () => {},
    minimizeTour: () => {},
    resumeTour: () => {},
    closeTutorial: () => {},
  };
}

export interface TutorialInitialState {
  view: TutorialView;
  stepIndex?: number;
  firstLogin?: boolean;
  essentials?: boolean;
}

function StepIcon({ icon, className = 'h-5 w-5' }: { icon: TutorialIconKey; className?: string }) {
  switch (icon) {
    case 'sparkles': return <Sparkles className={className} />;
    case 'compass': return <Compass className={className} />;
    case 'bell': return <Bell className={className} />;
    case 'home': return <Home className={className} />;
    case 'clock': return <Clock className={className} />;
    case 'route': return <Route className={className} />;
    case 'clipboard': return <Award className={className} />;
    case 'calendar': return <CalendarDays className={className} />;
    case 'history': return <History className={className} />;
    case 'contract': return <FileSignature className={className} />;
    case 'checkin': return <HeartPulse className={className} />;
    case 'actions': return <CheckSquare className={className} />;
    case 'messages': return <MessageSquare className={className} />;
    case 'resources': return <BookOpen className={className} />;
    case 'profile': return <UserRound className={className} />;
    case 'dashboard': return <LayoutDashboard className={className} />;
    case 'people': return <Building2 className={className} />;
    case 'team': return <Users className={className} />;
    case 'briefcase': return <Briefcase className={className} />;
    case 'workspace': return <Briefcase className={className} />;
    case 'layout': return <Layout className={className} />;
    case 'billing': return <Receipt className={className} />;
    case 'mail': return <Mail className={className} />;
    case 'settings': return <Settings className={className} />;
  }
}

interface SpotlightBox {
  top: number;
  left: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
  vw: number;
  vh: number;
}

export function TutorialProvider({
  children,
  initialState,
}: {
  children: React.ReactNode;
  initialState?: TutorialInitialState;
}) {
  const { mode, auth, state, markTutorialSeen } = useStore();
  const viewer = useViewer();
  const curriculum = CURRICULA[viewer.role];
  const [essentialsOnly, setEssentialsOnly] = React.useState<boolean>(!!initialState?.essentials || !!initialState?.firstLogin);
  const tourSteps = React.useMemo(
    () => (essentialsOnly ? essentialsSteps(viewer.role) : curriculum.steps),
    [essentialsOnly, viewer.role, curriculum.steps],
  );
  const totalSteps = tourSteps.length;

  const [view, setView] = React.useState<TutorialView>(initialState?.view ?? 'closed');
  const [stepIndex, setStepIndex] = React.useState<number>(() =>
    Math.max(0, Math.min(Math.max(totalSteps - 1, 0), initialState?.stepIndex ?? 0)),
  );
  const [firstLogin, setFirstLogin] = React.useState<boolean>(!!initialState?.firstLogin);
  const [completedIds, setCompletedIds] = React.useState<string[]>(() => getCompletedSteps(viewer.role, viewer.id));
  const [autoYieldedToModal, setAutoYieldedToModal] = React.useState(false);

  // Sync completed steps and auto-launch on first login (or restore active in-progress tour across reloads)
  const checkedUserRef = React.useRef<string>('');
  React.useEffect(() => {
    setCompletedIds(getCompletedSteps(viewer.role, viewer.id));
    if (initialState || mode === 'loading' || !auth) return;
    const key = `${mode}:${viewer.role}:${viewer.id}`;
    if (checkedUserRef.current === key) return;
    const switchedUser = checkedUserRef.current !== '';
    checkedUserRef.current = key;

    const saved = getSavedTourSession(viewer.id);
    if (saved) {
      // Prefer the saved essentials flag; only fall back to firstLogin when the flag was never stored
      const useEssentials = typeof saved.essentials === 'boolean' ? saved.essentials : !!saved.firstLogin;
      setEssentialsOnly(useEssentials);
      const stepsLen = (useEssentials ? essentialsSteps(viewer.role) : curriculum.steps).length;
      const clamped = Math.max(0, Math.min(stepsLen - 1, saved.stepIndex));
      setStepIndex(clamped);
      setFirstLogin(!!saved.firstLogin);
      setView(saved.view);
      return;
    }

    const sandbox = sandboxActive();
    const seen = hasSeenTutorial({
      mode,
      userId: viewer.id,
      serverSeen: auth.tutorialSeen,
      sandbox,
    });
    if (!seen) {
      setEssentialsOnly(true);
      setStepIndex(0);
      setFirstLogin(true);
      setView('tour');
      setSavedTourSession(viewer.id, { view: 'tour', stepIndex: 0, firstLogin: true, essentials: true });
    } else if (switchedUser) {
      setView('closed');
      setStepIndex(0);
      setFirstLogin(false);
      setEssentialsOnly(false);
    }
  }, [initialState, mode, auth, viewer.role, viewer.id, curriculum.steps]);

  const recordSeen = React.useCallback(() => {
    const sandbox = sandboxActive();
    setTutorialSeenLocal({ mode, userId: viewer.id, sandbox });
    if (!sandbox) markTutorialSeen();
  }, [mode, viewer.id, markTutorialSeen]);

  // Mark current step completed and navigate to its route during active tour
  const currentStep: TutorialStep | undefined = tourSteps[stepIndex] ?? tourSteps[0];
  React.useEffect(() => {
    if (view !== 'tour' || !currentStep) return;
    setCompletedIds(markStepCompleted(viewer.role, viewer.id, currentStep.id));
    setSavedTourSession(viewer.id, { view: 'tour', stepIndex, firstLogin, essentials: essentialsOnly });
    if (currentStep.getRoute && typeof window !== 'undefined') {
      const targetRoute = currentStep.getRoute(state, viewer.id);
      if (targetRoute) {
        const currentHash = window.location.hash.replace(/^#/, '') || (viewer.role === 'client' ? '/home' : '/dashboard');
        if (currentHash !== targetRoute) go(targetRoute);
      }
    }
  }, [view, stepIndex, currentStep, viewer.role, viewer.id, state, firstLogin, essentialsOnly]);

  // Persist hub / minimized state in session storage
  React.useEffect(() => {
    if (initialState) return;
    if (view === 'closed') setSavedTourSession(viewer.id, null);
    else setSavedTourSession(viewer.id, { view, stepIndex, firstLogin, essentials: essentialsOnly });
  }, [view, stepIndex, firstLogin, essentialsOnly, viewer.id, initialState]);

  // Detect if another dialog (e.g., BookingModal, NewProgramModal) opens while touring so we never block it
  React.useEffect(() => {
    if (typeof document === 'undefined' || (view !== 'tour' && !autoYieldedToModal)) return;
    const checkDialogs = () => {
      const externalDialog = document.querySelector('[role="dialog"]:not([data-tutorial-dialog="true"])');
      if (externalDialog && view === 'tour') {
        setAutoYieldedToModal(true);
        setView('minimized');
      } else if (!externalDialog && autoYieldedToModal && view === 'minimized') {
        setAutoYieldedToModal(false);
        setView('tour');
      }
    };
    checkDialogs();
    const obs = new MutationObserver(checkDialogs);
    obs.observe(document.body, { childList: true, subtree: true });
    return () => obs.disconnect();
  }, [view, autoYieldedToModal]);

  const openHub = React.useCallback(() => {
    setAutoYieldedToModal(false);
    setView('hub');
  }, []);

  const startTour = React.useCallback(
    (index = 0, opts?: { essentials?: boolean }) => {
      // Keep the current tour mode on Resume when callers omit essentials
      const nextEssentials = opts?.essentials ?? essentialsOnly;
      setEssentialsOnly(nextEssentials);
      const len = (nextEssentials ? essentialsSteps(viewer.role) : curriculum.steps).length;
      const clamped = Math.max(0, Math.min(len - 1, index));
      setAutoYieldedToModal(false);
      setStepIndex(clamped);
      setView('tour');
    },
    [viewer.role, curriculum.steps, essentialsOnly],
  );

  const minimizeTour = React.useCallback(() => {
    setAutoYieldedToModal(false);
    setView('minimized');
  }, []);

  const resumeTour = React.useCallback(() => {
    setAutoYieldedToModal(false);
    setView('tour');
  }, []);

  const closeTutorial = React.useCallback(() => {
    setAutoYieldedToModal(false);
    setFirstLogin(false);
    setView('closed');
    setSavedTourSession(viewer.id, null);
    recordSeen();
  }, [viewer.id, recordSeen]);

  const resetProgress = React.useCallback(() => {
    resetCompletedSteps(viewer.role, viewer.id);
    setCompletedIds([]);
    startTour(0);
  }, [viewer.role, viewer.id, startTour]);

  const ctxValue = React.useMemo<TutorialContextValue>(
    () => ({ view, stepIndex, openHub, startTour, minimizeTour, resumeTour, closeTutorial }),
    [view, stepIndex, openHub, startTour, minimizeTour, resumeTour, closeTutorial],
  );

  return (
    <TutorialContext.Provider value={ctxValue}>
      {children}
      {view === 'hub' && (
        <TutorialHubModal
          firstLogin={firstLogin}
          essentialsOnly={essentialsOnly}
          tourStepCount={totalSteps}
          completedIds={completedIds}
          currentStepIndex={stepIndex}
          onStartTour={startTour}
          onResetProgress={resetProgress}
          onClose={closeTutorial}
        />
      )}
      {view === 'tour' && currentStep && (
        <ActiveTourOverlay
          step={currentStep}
          stepIndex={stepIndex}
          totalSteps={totalSteps}
          firstLogin={firstLogin}
          viewerFirstName={viewer.name.split(' ')[0]}
          onPrev={() => setStepIndex((i) => Math.max(0, i - 1))}
          onNext={() => {
            if (stepIndex >= totalSteps - 1) closeTutorial();
            else setStepIndex((i) => Math.min(totalSteps - 1, i + 1));
          }}
          onOpenHub={openHub}
          onMinimize={minimizeTour}
          onClose={closeTutorial}
        />
      )}
      {view === 'minimized' && currentStep && (
        <MinimizedTourPill
          step={currentStep}
          stepIndex={stepIndex}
          totalSteps={totalSteps}
          yieldedToModal={autoYieldedToModal}
          onResume={resumeTour}
          onNext={() => {
            if (stepIndex >= totalSteps - 1) closeTutorial();
            else {
              setStepIndex((i) => Math.min(totalSteps - 1, i + 1));
              if (!autoYieldedToModal) setView('tour');
            }
          }}
          onClose={closeTutorial}
        />
      )}
    </TutorialContext.Provider>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// HELP & INTERACTIVE TUTORIAL HUB MODAL
// ─────────────────────────────────────────────────────────────────────────────
function TutorialHubModal({
  firstLogin,
  essentialsOnly,
  tourStepCount,
  completedIds,
  currentStepIndex,
  onStartTour,
  onResetProgress,
  onClose,
}: {
  firstLogin: boolean;
  essentialsOnly: boolean;
  tourStepCount: number;
  completedIds: string[];
  currentStepIndex: number;
  onStartTour: (index?: number, opts?: { essentials?: boolean }) => void;
  onResetProgress: () => void;
  onClose: () => void;
}) {
  const { state, mode } = useStore();
  const viewer = useViewer();
  const [selectedRole, setSelectedRole] = React.useState<Role>(viewer.role);
  const [tab, setTab] = React.useState<'walkthrough' | 'faq' | 'reference-step'>('walkthrough');
  const [previewStepIdx, setPreviewStepIdx] = React.useState(0);
  const [faqQuery, setFaqQuery] = React.useState('');
  const [openFaqId, setOpenFaqId] = React.useState<string | null>(null);

  const curriculum = CURRICULA[selectedRole];
  const isOwnRole = selectedRole === viewer.role;
  const chapters = React.useMemo(() => groupStepsByChapter(curriculum.steps), [curriculum.steps]);
  const completedCount = isOwnRole
    ? curriculum.steps.filter((s) => completedIds.includes(s.id)).length
    : 0;
  const pct = curriculum.steps.length ? Math.round((completedCount / curriculum.steps.length) * 100) : 0;

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('keydown', onKey);
      return () => document.removeEventListener('keydown', onKey);
    }
  }, [onClose]);

  const filteredFaqs = curriculum.faqs.filter((f) => {
    const q = faqQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      f.question.toLowerCase().includes(q) ||
      f.answer.toLowerCase().includes(q) ||
      f.category.toLowerCase().includes(q)
    );
  });

  const previewStep = curriculum.steps[previewStepIdx] ?? curriculum.steps[0];

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-end justify-center bg-brand-950/60 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        data-tutorial-dialog="true"
        aria-label="Help & interactive tutorial"
        className="flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl dark:border dark:border-brand-800 dark:bg-brand-900 sm:max-w-3xl sm:rounded-2xl"
      >
        {/* Top Banner */}
        <div className="bg-brand-800 px-5 py-4 text-white dark:bg-brand-950 sm:px-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-crimson-600 px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-white">
                  <Sparkles className="h-3 w-3" /> Interactive Guide
                </span>
                <span className="text-xs font-semibold text-brand-200">
                  ~{curriculum.estimatedMinutes} min · {curriculum.steps.length} steps
                </span>
              </div>
              <h2 className="mt-2 font-display text-xl font-extrabold sm:text-2xl">
                {firstLogin ? `Welcome, ${viewer.name.split(' ')[0]}! ` : ''}
                {curriculum.title}
              </h2>
              <p className="mt-1 max-w-2xl text-xs text-brand-100 sm:text-sm">{curriculum.tagline}</p>
            </div>
            <button
              type="button"
              aria-label="Close tutorial"
              onClick={onClose}
              className="rounded-lg p-1.5 text-brand-200 hover:bg-white/10 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3">
            <div className="flex gap-1.5" role="tablist" aria-label="Help sections">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'walkthrough' || tab === 'reference-step'}
                onClick={() => setTab('walkthrough')}
                className={cx(
                  'rounded-lg px-3 py-1.5 text-xs font-bold transition',
                  tab === 'walkthrough' || tab === 'reference-step'
                    ? 'bg-white text-brand-800 shadow-sm'
                    : 'text-brand-100 hover:bg-white/10',
                )}
              >
                Step-by-Step Tour ({curriculum.steps.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'faq'}
                onClick={() => setTab('faq')}
                className={cx(
                  'rounded-lg px-3 py-1.5 text-xs font-bold transition',
                  tab === 'faq' ? 'bg-white text-brand-800 shadow-sm' : 'text-brand-100 hover:bg-white/10',
                )}
              >
                Quick Reference & Rules ({curriculum.faqs.length})
              </button>
            </div>

            {viewer.isAdmin && (
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-brand-300">Guide for:</span>
                <Segmented<Role>
                  value={selectedRole}
                  onChange={(r) => {
                    setSelectedRole(r);
                    setTab('walkthrough');
                    setPreviewStepIdx(0);
                    setOpenFaqId(null);
                  }}
                  options={[
                    { id: 'admin', label: 'Admin' },
                    { id: 'client', label: 'Client' },
                    { id: 'coach', label: 'Coach' },
                  ]}
                />
              </div>
            )}
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          {tab === 'walkthrough' && (
            <div className="space-y-5">
              {/* Primary Action Callout */}
              {isOwnRole ? (
                <div className="rounded-2xl border border-brand-100 bg-sand-50 p-4 dark:border-brand-800 dark:bg-brand-800/50">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-display text-sm font-bold text-brand-800 dark:text-brand-50">
                        {completedCount > 0 && completedCount < curriculum.steps.length
                          ? `Continue your interactive tour (${completedCount} of ${curriculum.steps.length} steps explored)`
                          : completedCount === curriculum.steps.length
                            ? 'You’ve completed every step in this guide! 🎉'
                            : 'Walk through the live portal step by step'}
                      </p>
                      <p className="mt-0.5 text-xs text-brand-500 dark:text-brand-300">
                        New here? Start with the 2-minute essentials tour. The full guide covers every detail when you want it.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Btn variant="accent" size="sm" icon={<Play className="h-3.5 w-3.5" />} onClick={() => onStartTour(0, { essentials: true })}>
                        Quick start (~2 min)
                      </Btn>
                      {completedCount > 0 && currentStepIndex > 0 && currentStepIndex < tourStepCount && (
                        <Btn
                          variant="secondary"
                          size="sm"
                          icon={<Play className="h-3.5 w-3.5" />}
                          onClick={() => onStartTour(currentStepIndex, { essentials: essentialsOnly })}
                        >
                          Resume (Step {currentStepIndex + 1})
                        </Btn>
                      )}
                      <Btn
                        variant="secondary"
                        size="sm"
                        icon={<Play className="h-3.5 w-3.5" />}
                        onClick={() => onStartTour(0, { essentials: false })}
                      >
                        Full guide ({curriculum.steps.length} steps)
                      </Btn>
                      {completedCount > 0 && (
                        <Btn variant="ghost" size="sm" icon={<RotateCcw className="h-3.5 w-3.5" />} onClick={onResetProgress} title="Reset step checkmarks">
                          Reset
                        </Btn>
                      )}
                    </div>
                  </div>
                  <div className="mt-3 flex items-center gap-3">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-brand-100 dark:bg-brand-900">
                      <div className="h-full rounded-full bg-crimson-600 transition-all" style={{ width: `${pct}%` }} />
                    </div>
                    <span className="text-[11px] font-bold text-brand-500 dark:text-brand-300">{pct}% explored</span>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 dark:border-amber-800 dark:bg-amber-950/40">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-display text-sm font-bold text-amber-900 dark:text-amber-200">
                        Viewing the {selectedRole === 'client' ? 'Client' : 'Coach'} Portal Guide (Admin Reference Mode)
                      </p>
                      <p className="mt-0.5 text-xs text-amber-800 dark:text-amber-300">
                        Click any step below to read the exact instructions and tips {selectedRole === 'client' ? 'clients' : 'coaches'} see during their interactive onboarding tour.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Btn variant="primary" size="sm" onClick={() => { setPreviewStepIdx(0); setTab('reference-step'); }}>
                        Read Step-by-Step
                      </Btn>
                      {selectedRole === 'client' && mode === 'cloud' && !sandboxActive() && (
                        <Btn variant="secondary" size="sm" icon={<FlaskConical className="h-3.5 w-3.5" />} onClick={enterSandbox}>
                          Try live Client Demo
                        </Btn>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Chapters & Jumpable Steps */}
              <div className="space-y-4">
                {chapters.map((group) => (
                  <div key={group.chapter} className="rounded-2xl border border-brand-100 bg-white dark:border-brand-800 dark:bg-brand-950/50">
                    <div className="flex items-center justify-between border-b border-brand-50 px-4 py-2.5 dark:border-brand-800">
                      <h3 className="font-display text-xs font-extrabold uppercase tracking-wider text-brand-500 dark:text-brand-300">
                        {group.chapter}
                      </h3>
                      <span className="text-[11px] font-semibold text-brand-400">
                        {group.items.length} {group.items.length === 1 ? 'step' : 'steps'}
                      </span>
                    </div>
                    <ul className="divide-y divide-brand-50 dark:divide-brand-800/70">
                      {group.items.map(({ step, index }) => {
                        const done = isOwnRole && completedIds.includes(step.id);
                        return (
                          <li key={step.id}>
                            <button
                              type="button"
                              onClick={() => {
                                if (isOwnRole) onStartTour(index);
                                else {
                                  setPreviewStepIdx(index);
                                  setTab('reference-step');
                                }
                              }}
                              className="flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-brand-50/70 dark:hover:bg-brand-800/60"
                            >
                              <span
                                className={cx(
                                  'flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-extrabold',
                                  done
                                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                                    : 'bg-brand-50 text-brand-600 dark:bg-brand-800 dark:text-brand-200',
                                )}
                              >
                                {done ? <CheckCircle2 className="h-4 w-4" /> : index + 1}
                              </span>
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-sm font-bold text-brand-800 dark:text-brand-50">{step.title}</span>
                                  <Badge tone="neutral">{step.pageLabel}</Badge>
                                </div>
                                <p className="mt-0.5 line-clamp-1 text-xs text-brand-500 dark:text-brand-300">{step.summary}</p>
                              </div>
                              <ChevronRight className="h-4 w-4 shrink-0 text-brand-300 dark:text-brand-500" />
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'reference-step' && previewStep && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setTab('walkthrough')}
                  className="inline-flex items-center gap-1 text-xs font-bold text-crimson-700 hover:underline dark:text-crimson-400"
                >
                  <ChevronLeft className="h-3.5 w-3.5" /> Back to all {selectedRole} chapters
                </button>
                <span className="text-xs font-bold text-brand-400">
                  Step {previewStepIdx + 1} of {curriculum.steps.length} · {previewStep.pageLabel}
                </span>
              </div>
              <div className="rounded-2xl border border-brand-100 bg-white p-5 dark:border-brand-800 dark:bg-brand-950/60">
                <div className="flex items-start gap-3">
                  <span className="rounded-xl bg-crimson-50 p-2.5 text-crimson-600 dark:bg-crimson-900/40 dark:text-crimson-300">
                    <StepIcon icon={previewStep.icon} className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-crimson-600 dark:text-crimson-400">
                      {previewStep.chapter}
                    </p>
                    <h3 className="mt-0.5 font-display text-lg font-extrabold text-brand-800 dark:text-brand-50">
                      {previewStep.title}
                    </h3>
                  </div>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-brand-700 dark:text-brand-200">{previewStep.summary}</p>
                <ul className="mt-4 space-y-2">
                  {previewStep.highlights.map((h, i) => (
                    <li key={i} className="flex items-start gap-2.5 text-sm text-brand-700 dark:text-brand-200">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-4 rounded-xl bg-brand-50 px-4 py-3 text-xs leading-relaxed text-brand-700 dark:bg-brand-800/80 dark:text-brand-200">
                  <b className="text-crimson-700 dark:text-crimson-400">Good to know: </b>
                  {previewStep.tip}
                </div>
              </div>
              <div className="flex items-center justify-between pt-1">
                <Btn
                  variant="secondary"
                  size="sm"
                  disabled={previewStepIdx === 0}
                  icon={<ChevronLeft className="h-4 w-4" />}
                  onClick={() => setPreviewStepIdx((i) => Math.max(0, i - 1))}
                >
                  Previous
                </Btn>
                <Btn
                  variant="accent"
                  size="sm"
                  disabled={previewStepIdx >= curriculum.steps.length - 1}
                  onClick={() => setPreviewStepIdx((i) => Math.min(curriculum.steps.length - 1, i + 1))}
                >
                  Next step <ChevronRight className="h-4 w-4" />
                </Btn>
              </div>
            </div>
          )}

          {tab === 'faq' && (
            <div className="space-y-4">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-400" />
                <Input
                  className="pl-9"
                  value={faqQuery}
                  onChange={(e) => setFaqQuery(e.target.value)}
                  placeholder={`Search ${selectedRole} questions, rules, billing, privacy…`}
                  aria-label="Search help questions"
                />
              </div>
              {filteredFaqs.length === 0 ? (
                <p className="py-8 text-center text-sm text-brand-400 dark:text-brand-300">
                  No matching topics found for "{faqQuery}".
                </p>
              ) : (
                <div className="space-y-2.5">
                  {filteredFaqs.map((faq) => {
                    const expanded = openFaqId === faq.id;
                    return (
                      <div
                        key={faq.id}
                        className="overflow-hidden rounded-xl border border-brand-100 bg-white dark:border-brand-800 dark:bg-brand-950/50"
                      >
                        <button
                          type="button"
                          aria-expanded={expanded}
                          onClick={() => setOpenFaqId(expanded ? null : faq.id)}
                          className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-brand-50/60 dark:hover:bg-brand-800/50"
                        >
                          <div className="min-w-0">
                            <Badge tone="teal" className="mb-1">{faq.category}</Badge>
                            <p className="font-display text-sm font-bold text-brand-800 dark:text-brand-50">{faq.question}</p>
                          </div>
                          <ChevronDown
                            className={cx(
                              'h-4 w-4 shrink-0 text-brand-400 transition-transform',
                              expanded && 'rotate-180',
                            )}
                          />
                        </button>
                        {expanded && (
                          <div className="border-t border-brand-50 px-4 py-3.5 text-sm leading-relaxed text-brand-600 dark:border-brand-800 dark:text-brand-200">
                            {faq.answer}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-brand-100 bg-brand-50/40 px-5 py-3 text-xs text-brand-500 dark:border-brand-800 dark:bg-brand-950/60 dark:text-brand-300 sm:px-6">
          <span>
            Need personal help? Contact <b>{state.settings.orgName}</b> at{' '}
            <a className="font-bold text-crimson-700 hover:underline dark:text-crimson-400" href={mailtoHref(state.settings.supportEmail)}>
              {state.settings.supportEmail}
            </a>{' '}
            · {state.settings.phone}
          </span>
          <div className="flex items-center gap-2">
            <Btn variant="ghost" size="sm" onClick={onClose}>
              {firstLogin ? 'Skip for now' : 'Close'}
            </Btn>
            {isOwnRole && (
              <Btn variant="accent" size="sm" icon={<Play className="h-3.5 w-3.5" />} onClick={() => onStartTour(0)}>
                Launch Tour
              </Btn>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// LIVE INTERACTIVE SPOTLIGHT + SMART COACHMARK CARD
// ─────────────────────────────────────────────────────────────────────────────
function ActiveTourOverlay({
  step,
  stepIndex,
  totalSteps,
  firstLogin,
  viewerFirstName,
  onPrev,
  onNext,
  onOpenHub,
  onMinimize,
  onClose,
}: {
  step: TutorialStep;
  stepIndex: number;
  totalSteps: number;
  firstLogin: boolean;
  viewerFirstName: string;
  onPrev: () => void;
  onNext: () => void;
  onOpenHub: () => void;
  onMinimize: () => void;
  onClose: () => void;
}) {
  const [box, setBox] = React.useState<SpotlightBox | null>(null);

  // Keyboard navigation (← / → / Esc) when not typing in an input
  React.useEffect(() => {
    if (typeof document === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        onNext();
      } else if (e.key === 'ArrowLeft' && stepIndex > 0) {
        e.preventDefault();
        onPrev();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [stepIndex, onPrev, onNext, onClose]);

  // Locate, scroll into view, and track the spotlighted DOM element
  React.useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (!step.target && !step.mobileTarget) {
      setBox(null);
      return;
    }

    let scrolledOnce = false;
    let rafId = 0;
    const timers: Array<ReturnType<typeof setTimeout>> = [];

    const findTarget = (): HTMLElement | null => {
      const candidates = [step.target, step.mobileTarget].filter(Boolean) as string[];
      for (const name of candidates) {
        const nodes = document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`);
        for (const el of nodes) {
          const r = el.getBoundingClientRect();
          if (r.width > 0 && r.height > 0) return el;
        }
      }
      return null;
    };

    const measure = () => {
      const el = findTarget();
      if (!el) {
        setBox(null);
        return;
      }
      const r = el.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const style = window.getComputedStyle(el);
      const isFixed = style.position === 'fixed' || !!el.closest('aside');

      if (!scrolledOnce && !isFixed) {
        scrolledOnce = true;
        const isMobile = vw < 768;
        const desiredBottom = isMobile ? vh * 0.45 : vh - 80;
        if (r.top < 72 || r.bottom > desiredBottom) {
          const targetScrollY = Math.max(0, window.scrollY + r.top - 84);
          window.scrollTo({ top: targetScrollY, behavior: 'smooth' });
        }
      }

      const pad = 8;
      const top = Math.max(4, r.top - pad);
      const left = Math.max(4, r.left - pad);
      const right = Math.min(vw - 4, r.right + pad);
      const bottom = Math.min(vh - 4, r.bottom + pad);
      setBox({
        top,
        left,
        right,
        bottom,
        width: Math.max(0, right - left),
        height: Math.max(0, bottom - top),
        vw,
        vh,
      });
    };

    const scheduleMeasure = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(measure);
    };

    // Measure immediately and retry shortly in case a route transition just rendered
    scheduleMeasure();
    timers.push(setTimeout(scheduleMeasure, 60));
    timers.push(setTimeout(scheduleMeasure, 240));
    timers.push(setTimeout(scheduleMeasure, 500));

    window.addEventListener('resize', scheduleMeasure);
    window.addEventListener('scroll', scheduleMeasure, true);
    return () => {
      cancelAnimationFrame(rafId);
      timers.forEach(clearTimeout);
      window.removeEventListener('resize', scheduleMeasure);
      window.removeEventListener('scroll', scheduleMeasure, true);
    };
  }, [step.id, step.target, step.mobileTarget]);

  const progressPct = ((stepIndex + 1) / totalSteps) * 100;
  const isLast = stepIndex === totalSteps - 1;
  const cardPositionStyle = computeCardStyle(box);
  const isCentered = !box;

  const card = (
    <div
      role="dialog"
      aria-modal={isCentered ? 'true' : undefined}
      data-tutorial-dialog="true"
      aria-label={`Tutorial step ${stepIndex + 1} of ${totalSteps}: ${step.title}`}
      style={cardPositionStyle}
      className={cx(
        'pointer-events-auto flex flex-col overflow-hidden rounded-2xl border border-brand-200 bg-white shadow-2xl dark:border-brand-700 dark:bg-brand-900',
        isCentered
          ? 'w-full max-w-xl max-h-[88vh]'
          : box && box.vw < 768
            ? 'fixed inset-x-3 bottom-3 z-[58] max-h-[58vh]'
            : 'fixed z-[58] w-[430px] max-h-[calc(100vh-32px)]',
      )}
    >
      {/* Progress Bar */}
      <div className="h-1.5 w-full shrink-0 bg-brand-50 dark:bg-brand-800">
        <div className="h-full bg-crimson-600 transition-all duration-300" style={{ width: `${progressPct}%` }} />
      </div>

      {/* Card Header Controls */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-brand-50 px-4 py-2.5 dark:border-brand-800">
        <div className="flex min-w-0 items-center gap-2">
          <span className="rounded-full bg-brand-800 px-2.5 py-0.5 text-[11px] font-extrabold text-white dark:bg-brand-700">
            {stepIndex + 1} / {totalSteps}
          </span>
          <span className="truncate text-xs font-bold text-brand-500 dark:text-brand-300">{step.chapter}</span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onOpenHub}
            title="View all chapters & FAQs"
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold text-brand-600 hover:bg-brand-50 dark:text-brand-200 dark:hover:bg-brand-800"
          >
            <List className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">All topics</span>
          </button>
          <button
            type="button"
            onClick={onMinimize}
            title="Pause overlay to freely click around this page"
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold text-crimson-700 hover:bg-crimson-50 dark:text-crimson-400 dark:hover:bg-crimson-950/50"
          >
            <MousePointerClick className="h-3.5 w-3.5" />
            <span>Try page</span>
          </button>
          <button
            type="button"
            aria-label="Close tutorial"
            title="Exit tutorial (reopen anytime via ? next to Sign out)"
            onClick={onClose}
            className="rounded-lg p-1 text-brand-400 hover:bg-brand-50 hover:text-brand-700 dark:text-brand-300 dark:hover:bg-brand-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Card Body */}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
        {firstLogin && stepIndex === 0 && (
          <div className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-crimson-50 px-3 py-1 text-xs font-bold text-crimson-700 ring-1 ring-inset ring-crimson-200 dark:bg-crimson-950/60 dark:text-crimson-300 dark:ring-crimson-800">
            <Sparkles className="h-3.5 w-3.5" /> Welcome aboard, {viewerFirstName}! First-time walkthrough
          </div>
        )}

        <div className="flex items-start gap-3">
          <span className="mt-0.5 shrink-0 rounded-xl bg-brand-50 p-2 text-crimson-600 dark:bg-brand-800 dark:text-crimson-400">
            <StepIcon icon={step.icon} className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h3 className="font-display text-base font-extrabold leading-snug text-brand-800 dark:text-brand-50 sm:text-lg">
              {step.title}
            </h3>
            <p className="mt-1 text-sm leading-relaxed text-brand-600 dark:text-brand-200">{step.summary}</p>
          </div>
        </div>

        <ul className="mt-3.5 space-y-2">
          {step.highlights.map((item, idx) => (
            <li key={idx} className="flex items-start gap-2 text-xs leading-relaxed text-brand-700 dark:text-brand-200 sm:text-[13px]">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>{item}</span>
            </li>
          ))}
        </ul>

        {step.tryPrompt && box && (
          <p className="mt-3 flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:ring-emerald-800">
            <MousePointerClick className="h-3.5 w-3.5 shrink-0" />
            <span>{step.tryPrompt}</span>
          </p>
        )}

        <div className="mt-3.5 rounded-xl bg-brand-50/80 px-3.5 py-2.5 text-xs leading-relaxed text-brand-700 dark:bg-brand-800/70 dark:text-brand-200">
          <b className="text-crimson-700 dark:text-crimson-400">Pro tip: </b>
          {step.tip}
        </div>
      </div>

      {/* Card Footer */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-t border-brand-100 bg-sand-50/60 px-4 py-3 dark:border-brand-800 dark:bg-brand-950/60">
        <div className="flex items-center gap-2">
          {stepIndex > 0 ? (
            <Btn variant="secondary" size="sm" icon={<ChevronLeft className="h-4 w-4" />} onClick={onPrev}>
              Back
            </Btn>
          ) : (
            <Btn variant="ghost" size="sm" onClick={onClose}>
              Skip tour
            </Btn>
          )}
          <span className="hidden text-[11px] text-brand-400 dark:text-brand-400 sm:inline">← → keys</span>
        </div>

        <div className="flex items-center gap-2">
          {stepIndex > 0 && !isLast && (
            <button
              type="button"
              onClick={onClose}
              className="px-2 py-1 text-xs font-bold text-brand-400 hover:text-brand-700 dark:text-brand-400 dark:hover:text-brand-200"
            >
              Exit
            </button>
          )}
          <Btn variant="accent" size="sm" onClick={onNext}>
            {isLast ? 'Finish tour' : 'Next'}
            {!isLast && <ChevronRight className="h-4 w-4" />}
          </Btn>
        </div>
      </div>
    </div>
  );

  return (
    <div className="no-print">
      {box ? (
        <>
          {/* 4-pane spotlight backdrop leaving the target completely unobstructed & clickable */}
          <div
            aria-hidden="true"
            className="fixed inset-x-0 top-0 z-[55] bg-brand-950/55 transition-all duration-200"
            style={{ height: box.top }}
          />
          <div
            aria-hidden="true"
            className="fixed inset-x-0 bottom-0 z-[55] bg-brand-950/55 transition-all duration-200"
            style={{ top: box.bottom }}
          />
          <div
            aria-hidden="true"
            className="fixed left-0 z-[55] bg-brand-950/55 transition-all duration-200"
            style={{ top: box.top, width: box.left, height: box.height }}
          />
          <div
            aria-hidden="true"
            className="fixed right-0 z-[55] bg-brand-950/55 transition-all duration-200"
            style={{ top: box.top, left: box.right, height: box.height }}
          />
          {/* Highlight ring around target */}
          <div
            aria-hidden="true"
            className="pointer-events-none fixed z-[56] rounded-2xl ring-2 ring-crimson-500 shadow-[0_0_0_4px_rgba(178,31,41,0.24)] transition-all duration-200 dark:ring-crimson-400"
            style={{ top: box.top, left: box.left, width: box.width, height: box.height }}
          />
          {card}
        </>
      ) : (
        <div className="fixed inset-0 z-[55] flex items-center justify-center bg-brand-950/60 p-4 backdrop-blur-[2px]">
          {card}
        </div>
      )}
    </div>
  );
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function computeCardStyle(box: SpotlightBox | null): React.CSSProperties | undefined {
  if (!box || box.vw < 768) return undefined;
  const CARD_W = 430;
  const MAX_CARD_H = 540;
  const GAP = 18;
  const MARGIN = 16;

  // If the spotlighted element is mostly scrolled off-screen, dock cleanly at bottom-right
  if (box.bottom < 100 || box.top > box.vh - 100) {
    return {
      right: 20,
      bottom: 20,
      maxHeight: Math.min(MAX_CARD_H, Math.max(240, box.vh - 40)),
    };
  }

  // 1. Right of target (ideal for left sidebar)
  if (box.vw - box.right >= CARD_W + GAP + MARGIN) {
    const top = clamp(box.top, MARGIN, Math.max(MARGIN, box.vh - MAX_CARD_H - MARGIN));
    return {
      left: box.right + GAP,
      top,
      maxHeight: Math.min(MAX_CARD_H, Math.max(240, box.vh - top - MARGIN)),
    };
  }
  // 2. Below target (when there is comfortable room below)
  const spaceBelow = box.vh - box.bottom - GAP - MARGIN;
  const spaceAbove = box.top - GAP - MARGIN;
  if (spaceBelow >= 340 || (spaceBelow >= 260 && spaceBelow >= spaceAbove)) {
    const top = box.bottom + GAP;
    return {
      top,
      left: clamp(box.left, MARGIN, box.vw - CARD_W - MARGIN),
      maxHeight: Math.min(MAX_CARD_H, Math.max(240, box.vh - top - MARGIN)),
    };
  }
  // 3. Above target (ideal for lower-page cards like availability)
  if (spaceAbove >= 260) {
    return {
      bottom: box.vh - box.top + GAP,
      left: clamp(box.left, MARGIN, box.vw - CARD_W - MARGIN),
      maxHeight: Math.min(MAX_CARD_H, Math.max(240, spaceAbove)),
    };
  }
  // 4. Left of target (ideal for right-hand summary cards)
  if (box.left >= CARD_W + GAP + MARGIN) {
    const top = clamp(box.top, MARGIN, Math.max(MARGIN, box.vh - MAX_CARD_H - MARGIN));
    return {
      left: box.left - CARD_W - GAP,
      top,
      maxHeight: Math.min(MAX_CARD_H, Math.max(240, box.vh - top - MARGIN)),
    };
  }
  // 5. Large full-page panel: dock neatly at bottom-right so page header & top controls stay clear
  return {
    right: 20,
    bottom: 20,
    maxHeight: Math.min(MAX_CARD_H, Math.max(240, box.vh - 40)),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// MINIMIZED FLOATING PILL ("Try page" mode)
// ─────────────────────────────────────────────────────────────────────────────
function MinimizedTourPill({
  step,
  stepIndex,
  totalSteps,
  yieldedToModal,
  onResume,
  onNext,
  onClose,
}: {
  step: TutorialStep;
  stepIndex: number;
  totalSteps: number;
  yieldedToModal: boolean;
  onResume: () => void;
  onNext: () => void;
  onClose: () => void;
}) {
  const isLast = stepIndex === totalSteps - 1;
  return (
    <div
      role="region"
      aria-label="Paused interactive tutorial"
      className="no-print fixed bottom-4 right-4 z-[60] flex max-w-[calc(100vw-2rem)] flex-wrap items-center gap-2.5 rounded-2xl bg-brand-800 px-4 py-2.5 text-white shadow-2xl ring-1 ring-white/15 dark:bg-brand-950"
    >
      <HelpCircle className="h-4 w-4 shrink-0 text-crimson-400" />
      <div className="min-w-0">
        <p className="truncate text-xs font-extrabold">
          Step {stepIndex + 1}/{totalSteps}: {step.title}
        </p>
        <p className="text-[11px] text-brand-200">
          {yieldedToModal ? 'Dialog open — tour will resume when closed' : 'Exploring page freely'}
        </p>
      </div>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={onResume}
          className="rounded-lg bg-white px-2.5 py-1 text-xs font-extrabold text-brand-800 hover:bg-brand-50"
        >
          Resume
        </button>
        <button
          type="button"
          onClick={onNext}
          className="rounded-lg bg-crimson-600 px-2.5 py-1 text-xs font-extrabold text-white hover:bg-crimson-500"
        >
          {isLast ? 'Finish' : 'Next →'}
        </button>
        <button
          type="button"
          aria-label="Exit tutorial"
          onClick={onClose}
          className="rounded-lg p-1 text-brand-300 hover:bg-white/10 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
