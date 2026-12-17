import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { Command } from "cmdk";
import { Dialog as D } from "radix-ui";
import {
  Activity,
  Briefcase,
  Building2,
  CalendarDays,
  CheckCircle2,
  Home,
  LayoutGrid,
  Moon,
  Plus,
  Search,
  Settings,
  Sparkles,
  Sun,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { ui, useUi } from "@/lib/store";
import { applyTheme } from "@/lib/theme";
import { useMemberActions, useSearch, type SearchHit } from "@/lib/queries";
import { Kbd, Spinner } from "./ui/misc";

const TYPE_ICON: Record<SearchHit["type"], LucideIcon> = {
  company: Building2,
  contact: UserRound,
  deal: LayoutGrid,
  project: Briefcase,
  task: CheckCircle2,
  content_post: CalendarDays,
  activity: Activity,
};
const TYPE_LABEL: Record<SearchHit["type"], string> = {
  company: "Companies",
  contact: "Contacts",
  deal: "Deals",
  project: "Projects",
  task: "Tasks",
  content_post: "Content",
  activity: "Timeline",
};

export function CommandPalette() {
  const open = useUi((s) => s.palette);
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  const navigate = useNavigate();
  const { updateProfile } = useMemberActions();
  const search = useSearch(debounced);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(q), 140);
    return () => clearTimeout(t);
  }, [q]);
  useEffect(() => {
    if (!open) setQ("");
  }, [open]);

  const close = () => ui.set({ palette: false });
  const go = (to: string) => {
    close();
    navigate(to);
  };

  const actions: { label: string; icon: LucideIcon; run: () => void; hint?: string; keywords?: string[] }[] = [
    { label: "New task", icon: Plus, run: () => ui.openQuickAdd(), hint: "C", keywords: ["add", "create", "todo"] },
    { label: "New deal", icon: LayoutGrid, run: () => go("/pipeline?new=deal"), keywords: ["add", "create", "lead"] },
    { label: "New company", icon: Building2, run: () => go("/clients?new=company"), keywords: ["add", "create", "client"] },
    { label: "New project", icon: Briefcase, run: () => go("/projects?new=project"), keywords: ["add", "create"] },
    { label: "New post", icon: CalendarDays, run: () => go("/content?new=post"), keywords: ["add", "create", "social", "linkedin"] },
  ];
  const pages: { label: string; icon: LucideIcon; to: string; hint: string }[] = [
    { label: "Home", icon: Home, to: "/", hint: "G H" },
    { label: "Tasks", icon: CheckCircle2, to: "/tasks", hint: "G T" },
    { label: "Pipeline", icon: LayoutGrid, to: "/pipeline", hint: "G P" },
    { label: "Clients", icon: Building2, to: "/clients", hint: "G C" },
    { label: "Projects", icon: Briefcase, to: "/projects", hint: "G R" },
    { label: "Content", icon: CalendarDays, to: "/content", hint: "G O" },
    { label: "AI activity", icon: Sparkles, to: "/ai", hint: "G A" },
    { label: "Settings", icon: Settings, to: "/settings", hint: "G S" },
    { label: "Connect Claude", icon: Sparkles, to: "/settings/claude", hint: "" },
  ];

  const hits = debounced.trim().length > 1 ? (search.data ?? []) : [];
  const grouped = hits.reduce<Record<string, SearchHit[]>>((acc, h) => {
    (acc[h.type] ??= []).push(h);
    return acc;
  }, {});

  return (
    <D.Root open={open} onOpenChange={(o) => ui.set({ palette: o })}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 bg-overlay backdrop-blur-[2px] data-[state=open]:animate-fade-in" />
        <D.Content className="fixed left-1/2 top-[12vh] z-50 w-[calc(100vw-24px)] max-w-[600px] -translate-x-1/2 overflow-hidden rounded-2xl border border-line bg-panel shadow-lg outline-none data-[state=open]:animate-pop-in">
          <D.Title className="sr-only">Search and commands</D.Title>
          <D.Description className="sr-only">Search everything or run a command</D.Description>
          <Command loop shouldFilter={!hits.length} className="flex max-h-[min(560px,70vh)] flex-col">
            <div className="flex items-center gap-2.5 border-b border-line px-4">
              {search.isFetching ? <Spinner className="size-4" /> : <Search className="size-4 text-muted" />}
              <Command.Input
                autoFocus
                value={q}
                onValueChange={setQ}
                placeholder="Search tasks, deals, clients... or type a command"
                className="h-12 flex-1 bg-transparent text-[15px] outline-none placeholder:text-faint"
              />
              <Kbd>Esc</Kbd>
            </div>
            <Command.List className="overflow-y-auto p-2 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wide [&_[cmdk-group-heading]]:text-faint">
              <Command.Empty className="px-3 py-8 text-center text-[13px] text-muted">{search.isFetching ? "Searching..." : "Nothing found."}</Command.Empty>
              {Object.entries(grouped).map(([type, list]) => (
                <Command.Group key={type} heading={TYPE_LABEL[type as SearchHit["type"]]}>
                  {list.map((h) => {
                    const Icon = TYPE_ICON[h.type];
                    return (
                      <Row key={`${h.type}${h.id}`} value={`${h.type} ${h.id} ${h.title}`} onSelect={() => go(h.url)} icon={<Icon />} label={h.title} sub={h.subtitle ?? undefined} />
                    );
                  })}
                </Command.Group>
              ))}
              {!hits.length ? (
                <>
                  <Command.Group heading="Create">
                    {actions.map((a) => (
                      <Row key={a.label} value={a.label} keywords={a.keywords} onSelect={() => (close(), a.run())} icon={<a.icon />} label={a.label} hint={a.hint} />
                    ))}
                  </Command.Group>
                  <Command.Group heading="Go to">
                    {pages.map((p) => (
                      <Row key={p.label} value={`Go to ${p.label}`} onSelect={() => go(p.to)} icon={<p.icon />} label={p.label} hint={p.hint} />
                    ))}
                  </Command.Group>
                  <Command.Group heading="Theme">
                    <Row value="Light theme" onSelect={() => (applyTheme("light"), updateProfile.mutate({ prefs: { theme: "light" } }), close())} icon={<Sun />} label="Light theme" />
                    <Row value="Dark theme" onSelect={() => (applyTheme("dark"), updateProfile.mutate({ prefs: { theme: "dark" } }), close())} icon={<Moon />} label="Dark theme" />
                  </Command.Group>
                </>
              ) : null}
            </Command.List>
          </Command>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

function Row({ value, onSelect, icon, label, sub, hint, keywords }: { value: string; onSelect: () => void; icon: React.ReactNode; label: string; sub?: string; hint?: string; keywords?: string[] }) {
  return (
    <Command.Item
      value={value}
      keywords={keywords}
      onSelect={onSelect}
      className="flex h-10 cursor-default select-none items-center gap-3 rounded-lg px-2.5 text-[13.5px] data-[selected=true]:bg-hover [&_svg]:size-4 [&_svg]:text-muted"
    >
      {icon}
      <span className="min-w-0 flex-1 truncate">
        {label}
        {sub ? <span className="ml-2 text-[12px] text-faint">{sub}</span> : null}
      </span>
      {hint ? <span className="text-[11px] text-faint">{hint}</span> : null}
    </Command.Item>
  );
}
