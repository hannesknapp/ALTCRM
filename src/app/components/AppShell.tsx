import { useMemo, type ReactNode } from "react";
import { NavLink, Outlet, useNavigate } from "react-router";
import {
  Bell,
  Briefcase,
  Building2,
  CalendarDays,
  CheckCircle2,
  Home,
  LayoutGrid,
  MoreHorizontal,
  Plus,
  Search,
  Settings,
  Sparkles,
  Compass,
  Moon,
  Sun,
  Monitor,
  LogOut,
  UserRound,
} from "lucide-react";
import { isOpenTask, isOpenDeal } from "@shared/overview";
import { appPath } from "@shared/types";
import { cn, ago, modKey } from "@/lib/utils";
import { ui, useUi } from "@/lib/store";
import { useLive } from "@/lib/live";
import { useGlobalHotkeys } from "@/lib/hotkeys";
import { applyTheme, type Theme } from "@/lib/theme";
import { useDeals, useMe, useMemberActions, useNotificationActions, useNotifications, useTasks } from "@/lib/queries";
import { Mark, Wordmark } from "./Logo";
import { Avatar, Kbd } from "./ui/misc";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger, Popover, PopoverContent, PopoverTrigger, Tip } from "./ui/overlay";
import { CommandPalette } from "./CommandPalette";
import { QuickAdd } from "./QuickAdd";
import { EntityPanels } from "./EntityPanels";
import { WelcomeTour, startTour } from "./WelcomeTour";


const NAV = [
  { to: "/", label: "Home", icon: Home, key: "H", end: true },
  { to: "/tasks", label: "Tasks", icon: CheckCircle2, key: "T" },
  { to: "/pipeline", label: "Pipeline", icon: LayoutGrid, key: "P" },
  { to: "/clients", label: "Clients", icon: Building2, key: "C" },
  { to: "/projects", label: "Projects", icon: Briefcase, key: "R" },
  { to: "/content", label: "Content", icon: CalendarDays, key: "O" },
  { to: "/ai", label: "AI activity", icon: Sparkles, key: "A" },
];

export function AppShell() {
  useGlobalHotkeys();
  return (
    <div className="flex h-full">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <MobileTopBar />
        <main className="min-h-0 flex-1 overflow-y-auto pb-24 md:pb-0">
          <Outlet />
        </main>
        <MobileNav />
      </div>
      <CommandPalette />
      <QuickAdd />
      <EntityPanels />
      <WelcomeTour />
    </div>
  );
}

function useCounts() {
  const me = useMe().data?.member;
  const tasks = useTasks().data ?? [];
  const deals = useDeals().data ?? [];
  return useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    const mine = tasks.filter((t) => t.ownerId === me?.id && isOpenTask(t));
    return {
      myOpen: mine.length,
      myOverdue: mine.filter((t) => t.dueDate && t.dueDate < today).length,
      openDeals: deals.filter(isOpenDeal).length,
    };
  }, [tasks, deals, me?.id]);
}

function Sidebar() {
  const counts = useCounts();
  const tourRoute = useUi((s) => s.tourRoute);
  return (
    <aside className="hidden w-[232px] shrink-0 flex-col border-r border-line bg-sidebar md:flex">
      <div className="flex h-14 items-center gap-2 px-4">
        <Mark size={17} className="text-fg" />
        <Wordmark className="ml-0.5" />
        <div className="ml-auto">
          <NotificationBell />
        </div>
      </div>
      <div className="flex flex-col gap-1 px-3 pb-2">
        <button
          onClick={() => ui.set({ palette: true })}
          className="flex h-8 items-center gap-2 rounded-lg border border-line bg-panel px-2.5 text-[13px] text-muted shadow-sm transition-colors hover:border-line-strong hover:text-fg"
        >
          <Search className="size-3.5" />
          <span className="flex-1 text-left">Search</span>
          <Kbd>{modKey}K</Kbd>
        </button>
        <button
          onClick={() => ui.openQuickAdd()}
          className="flex h-8 items-center gap-2 rounded-lg px-2.5 text-[13px] font-medium text-fg transition-colors hover:bg-hover"
        >
          <span className="flex size-4 items-center justify-center rounded-[5px] bg-accent text-accent-fg">
            <Plus className="size-3" strokeWidth={3} />
          </span>
          <span className="flex-1 text-left">New task</span>
          <Kbd>C</Kbd>
        </button>
      </div>
      <nav className="flex flex-col gap-px px-3 py-2">
        {NAV.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={n.end}
            className={({ isActive }) =>
              cn(
                "group relative flex h-8 items-center gap-2.5 rounded-lg px-2.5 text-[13px] font-medium text-fg-2 transition-colors hover:bg-hover hover:text-fg",
                isActive && "bg-active text-fg",
              )
            }
          >
            {({ isActive }) => (
              <>
                <n.icon className={cn("size-4 text-muted transition-colors group-hover:text-fg-2", isActive && "text-fg")} />
                <span className="flex-1">{n.label}</span>
                {n.to === "/tasks" && counts.myOpen ? (
                  <span className={cn("tnum text-[11.5px]", counts.myOverdue ? "font-semibold text-danger-ink" : "text-faint")}>{counts.myOpen}</span>
                ) : null}
                {n.to === "/pipeline" && counts.openDeals ? <span className="tnum text-[11.5px] text-faint">{counts.openDeals}</span> : null}
                {tourRoute === n.to ? (
                  <span className="relative flex size-2" aria-hidden>
                    <span className="absolute inline-flex size-full animate-ping rounded-full bg-accent-ink opacity-50" />
                    <span className="relative inline-flex size-2 rounded-full bg-accent-ink" />
                  </span>
                ) : null}
                <span className="hidden text-[10.5px] text-faint group-hover:inline">G {n.key}</span>
              </>
            )}
          </NavLink>
        ))}
      </nav>
      <div className="mt-auto flex flex-col gap-2 p-3">
        <Presence />
        <NavLink
          to="/settings"
          className={({ isActive }) =>
            cn("flex h-8 items-center gap-2.5 rounded-lg px-2.5 text-[13px] font-medium text-fg-2 hover:bg-hover hover:text-fg", isActive && "bg-active text-fg")
          }
        >
          <Settings className="size-4 text-muted" />
          Settings
        </NavLink>
        <UserMenu />
      </div>
    </aside>
  );
}

function Presence() {
  const { online, status } = useLive();
  const members = useMe().data?.members ?? [];
  const here = members.filter((m) => online.includes(m.id));
  return (
    <div className="flex items-center gap-2 px-2.5 text-[12px] text-muted">
      <Tip content={status === "live" ? "Live: changes appear instantly" : status === "connecting" ? "Connecting" : "Offline: reconnecting"}>
        <span className="relative flex size-2">
          {status === "live" ? <span className="absolute inline-flex size-full animate-ping rounded-full bg-ok opacity-40 [animation-duration:2.5s]" /> : null}
          <span className={cn("relative inline-flex size-2 rounded-full", status === "live" ? "bg-ok" : status === "connecting" ? "bg-warn" : "bg-faint")} />
        </span>
      </Tip>
      <span className="flex-1">{here.length ? `${here.length} online` : "Live"}</span>
      <div className="flex -space-x-1">
        {here.slice(0, 4).map((m) => (
          <Tip key={m.id} content={`${m.name} is online`}>
            <span className="inline-flex">
              <Avatar member={m} size={18} ring />
            </span>
          </Tip>
        ))}
      </div>
    </div>
  );
}

function UserMenu() {
  const me = useMe().data;
  const { updateProfile } = useMemberActions();
  const navigate = useNavigate();
  if (!me) return null;
  const setTheme = (t: Theme) => {
    applyTheme(t);
    updateProfile.mutate({ prefs: { theme: t } });
  };
  const theme = me.member.prefs.theme ?? "system";
  return (
    <Menu>
      <MenuTrigger asChild>
        <button className="flex h-10 items-center gap-2.5 rounded-lg px-2 text-left hover:bg-hover">
          <Avatar member={me.member} size={24} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-medium">{me.member.name}</span>
            <span className="block truncate text-[11.5px] text-muted">{me.member.role === "owner" ? "Owner" : "Member"}</span>
          </span>
          <MoreHorizontal className="size-4 text-muted" />
        </button>
      </MenuTrigger>
      <MenuContent side="top" align="start" className="w-56">
        <MenuLabel>Theme</MenuLabel>
        {(
          [
            ["system", "System", Monitor],
            ["light", "Light", Sun],
            ["dark", "Dark", Moon],
          ] as const
        ).map(([v, l, I]) => (
          <MenuItem key={v} onSelect={() => setTheme(v)}>
            <I />
            <span className="flex-1">{l}</span>
            {theme === v ? <span className="size-1.5 rounded-full bg-accent-ink" /> : null}
          </MenuItem>
        ))}
        <MenuSeparator />
        <MenuItem onSelect={() => navigate("/settings")}>
          <UserRound />
          Profile and settings
        </MenuItem>
        <MenuItem onSelect={startTour}>
          <Compass />
          Take the tour
        </MenuItem>
        {me.devMode ? (
          <>
            <MenuSeparator />
            <MenuLabel>Dev: sign in as</MenuLabel>
            {me.members
              .filter((m) => !m.archivedAt)
              .map((m) => (
                <MenuItem key={m.id} onSelect={() => (location.href = `/dev/login?email=${encodeURIComponent(m.email)}&next=${encodeURIComponent(location.pathname)}`)}>
                  <Avatar member={m} size={16} />
                  {m.name}
                </MenuItem>
              ))}
          </>
        ) : (
          <>
            <MenuSeparator />
            <MenuItem onSelect={() => (location.href = "/cdn-cgi/access/logout")}>
              <LogOut />
              Sign out
            </MenuItem>
          </>
        )}
      </MenuContent>
    </Menu>
  );
}

export function NotificationBell({ align = "start" }: { align?: "start" | "end" }) {
  const { data } = useNotifications();
  const markRead = useNotificationActions();
  const navigate = useNavigate();
  const unread = data?.unread ?? 0;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`} className="relative flex size-7 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-fg">
          <Bell className="size-4" />
          {unread ? (
            <span className="tnum absolute -right-0.5 -top-0.5 flex h-[15px] min-w-[15px] items-center justify-center rounded-full bg-danger px-1 text-[9.5px] font-bold text-white">
              {unread > 9 ? "9+" : unread}
            </span>
          ) : null}
        </button>
      </PopoverTrigger>
      <PopoverContent align={align} className="w-[340px] p-0">
        <div className="flex h-10 items-center justify-between border-b border-line px-3">
          <span className="text-[13px] font-semibold">Notifications</span>
          {unread ? (
            <button onClick={() => markRead.mutate(undefined)} className="text-[12px] text-muted hover:text-fg">
              Mark all read
            </button>
          ) : null}
        </div>
        <div className="max-h-[420px] overflow-y-auto p-1">
          {!data?.items.length ? (
            <p className="px-3 py-8 text-center text-[13px] text-muted">Nothing new. Reminders for due tasks, deals and posts land here.</p>
          ) : (
            data.items.map((n) => (
              <button
                key={n.id}
                onClick={() => {
                  if (!n.readAt) markRead.mutate(n.id);
                  if (n.entityType && n.entityId) navigate(appPath(n.entityType, n.entityId));
                }}
                className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-hover"
              >
                <span className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", n.readAt ? "bg-transparent" : "bg-danger")} />
                <span className="min-w-0 flex-1">
                  <span className={cn("block text-[13px] leading-snug", n.readAt ? "text-fg-2" : "font-medium text-fg")}>{n.title}</span>
                  <span className="block text-[11.5px] text-muted">
                    {n.body ? `${n.body} | ` : ""}
                    {ago(n.createdAt)}
                  </span>
                </span>
              </button>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function MobileTopBar() {
  return (
    <header className="flex h-12 shrink-0 items-center gap-2 border-b border-line bg-sidebar/90 px-3 backdrop-blur md:hidden">
      <Mark size={16} className="text-fg" />
      <Wordmark className="ml-0.5" />
      <div className="ml-auto flex items-center gap-1">
        <button aria-label="Search" onClick={() => ui.set({ palette: true })} className="flex size-8 items-center justify-center rounded-lg text-muted hover:bg-hover">
          <Search className="size-4" />
        </button>
        <NotificationBell align="end" />
      </div>
    </header>
  );
}

function MobileNav() {
  const navigate = useNavigate();
  const item = (to: string, label: string, Icon: typeof Home, end?: boolean) => (
    <NavLink to={to} end={end} className={({ isActive }) => cn("flex flex-1 flex-col items-center gap-0.5 pt-2 text-[10.5px] font-medium text-muted", isActive && "text-fg")}>
      <Icon className="size-5" />
      {label}
    </NavLink>
  );
  return (
    <>
      <button
        aria-label="New task"
        onClick={() => ui.openQuickAdd()}
        className="safe-bottom fixed bottom-[76px] right-4 z-30 flex size-12 items-center justify-center rounded-full bg-accent text-accent-fg shadow-lg md:hidden"
      >
        <Plus className="size-5" strokeWidth={2.5} />
      </button>
      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-30 flex h-[64px] border-t border-line bg-sidebar/95 backdrop-blur md:hidden">
        {item("/", "Home", Home, true)}
        {item("/tasks", "Tasks", CheckCircle2)}
        {item("/pipeline", "Pipeline", LayoutGrid)}
        {item("/content", "Content", CalendarDays)}
        <Menu>
          <MenuTrigger asChild>
            <button className="flex flex-1 flex-col items-center gap-0.5 pt-2 text-[10.5px] font-medium text-muted">
              <MoreHorizontal className="size-5" />
              More
            </button>
          </MenuTrigger>
          <MenuContent side="top" align="end" className="w-52">
            {[
              ["/clients", "Clients", Building2],
              ["/projects", "Projects", Briefcase],
              ["/ai", "AI activity", Sparkles],
              ["/settings", "Settings", Settings],
            ].map(([to, label, I]) => {
              const Icon = I as typeof Home;
              return (
                <MenuItem key={to as string} onSelect={() => navigate(to as string)}>
                  <Icon />
                  {label as string}
                </MenuItem>
              );
            })}
          </MenuContent>
        </Menu>
      </nav>
    </>
  );
}

export function PageHeader({ title, subtitle, actions, children }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; children?: ReactNode }) {
  return (
    <div className="sticky top-0 z-20 border-b border-line bg-bg/85 backdrop-blur-md">
      <div className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 md:px-6">
        <div className="min-w-0">
          <h1 className="truncate text-[15px] font-semibold">{title}</h1>
          {subtitle ? <p className="truncate text-[12.5px] text-muted">{subtitle}</p> : null}
        </div>
        <div className="ml-auto flex items-center gap-2">{actions}</div>
      </div>
      {children}
    </div>
  );
}
