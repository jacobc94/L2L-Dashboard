import { AppState, Role } from '../types';

export type TutorialIconKey =
  | 'sparkles'
  | 'compass'
  | 'bell'
  | 'home'
  | 'clock'
  | 'route'
  | 'clipboard'
  | 'calendar'
  | 'history'
  | 'contract'
  | 'checkin'
  | 'actions'
  | 'messages'
  | 'resources'
  | 'profile'
  | 'dashboard'
  | 'people'
  | 'team'
  | 'briefcase'
  | 'workspace'
  | 'layout'
  | 'billing'
  | 'mail'
  | 'settings';

export interface TutorialStep {
  id: string;
  chapter: string;
  title: string;
  icon: TutorialIconKey;
  /** Returns the hash route to navigate to during a live tour for this role */
  getRoute?: (state: AppState, viewerId: string) => string | null;
  /** Human-readable location label shown in chapter lists and reference previews */
  pageLabel: string;
  /** Primary `[data-tour="<target>"]` element to spotlight */
  target?: string;
  /** Fallback `[data-tour="<mobileTarget>"]` when primary target is hidden on mobile viewports */
  mobileTarget?: string;
  /** Lead explanation of this area */
  summary: string;
  /** Detailed bullet points covering every feature, button, and rule */
  highlights: string[];
  /** Key takeaway, rule, or pro tip */
  tip: string;
  /** Optional interactive nudge when spotlighting live controls */
  tryPrompt?: string;
  /** Included in the short “essentials” first-login tour (~2 min) */
  essentials?: boolean;
}

export interface TutorialFaq {
  id: string;
  category: string;
  question: string;
  answer: string;
}

export interface RoleCurriculum {
  role: Role;
  title: string;
  tagline: string;
  estimatedMinutes: number;
  steps: TutorialStep[];
  faqs: TutorialFaq[];
}

function pickSampleEngagementId(state: AppState, viewerId: string, role: 'admin' | 'coach'): string | null {
  const pool = role === 'admin' ? state.engagements : state.engagements.filter((e) => e.coachId === viewerId);
  const picked = pool.find((e) => e.status === 'Active') ?? pool[0];
  return picked ? picked.id : null;
}

// ─────────────────────────────────────────────────────────────────────────────
// CLIENT CURRICULUM (14 steps across 5 chapters + 8 comprehensive FAQs)
// ─────────────────────────────────────────────────────────────────────────────
export const CLIENT_STEPS: TutorialStep[] = [
  {
    id: 'client-welcome',
    chapter: '1. Getting Oriented',
    title: 'Welcome to Your L2L Coaching Portal',
    icon: 'sparkles',
    essentials: true,
    getRoute: () => '/home',
    pageLabel: 'Portal Overview',
    summary:
      'Everything for your coaching engagement lives together here — your sessions, coaching hours, agreement, weekly reflections, action items, direct messages with your coach, and L2L learning resources.',
    highlights: [
      'Guided by the 4-stage Link 2 Leadership framework: Identify → Assess & Plan → Connect → Evolve.',
      'Built for confidentiality: your coach’s private session notes are strictly for them and are never visible to clients, and on team engagements your weekly check-ins and personal steps remain visible only to you and your coach.',
      'Always up to date: any session you book, check-in you submit, or action item you complete is immediately visible to your coach.',
      'You can pause this tour anytime with "Try page" to click around live, or reopen it later from the ? Help icon next to Sign out.',
    ],
    tip: 'Use the ← and → arrow keys on your keyboard (or the buttons below) to step through the tour at your own pace.',
  },
  {
    id: 'client-sidebar',
    chapter: '1. Getting Oriented',
    title: 'Sidebar Navigation & Unread Badges',
    icon: 'compass',
    essentials: true,
    getRoute: () => '/home',
    pageLabel: 'Main Navigation',
    target: 'sidebar-nav',
    mobileTarget: 'mobile-menu-btn',
    summary:
      'Use the left navigation menu (or the top-left menu button on mobile) to move between every part of your coaching program.',
    highlights: [
      'Home gives you a daily snapshot of your next session, remaining hours, goal progress, and weekly to-dos.',
      'My Program, Sessions & Hours, Agreement, Weekly Check-in, Action Items, Messages, and Resources each have a dedicated workspace.',
      'Custom Pages: if your coach or an L2L admin builds custom pages or tailored layouts for you, they appear automatically right in this menu.',
      'Crimson numbered badges alert you when an agreement awaits signature, a weekly check-in is open, or you have unread messages.',
    ],
    tip: 'Badges clear themselves automatically as soon as you sign your agreement, submit this week’s check-in, or open unread messages.',
  },
  {
    id: 'client-header',
    chapter: '1. Getting Oriented',
    title: 'Theme Switcher & Live Reminders Bell',
    icon: 'bell',
    getRoute: () => '/home',
    pageLabel: 'Top Bar',
    target: 'header-controls',
    summary:
      'The top-right bar lets you personalize your visual theme and check everything that needs your attention in one click.',
    highlights: [
      'Color Theme: choose System (matches your device), Light, or Dark mode — remembered automatically on this device.',
      'Reminders Bell: click the bell icon to see upcoming session alerts, pending onboarding steps, unsigned agreements, due check-ins, or overdue action items.',
      'One-click navigation: clicking any reminder in the dropdown takes you directly to the exact page where you can complete it.',
    ],
    tip: 'Color-coded dots show priority: crimson for urgent items (like a session within 24 hours or overdue task) and amber for upcoming items.',
    tryPrompt: 'Try toggling Light/Dark mode or clicking the Bell icon right inside the spotlight!',
  },
  {
    id: 'client-home-session',
    chapter: '2. Home & Program Journey',
    title: 'Next Session, Quick Booking & Last Session Recap',
    icon: 'home',
    essentials: true,
    getRoute: () => '/home',
    pageLabel: 'Home',
    target: 'client-next-session',
    summary:
      'Your Home page puts your upcoming coaching session front and center, along with takeaways from your most recent session.',
    highlights: [
      'Next Session banner: shows the date, time, length, format (Zoom, Microsoft Teams, Phone, or On-site address), and status badge (Confirmed, Coming up soon, or Awaiting confirmation).',
      'Book a session / Book another session: opens your coach’s real-time calendar slots right from Home without switching pages.',
      'From your last session: whenever your coach logs a completed session, their written Summary and "Your focus" appear right below so you never lose momentum.',
      'To do & reminders: lists everything needing your attention this week in priority order.',
    ],
    tip: 'If your program is still in the "Getting started" stage before kickoff, an amber checklist banner appears at the top of Home showing how many onboarding steps remain.',
    tryPrompt: 'Click "Book a session" inside the spotlight to preview the booking calendar!',
  },
  {
    id: 'client-home-metrics',
    chapter: '2. Home & Program Journey',
    title: 'Coaching Hours Ring, Goal Progress & Weekly Pulse',
    icon: 'clock',
    getRoute: () => '/home',
    pageLabel: 'Home · Summary Cards',
    target: 'client-side-cards',
    summary:
      'Along the right side of Home, quick-glance cards track your contracted hours, overall goal momentum, and weekly check-in status.',
    highlights: [
      'Coaching hours ring: shows total hours remaining alongside exact counts for Used (completed & logged), Scheduled (upcoming on calendar), and Still available to book.',
      'Goal progress: displays your average completion percentage across all coaching goals and your current Link 2 Leadership phase.',
      'Weekly check-in card: prompts you when this week’s 3-minute reflection is open and confirms once you’ve submitted.',
      'Unread message preview: surfaces the latest message from your coach whenever a new note arrives.',
    ],
    tip: 'Scheduled sessions reserve hours on your bar, while "Used" hours only count sessions your coach has officially completed and logged.',
  },
  {
    id: 'client-program-journey',
    chapter: '2. Home & Program Journey',
    title: 'My Program: L2L 4-Phase Framework & Goals',
    icon: 'route',
    getRoute: () => '/program',
    pageLabel: 'My Program',
    target: 'phase-tracker',
    summary:
      'My Program maps out the big picture of your coaching engagement — where you are in the L2L methodology and the specific leadership goals you are working toward.',
    highlights: [
      '1. Identify: clarify needs, objectives, and your desired future state.',
      '2. Assess & Plan: use validated assessments (such as Everything DiSC) and a deep-dive kickoff to build your plan.',
      '3. Connect: link learning to daily leadership practice with accountability and real-world experiments.',
      '4. Evolve: retain new habits, evaluate measurable progress across your Goals panel, and complete your post-program feedback survey once the program finishes.',
    ],
    tip: 'Goals are typically finalized with your coach during your Kickoff session, and your coach updates each goal’s progress percentage after sessions.',
  },
  {
    id: 'client-preprogram',
    chapter: '2. Home & Program Journey',
    title: 'Getting Started Onboarding Checklist',
    icon: 'clipboard',
    getRoute: () => '/program',
    pageLabel: 'My Program · Getting Started',
    target: 'preprogram-panel',
    summary:
      'Before your first coaching session, the Getting Started checklist keeps every pre-program step organized in one place.',
    highlights: [
      'Tick off steps assigned to you — such as completing intake reflections, taking assessments (with direct external links), or scheduling your Kickoff.',
      'Agreement step: links straight to your Coaching Agreement and marks itself complete automatically as soon as you e-sign.',
      'Team engagements: shows badges when a step belongs to a specific participant vs. the primary contact.',
      'Due dates & progress bar: highlights any overdue item in crimson and tracks overall onboarding completion.',
    ],
    tip: 'Automatic Program Activation: once your agreement is signed, every checklist step is complete, and your start date arrives, your program automatically switches to Active!',
  },
  {
    id: 'client-sessions-upcoming',
    chapter: '3. Sessions, Hours & Agreement',
    title: 'Booking, Calendar Sync & Rescheduling Sessions',
    icon: 'calendar',
    essentials: true,
    getRoute: () => '/sessions',
    pageLabel: 'Sessions & Hours',
    target: 'sessions-upcoming',
    summary:
      'Sessions & Hours gives you full control over scheduling with your coach while keeping every calendar invite synchronized.',
    highlights: [
      'Book button: choose session type (Kickoff, Coaching Session, Check-in Call, Consultation), length, and format (Zoom, Microsoft Teams, Phone, On-site) — click "Change details" in the booking dialog to customize.',
      'Real open slots: you only see times inside your coach’s bookable hours that don’t conflict with any other session, displayed in the practice’s business timezone.',
      'Calendar sync: click "Google Cal" to add a confirmed session to Google Calendar, or ".ics" to download invites for Apple Calendar or Outlook.',
      'Reschedule or Cancel: move an upcoming session to another open slot or cancel with an optional note.',
    ],
    tip: 'Check the notice window in your agreement (often 24–48 hours): if you cancel inside that late-cancel window, the portal warns you before confirming so you can message your coach first.',
  },
  {
    id: 'client-sessions-history',
    chapter: '3. Sessions, Hours & Agreement',
    title: 'Session History, Summaries & Star Ratings',
    icon: 'history',
    getRoute: () => '/sessions',
    pageLabel: 'Sessions & Hours · History',
    target: 'sessions-history',
    summary:
      'Every completed session builds a searchable, chronological journal of what you explored and what you are practicing next.',
    highlights: [
      'Hours logged badge: shows the exact hours delivered and counted toward your agreement for each completed session.',
      'Coach Summary & Next focus: revisit insights, frameworks, scripts, and focus areas captured by your coach after each meeting.',
      'Rate this session: click "Rate this session" on any completed session to leave a 1–5 star rating and a quick reflection on what stood out.',
    ],
    tip: 'Sharing a quick rating and 1-sentence reflection helps your coach tailor future sessions to the tools and conversations that resonate most with you.',
  },
  {
    id: 'client-contract',
    chapter: '3. Sessions, Hours & Agreement',
    title: 'Reviewing, E-Signing & Printing Your Agreement',
    icon: 'contract',
    essentials: true,
    getRoute: () => '/contract',
    pageLabel: 'Agreement',
    target: 'contract-panel',
    summary:
      'Your Coaching Agreement spells out your program dates, total contracted hours, cancellation window, confidentiality, and scope.',
    highlights: [
      'Clear status badge: shows whether your agreement is being prepared, Awaiting signature, or Signed.',
      'Electronic signature: if you are the primary contact and the agreement is awaiting signature, check the consent box at the bottom and click "Sign as [Your Name]".',
      'Official timestamp: your account identity is verified and the exact date and time of both L2L’s signature and yours are recorded automatically.',
      'Print / PDF button: formatted cleanly for paper or "Save as PDF" (hiding sidebars and navigation automatically when printing).',
    ],
    tip: 'On Team Coaching or Leadership Cohort programs, all participants can read the agreement, while the designated primary contact signs on behalf of the group.',
  },
  {
    id: 'client-checkin',
    chapter: '4. Weekly Rhythm & Accountability',
    title: 'Weekly Check-ins, Trends & Coach Replies',
    icon: 'checkin',
    essentials: true,
    getRoute: () => '/checkin',
    pageLabel: 'Weekly Check-in',
    target: 'checkins-panel',
    summary:
      'While your program is Active, a brief weekly check-in keeps coaching alive between sessions and helps your coach spot wins and roadblocks early.',
    highlights: [
      'Quick 1–5 scales: rate your Energy this week (Drained → Energized) and Progress toward your goals (Stuck → Moving fast).',
      'Guided reflection prompts: share your Wins (required), Challenges, Focus for next week, Support needed, plus any custom questions tailored for you.',
      'Editable until replied: submitted early in the week? You can update your answers anytime until your coach posts a reply.',
      '8-Week Trend Chart & Coach Replies: once you have multiple check-ins, a visual bar chart tracks your energy and progress over time alongside your coach’s written responses.',
    ],
    tip: 'Even small wins count! Spending 3 minutes on your check-in lets you spend live session time on deep breakthroughs instead of status recaps.',
  },
  {
    id: 'client-actions',
    chapter: '4. Weekly Rhythm & Accountability',
    title: 'Action Items & Between-Session Commitments',
    icon: 'actions',
    getRoute: () => '/actions',
    pageLabel: 'Action Items',
    target: 'actions-panel',
    summary:
      'Action Items turn coaching insights into concrete leadership habits between sessions.',
    highlights: [
      'Automatic session capture: action steps your coach logs after a session appear here automatically with due dates.',
      'Add your own commitments: type any commitment at the top, pick an optional due date, and press Add.',
      'Owner & due-date badges: clearly distinguishes items owned by you vs. your coach, highlighting items due today or overdue in crimson.',
      'Completed archive: check the circle next to any finished item to move it into the collapsible Completed list below.',
    ],
    tip: 'You’ll receive a gentle reminder in your Bell menu whenever an action item is approaching its due date or overdue.',
  },
  {
    id: 'client-messages',
    chapter: '5. Communication, Resources & Account',
    title: 'Direct Messages & L2L Resources Library',
    icon: 'messages',
    getRoute: () => '/messages',
    pageLabel: 'Messages & Resources',
    target: 'messages-panel',
    summary:
      'Your coach is always one message away between sessions — and the Resources page gives you on-demand worksheets, assessments, and frameworks.',
    highlights: [
      'Direct thread: send quick updates, prep questions before a session, or celebrate a win in real time.',
      'Team engagements: in Team Coaching or Cohorts, Messages acts as a shared space for all participants and your coach.',
      'Keyboard shortcut: press Command+Enter (Mac) or Ctrl+Enter (Windows) in the message box to send right away.',
      'Resources (in the left menu): browse Assessments, printable Worksheets ("View worksheet" → Print), Listen & Learn links, and L2L Frameworks.',
    ],
    tip: 'Opening the Messages page automatically marks unread messages as read and clears the badge in your sidebar.',
  },
  {
    id: 'client-profile',
    chapter: '5. Communication, Resources & Account',
    title: 'My Profile, Security & Reopening Help Anytime',
    icon: 'profile',
    essentials: true,
    getRoute: () => '/profile',
    pageLabel: 'My Profile & Help',
    target: 'profile-page',
    summary:
      'Click your name at the bottom of the sidebar anytime to manage your contact details, appearance preferences, and password.',
    highlights: [
      'Your details: update your full name, job title, and phone number (ask your coach or an L2L admin if your sign-in email ever needs to change).',
      'Appearance: switch between System, Light, and Dark mode with labeled controls.',
      'Change password: update your password anytime from your profile — doing so automatically signs out any other devices for your security.',
      'Need a refresher later? Click the ? Help icon right next to Sign out in the bottom-left corner to replay this tour, jump to a single topic, or read the Quick Reference FAQ!',
    ],
    tip: 'You’ve seen the entire Client Portal! Click "Finish tour" below to jump in and get started.',
  },
];

export const CLIENT_FAQS: TutorialFaq[] = [
  {
    id: 'c-faq-hours',
    category: 'Sessions & Hours',
    question: 'How are my coaching hours calculated (Used vs. Scheduled vs. Still available)?',
    answer:
      'Your total contracted hours come from your Coaching Agreement. "Used" hours only count sessions that have already taken place and been logged by your coach (including chargeable no-shows if inside the late-cancel window). "Scheduled" hours represent upcoming requested or confirmed bookings on the calendar. "Still available" is your contracted total minus both Used and Scheduled hours.',
  },
  {
    id: 'c-faq-activate',
    category: 'Onboarding',
    question: 'How does my program move from "Getting started" to "Active"?',
    answer:
      'New engagements begin in "Getting started" (Pre-program) with an onboarding checklist and agreement. As soon as three conditions are met — (1) the agreement is signed, (2) all Getting Started steps are marked done, and (3) your program start date arrives — the portal automatically activates your program (or your coach can start it manually).',
  },
  {
    id: 'c-faq-booking',
    category: 'Sessions & Hours',
    question: 'Why does a booked session say "Awaiting confirmation", and how does late cancellation work?',
    answer:
      'When coach confirmation is enabled by L2L, new bookings and reschedules arrive as requests that your coach confirms onto the calendar. If you need to cancel a confirmed session inside your agreement’s notice window (for example, within 24 hours of start time), the portal displays a warning because late cancellations may count toward contracted hours — messaging your coach first is always recommended.',
  },
  {
    id: 'c-faq-privacy',
    category: 'Privacy & Security',
    question: 'Who can see my check-ins, action items, session notes, and messages?',
    answer:
      'In 1:1 Executive Coaching, only you, your assigned coach, and L2L administrators can see your program records. Your coach’s private working notes are never shared with clients. On Team Coaching or Leadership Cohort engagements, the Messages thread is shared with your teammates and coach, while your Weekly Check-ins and personal onboarding/action steps remain private between you, your coach, and L2L admins.',
  },
  {
    id: 'c-faq-contract',
    category: 'Agreement',
    question: 'How do I e-sign and download a PDF of my Coaching Agreement?',
    answer:
      'Open "Agreement" in the left sidebar. Once your coach sends the agreement for signature, read through all sections, tick the electronic-signature consent checkbox at the bottom, and click "Sign as [Your Name]". Only the primary contact signs on team engagements. Click "Print / PDF" at the top of the agreement anytime and choose "Save as PDF" in your browser’s print dialog.',
  },
  {
    id: 'c-faq-calendar',
    category: 'Sessions & Hours',
    question: 'How do I sync coaching sessions with Google Calendar, Outlook, or Apple Calendar?',
    answer:
      'On the "Sessions & Hours" page under Upcoming, every confirmed session has "Add to Google Calendar" (opens a pre-filled event) and "Apple / Outlook" (downloads a calendar file for Apple Calendar, Outlook, and most phone calendars). You can also use "Add all to calendar" at the top of Upcoming. All session times are shown in Pacific Time (L2L’s business timezone).',
  },
  {
    id: 'c-faq-checkin',
    category: 'Weekly Check-in',
    question: 'When does my Weekly Check-in open, and can I edit it after submitting?',
    answer:
      'Each program has a designated check-in open day set by your coach (for example, Mondays or Fridays). Once open for the current week, you can submit your ratings and reflections, and you can freely update and re-save your answers until your coach posts a reply.',
  },
  {
    id: 'c-faq-password',
    category: 'Account',
    question: 'How do I update my profile details or change my password?',
    answer:
      'Click your name and avatar at the bottom of the left sidebar to open "My profile". You can edit your name, job title, phone number, and color theme anytime. Use the "Change my password" card (at least 10 characters) to update your password — doing so automatically signs out any other devices signed into your account.',
  },
];

// ─────────────────────────────────────────────────────────────────────────────
// ADMIN CURRICULUM (18 steps across 6 chapters + 10 comprehensive FAQs)
// ─────────────────────────────────────────────────────────────────────────────
export const ADMIN_STEPS: TutorialStep[] = [
  {
    id: 'admin-welcome',
    chapter: '1. Command Center & Navigation',
    title: 'Welcome to the L2L Admin & Practice Portal',
    icon: 'sparkles',
    essentials: true,
    getRoute: () => '/dashboard',
    pageLabel: 'Admin Overview',
    summary:
      'As an Admin, you have complete visibility and control across the entire L2L coaching practice — organizations, clients, coaches, programs, custom client portals, agreements, billing ledgers, emails, and system settings.',
    highlights: [
      'End-to-end workflow: Add Org & Client (People) → Invite to Portal → Create Program (Programs) → Send Contract → Confirm & Log Sessions → Reply to Check-ins → Export Billing / QuickBooks.',
      'Three clear permission levels: Admins see and manage everything; Coaches see directory names plus full records only for their assigned programs; Clients see only their own programs (never private coach notes).',
      'Dual-hat support: if you personally coach clients too, availability settings and "Everyone vs. My coaching" filters let you seamlessly switch between practice-wide oversight and your own caseload.',
      'Pause anytime with "Try page" to interact with the live screen, or reopen this hub from the ? Help icon next to Sign out.',
    ],
    tip: 'Use ← and → arrow keys to step through the tour, or click "All topics" above to jump straight to any admin workflow (or preview the Client & Coach guides!).',
  },
  {
    id: 'admin-sidebar',
    chapter: '1. Command Center & Navigation',
    title: 'Practice Sidebar, Badges & Client Demo Sandbox',
    icon: 'compass',
    essentials: true,
    getRoute: () => '/dashboard',
    pageLabel: 'Admin Navigation',
    target: 'sidebar-nav',
    mobileTarget: 'mobile-menu-btn',
    summary:
      'Your left sidebar organizes all 13 operational workspaces and surfaces real-time action counts across the practice.',
    highlights: [
      'Coaching delivery: Dashboard, Programs, Schedule (badge = session requests awaiting confirmation), Check-ins (badge = submissions needing a coach reply), and Messages (badge = unread client messages).',
      'Directory & Experience: People (organizations, clients & invites), What clients see (per-client page & check-in builder), and L2L Team (coaches, admins & caseload handoffs).',
      'Operations & Config: Contracts, Hours & Billing, Reminders & Email, Resources, and Settings.',
      'Try the client view (demo): a flask button above your profile opens a safe practice sandbox with fictional sample clients so you can test the client experience without touching real client data!',
    ],
    tip: 'In the Help Hub ("All topics"), Admins can also switch tabs to read the full Client Guide and Coach Guide step-by-step.',
  },
  {
    id: 'admin-header',
    chapter: '1. Command Center & Navigation',
    title: 'Theme Switcher, Global Reminders Bell & Auto-Save',
    icon: 'bell',
    getRoute: () => '/dashboard',
    pageLabel: 'Top Header',
    target: 'header-controls',
    summary:
      'Monitor urgent items across the practice from any screen and customize your display mode.',
    highlights: [
      'Theme Toggle: choose System, Light, or Dark mode per device.',
      'Global Reminders Bell: aggregates high-priority items (unlogged past sessions, pending session requests, unanswered check-ins, unsigned contracts, low-hours alerts) with one-click jump links.',
      'Automatic Saving: edits save right away with a "Saving…" badge and keep multiple team members in sync automatically.',
    ],
    tip: 'If a change cannot be saved because someone else updated the same record at the same time, a clear alert explains why and refreshes your view.',
  },
  {
    id: 'admin-dashboard',
    chapter: '1. Command Center & Navigation',
    title: 'Practice Dashboard: KPIs, Triage & Quick Links',
    icon: 'dashboard',
    getRoute: () => '/dashboard',
    pageLabel: 'Dashboard',
    target: 'staff-stats',
    summary:
      'Your Dashboard answers "Where does the whole practice stand today?" in one glance.',
    highlights: [
      '4 Practice KPIs: Active programs (+ how many in Getting started), Sessions this week (+ awaiting confirmation), Hours used this month, and Needs attention (+ unanswered check-ins).',
      'Needs your attention feed: clickable triage rows sorted by urgency that take you directly to the program tab requiring action.',
      'Active & upcoming programs: live stacked hours bars for every program — hour counts turn crimson automatically once usage hits your low-hours threshold (e.g., 80%).',
      'Coming up & Admin quick-jump cards: upcoming sessions across coaches plus one-click shortcuts to unsigned agreements, queued emails in the outbox, and unanswered check-ins.',
    ],
    tip: 'Clicking any session in "Coming up" jumps straight into that program’s Sessions & hours tab.',
  },
  {
    id: 'admin-people',
    chapter: '2. People, Team & Access',
    title: 'People: Organizations, Clients & Secure Invites',
    icon: 'people',
    essentials: true,
    getRoute: () => '/people',
    pageLabel: 'People',
    target: 'admin-people',
    summary:
      'Start every new client relationship here by setting up their Organization, adding Client profiles, and issuing secure portal invites.',
    highlights: [
      'Add organization & Add client: group clients under their company (with optional industry), job title, phone, and unique sign-in email.',
      'Program badges: see every client’s active/past programs at a glance and click any badge to open that program.',
      'Invite & Reset password: click "Invite" to generate a 7-day single-use code & link — or "Create & email it" if automatic email is connected. Clients choose their own 10+ character password; you never see or handle passwords.',
      'Safety rails: organizations and clients linked to existing programs cannot be accidentally deleted until removed from those programs.',
    ],
    tip: 'An amber "Not signed in yet" badge shows which invited clients haven’t set their password yet. Issuing a "Reset password" code leaves their old password working until they use the new code.',
    tryPrompt: 'Try clicking "Add organization" or "Add client" (you can Cancel without saving) to see the onboarding fields.',
  },
  {
    id: 'admin-team',
    chapter: '2. People, Team & Access',
    title: 'L2L Team: Coaches, Admins & Caseload Handoffs',
    icon: 'team',
    getRoute: () => '/team',
    pageLabel: 'L2L Team',
    target: 'admin-team',
    summary:
      'Manage your coaching bench, permissions, bookable status, and smooth client transitions when staffing changes.',
    highlights: [
      'Add team member: assign either Coach (sees only their own programs) or Admin (sees & configures everything), plus credentials (e.g., BCC, ICF), title, and bio.',
      'Caseload & bookability badges: see each person’s active/total program count and how many weekly availability windows they have configured (or click "Set their availability →").',
      'Role & security safeguards: changing someone’s role signs them out so their updated permissions take effect right away; the portal also prevents removing the last admin.',
      'Safe offboarding (Edit → Remove…): if a coach leaves, "Remove…" ends their sign-in and prompts you to hand their programs and upcoming sessions to another coach — while completed sessions stay credited to the coach who delivered them!',
    ],
    tip: 'When handing clients to a new coach, send a quick note in each program’s Messages tab since clients aren’t emailed automatically about coach reassignments.',
  },
  {
    id: 'admin-programs-list',
    chapter: '3. Programs & Coaching Delivery',
    title: 'Programs Directory & Scaffolding New Programs',
    icon: 'briefcase',
    essentials: true,
    getRoute: () => '/engagements',
    pageLabel: 'Programs',
    target: 'engagements-list',
    summary:
      'Browse, filter, and launch every Executive Coaching, Team Coaching, and Leadership Cohort engagement across the practice.',
    highlights: [
      'Instant search & status filters: filter by Getting started (Pre-program), Active, Paused, or Completed, or search by client or organization name.',
      '+ New program wizard: pick Program type (Executive Coaching, Team Coaching, Leadership Cohort), Organization, Participants, Coach, Contracted hours, Start date, and Length (months).',
      'Primary Contact rule: on multi-person Team or Cohort engagements, the FIRST participant you click becomes the Primary Contact and designated Contract Signer.',
      'Automatic scaffolding: creating a program automatically builds its standard Getting-started checklist (agreement, intake, assessments, kickoff) AND a Draft Coaching Agreement ready to review and send!',
    ],
    tip: 'Executive Coaching defaults to 16 hours and 1 participant; Team Coaching and Leadership Cohorts default to 24 hours and support up to 50 participants.',
  },
  {
    id: 'admin-workspace-tabs',
    chapter: '3. Programs & Coaching Delivery',
    title: 'Program Workspace: Lifecycle & 7 Deep-Dive Tabs',
    icon: 'workspace',
    getRoute: (state, viewerId) => {
      const id = pickSampleEngagementId(state, viewerId, 'admin');
      return id ? `/engagements/${id}` : '/engagements';
    },
    pageLabel: 'Program Workspace',
    target: 'workspace-header',
    mobileTarget: 'engagements-list',
    summary:
      'Clicking any program opens its unified 7-tab workspace where coaches and admins run the engagement from onboarding through completion.',
    highlights: [
      'Lifecycle controls (top right): manually Start program, Pause, Resume, or mark Complete (completing prompts the client with a post-program NPS & feedback survey).',
      'Automatic Activation: a "Getting started" program automatically transitions to Active once its contract is signed, every checklist task is done, and the start date arrives.',
      '7 Dedicated Tabs: Overview, Getting started (add/assign/delete onboarding tasks), Contract (edit terms, fee & send for signature), Sessions & hours, Check-ins, Actions, and Messages.',
      'Tab badges: crimson counters on Contract, Check-ins, and Messages show exactly what needs attention inside this program.',
    ],
    tip: 'If you have no programs yet, create one with "+ New program" first and click it to explore all 7 tabs.',
  },
  {
    id: 'admin-workspace-overview',
    chapter: '3. Programs & Coaching Delivery',
    title: 'Program Overview: Phases, Goals & Weekly Updates',
    icon: 'route',
    getRoute: (state, viewerId) => {
      const id = pickSampleEngagementId(state, viewerId, 'admin');
      return id ? `/engagements/${id}` : '/engagements';
    },
    pageLabel: 'Program Workspace · Overview',
    target: 'workspace-overview',
    mobileTarget: 'engagements-list',
    summary:
      'The Overview tab brings together client progress, goal tracking, participant details, and broadcast updates.',
    highlights: [
      'Interactive Phase Tracker: click any of the 4 Link 2 Leadership phases (Identify, Assess & Plan, Connect, Evolve) to advance the engagement’s current stage.',
      'Goals & Progress Sliders: add coaching goals and drag the 0–100% range sliders after sessions to update client-visible progress.',
      'Send a weekly update: posts a message to the program thread AND automatically queues an email copy to every participant in the outbox.',
      'Right-hand controls: reassign the Coach (Admin-only), choose which weekday the Weekly Check-in opens, check contract status, and export a per-program Hours Ledger CSV.',
    ],
    tip: 'Once a Completed client submits their Closeout survey, their star ratings, NPS score, highlights, and testimonial permission appear right at the top of Overview.',
  },
  {
    id: 'admin-workspace-sessions',
    chapter: '3. Programs & Coaching Delivery',
    title: 'Booking, Confirming & Logging Sessions (+ Private Notes)',
    icon: 'calendar',
    essentials: true,
    getRoute: (state, viewerId) => {
      const id = pickSampleEngagementId(state, viewerId, 'admin');
      return id ? `/engagements/${id}/sessions` : '/engagements';
    },
    pageLabel: 'Program Workspace · Sessions & Hours',
    target: 'sessions-upcoming',
    mobileTarget: 'engagements-list',
    summary:
      'Inside a program’s Sessions & hours tab, staff confirm requests, schedule custom times, and log delivered coaching hours.',
    highlights: [
      'Book & Custom Times: book into open availability OR check "Enter a custom date & time" to schedule outside normal weekly windows (including Team Sessions, Debriefs, and Wrap-ups).',
      'Confirm / Decline requests: approve client-requested slots in one click, or reschedule/cancel with reason.',
      'Log session / Log past session: record outcome (Held vs. No-show / late cancel), exact Hours to log (enter 0 on a waived no-show), client-visible Summary and Focus for next time.',
      'Auto-create Action Steps & Private Notes: type new client action items one-per-line (auto-assigned due in 7 days!), and record Private coach notes (marked with a lock icon and NEVER visible to clients).',
    ],
    tip: 'Crucial Hours Rule: only sessions logged as Completed (or No-show with hours > 0) count toward "Used" hours and billing ledgers!',
  },
  {
    id: 'admin-schedule',
    chapter: '4. Scheduling & Communication',
    title: 'Master Schedule & Coach Availability Windows',
    icon: 'clock',
    getRoute: () => '/schedule',
    pageLabel: 'Schedule',
    target: 'schedule-availability',
    summary:
      'The Schedule page gives you a practice-wide calendar view plus full control over every coach’s weekly bookable availability.',
    highlights: [
      'Pending requests banner: any client session requests awaiting confirmation appear right at the top with one-click Confirm and Decline buttons.',
      'Week Grid vs. Agenda + Coach Filter: switch views at the top right, navigate weeks, and filter between "All coaches" or a single coach (which shades their green open availability windows on the grid).',
      'Booking Availability Editor (spotlighted below): as an Admin, use the staff dropdown to select ANY coach or admin and add/remove weekly day & time windows (e.g., Tuesdays 9:00 AM–12:00 PM).',
    ],
    tip: 'Clients can ONLY self-book inside a coach’s availability windows (minus existing calendar sessions and respecting minimum notice hours). If a coach has 0 windows, clients cannot self-book until windows are added.',
  },
  {
    id: 'admin-inbox',
    chapter: '4. Scheduling & Communication',
    title: 'Check-ins Inbox & Practice Messages Hub',
    icon: 'checkin',
    getRoute: () => '/checkins',
    pageLabel: 'Check-ins & Messages',
    target: 'staff-checkins-inbox',
    summary:
      'Stay responsive across every client without clicking into programs one by one using the unified Check-ins and Messages inboxes.',
    highlights: [
      'Weekly Check-ins Inbox: defaults to "Needs reply" across all engagements so you can see Energy/Progress scores, Wins, Challenges, and custom answers and reply inline immediately.',
      'Switch to "All" at the top right to review historical check-ins and past coach responses across the practice.',
      'Messages Hub (next item in sidebar): provides a split-pane conversation list sorted by most recent message with crimson unread counters for rapid replies.',
    ],
    tip: 'Replying to a check-in timestamps your response, clears the sidebar badge, and notifies the client in their portal.',
  },
  {
    id: 'admin-client-pages',
    chapter: '5. Custom Client Portals & Contracts',
    title: 'What Clients See: Custom Portal & Check-in Builder',
    icon: 'layout',
    getRoute: () => '/client-pages',
    pageLabel: 'What Clients See',
    target: 'admin-client-pages',
    summary:
      'Tailor the portal layout, navigation labels, custom resource/welcome pages, and weekly check-in questions for each individual client.',
    highlights: [
      'Select any client: customize built-in pages (Home, My Program, Sessions, Agreement, Check-in, Actions, Messages, Resources) or click "Create page" to add up to 30 client-specific pages.',
      'Modular section blocks: combine rich Text sections (headings + instructions/links) with live functional blocks (Check-in form, Sessions, Agreement, Actions, Messages, Program, Resources) in any order using Up/Down.',
      'Safe non-destructive editing: clicking "Restore default page" resets a built-in page’s layout without deleting any client sessions, check-ins, or submissions.',
      'Custom Check-in Questions: customize the 4 standard prompt labels (Wins, Challenges, Focus, Support) and add up to 20 custom required or optional questions (historical check-ins preserve the exact wording they were answered under).',
    ],
    tip: 'Great for executive sponsors, specialized cohorts, or bespoke leadership tracks that need custom welcome briefs or reflection prompts!',
  },
  {
    id: 'admin-contracts',
    chapter: '5. Custom Client Portals & Contracts',
    title: 'Contracts Pipeline, Values & Signature Nudges',
    icon: 'contract',
    getRoute: () => '/contracts',
    pageLabel: 'Contracts',
    target: 'admin-contracts',
    summary:
      'Track every coaching agreement across your practice from initial draft through client electronic signature.',
    highlights: [
      'Pipeline KPIs: see counts for Drafts, Awaiting signature (plus total pending $ value), Signed (plus total contracted $ value), and Void.',
      'Filter pills & deep links: filter by contract status and click any program name to jump straight into its Contract editor (to edit hours, fees, billing notes, additional terms, send for signature, or void).',
      'Queue nudge button: for any contract "Awaiting signature", click "Queue nudge" on the right to place a polite signature-reminder email with a direct portal link into your Email Outbox.',
    ],
    tip: 'Staff can never sign on a client’s behalf or edit an already-signed contract — if terms change mid-engagement, void an unsigned contract or adjust hours as needed.',
  },
  {
    id: 'admin-hours',
    chapter: '6. Billing, Emails, Resources & Settings',
    title: 'Hours & Billing + QuickBooks Invoice Exports',
    icon: 'billing',
    getRoute: () => '/hours',
    pageLabel: 'Hours & Billing',
    target: 'admin-hours',
    summary:
      'Monitor hour burn rates across engagements and generate clean CSV exports for payroll, reporting, and QuickBooks invoicing.',
    highlights: [
      'Everyone vs. My coaching toggle: if you also coach clients, filter between the whole practice and your personal coaching engagements.',
      'By Program table: compares Contracted, Used, Scheduled, Remaining, and Used % (highlighted in crimson when an active program reaches your low-hours threshold).',
      'Session Ledger & Ledger CSV: filter completed/no-show sessions by month or "All time" and click "Export ledger CSV".',
      'QuickBooks Invoices CSV: select a specific billing month in the Session Ledger dropdown to unlock "QuickBooks invoices CSV" (generates one ready-to-import invoice per program) alongside a direct "Open QuickBooks" shortcut!',
    ],
    tip: 'Notice "QuickBooks invoices CSV" is disabled while Month is set to "All time" — pick a specific month in the Session Ledger card first to enable monthly invoice export!',
  },
  {
    id: 'admin-reminders',
    chapter: '6. Billing, Emails, Resources & Settings',
    title: 'Reminders & Email Outbox (Scan, Digests & Send)',
    icon: 'mail',
    getRoute: () => '/reminders',
    pageLabel: 'Reminders & Email',
    target: 'admin-reminders',
    summary:
      'See every live nudge across the portal and control outbound email delivery from the Email Outbox.',
    highlights: [
      'Reminders tab: view live, self-clearing reminders across Everyone or Mine — clicking any row takes you straight to the staff workspace to resolve it.',
      'Email Outbox tab — Scan & Digests: click "Scan reminders & queue emails" (each reminder is only queued once) or "Queue weekly digests" to prepare coach/admin summaries.',
      'One-click email sending: when automatic email is connected, click "Send" on an individual email or "Send all" to deliver up to 100 queued messages at once.',
      'Email app fallback: if automatic sending isn’t set up yet, click "Open in email app" to launch a pre-addressed draft, copy the text, then click "Mark sent" or trash to dismiss.',
    ],
    tip: 'Turn on "Send due reminders automatically" in Settings (once your scheduled email helper is active) if you want reminders delivered hands-off every hour.',
  },
  {
    id: 'admin-resources',
    chapter: '6. Billing, Emails, Resources & Settings',
    title: 'Curating the Shared Resources Library',
    icon: 'resources',
    getRoute: () => '/resources',
    pageLabel: 'Resources',
    target: 'resources-page',
    summary:
      'Maintain the library of leadership tools, assessments, and worksheets visible to every client and coach in the portal.',
    highlights: [
      '+ Add resource (Admin-only): create cards under Assessment, Worksheet, Listen & Learn, or Framework.',
      'Two flexible formats: paste an external URL (https://…) for assessments, podcasts, or articles, OR write rich Worksheet text directly so clients can open and print it inside the portal (or include both!).',
      'One-click cleanup: click the trash icon on any card to retire outdated resources immediately.',
    ],
    tip: 'When creating pre-program assessment tasks inside a program, you can also attach direct external assessment links right to the checklist step.',
  },
  {
    id: 'admin-settings',
    chapter: '6. Billing, Emails, Resources & Settings',
    title: 'Practice Settings, Contract Terms & Full Backups',
    icon: 'settings',
    essentials: true,
    getRoute: () => '/settings',
    pageLabel: 'Settings',
    target: 'admin-settings-rules',
    summary:
      'Configure global scheduling policies, business timezone, standard contract boilerplate, and full portal backups.',
    highlights: [
      'Practice & Scheduling rules: set org contact details, booking window (days ahead), minimum booking notice (hours), late-cancel window, default session length, reminder lead hours, low-hours warning %, weekly digest day, and whether client bookings require coach confirmation.',
      'Business Timezone: every session time across the entire portal uses this home timezone regardless of where a coach or client is traveling.',
      'Standard Agreement Terms: add, edit, or remove numbered contract sections using smart fill-ins: {{hours}}, {{participants}}, {{startDate}}, {{endDate}}, {{coach}}, {{cancellationHours}}, and {{fees}}.',
      'Backups & Data Safety: click "Download full backup" regularly to save a complete copy of your portal data in a safe place (or export/import a backup file in Demo mode).',
    ],
    tip: 'Remember to click "Save settings" in the top-right header after editing Settings! Anytime you need this guide again, click the ? Help icon next to Sign out.',
  },
];

export const ADMIN_FAQS: TutorialFaq[] = [
  {
    id: 'a-faq-onboard',
    category: 'Onboarding Workflow',
    question: 'What is the recommended step-by-step workflow to onboard a new client?',
    answer:
      '1) Go to "People" → add their Organization (if new) and click "Add client". 2) In live mode, click "Invite" next to the client to email or copy their 7-day invite link. 3) Go to "Programs" → "+ New program", pick the client(s), assigned coach, hours, and dates (this automatically scaffolds their Getting-started checklist and a Draft agreement). 4) Open the new program’s "Contract" tab, review terms/fees, and click "Send for signature". 5) Optionally customize their portal or check-in questions under "What clients see".',
  },
  {
    id: 'a-faq-roles',
    category: 'Permissions & Security',
    question: 'What is the exact difference between Admin, Coach, and Client permissions?',
    answer:
      'Admins can view and edit every organization, person, program, contract, availability window, outbox item, resource, and setting. Coaches can see client and organization names (to set up engagements for themselves), edit their own profile & availability, and manage ONLY programs where they are the assigned coach. Clients see ONLY programs they participate in, cannot see private coach notes or other team members’ check-ins, and can only book into real open coach slots.',
  },
  {
    id: 'a-faq-invites',
    category: 'Authentication',
    question: 'How do invites, passwords, lockouts, and password resets work?',
    answer:
      'In Demo mode, anyone can jump in using the sample persona buttons on the sign-in screen. In the live portal, everyone signs in with an email and a 10+ character password (accounts temporarily lock for 15 minutes after 5 wrong guesses). Admins click "Invite" or "Reset password" on People or L2L Team to issue a one-time 7-day code; if automatic email is enabled, users can also request a 1-hour reset link directly from the sign-in screen.',
  },
  {
    id: 'a-faq-preprogram',
    category: 'Programs',
    question: 'How does "Getting started" (Pre-program) auto-activation work?',
    answer:
      'Every new program starts in "Getting started". The portal automatically checks three conditions: (1) the agreement is Signed, (2) every Getting-started checklist step is marked done, and (3) the program start date has arrived. When all three are true, status automatically moves to "Active". Staff can also click "Start program" manually anytime.',
  },
  {
    id: 'a-faq-hours-qb',
    category: 'Billing & QuickBooks',
    question: 'How do logged hours, no-shows, and QuickBooks CSV exports work?',
    answer:
      'Scheduled or requested sessions reserve hours on the visual bar but NEVER count as "Used" until a coach or admin logs the session. When logging a "No-show / late cancel", entering hours > 0 charges those hours against the contract; entering 0 waives them. On "Hours & Billing", select a specific month in the Session Ledger dropdown to enable "QuickBooks invoices CSV", which generates one invoice per program with hours delivered that month.',
  },
  {
    id: 'a-faq-client-pages',
    category: 'Portal Customization',
    question: 'If I customize or restore a client’s pages under "What clients see", can I lose client data?',
    answer:
      'No. Page customization only controls navigation titles, section ordering, and extra text blocks for that client — sessions, agreements, check-ins, actions, and messages are stored independently on the engagement. Restoring a built-in page to default or removing a custom check-in question never deletes previously submitted answers.',
  },
  {
    id: 'a-faq-offboard',
    category: 'Team Management',
    question: 'What happens when a coach leaves L2L and I click "Remove…"?',
    answer:
      'Under "L2L Team" → Edit → "Remove…", their login credentials are deleted immediately. If they own any programs, you select a replacement coach: all engagements and upcoming/requested sessions transfer to the new coach, while already-completed sessions remain credited to the departing coach in historical ledgers.',
  },
  {
    id: 'a-faq-email',
    category: 'Email & Reminders',
    question: 'How do Reminders and automatic email delivery work together?',
    answer:
      'Reminders are generated live from current activity, so they clear themselves as soon as a task is done. Clicking "Prepare reminder emails" places due notifications into Waiting to send once each without duplicates. When automatic email is connected, you can click "Send" / "Send waiting emails" (or turn on "Send due reminders automatically" in Settings for hourly hands-off sending). Otherwise, use "Open in email app" and click "Mark sent".',
  },
  {
    id: 'a-faq-timezone',
    category: 'Settings & Timezone',
    question: 'How are timezones handled when coaches or clients travel?',
    answer:
      'Every session date and time in the portal uses the Business timezone in Settings — L2L defaults to Pacific Time (Los Angeles). When someone’s device is in another zone, the portal also shows a “your local time” hint next to sessions so they aren’t surprised.',
  },
  {
    id: 'a-faq-backup',
    category: 'Data & Backups',
    question: 'Why and how often should we download a portal backup?',
    answer:
      'The portal doesn’t keep automatic historical snapshots on its own, so downloading a backup gives you an instant safety copy. Go to "Settings" → "Download full backup" on a regular schedule (for example, weekly or monthly) and store the file somewhere private.',
  },
];

// ─────────────────────────────────────────────────────────────────────────────
// COACH CURRICULUM (10 steps across 4 chapters + 6 FAQs)
// ─────────────────────────────────────────────────────────────────────────────
export const COACH_STEPS: TutorialStep[] = [
  {
    id: 'coach-welcome',
    chapter: '1. Coach Portal Basics',
    title: 'Welcome to Your L2L Coach Workspace',
    icon: 'sparkles',
    essentials: true,
    getRoute: () => '/dashboard',
    pageLabel: 'Coach Overview',
    summary:
      'Everything you need to run your coaching engagements lives here — your schedule, bookable availability, client programs, session logs, private notes, weekly check-ins, and messages.',
    highlights: [
      'Focused scope: you see the full client/organization directory (so you can launch new engagements) and full program records exclusively for clients assigned to you.',
      'Confidentiality built in: your Private Coach Notes on session logs are strictly for you and L2L admins — clients never see them.',
      'Pause anytime with "Try page" or reopen this guide from the ? Help icon next to Sign out.',
    ],
    tip: 'Use ← and → arrow keys on your keyboard to move between steps.',
  },
  {
    id: 'coach-sidebar',
    chapter: '1. Coach Portal Basics',
    title: 'Navigation, Unread Badges & Header Controls',
    icon: 'compass',
    essentials: true,
    getRoute: () => '/dashboard',
    pageLabel: 'Navigation',
    target: 'sidebar-nav',
    mobileTarget: 'mobile-menu-btn',
    summary:
      'Your sidebar surfaces badges whenever a client requests a session, submits a weekly check-in, or sends a message.',
    highlights: [
      'Dashboard, My Clients, Schedule (session requests badge), Check-ins (needs-reply badge), and Messages (unread badge).',
      'Hours, Reminders, and Resources give you quick access to your hour ledger, email outbox for your clients, and L2L worksheets.',
      'Top-right header: switch System / Light / Dark themes and click the Bell icon for urgent reminders.',
    ],
    tip: 'Clicking any item in the Reminders Bell jumps directly to the client workspace that needs you.',
  },
  {
    id: 'coach-dashboard',
    chapter: '1. Coach Portal Basics',
    title: 'Your Daily Dashboard & Triage Feed',
    icon: 'dashboard',
    essentials: true,
    getRoute: () => '/dashboard',
    pageLabel: 'Dashboard',
    target: 'staff-stats',
    summary:
      'Start your day on Dashboard to see upcoming sessions, monthly delivered hours, and items waiting on you.',
    highlights: [
      'Top stats: Active programs, Sessions this week, Hours used this month, and Needs attention.',
      'Needs your attention: unlogged past sessions, pending session requests, unanswered check-ins, and low-hours warnings.',
      'Active & upcoming programs: visual hours bars for every client on your roster.',
    ],
    tip: 'Hours turn crimson when a client reaches the practice’s low-hours warning threshold so you can plan wrap-up or renewal.',
  },
  {
    id: 'coach-clients',
    chapter: '2. Managing Client Programs',
    title: 'My Clients & Launching New Programs',
    icon: 'briefcase',
    getRoute: () => '/engagements',
    pageLabel: 'My Clients',
    target: 'engagements-list',
    summary:
      'Search and filter all engagements assigned to you, or scaffold a new coaching program in seconds.',
    highlights: [
      'Filter by Getting started, Active, Paused, or Completed, or search by client and organization name.',
      '+ New program: create Executive Coaching, Team Coaching, or Leadership Cohort programs for yourself — automatically scaffolding the onboarding checklist and draft agreement.',
      'Primary Contact rule: when selecting multiple participants for a Team or Cohort program, the first person picked becomes the designated contract signer.',
    ],
    tip: 'If a brand-new client or organization isn’t in the directory yet, ask an L2L Admin to add and invite them under People.',
  },
  {
    id: 'coach-workspace',
    chapter: '2. Managing Client Programs',
    title: 'Program Workspace: Phases, Goals, Onboarding & Contracts',
    icon: 'workspace',
    getRoute: (state, viewerId) => {
      const id = pickSampleEngagementId(state, viewerId, 'coach');
      return id ? `/engagements/${id}` : '/engagements';
    },
    pageLabel: 'Program Workspace',
    target: 'workspace-header',
    mobileTarget: 'engagements-list',
    summary:
      'Each client program has 7 tabs covering every stage from pre-program setup through post-program feedback.',
    highlights: [
      'Overview: click any Link 2 Leadership phase to advance it, add Goals & drag 0–100% progress sliders, send Weekly Updates, and set the weekly check-in open day.',
      'Getting started & Contract tabs: customize onboarding steps, edit draft agreement terms/hours, and click "Send for signature".',
      'Lifecycle buttons: Start, Pause, Resume, or Complete a program (programs also auto-activate when signed + checklist done + start date reached).',
    ],
    tip: 'Completing a program invites the client to fill out a brief closeout survey whose results appear right on Overview.',
  },
  {
    id: 'coach-logging',
    chapter: '2. Managing Client Programs',
    title: 'Logging Sessions, Action Steps & Private Notes',
    icon: 'calendar',
    essentials: true,
    getRoute: (state, viewerId) => {
      const id = pickSampleEngagementId(state, viewerId, 'coach');
      return id ? `/engagements/${id}/sessions` : '/engagements';
    },
    pageLabel: 'Sessions & Hours Tab',
    target: 'sessions-upcoming',
    mobileTarget: 'engagements-list',
    summary:
      'After each coaching conversation, logging the session records delivered hours and shares takeaways with your client.',
    highlights: [
      'Book & Custom Times: book open slots or check "Enter a custom date & time" to schedule outside regular windows.',
      'Log session / Log past session: record Held vs. No-show, exact Hours delivered, client-visible Summary, and Focus for next time.',
      'New action steps: enter one commitment per line to add them directly to the client’s Action Items (due in 7 days).',
      'Private coach notes: saved strictly for you and L2L admins — never sent to the client.',
    ],
    tip: 'Only logged sessions count toward "Used" hours — scheduled sessions appear separately until logged!',
  },
  {
    id: 'coach-schedule',
    chapter: '3. Schedule & Availability',
    title: 'Calendar & Setting Your Bookable Availability',
    icon: 'clock',
    essentials: true,
    getRoute: () => '/schedule',
    pageLabel: 'Schedule',
    target: 'schedule-availability',
    summary:
      'Confirm pending booking requests and define the weekly windows when clients can self-book with you.',
    highlights: [
      'Confirm or Decline client booking requests at the top of Schedule.',
      'Toggle between Week grid (with shaded green availability) and Agenda view.',
      'Booking availability card: add or remove weekly recurring windows (day + start/end time). Clients can only book open slots inside these windows.',
    ],
    tip: 'Already-scheduled sessions across ALL of your clients automatically block overlapping slots so you can never be double-booked.',
  },
  {
    id: 'coach-inbox',
    chapter: '3. Schedule & Availability',
    title: 'Replying to Weekly Check-ins & Messages',
    icon: 'checkin',
    getRoute: () => '/checkins',
    pageLabel: 'Check-ins & Messages',
    target: 'staff-checkins-inbox',
    summary:
      'Review client energy/progress scores, wins, and challenges across your caseload and reply inline.',
    highlights: [
      'Check-ins defaults to "Needs reply" so you can respond to every client’s weekly reflection in minutes.',
      'Switch to "All" at the top right to revisit past weekly reflections and coach replies across your clients.',
      'Messages in the sidebar gives you a split-pane inbox for ongoing conversations with individuals and teams.',
    ],
    tip: 'Press Command+Enter (Mac) or Ctrl+Enter (Windows) in any message box to send quickly.',
  },
  {
    id: 'coach-ops',
    chapter: '4. Hours, Reminders & Profile',
    title: 'Hours Ledger, Reminders Outbox & Resources',
    icon: 'billing',
    getRoute: () => '/hours',
    pageLabel: 'Hours & Reminders',
    target: 'admin-hours',
    summary:
      'Track hour utilization across your clients, export CSV ledgers, and manage client reminder emails.',
    highlights: [
      'Hours: see Contracted, Used, Scheduled, and Remaining hours per client and export your session ledger to CSV.',
      'Reminders: scan due reminders for your clients and send or open queued emails from the Outbox.',
      'Resources: view and share L2L assessments, printable worksheets, and frameworks.',
    ],
    tip: 'Need a new worksheet added to Resources? Ask an L2L Admin to publish it.',
  },
  {
    id: 'coach-profile',
    chapter: '4. Hours, Reminders & Profile',
    title: 'Your Coach Profile, Bio & Help Anytime',
    icon: 'profile',
    essentials: true,
    getRoute: () => '/profile',
    pageLabel: 'My Profile',
    target: 'profile-page',
    summary:
      'Keep your credentials, title, timezone label, bio, and password up to date from your profile.',
    highlights: [
      'Update your name, credentials (e.g., BCC, ICF), title, client-facing timezone label, and bio.',
      'Adjust your color theme or change your password in live mode.',
      'Click the ? Help icon next to Sign out anytime to revisit this tutorial or check the FAQ!',
    ],
    tip: 'You’re all set! Click "Finish tour" to start coaching.',
  },
];

export const COACH_FAQS: TutorialFaq[] = [
  {
    id: 'co-faq-hours',
    category: 'Sessions & Hours',
    question: 'When do coaching hours count as "Used"?',
    answer:
      'Hours only count as Used once you click "Log session" (or "Log past session") and save it as Held or as a No-show with hours > 0. Upcoming confirmed or requested sessions show separately as "Scheduled".',
  },
  {
    id: 'co-faq-notes',
    category: 'Privacy',
    question: 'Can clients ever see my Private Coach Notes?',
    answer:
      'Never. Private coach notes are kept strictly on the staff side and are never shown to clients. Only you and L2L Admins can view them.',
  },
  {
    id: 'co-faq-slots',
    category: 'Scheduling',
    question: 'How do clients know when they can book with me?',
    answer:
      'Go to Schedule → Booking availability and add your weekly recurring windows. The portal subtracts any existing sessions across all of your engagements and enforces the practice’s minimum notice and booking window rules.',
  },
  {
    id: 'co-faq-custom-time',
    category: 'Scheduling',
    question: 'Can I schedule a session outside my normal weekly availability?',
    answer:
      'Yes! Open the client’s program → Sessions & hours → Book, and check "Enter a custom date & time (outside normal availability)" at the bottom of the modal.',
  },
  {
    id: 'co-faq-activate',
    category: 'Programs',
    question: 'How does a Pre-program ("Getting started") engagement become Active?',
    answer:
      'It activates automatically once the agreement is signed, all Getting-started tasks are complete, and the start date arrives — or you can click "Start program" at the top right of the program workspace anytime.',
  },
  {
    id: 'co-faq-new-client',
    category: 'Clients',
    question: 'How do I add a brand-new client or change a client’s custom pages?',
    answer:
      'Adding organizations/clients, sending login invites, and customizing client portal layouts ("What clients see") are Admin actions — ask an L2L Admin and they can set them up in seconds.',
  },
];

export const CURRICULA: Record<Role, RoleCurriculum> = {
  client: {
    role: 'client',
    title: 'Client Portal Guide',
    tagline: 'Everything you need to book sessions, sign your agreement, track goals, check in weekly, and message your coach.',
    estimatedMinutes: 3,
    steps: CLIENT_STEPS,
    faqs: CLIENT_FAQS,
  },
  admin: {
    role: 'admin',
    title: 'Admin & Practice Guide',
    tagline: 'Complete walkthrough of client onboarding, team management, programs, custom portals, contracts, QuickBooks billing, emails, and settings.',
    estimatedMinutes: 5,
    steps: ADMIN_STEPS,
    faqs: ADMIN_FAQS,
  },
  coach: {
    role: 'coach',
    title: 'Coach Workspace Guide',
    tagline: 'Manage your client engagements, set bookable availability, log coaching hours & private notes, and respond to weekly check-ins.',
    estimatedMinutes: 4,
    steps: COACH_STEPS,
    faqs: COACH_FAQS,
  },
};

export function groupStepsByChapter(steps: TutorialStep[]): Array<{ chapter: string; items: Array<{ step: TutorialStep; index: number }> }> {
  const groups: Array<{ chapter: string; items: Array<{ step: TutorialStep; index: number }> }> = [];
  steps.forEach((step, index) => {
    const existing = groups.find((g) => g.chapter === step.chapter);
    if (existing) existing.items.push({ step, index });
    else groups.push({ chapter: step.chapter, items: [{ step, index }] });
  });
  return groups;
}

/** Short first-login tour (~2 min). Falls back to full curriculum if nothing is flagged. */
export function essentialsSteps(role: Role): TutorialStep[] {
  const all = CURRICULA[role].steps;
  const picked = all.filter((s) => s.essentials);
  return picked.length ? picked : all.slice(0, Math.min(6, all.length));
}
