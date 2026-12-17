import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import {
  ArrowLeft,
  ArrowRight,
  Briefcase,
  Building2,
  Calendar,
  CalendarDays,
  CheckCircle2,
  FileText,
  Flag,
  LayoutGrid,
  Phone,
  Search,
  Sparkles,
  Undo2,
  X,
} from "lucide-react";
import { MEMBER_COLORS } from "@shared/types";
import { cn, modKey } from "@/lib/utils";
import { ui, useUi } from "@/lib/store";
import { useMe, useMemberActions } from "@/lib/queries";
import { Button } from "./ui/button";
import { Avatar, Kbd } from "./ui/misc";
import { Logo } from "./Logo";

/**
 * A one-minute tour for a member's first visit. A card in the corner walks through the main
 * pages while the app itself moves behind it, so people see the real screens, not pictures of
 * them. It opens by itself until the member finishes or skips it (prefs.tourDone), and can be
 * replayed from the profile menu or Settings > Profile.
 */

interface Step {
  id: string;
  /** Page the app shows behind the card. */
  route?: string;
  title: (firstName: string) => string;
  body: ReactNode;
  phoneBody?: ReactNode;
  visual: ReactNode;
  action?: { label: string; run: (go: (to: string) => void) => void; desktopOnly?: boolean };
}

const ZAID = { name: "Zaid", color: MEMBER_COLORS[1], avatarUrl: null };

const STEPS: Step[] = [
  {
    id: "welcome",
    title: (n) => `Welcome to HQ, ${n}`,
    body: "This is where playbrief runs: tasks, clients, deals, projects and content, all in one place. Claude works in here too. The tour takes about a minute.",
    visual: <WelcomeVisual />,
  },
  {
    id: "home",
    route: "/",
    title: () => "Your day at a glance",
    body: "Home shows what is due for you, what is overdue, the pipeline and what the team finished. Switch between Mine and Team at the top.",
    visual: <HomeVisual />,
  },
  {
    id: "tasks",
    route: "/tasks",
    title: () => "Add a task from anywhere",
    body: (
      <>
        Press <Kbd>C</Kbd> and type it the way you would say it. <b>@</b> picks who does it, <b>#</b> the client, <b>!high</b> makes it urgent, and dates work in plain words.
      </>
    ),
    phoneBody: (
      <>
        Tap <b>Try it</b> now, or the <b>+</b> button later, and type it the way you would say it. <b>@</b> picks who does it, <b>#</b> the client, <b>!high</b> makes it urgent, and dates work in plain words.
      </>
    ),
    visual: <TaskVisual />,
    action: { label: "Try it", run: () => ui.openQuickAdd() },
  },
  {
    id: "pipeline",
    route: "/pipeline",
    title: () => "Deals move left to right",
    body: "Drag a deal to its next stage, from Lead to Won, or open it to see its tasks, calls and notes. Moving one to Lost asks for a short reason.",
    visual: <PipelineVisual />,
  },
  {
    id: "clients",
    route: "/clients",
    title: () => "One page per client",
    body: "Each client page brings together contacts, deals, projects, files and every call or note in one timeline. Projects and the content calendar work the same way.",
    visual: <ClientVisual />,
  },
  {
    id: "claude",
    route: "/ai",
    title: () => "Claude is on the team",
    body: "Connect Claude once, then ask it to add tasks, move deals or log calls. Everything it changes is listed here and can be undone in one click.",
    visual: <ClaudeVisual />,
    action: { label: "Connect Claude", run: (go) => go("/settings/claude") },
  },
  {
    id: "search",
    title: () => "Find anything, fast",
    body: (
      <>
        Press <Kbd>{modKey}K</Kbd> to search clients, deals, tasks and pages. <Kbd>G</Kbd> then a letter jumps around: <Kbd>G</Kbd> <Kbd>T</Kbd> for Tasks, <Kbd>G</Kbd> <Kbd>P</Kbd> for Pipeline. That is the tour. Welcome aboard.
      </>
    ),
    phoneBody: "Tap the search icon at the top to find clients, deals and tasks. That is the tour. Welcome aboard.",
    visual: <SearchVisual />,
  },
];

/** Opens the tour on the first step. */
export const startTour = () => ui.set({ tour: true, palette: false });

let autoOpened = false;

const phoneQuery = "(max-width: 767px)";
function useIsPhone() {
  return useSyncExternalStore(
    (cb) => {
      const mq = matchMedia(phoneQuery);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => matchMedia(phoneQuery).matches,
  );
}

function typing(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null;
  return !!t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));
}

export function WelcomeTour() {
  const me = useMe().data;
  const open = useUi((s) => s.tour);
  const { updateProfile } = useMemberActions();
  const navigate = useNavigate();
  const phone = useIsPhone();
  const [index, setIndex] = useState(0);
  const step = STEPS[index];
  const last = index === STEPS.length - 1;

  // First visit: open once, a moment after the app has drawn.
  const intro = useUi((s) => s.intro);
  const ready = !!me && !intro;
  const done = me?.member.prefs.tourDone;
  useEffect(() => {
    if (!ready || done || autoOpened) return;
    const t = setTimeout(() => {
      autoOpened = true; // set here, not before: a cancelled timer must be able to run again
      startTour();
    }, 700);
    return () => clearTimeout(t);
  }, [ready, done]);

  // Show the page the step talks about, and point at it in the sidebar. Only when the step
  // changes: the member may wander off (Try it, Connect Claude) without being pulled back.
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;
  useEffect(() => {
    if (!open) {
      ui.set({ tourRoute: null });
      return;
    }
    ui.set({ tourRoute: step.route ?? null });
    if (step.route && location.pathname !== step.route) navigateRef.current(step.route);
  }, [open, step]);

  const close = useCallback(
    (finished: boolean) => {
      ui.set({ tour: false, tourRoute: null });
      setIndex(0); // the next opening starts from the welcome step
      if (!me?.member.prefs.tourDone) updateProfile.mutate({ prefs: { tourDone: true } });
      if (finished) navigate("/");
    },
    [me?.member.prefs.tourDone, updateProfile, navigate],
  );

  const next = useCallback(() => (last ? close(true) : setIndex((i) => i + 1)), [last, close]);
  const back = useCallback(() => setIndex((i) => Math.max(0, i - 1)), []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || typing(e)) return;
      if (document.querySelector('[role="dialog"]')) return; // quick add or search is open
      const run = { ArrowRight: next, ArrowLeft: back, Escape: () => close(false) }[e.key];
      if (run) {
        e.preventDefault();
        run();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, next, back, close]);

  const firstName = me?.member.name.split(" ")[0] ?? "";
  const action = step.action && !(phone && step.action.desktopOnly) ? step.action : null;

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence>
        {open && me ? (
          <motion.section
            role="region"
            aria-label="Welcome tour"
            initial={{ opacity: 0, y: 18, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 420, damping: 34 }}
            className="fixed inset-x-3 bottom-[calc(76px+env(safe-area-inset-bottom))] z-40 overflow-hidden rounded-2xl border border-line bg-panel shadow-lg md:inset-x-auto md:bottom-6 md:right-6 md:w-[392px]"
          >
            <div className="flex items-center gap-3 px-4 pt-3.5">
              <div className="flex flex-1 gap-1" aria-hidden>
                {STEPS.map((s, i) => (
                  <span key={s.id} className="h-1 flex-1 overflow-hidden rounded-full bg-line">
                    <motion.span
                      className="block h-full rounded-full bg-accent-ink"
                      initial={false}
                      animate={{ width: i <= index ? "100%" : "0%" }}
                      transition={{ duration: 0.3, ease: "easeOut" }}
                    />
                  </span>
                ))}
              </div>
              <span className="tnum text-[11.5px] text-faint">
                {index + 1} of {STEPS.length}
              </span>
              <button
                onClick={() => close(false)}
                aria-label="Close the tour"
                className="-mr-1.5 flex size-6 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-fg"
              >
                <X className="size-3.5" />
              </button>
            </div>

            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={step.id}
                initial={{ opacity: 0, x: 14 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -14 }}
                transition={{ duration: 0.18, ease: "easeOut" }}
                aria-live="polite"
              >
                <div className="mx-4 mt-3 flex h-[112px] items-center justify-center overflow-hidden rounded-xl border border-line bg-subtle">{step.visual}</div>
                <div className="px-4 pt-3.5">
                  <h2 className="font-display text-[18px] font-semibold leading-tight">
                    {step.title(firstName)}
                    <span className="text-accent-ink">.</span>
                  </h2>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-fg-2 [&_b]:font-semibold [&_b]:text-fg [&_kbd]:mx-px [&_kbd]:align-[1px]">
                    {phone && step.phoneBody ? step.phoneBody : step.body}
                  </p>
                </div>
              </motion.div>
            </AnimatePresence>

            <div className="flex items-center gap-2 px-4 pb-4 pt-4">
              {index === 0 ? (
                <Button variant="ghost" size="sm" onClick={() => close(false)}>
                  Skip tour
                </Button>
              ) : (
                <Button variant="ghost" size="sm" onClick={back}>
                  <ArrowLeft />
                  Back
                </Button>
              )}
              <div className="ml-auto flex items-center gap-2">
                {action ? (
                  <Button size="sm" onClick={() => action.run(navigate)}>
                    {action.label}
                  </Button>
                ) : null}
                <Button variant="accent" size="sm" onClick={next} autoFocus={index === 0}>
                  {index === 0 ? "Start tour" : last ? "Done" : "Next"}
                  {last ? null : <ArrowRight />}
                </Button>
              </div>
            </div>
            {last ? <p className="-mt-1.5 px-4 pb-3.5 text-[11.5px] text-faint">Replay it anytime from Settings {">"} Profile.</p> : null}
          </motion.section>
        ) : null}
      </AnimatePresence>
    </MotionConfig>
  );
}

/* ---------- Small pictures of each part of HQ, drawn with the app's own pieces ---------- */

function WelcomeVisual() {
  const parts = [CheckCircle2, LayoutGrid, Building2, Briefcase, CalendarDays];
  return (
    <div className="flex items-center gap-4">
      <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 300, damping: 20 }}>
        <Logo size={40} />
      </motion.div>
      <div className="h-8 w-px bg-line" />
      <div className="flex gap-1.5">
        {parts.map((Icon, i) => (
          <motion.span
            key={i}
            initial={{ y: 8, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: 0.12 + i * 0.06 }}
            className="flex size-8 items-center justify-center rounded-lg border border-line bg-panel text-fg-2 shadow-sm"
          >
            <Icon className="size-4" />
          </motion.span>
        ))}
        <motion.span
          initial={{ y: 8, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 0.12 + parts.length * 0.06 }}
          className="flex size-8 items-center justify-center rounded-lg bg-accent text-accent-fg shadow-sm"
        >
          <Sparkles className="size-4" />
        </motion.span>
      </div>
    </div>
  );
}

function HomeVisual() {
  const stats = [
    { n: 4, label: "open today", tone: "text-fg" },
    { n: 1, label: "overdue", tone: "text-danger-ink" },
    { n: 6, label: "done", tone: "text-fg" },
  ];
  return (
    <div className="w-full px-4">
      <p className="font-display text-[15px] font-semibold">
        Today<span className="text-accent-ink">.</span>
      </p>
      <div className="mt-2 grid grid-cols-3 gap-1.5">
        {stats.map((s, i) => (
          <motion.div
            key={s.label}
            initial={{ y: 6, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: 0.08 * i }}
            className="rounded-lg border border-line bg-panel px-2.5 py-1.5 shadow-sm"
          >
            <p className={cn("tnum text-[16px] font-semibold leading-tight", s.tone)}>{s.n}</p>
            <p className="truncate text-[10.5px] text-muted">{s.label}</p>
          </motion.div>
        ))}
      </div>
    </div>
  );
}

function TaskVisual() {
  return (
    <div className="w-full px-4">
      <div className="rounded-lg border border-line bg-panel px-3 py-2 text-[13px] font-medium shadow-sm">
        Send deck <span className="text-accent-ink">friday</span> <span className="rounded bg-subtle px-1">@Zaid</span>{" "}
        <span className="rounded bg-subtle px-1">#Storck</span> <span className="text-danger-ink">!high</span>
        <motion.span
          aria-hidden
          className="ml-0.5 inline-block h-3.5 w-px translate-y-0.5 bg-fg"
          animate={{ opacity: [1, 0, 1] }}
          transition={{ duration: 1.1, repeat: Infinity }}
        />
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5 text-[11.5px] text-muted">
        {[
          [<Calendar key="i" className="size-3" />, "Fri"],
          [<Avatar key="i" member={ZAID} size={12} />, "Zaid"],
          [<Building2 key="i" className="size-3" />, "Storck"],
          [<Flag key="i" className="size-3 text-danger-ink" />, "High"],
        ].map(([icon, label], i) => (
          <motion.span
            key={label as string}
            initial={{ y: 4, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: 0.15 + 0.07 * i }}
            className="inline-flex items-center gap-1 rounded-md bg-panel px-1.5 py-0.5 shadow-sm"
          >
            {icon}
            {label}
          </motion.span>
        ))}
      </div>
    </div>
  );
}

function PipelineVisual() {
  return (
    <div className="relative grid w-full grid-cols-2 gap-2 px-4">
      {["Call booked", "Pitch sent"].map((stage) => (
        <div key={stage} className="h-[78px] rounded-lg border border-dashed border-line-strong p-1.5">
          <p className="px-0.5 text-[10.5px] font-medium uppercase tracking-wide text-muted">{stage}</p>
        </div>
      ))}
      <motion.div
        className="absolute left-[22px] top-[26px] w-[calc(50%-24px)] rounded-md border border-line bg-panel px-2 py-1.5 shadow-md"
        animate={{ x: ["0%", "0%", "calc(100% + 8px)", "calc(100% + 8px)"] }}
        transition={{ duration: 3.2, times: [0, 0.3, 0.55, 1], repeat: Infinity, ease: "easeInOut" }}
      >
        <p className="truncate text-[12px] font-medium">Kart racing game</p>
        <p className="truncate text-[10.5px] text-muted">Storck | €24k</p>
      </motion.div>
    </div>
  );
}

function ClientVisual() {
  const rows = [
    { icon: Phone, text: "Call with Anna, 20 min", when: "2h" },
    { icon: FileText, text: "Pitch deck v2 added", when: "1d" },
    { icon: ArrowRight, text: "Moved to Pitch sent", when: "3d" },
  ];
  return (
    <div className="w-full px-4">
      <div className="mb-1.5 flex items-center gap-2">
        <span className="flex size-5 items-center justify-center rounded-md bg-panel shadow-sm">
          <Building2 className="size-3 text-fg-2" />
        </span>
        <span className="text-[13px] font-semibold">Storck</span>
      </div>
      <div className="flex flex-col gap-1">
        {rows.map((r, i) => (
          <motion.div
            key={r.text}
            initial={{ x: -6, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            transition={{ delay: 0.08 * i }}
            className="flex items-center gap-2 text-[11.5px]"
          >
            <r.icon className="size-3 text-muted" />
            <span className="flex-1 truncate text-fg-2">{r.text}</span>
            <span className="tnum text-faint">{r.when}</span>
          </motion.div>
        ))}
      </div>
    </div>
  );
}

function ClaudeVisual() {
  return (
    <div className="flex w-full flex-col gap-1.5 px-4">
      <div className="flex items-center gap-2 rounded-lg border border-line bg-panel px-2.5 py-2 shadow-sm">
        <span className="flex size-5 shrink-0 items-center justify-center rounded-md bg-accent text-accent-fg">
          <Sparkles className="size-3" />
        </span>
        <span className="min-w-0 flex-1 truncate text-[12px]">
          <b className="font-semibold">Claude</b> moved Storck to Pitch sent
        </span>
        <span className="inline-flex items-center gap-1 rounded-md border border-line px-1.5 py-0.5 text-[11px] text-fg-2">
          <Undo2 className="size-3" />
          Undo
        </span>
      </div>
      <div className="flex items-center gap-2 px-2.5 text-[12px] text-faint">
        <span className="flex size-5 shrink-0 items-center justify-center rounded-md bg-subtle">
          <Sparkles className="size-3" />
        </span>
        <span className="flex-1 truncate line-through">Claude added "Send deck" for Zaid</span>
        <span className="text-[11px]">Undone</span>
      </div>
    </div>
  );
}

function SearchVisual() {
  return (
    <div className="w-full px-4">
      <div className="flex items-center gap-2 rounded-lg border border-line bg-panel px-3 py-2 shadow-md">
        <Search className="size-3.5 text-muted" />
        <span className="flex-1 text-[13px]">
          Stor<span className="text-faint">ck</span>
        </span>
        <Kbd>{modKey}K</Kbd>
      </div>
      <div className="mt-1.5 flex flex-col gap-0.5 px-1 text-[11.5px] text-fg-2">
        <span className="flex items-center gap-2 rounded-md bg-active px-2 py-1">
          <Building2 className="size-3 text-muted" />
          Storck
        </span>
        <span className="flex items-center gap-2 px-2 py-0.5">
          <LayoutGrid className="size-3 text-muted" />
          Kart racing game
        </span>
      </div>
    </div>
  );
}
