import React from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  CalendarClock,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Eye,
  FileSignature,
  FileText,
  GripVertical,
  HeartPulse,
  Home,
  Layout,
  ListChecks,
  MessageSquare,
  Monitor,
  Pencil,
  Plus,
  RotateCcw,
  Smartphone,
  Sparkles,
  Trash2,
  Type,
} from 'lucide-react';
import { Avatar, Badge, Btn, Card, Empty, Input, PageHeader, Select, cx } from '../components/ui';
import { useStore } from '../store';
import { useDirectory } from '../hooks';
import type { CheckInQuestion, CheckInTextField, Client, ClientPortal, PortalPage, PortalSection } from '../types';
import { uid } from '../utils/id';
import { BUILT_IN_PAGES, CHECK_IN_LABELS, defaultPortalPage } from '../utils/portal';

const emptyPortal = (): ClientPortal => ({ pages: [], checkInQuestions: [] });

type BlockMeta = {
  type: PortalSection['type'];
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  group: 'content' | 'widgets';
};

const BLOCK_CATALOG: BlockMeta[] = [
  { type: 'text', label: 'Text & Note', description: 'Welcome message, instructions, or custom notes', icon: Type, group: 'content' },
  { type: 'sessions', label: 'Sessions & Hours', description: 'Booking calendar, upcoming sessions & hour balance', icon: CalendarClock, group: 'widgets' },
  { type: 'program', label: 'My Program', description: 'Coaching journey, goals & getting-started steps', icon: ClipboardCheck, group: 'widgets' },
  { type: 'checkin', label: 'Weekly Check-in', description: 'Energy & progress check-in form and history', icon: HeartPulse, group: 'widgets' },
  { type: 'actions', label: 'Action Items', description: 'Shared to-do list and between-session commitments', icon: ListChecks, group: 'widgets' },
  { type: 'contract', label: 'Coaching Agreement', description: 'Agreement terms, status & electronic signature', icon: FileSignature, group: 'widgets' },
  { type: 'messages', label: 'Messages', description: 'Direct conversation thread with coach', icon: MessageSquare, group: 'widgets' },
  { type: 'resources', label: 'Resources', description: 'Guides, worksheets & L2L learning materials', icon: BookOpen, group: 'widgets' },
];

const PAGE_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  home: Home,
  program: ClipboardCheck,
  sessions: CalendarClock,
  contract: FileSignature,
  checkin: HeartPulse,
  actions: ListChecks,
  messages: MessageSquare,
  resources: BookOpen,
};

const BUILT_IN_LABEL = (id: string) => BUILT_IN_PAGES.find((p) => p.id === id)?.title ?? 'Page';

export function ClientPageBuilder() {
  const { state } = useStore();
  const dir = useDirectory();
  const [clientId, setClientId] = React.useState(() => state.clients[0]?.id ?? '');
  const client = state.clients.find((c) => c.id === clientId) ?? state.clients[0];

  React.useEffect(() => {
    if (!state.clients.some((c) => c.id === clientId) && state.clients[0]) {
      setClientId(state.clients[0].id);
    }
  }, [state.clients, clientId]);

  if (!client) {
    return (
      <div data-tour="admin-client-pages">
        <PageHeader title="What clients see" subtitle="Visually design each client's portal pages and weekly check-in form." />
        <Card><Empty title="No clients yet" hint="Add a client in People first, then come back here to customize their portal." /></Card>
      </div>
    );
  }

  return (
    <div data-tour="admin-client-pages">
      <PageHeader
        title="What clients see"
        subtitle="Visually build pages and customize the weekly check-in form for any client."
        actions={
          <div className="flex items-center gap-2.5 rounded-xl border border-brand-100 bg-white px-3 py-1.5 shadow-sm dark:border-brand-700 dark:bg-brand-900">
            <Avatar name={client.name} size={28} />
            <Select
              aria-label="Choose client"
              className="w-auto border-0 bg-transparent py-1 pl-0 pr-7 font-bold shadow-none focus:ring-0"
              value={client.id}
              onChange={(e) => setClientId(e.target.value)}
            >
              {state.clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}{dir.org(c.orgId) ? ` · ${dir.org(c.orgId)!.name}` : ''}
                </option>
              ))}
            </Select>
          </div>
        }
      />
      <ClientSiteBuilder key={client.id} client={client} />
    </div>
  );
}

function ClientSiteBuilder({ client }: { client: Client }) {
  const { mutate } = useStore();
  const [mode, setMode] = React.useState<'pages' | 'checkin'>('pages');
  const [pageId, setPageId] = React.useState('home');
  const [newPage, setNewPage] = React.useState<PortalPage | null>(null);
  const [editorVersion, setEditorVersion] = React.useState(0);
  const [previewMode, setPreviewMode] = React.useState(false);
  const [viewport, setViewport] = React.useState<'desktop' | 'mobile'>('desktop');
  const [toast, setToast] = React.useState('');

  const portal = client.portal ?? emptyPortal();
  const customPages = portal.pages.filter((p) => p.id.startsWith('p_'));
  const activePage = portal.pages.find((p) => p.id === pageId) ?? (newPage?.id === pageId ? newPage : defaultPortalPage(pageId));

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 3500);
  };

  const savePortal = (change: (p: ClientPortal) => void, msg: string) => {
    mutate((d) => {
      const target = d.clients.find((c) => c.id === client.id);
      if (!target) return;
      target.portal ??= emptyPortal();
      change(target.portal);
    });
    showToast(msg);
  };

  const createCustomPage = () => {
    const p: PortalPage = {
      id: uid('p'),
      title: 'Welcome & Notes',
      sections: [{ id: uid('sec'), type: 'text', heading: 'Welcome!', text: 'Use this space for notes, goals, or links tailored to your coaching program.' }],
    };
    setNewPage(p);
    setPageId(p.id);
    setMode('pages');
    setPreviewMode(false);
  };

  const selectPage = (id: string) => {
    if (newPage && id !== newPage.id) setNewPage(null);
    setPageId(id);
    setMode('pages');
  };

  return (
    <div className="space-y-4">
      {/* Top toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand-100 bg-white px-4 py-3 shadow-sm dark:border-brand-800 dark:bg-brand-900">
        <div className="inline-flex rounded-xl bg-brand-50 p-1 dark:bg-brand-950">
          <button
            type="button"
            onClick={() => setMode('pages')}
            className={cx(
              'inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-sm font-bold transition',
              mode === 'pages' ? 'bg-white text-brand-900 shadow-sm dark:bg-brand-800 dark:text-brand-50' : 'text-brand-500 hover:text-brand-800 dark:text-brand-300',
            )}
          >
            <Layout className="h-4 w-4" />Pages &amp; Layout
          </button>
          <button
            type="button"
            onClick={() => setMode('checkin')}
            className={cx(
              'inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-sm font-bold transition',
              mode === 'checkin' ? 'bg-white text-brand-900 shadow-sm dark:bg-brand-800 dark:text-brand-50' : 'text-brand-500 hover:text-brand-800 dark:text-brand-300',
            )}
          >
            <HeartPulse className="h-4 w-4" />Weekly Check-in Form
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {toast && (
            <span role="status" className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700 ring-1 ring-inset ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:ring-emerald-800">
              <Check className="h-3.5 w-3.5" />{toast}
            </span>
          )}
          {mode === 'pages' && (
            <>
              <div className="hidden items-center rounded-lg border border-brand-100 bg-brand-50/70 p-0.5 sm:inline-flex dark:border-brand-700 dark:bg-brand-950">
                <button
                  type="button"
                  onClick={() => setViewport('desktop')}
                  title="Desktop preview"
                  aria-label="Desktop preview"
                  className={cx('rounded-md p-1.5 transition', viewport === 'desktop' ? 'bg-white text-brand-800 shadow-sm dark:bg-brand-800 dark:text-brand-50' : 'text-brand-400 hover:text-brand-700')}
                >
                  <Monitor className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewport('mobile')}
                  title="Mobile preview"
                  aria-label="Mobile preview"
                  className={cx('rounded-md p-1.5 transition', viewport === 'mobile' ? 'bg-white text-brand-800 shadow-sm dark:bg-brand-800 dark:text-brand-50' : 'text-brand-400 hover:text-brand-700')}
                >
                  <Smartphone className="h-4 w-4" />
                </button>
              </div>
              <Btn
                size="sm"
                variant={previewMode ? 'accent' : 'secondary'}
                icon={previewMode ? <Pencil className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                onClick={() => setPreviewMode((p) => !p)}
              >
                {previewMode ? 'Back to editor' : `Preview as ${client.name.split(' ')[0]}`}
              </Btn>
            </>
          )}
        </div>
      </div>

      {mode === 'pages' && activePage ? (
        <VisualPageWorkspace
          key={`${activePage.id}-${editorVersion}`}
          client={client}
          portal={portal}
          page={activePage}
          customPages={customPages}
          newPage={newPage}
          previewMode={previewMode}
          viewport={viewport}
          onSelectPage={selectPage}
          onCreatePage={createCustomPage}
          onSave={(next) => {
            savePortal((p) => {
              const i = p.pages.findIndex((x) => x.id === next.id);
              if (i < 0) p.pages.push(next);
              else p.pages[i] = next;
            }, `"${next.title}" saved for ${client.name.split(' ')[0]}.`);
            setNewPage(null);
          }}
          onDelete={() => {
            const wasBuiltIn = BUILT_IN_PAGES.some((b) => b.id === activePage.id);
            savePortal(
              (p) => { p.pages = p.pages.filter((x) => x.id !== activePage.id); },
              wasBuiltIn ? `"${BUILT_IN_LABEL(activePage.id)}" restored to default.` : 'Custom page deleted.',
            );
            setNewPage(null);
            if (!wasBuiltIn) setPageId('home');
            setEditorVersion((v) => v + 1);
          }}
        />
      ) : (
        <VisualCheckInBuilder
          key={client.id}
          client={client}
          questions={portal.checkInQuestions}
          labels={portal.checkInLabels}
          onSave={(questions, labels) =>
            savePortal((p) => {
              p.checkInQuestions = questions;
              p.checkInLabels = labels;
            }, `Weekly check-in form saved for ${client.name.split(' ')[0]}.`)
          }
        />
      )}
    </div>
  );
}

function VisualPageWorkspace({
  client,
  portal,
  page,
  customPages,
  newPage,
  previewMode,
  viewport,
  onSelectPage,
  onCreatePage,
  onSave,
  onDelete,
}: {
  client: Client;
  portal: ClientPortal;
  page: PortalPage;
  customPages: PortalPage[];
  newPage: PortalPage | null;
  previewMode: boolean;
  viewport: 'desktop' | 'mobile';
  onSelectPage: (id: string) => void;
  onCreatePage: () => void;
  onSave: (page: PortalPage) => void;
  onDelete: () => void;
}) {
  const [draft, setDraft] = React.useState<PortalPage>(() => structuredClone(page));
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [dragIndex, setDragIndex] = React.useState<number | null>(null);
  const [dragNewType, setDragNewType] = React.useState<PortalSection['type'] | null>(null);
  const [dropIndex, setDropIndex] = React.useState<number | null>(null);
  const [confirmDelete, setConfirmDelete] = React.useState(false);

  const builtIn = BUILT_IN_PAGES.some((p) => p.id === page.id);
  const isNew = newPage?.id === page.id;
  const isCustomized = portal.pages.some((p) => p.id === page.id);
  const isDirty = isNew || JSON.stringify(draft) !== JSON.stringify(page);
  const hasOriginal = draft.sections.some((s) => s.type === 'original');
  const valid =
    draft.title.trim().length > 0 &&
    draft.title.length <= 100 &&
    draft.sections.every((s) => (s.heading?.length ?? 0) <= 200 && (s.text?.length ?? 0) <= 10000);

  const makeSection = (type: PortalSection['type']): PortalSection =>
    type === 'text'
      ? { id: uid('sec'), type: 'text', heading: 'Section heading', text: '' }
      : { id: uid('sec'), type };

  const insertSection = (type: PortalSection['type'], atIndex?: number) => {
    if (draft.sections.length >= 30) return;
    if (type === 'original' && (!builtIn || hasOriginal)) return;
    const sec = makeSection(type);
    setDraft((d) => {
      const next = [...d.sections];
      const idx = atIndex == null ? next.length : Math.max(0, Math.min(atIndex, next.length));
      next.splice(idx, 0, sec);
      return { ...d, sections: next };
    });
    setSelectedId(sec.id);
  };

  const updateSection = (id: string, patch: Partial<PortalSection>) =>
    setDraft((d) => ({ ...d, sections: d.sections.map((s) => (s.id === id ? { ...s, ...patch } : s)) }));

  const removeSection = (id: string) => {
    setDraft((d) => ({ ...d, sections: d.sections.filter((s) => s.id !== id) }));
    if (selectedId === id) setSelectedId(null);
  };

  const duplicateSection = (index: number) => {
    const src = draft.sections[index];
    if (!src || src.type === 'original' || draft.sections.length >= 30) return;
    const copy: PortalSection = { ...structuredClone(src), id: uid('sec') };
    setDraft((d) => {
      const next = [...d.sections];
      next.splice(index + 1, 0, copy);
      return { ...d, sections: next };
    });
    setSelectedId(copy.id);
  };

  const moveSection = (from: number, to: number) => {
    if (from === to || to < 0 || to >= draft.sections.length) return;
    setDraft((d) => {
      const next = [...d.sections];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return { ...d, sections: next };
    });
  };

  const handleDropAt = (targetIndex: number) => {
    if (dragNewType) {
      insertSection(dragNewType, targetIndex);
    } else if (dragIndex !== null) {
      const adjusted = dragIndex < targetIndex ? targetIndex - 1 : targetIndex;
      moveSection(dragIndex, adjusted);
    }
    setDragIndex(null);
    setDragNewType(null);
    setDropIndex(null);
  };

  const clearDrag = () => {
    setDragIndex(null);
    setDragNewType(null);
    setDropIndex(null);
  };

  const firstName = client.name.split(' ')[0];

  return (
    <div className={cx('grid gap-5', previewMode ? 'grid-cols-1' : 'grid-cols-1 xl:grid-cols-[230px,1fr,260px]')}>
      {/* LEFT PANEL: Client Navigation / Pages */}
      {!previewMode && (
        <Card className="flex flex-col self-start overflow-hidden">
          <div className="border-b border-brand-100 bg-brand-50/70 px-4 py-3 dark:border-brand-800 dark:bg-brand-950/60">
            <p className="text-[11px] font-bold uppercase tracking-wider text-brand-400">{firstName}'s Menu</p>
            <p className="text-xs text-brand-500 dark:text-brand-300">Click any page to edit it</p>
          </div>
          <div className="p-2.5">
            <p className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-brand-400">Standard pages</p>
            <ul className="space-y-0.5">
              {BUILT_IN_PAGES.map((b) => {
                const Icon = PAGE_ICONS[b.id] ?? FileText;
                const customCfg = portal.pages.find((x) => x.id === b.id);
                const active = page.id === b.id;
                const label = active ? draft.title || b.title : customCfg?.title ?? b.title;
                return (
                  <li key={b.id}>
                    <button
                      type="button"
                      onClick={() => onSelectPage(b.id)}
                      className={cx(
                        'flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm transition',
                        active
                          ? 'bg-brand-800 font-bold text-white shadow-sm dark:bg-brand-600'
                          : 'font-semibold text-brand-700 hover:bg-brand-50 dark:text-brand-200 dark:hover:bg-brand-800',
                      )}
                    >
                      <Icon className="h-4 w-4 shrink-0 opacity-80" />
                      <span className="min-w-0 flex-1 truncate">{label}</span>
                      {customCfg && (
                        <span className={cx('h-2 w-2 shrink-0 rounded-full', active ? 'bg-crimson-300' : 'bg-crimson-500')} title="Customized" />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>

            <div className="mt-4 flex items-center justify-between px-2 pb-1">
              <p className="text-[10px] font-bold uppercase tracking-wider text-brand-400">Custom pages</p>
              <button
                type="button"
                disabled={portal.pages.length >= 30}
                onClick={onCreatePage}
                className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-bold text-crimson-700 hover:bg-crimson-50 disabled:opacity-40 dark:text-crimson-400 dark:hover:bg-crimson-950/40"
              >
                <Plus className="h-3 w-3" />New
              </button>
            </div>
            {customPages.length === 0 && !newPage ? (
              <p className="px-2 py-2 text-xs text-brand-400">No custom pages yet.</p>
            ) : (
              <ul className="space-y-0.5">
                {customPages.map((p) => {
                  const active = page.id === p.id;
                  return (
                    <li key={p.id}>
                      <button
                        type="button"
                        onClick={() => onSelectPage(p.id)}
                        className={cx(
                          'flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm transition',
                          active
                            ? 'bg-brand-800 font-bold text-white shadow-sm dark:bg-brand-600'
                            : 'font-semibold text-brand-700 hover:bg-brand-50 dark:text-brand-200 dark:hover:bg-brand-800',
                        )}
                      >
                        <Sparkles className="h-4 w-4 shrink-0 opacity-80" />
                        <span className="min-w-0 flex-1 truncate">{active ? draft.title || p.title : p.title}</span>
                      </button>
                    </li>
                  );
                })}
                {newPage && (
                  <li>
                    <button
                      type="button"
                      onClick={() => onSelectPage(newPage.id)}
                      className="flex w-full items-center gap-2.5 rounded-xl bg-brand-800 px-2.5 py-2 text-left text-sm font-bold text-white shadow-sm dark:bg-brand-600"
                    >
                      <Sparkles className="h-4 w-4 shrink-0 opacity-80" />
                      <span className="min-w-0 flex-1 truncate">{draft.title || newPage.title}</span>
                      <span className="rounded bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">New</span>
                    </button>
                  </li>
                )}
              </ul>
            )}

            <Btn
              size="sm"
              variant="secondary"
              className="mt-3 w-full"
              icon={<Plus className="h-3.5 w-3.5" />}
              disabled={portal.pages.length >= 30}
              onClick={onCreatePage}
            >
              Add custom page
            </Btn>
          </div>
        </Card>
      )}

      {/* CENTER PANEL: Visual Site Canvas */}
      <div className="min-w-0 space-y-3">
        {/* Browser-style preview frame */}
        <div
          className={cx(
            'mx-auto overflow-hidden rounded-2xl border border-brand-200 bg-brand-50/70 shadow-sm transition-all dark:border-brand-700 dark:bg-brand-950/70',
            viewport === 'mobile' ? 'max-w-[400px]' : 'w-full',
          )}
        >
          {/* Simulated portal chrome bar */}
          <div className="flex items-center justify-between gap-3 border-b border-brand-100 bg-white px-4 py-2.5 dark:border-brand-800 dark:bg-brand-900">
            <div className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-crimson-400/80" />
              <span className="h-2.5 w-2.5 rounded-full bg-amber-400/80" />
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/80" />
              <span className="ml-2 text-xs font-semibold text-brand-400">
                {firstName}'s Portal · {draft.title || 'Untitled page'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {isDirty && !previewMode && <Badge tone="amber">Unsaved</Badge>}
              {previewMode && <Badge tone="teal">Client preview</Badge>}
            </div>
          </div>

          {/* Canvas body */}
          <div className="p-5 sm:p-6">
            {/* Inline editable page title */}
            <div className="mb-5">
              {previewMode ? (
                !builtIn && <h2 className="font-display text-2xl font-extrabold text-brand-900 dark:text-brand-50">{draft.title}</h2>
              ) : (
                <div className="rounded-xl border border-dashed border-brand-200 bg-white/80 px-3.5 py-2.5 transition focus-within:border-crimson-400 focus-within:bg-white dark:border-brand-700 dark:bg-brand-900/60">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-brand-400">
                    {builtIn ? 'Menu label in client sidebar' : 'Page title'}
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    value={draft.title}
                    onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                    placeholder="Page title…"
                    className="mt-0.5 w-full bg-transparent font-display text-xl font-extrabold text-brand-900 outline-none placeholder:text-brand-300 dark:text-brand-50"
                  />
                </div>
              )}
            </div>

            {/* Sections list with drag & drop */}
            {draft.sections.length === 0 ? (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDropIndex(0);
                }}
                onDragLeave={() => setDropIndex(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  handleDropAt(0);
                }}
                className={cx(
                  'rounded-2xl border-2 border-dashed p-10 text-center transition',
                  dropIndex === 0
                    ? 'border-crimson-500 bg-crimson-50/70 dark:bg-crimson-950/30'
                    : 'border-brand-200 bg-white/60 dark:border-brand-700 dark:bg-brand-900/40',
                )}
              >
                <Layout className="mx-auto h-8 w-8 text-brand-300" />
                <p className="mt-2 font-display text-base font-bold text-brand-700 dark:text-brand-200">This page is empty</p>
                <p className="mt-1 text-xs text-brand-500 dark:text-brand-300">
                  {previewMode ? 'Switch back to editor to add content.' : 'Drag a block from the right panel here, or click a button below to start.'}
                </p>
                {!previewMode && (
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    <Btn size="sm" variant="accent" icon={<Type className="h-3.5 w-3.5" />} onClick={() => insertSection('text')}>
                      Add text block
                    </Btn>
                    {builtIn && !hasOriginal && (
                      <Btn size="sm" variant="secondary" icon={<RotateCcw className="h-3.5 w-3.5" />} onClick={() => insertSection('original')}>
                        Restore default {BUILT_IN_LABEL(page.id)}
                      </Btn>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {draft.sections.map((section, index) => {
                  const selected = !previewMode && selectedId === section.id;
                  const isDragging = dragIndex === index;
                  return (
                    <React.Fragment key={section.id}>
                      {!previewMode && (
                        <DropZone
                          active={dropIndex === index}
                          dragging={dragIndex !== null || dragNewType !== null}
                          onDragOver={() => setDropIndex(index)}
                          onDrop={() => handleDropAt(index)}
                        />
                      )}
                      <div
                        draggable={!previewMode}
                        onDragStart={(e) => {
                          if (previewMode) return;
                          // Allow text selection inside inputs/textareas without triggering card drag
                          const tag = (e.target as HTMLElement).tagName;
                          if (tag === 'INPUT' || tag === 'TEXTAREA') {
                            e.preventDefault();
                            return;
                          }
                          setDragIndex(index);
                          e.dataTransfer.effectAllowed = 'move';
                        }}
                        onDragEnd={clearDrag}
                        onClick={() => !previewMode && setSelectedId(section.id)}
                        className={cx(
                          'group relative rounded-2xl transition',
                          !previewMode && 'ring-2',
                          selected
                            ? 'ring-crimson-500 shadow-md'
                            : !previewMode
                              ? 'ring-transparent hover:ring-brand-300 dark:hover:ring-brand-600'
                              : '',
                          isDragging && 'opacity-40',
                        )}
                      >
                        {/* Floating block toolbar in edit mode */}
                        {!previewMode && (
                          <div className="flex items-center justify-between gap-2 rounded-t-2xl border-x border-t border-brand-100 bg-white/95 px-3 py-1.5 text-xs dark:border-brand-700 dark:bg-brand-900">
                            <div className="flex cursor-grab items-center gap-1.5 font-bold text-brand-600 active:cursor-grabbing dark:text-brand-200">
                              <GripVertical className="h-3.5 w-3.5 text-brand-300" />
                              <span>{sectionLabel(section, page.id)}</span>
                            </div>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                aria-label="Move section up"
                                title="Move up"
                                disabled={index === 0}
                                onClick={(e) => { e.stopPropagation(); moveSection(index, index - 1); }}
                                className="rounded p-1 text-brand-400 hover:bg-brand-50 hover:text-brand-800 disabled:opacity-30 dark:hover:bg-brand-800 dark:hover:text-brand-100"
                              >
                                <ArrowUp className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                aria-label="Move section down"
                                title="Move down"
                                disabled={index === draft.sections.length - 1}
                                onClick={(e) => { e.stopPropagation(); moveSection(index, index + 1); }}
                                className="rounded p-1 text-brand-400 hover:bg-brand-50 hover:text-brand-800 disabled:opacity-30 dark:hover:bg-brand-800 dark:hover:text-brand-100"
                              >
                                <ArrowDown className="h-3.5 w-3.5" />
                              </button>
                              {section.type === 'text' && (
                                <button
                                  type="button"
                                  aria-label="Duplicate block"
                                  title="Duplicate"
                                  disabled={draft.sections.length >= 30}
                                  onClick={(e) => { e.stopPropagation(); duplicateSection(index); }}
                                  className="rounded p-1 text-brand-400 hover:bg-brand-50 hover:text-brand-800 disabled:opacity-30 dark:hover:bg-brand-800 dark:hover:text-brand-100"
                                >
                                  <Copy className="h-3.5 w-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                aria-label="Remove section"
                                title="Remove"
                                onClick={(e) => { e.stopPropagation(); removeSection(section.id); }}
                                className="rounded p-1 text-brand-400 hover:bg-crimson-50 hover:text-crimson-600 dark:hover:bg-crimson-950/50 dark:hover:text-crimson-400"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Visual block body */}
                        <div className={cx(!previewMode && 'overflow-hidden rounded-b-2xl border-x border-b border-brand-100 bg-white dark:border-brand-700 dark:bg-brand-900')}>
                          <SectionPreview
                            section={section}
                            pageId={page.id}
                            clientName={firstName}
                            editable={!previewMode}
                            onChange={(patch) => updateSection(section.id, patch)}
                          />
                        </div>
                      </div>
                    </React.Fragment>
                  );
                })}

                {!previewMode && (
                  <DropZone
                    active={dropIndex === draft.sections.length}
                    dragging={dragIndex !== null || dragNewType !== null}
                    alwaysVisible
                    label="Drop a block here, or click any block on the right to add it"
                    onDragOver={() => setDropIndex(draft.sections.length)}
                    onDrop={() => handleDropAt(draft.sections.length)}
                  />
                )}
              </div>
            )}
          </div>
        </div>

        {/* Bottom Save / Reset Action Bar */}
        {!previewMode && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand-100 bg-white px-4 py-3 shadow-sm dark:border-brand-800 dark:bg-brand-900">
            <div className="flex flex-wrap items-center gap-2">
              {!isNew && !builtIn && (
                confirmDelete ? (
                  <Btn size="sm" variant="danger" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={onDelete}>
                    Yes, delete page
                  </Btn>
                ) : (
                  <Btn size="sm" variant="danger" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => setConfirmDelete(true)}>
                    Delete page…
                  </Btn>
                )
              )}
              {!isNew && builtIn && isCustomized && (
                <Btn size="sm" variant="ghost" icon={<RotateCcw className="h-3.5 w-3.5" />} onClick={onDelete}>
                  Reset to default
                </Btn>
              )}
              {isDirty && (
                <span className="text-xs font-medium text-brand-400">You have unsaved changes on this page.</span>
              )}
            </div>
            <Btn
              variant="accent"
              disabled={!valid || (!isDirty && !isNew)}
              icon={<Check className="h-4 w-4" />}
              onClick={() => onSave({ ...draft, title: draft.title.trim() })}
            >
              Save page
            </Btn>
          </div>
        )}
      </div>

      {/* RIGHT PANEL: Drag-and-Drop Block Library */}
      {!previewMode && (
        <Card className="self-start overflow-hidden">
          <div className="border-b border-brand-100 bg-brand-50/70 px-4 py-3 dark:border-brand-800 dark:bg-brand-950/60">
            <p className="text-[11px] font-bold uppercase tracking-wider text-brand-400">Add blocks</p>
            <p className="text-xs text-brand-500 dark:text-brand-300">Click or drag onto the page</p>
          </div>
          <div className="space-y-4 p-3">
            {builtIn && !hasOriginal && (
              <div>
                <p className="mb-1.5 px-1 text-[10px] font-bold uppercase tracking-wider text-crimson-600 dark:text-crimson-400">Default page content</p>
                <button
                  type="button"
                  draggable
                  onDragStart={() => setDragNewType('original')}
                  onDragEnd={clearDrag}
                  onClick={() => insertSection('original')}
                  disabled={draft.sections.length >= 30}
                  className="flex w-full items-start gap-2.5 rounded-xl border border-crimson-200 bg-crimson-50/60 p-2.5 text-left transition hover:border-crimson-400 hover:bg-crimson-50 disabled:opacity-40 dark:border-crimson-800 dark:bg-crimson-950/40"
                >
                  <RotateCcw className="mt-0.5 h-4 w-4 shrink-0 text-crimson-600 dark:text-crimson-400" />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-crimson-900 dark:text-crimson-100">Default {BUILT_IN_LABEL(page.id)}</p>
                    <p className="text-[11px] text-crimson-700/80 dark:text-crimson-300">Put the original built-in page back</p>
                  </div>
                </button>
              </div>
            )}

            <div>
              <p className="mb-1.5 px-1 text-[10px] font-bold uppercase tracking-wider text-brand-400">Content</p>
              <div className="space-y-1.5">
                {BLOCK_CATALOG.filter((b) => b.group === 'content').map((b) => (
                  <BlockTile
                    key={b.type}
                    meta={b}
                    disabled={draft.sections.length >= 30}
                    onAdd={() => insertSection(b.type)}
                    onDragStart={() => setDragNewType(b.type)}
                    onDragEnd={clearDrag}
                  />
                ))}
              </div>
            </div>

            <div>
              <p className="mb-1.5 px-1 text-[10px] font-bold uppercase tracking-wider text-brand-400">Coaching widgets</p>
              <div className="space-y-1.5">
                {BLOCK_CATALOG.filter((b) => b.group === 'widgets').map((b) => (
                  <BlockTile
                    key={b.type}
                    meta={b}
                    disabled={draft.sections.length >= 30}
                    onAdd={() => insertSection(b.type)}
                    onDragStart={() => setDragNewType(b.type)}
                    onDragEnd={clearDrag}
                  />
                ))}
              </div>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}

function BlockTile({
  meta,
  disabled,
  onAdd,
  onDragStart,
  onDragEnd,
}: {
  meta: BlockMeta;
  disabled: boolean;
  onAdd: () => void;
  onDragStart: () => void;
  onDragEnd: () => void;
}) {
  const Icon = meta.icon;
  return (
    <button
      type="button"
      draggable={!disabled}
      disabled={disabled}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onClick={onAdd}
      className="group flex w-full items-start gap-2.5 rounded-xl border border-brand-100 bg-white p-2.5 text-left transition hover:border-brand-300 hover:bg-brand-50/70 active:scale-[0.99] disabled:opacity-40 dark:border-brand-800 dark:bg-brand-950/60 dark:hover:border-brand-600 dark:hover:bg-brand-800/70"
    >
      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600 group-hover:bg-white group-hover:text-crimson-600 dark:bg-brand-800 dark:text-brand-200">
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-bold text-brand-800 dark:text-brand-100">{meta.label}</p>
        <p className="mt-0.5 text-[11px] leading-snug text-brand-400 dark:text-brand-300">{meta.description}</p>
      </div>
      <Plus className="mt-1 h-3.5 w-3.5 shrink-0 text-brand-300 opacity-0 transition group-hover:opacity-100" />
    </button>
  );
}

function DropZone({
  active,
  dragging,
  alwaysVisible,
  label,
  onDragOver,
  onDrop,
}: {
  active: boolean;
  dragging: boolean;
  alwaysVisible?: boolean;
  label?: string;
  onDragOver: () => void;
  onDrop: () => void;
}) {
  if (!alwaysVisible && !dragging) return null;
  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        onDragOver();
      }}
      onDrop={(e) => {
        e.preventDefault();
        onDrop();
      }}
      className={cx(
        'flex items-center justify-center rounded-xl border-2 border-dashed text-center text-xs font-semibold transition-all',
        active
          ? 'h-12 border-crimson-500 bg-crimson-50 text-crimson-700 dark:bg-crimson-950/40 dark:text-crimson-300'
          : alwaysVisible
            ? 'h-12 border-brand-200 bg-white/50 text-brand-400 dark:border-brand-700 dark:bg-brand-900/30'
            : 'h-4 border-transparent',
      )}
    >
      {active ? 'Drop block here' : alwaysVisible ? label : null}
    </div>
  );
}

function sectionLabel(section: PortalSection, pageId: string): string {
  if (section.type === 'original') return `Default ${BUILT_IN_LABEL(pageId)} layout`;
  return BLOCK_CATALOG.find((b) => b.type === section.type)?.label ?? section.type;
}

/** Realistic visual preview of each block on the canvas (with inline editing for text blocks). */
function SectionPreview({
  section,
  pageId,
  clientName,
  editable,
  onChange,
}: {
  section: PortalSection;
  pageId: string;
  clientName: string;
  editable: boolean;
  onChange: (patch: Partial<PortalSection>) => void;
}) {
  if (section.type === 'text') {
    if (!editable) {
      return (
        <Card className="p-5">
          {section.heading && <h3 className="font-display text-lg font-bold dark:text-brand-50">{section.heading}</h3>}
          {section.text ? (
            <p className={cx('whitespace-pre-wrap text-sm leading-relaxed text-brand-700 dark:text-brand-200', section.heading && 'mt-2')}>{section.text}</p>
          ) : (
            <p className="text-sm italic text-brand-400">Empty text block</p>
          )}
        </Card>
      );
    }
    return (
      <div className="space-y-2 p-4">
        <input
          type="text"
          maxLength={200}
          value={section.heading ?? ''}
          onChange={(e) => onChange({ heading: e.target.value })}
          placeholder="Add a heading (optional)…"
          aria-label="Section heading"
          className="w-full rounded-lg border border-transparent bg-transparent px-2 py-1 font-display text-lg font-bold text-brand-900 outline-none transition hover:border-brand-100 focus:border-brand-300 focus:bg-brand-50/40 dark:text-brand-50 dark:hover:border-brand-700"
        />
        <textarea
          rows={3}
          maxLength={10000}
          value={section.text ?? ''}
          onChange={(e) => onChange({ text: e.target.value })}
          placeholder="Write a welcome note, instructions, or anything you want this client to see…"
          aria-label="Section text"
          className="w-full resize-y rounded-lg border border-transparent bg-transparent px-2 py-1.5 text-sm leading-relaxed text-brand-700 outline-none transition hover:border-brand-100 focus:border-brand-300 focus:bg-brand-50/40 dark:text-brand-200 dark:hover:border-brand-700"
        />
      </div>
    );
  }

  const effectiveType = section.type === 'original' ? pageId : section.type;
  return <WidgetMockup kind={effectiveType} clientName={clientName} />;
}

/** Miniature visual representation of each built-in coaching widget so admins see what the client sees. */
function WidgetMockup({ kind, clientName }: { kind: string; clientName: string }) {
  if (kind === 'home') {
    return (
      <div className="space-y-3 p-4">
        <div className="rounded-xl bg-brand-800 p-4 text-white">
          <p className="text-[10px] font-bold uppercase tracking-wider text-crimson-300">Next session</p>
          <p className="mt-1 font-display text-lg font-extrabold">Good morning, {clientName}</p>
          <p className="mt-0.5 text-xs text-brand-200">Upcoming session banner, Book button &amp; quick links</p>
        </div>
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl border border-brand-100 bg-brand-50/60 p-2.5 dark:border-brand-800 dark:bg-brand-950/60">
            <p className="text-[10px] font-bold uppercase text-brand-400">Hours</p>
            <p className="font-display text-sm font-extrabold text-brand-800 dark:text-brand-100">Ring &amp; balance</p>
          </div>
          <div className="rounded-xl border border-brand-100 bg-brand-50/60 p-2.5 dark:border-brand-800 dark:bg-brand-950/60">
            <p className="text-[10px] font-bold uppercase text-brand-400">Goals</p>
            <p className="font-display text-sm font-extrabold text-brand-800 dark:text-brand-100">Progress %</p>
          </div>
          <div className="rounded-xl border border-brand-100 bg-brand-50/60 p-2.5 dark:border-brand-800 dark:bg-brand-950/60">
            <p className="text-[10px] font-bold uppercase text-brand-400">Reminders</p>
            <p className="font-display text-sm font-extrabold text-brand-800 dark:text-brand-100">To-do list</p>
          </div>
        </div>
      </div>
    );
  }

  const info: Record<string, { icon: React.ComponentType<{ className?: string }>; title: string; subtitle: string; chips: string[] }> = {
    sessions: {
      icon: CalendarClock,
      title: 'Sessions & Hours',
      subtitle: 'Live coaching hours meter, upcoming sessions, Book button & session history.',
      chips: ['Hours balance', 'Book a session', 'Session summaries'],
    },
    program: {
      icon: ClipboardCheck,
      title: 'My Program',
      subtitle: 'L2L 4-phase journey tracker, coaching goals & getting-started checklist.',
      chips: ['Journey phases', 'Goals & progress', 'Getting started & reports'],
    },
    contract: {
      icon: FileSignature,
      title: 'Coaching Agreement',
      subtitle: 'Full agreement terms, Print / Save as PDF & electronic signature.',
      chips: ['Agreement terms', 'Print / PDF', 'E-signature'],
    },
    checkin: {
      icon: HeartPulse,
      title: 'Weekly Check-in',
      subtitle: 'Energy & progress ratings, custom prompts, coach replies & trend chart.',
      chips: ['Energy & progress', 'Reflection prompts', 'Weekly trend'],
    },
    actions: {
      icon: ListChecks,
      title: 'Action Items',
      subtitle: 'Interactive checklist of commitments and between-session practice.',
      chips: ['Open commitments', 'Add item', 'Completed'],
    },
    messages: {
      icon: MessageSquare,
      title: 'Messages',
      subtitle: 'Direct message thread with coach and weekly updates.',
      chips: ['Live thread', 'Send message'],
    },
    resources: {
      icon: BookOpen,
      title: 'Resources',
      subtitle: 'Searchable library of L2L articles, frameworks & worksheets.',
      chips: ['L2L library', 'Search & filter'],
    },
  };

  const w = info[kind] ?? { icon: Layout, title: kind, subtitle: 'Built-in coaching widget.', chips: [] };
  const Icon = w.icon;

  return (
    <div className="flex items-start gap-3.5 p-4">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-800 dark:text-brand-200">
        <Icon className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-display text-sm font-bold text-brand-900 dark:text-brand-50">{w.title}</h3>
          <Badge tone="teal">Live widget</Badge>
        </div>
        <p className="mt-0.5 text-xs text-brand-500 dark:text-brand-300">{w.subtitle}</p>
        {w.chips.length > 0 && (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {w.chips.map((c) => (
              <span key={c} className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2.5 py-0.5 text-[11px] font-semibold text-brand-600 dark:bg-brand-800 dark:text-brand-200">
                <CheckCircle2 className="h-3 w-3 text-emerald-500" />{c}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** Visual Weekly Check-in Form Builder — looks like the actual check-in card the client fills out. */
function VisualCheckInBuilder({
  client,
  questions,
  labels,
  onSave,
}: {
  client: Client;
  questions: CheckInQuestion[];
  labels?: ClientPortal['checkInLabels'];
  onSave: (questions: CheckInQuestion[], labels: ClientPortal['checkInLabels']) => void;
}) {
  const [draft, setDraft] = React.useState<CheckInQuestion[]>(() => structuredClone(questions));
  const [prompts, setPrompts] = React.useState<Record<CheckInTextField, string>>(() => ({ ...CHECK_IN_LABELS, ...labels }));
  const [dragIdx, setDragIdx] = React.useState<number | null>(null);

  const initialPrompts = React.useMemo(() => ({ ...CHECK_IN_LABELS, ...labels }), [labels]);
  const isDirty = JSON.stringify(draft) !== JSON.stringify(questions) || JSON.stringify(prompts) !== JSON.stringify(initialPrompts);
  const valid =
    draft.every((q) => q.label.trim().length > 0 && q.label.length <= 500) &&
    Object.values(prompts).every((label) => label.trim().length > 0 && label.length <= 500);

  const moveQuestion = (from: number, to: number) => {
    if (from === to || to < 0 || to >= draft.length) return;
    const next = [...draft];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    setDraft(next);
  };

  const handleSave = () => {
    const nextLabels: NonNullable<ClientPortal['checkInLabels']> = {};
    for (const field of Object.keys(CHECK_IN_LABELS) as CheckInTextField[]) {
      if (prompts[field].trim() !== CHECK_IN_LABELS[field]) nextLabels[field] = prompts[field].trim();
    }
    onSave(
      draft.map((q) => ({ ...q, label: q.label.trim() })),
      Object.keys(nextLabels).length ? nextLabels : undefined,
    );
  };

  const firstName = client.name.split(' ')[0];

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-100 bg-brand-50/70 px-5 py-4 dark:border-brand-800 dark:bg-brand-950/60">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-crimson-50 text-crimson-600 dark:bg-crimson-950/60 dark:text-crimson-400">
              <HeartPulse className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-display text-base font-bold dark:text-brand-50">{firstName}'s Weekly Check-in Form</h2>
              <p className="text-xs text-brand-500 dark:text-brand-300">Click any prompt below to rewrite it, or add your own custom questions.</p>
            </div>
          </div>
          {isDirty && <Badge tone="amber">Unsaved</Badge>}
        </div>

        <div className="space-y-5 p-5">
          {/* Locked ratings preview */}
          <div className="grid gap-4 rounded-xl border border-brand-100 bg-brand-50/40 p-4 sm:grid-cols-2 dark:border-brand-800 dark:bg-brand-950/40">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-brand-400">Energy this week (always shown)</p>
              <div className="mt-2 flex gap-1.5">
                {[1, 2, 3, 4, 5].map((n) => (
                  <span key={n} className="flex h-8 w-8 items-center justify-center rounded-lg border border-brand-200 bg-white text-xs font-bold text-brand-500 dark:border-brand-700 dark:bg-brand-900 dark:text-brand-300">{n}</span>
                ))}
              </div>
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-brand-400">Progress on goals (always shown)</p>
              <div className="mt-2 flex gap-1.5">
                {[1, 2, 3, 4, 5].map((n) => (
                  <span key={n} className="flex h-8 w-8 items-center justify-center rounded-lg border border-brand-200 bg-white text-xs font-bold text-brand-500 dark:border-brand-700 dark:bg-brand-900 dark:text-brand-300">{n}</span>
                ))}
              </div>
            </div>
          </div>

          {/* Standard editable prompts */}
          <div className="space-y-3">
            <p className="text-xs font-bold uppercase tracking-wider text-brand-400">Standard reflection questions</p>
            {(Object.keys(CHECK_IN_LABELS) as CheckInTextField[]).map((field) => {
              const customized = prompts[field].trim() !== CHECK_IN_LABELS[field];
              return (
                <div key={field} className="rounded-xl border border-brand-100 bg-white p-3.5 transition focus-within:border-brand-300 dark:border-brand-800 dark:bg-brand-950/40">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {field === 'wins' && <Badge tone="crimson">Required</Badge>}
                      {customized && <Badge tone="teal">Edited</Badge>}
                    </div>
                    {customized && (
                      <button
                        type="button"
                        onClick={() => setPrompts({ ...prompts, [field]: CHECK_IN_LABELS[field] })}
                        className="inline-flex items-center gap-1 text-xs font-bold text-brand-400 hover:text-crimson-600"
                      >
                        <RotateCcw className="h-3 w-3" />Reset
                      </button>
                    )}
                  </div>
                  <Input
                    maxLength={500}
                    value={prompts[field]}
                    onChange={(e) => setPrompts({ ...prompts, [field]: e.target.value })}
                    aria-label={`Prompt for ${field}`}
                    className="mt-1.5 font-semibold"
                  />
                  <div className="mt-2 h-10 rounded-lg border border-dashed border-brand-100 bg-brand-50/40 px-3 py-2 text-xs text-brand-300 dark:border-brand-800 dark:bg-brand-900/30">
                    {firstName}'s answer goes here…
                  </div>
                </div>
              );
            })}
          </div>

          {/* Custom questions */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold uppercase tracking-wider text-brand-400">Custom questions ({draft.length}/20)</p>
              <Btn
                size="sm"
                variant="secondary"
                icon={<Plus className="h-3.5 w-3.5" />}
                disabled={draft.length >= 20}
                onClick={() => setDraft([...draft, { id: uid('q'), label: '', required: false }])}
              >
                Add question
              </Btn>
            </div>

            {draft.length === 0 ? (
              <div className="rounded-xl border border-dashed border-brand-200 p-5 text-center text-xs text-brand-400 dark:border-brand-700">
                No extra questions yet. Click <b>Add question</b> to ask {firstName} something specific each week.
              </div>
            ) : (
              draft.map((q, index) => (
                <div
                  key={q.id}
                  draggable
                  onDragStart={(e) => {
                    if ((e.target as HTMLElement).tagName === 'INPUT') { e.preventDefault(); return; }
                    setDragIdx(index);
                  }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragIdx !== null) moveQuestion(dragIdx, index);
                    setDragIdx(null);
                  }}
                  onDragEnd={() => setDragIdx(null)}
                  className={cx(
                    'rounded-xl border border-brand-100 bg-white p-3.5 transition dark:border-brand-800 dark:bg-brand-950/40',
                    dragIdx === index && 'opacity-40',
                  )}
                >
                  <div className="flex items-center gap-2">
                    <GripVertical className="h-4 w-4 shrink-0 cursor-grab text-brand-300" />
                    <Input
                      maxLength={500}
                      value={q.label}
                      placeholder="Type your question…"
                      aria-label={`Custom question ${index + 1}`}
                      onChange={(e) => setDraft(draft.map((x, i) => (i === index ? { ...x, label: e.target.value } : x)))}
                    />
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center gap-2 pl-6">
                    <label className="mr-auto inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-brand-600 dark:text-brand-200">
                      <input
                        type="checkbox"
                        className="h-4 w-4 rounded accent-crimson-600"
                        checked={q.required}
                        onChange={(e) => setDraft(draft.map((x, i) => (i === index ? { ...x, required: e.target.checked } : x)))}
                      />
                      Required answer
                    </label>
                    <button
                      type="button"
                      aria-label="Move question up"
                      disabled={index === 0}
                      onClick={() => moveQuestion(index, index - 1)}
                      className="rounded p-1 text-brand-400 hover:bg-brand-50 hover:text-brand-800 disabled:opacity-30 dark:hover:bg-brand-800"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Move question down"
                      disabled={index === draft.length - 1}
                      onClick={() => moveQuestion(index, index + 1)}
                      className="rounded p-1 text-brand-400 hover:bg-brand-50 hover:text-brand-800 disabled:opacity-30 dark:hover:bg-brand-800"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Remove question"
                      onClick={() => setDraft(draft.filter((_, i) => i !== index))}
                      className="rounded p-1 text-brand-400 hover:bg-crimson-50 hover:text-crimson-600 dark:hover:bg-crimson-950/50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-brand-100 bg-brand-50/40 px-5 py-3.5 dark:border-brand-800 dark:bg-brand-950/40">
          <p className="text-xs text-brand-400">Past check-ins keep the questions they were answered under.</p>
          <Btn variant="accent" disabled={!valid || !isDirty} icon={<Check className="h-4 w-4" />} onClick={handleSave}>
            Save check-in form
          </Btn>
        </div>
      </Card>
    </div>
  );
}
