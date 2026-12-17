import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { Briefcase, Calendar, Plus, Search } from "lucide-react";
import { PROJECT_STATUSES, type ProjectStatus } from "@shared/types";
import { cn, isOverdue, shortDate } from "@/lib/utils";
import { useCompanies, useProjectActions, useProjects, type ProjectRow } from "@/lib/queries";
import { PageHeader } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent } from "@/components/ui/overlay";
import { EmptyState, Pill, Segmented, Skeleton } from "@/components/ui/misc";
import { Combo } from "@/components/ui/combo";
import { CompanyField, DateField, DealField, FieldButton } from "@/components/fields";
import { CompanyInitial, Labeled } from "./Clients";

export const PROJECT_STATUS_LABEL: Record<ProjectStatus, string> = {
  planned: "Planned",
  "in progress": "In progress",
  delivered: "Delivered",
  paused: "Paused",
};

export function ProjectStatusPill({ status, className }: { status: ProjectStatus; className?: string }) {
  const tone = status === "in progress" ? "accent" : status === "delivered" ? "ok" : status === "paused" ? "warn" : "neutral";
  return (
    <Pill tone={tone} className={className}>
      {PROJECT_STATUS_LABEL[status]}
    </Pill>
  );
}

export function Progress({ done, total, className }: { done: number; total: number; className?: string }) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-subtle">
        <div className={cn("h-full rounded-full transition-[width] duration-200 ease-out", pct === 100 ? "bg-accent-ink" : "bg-fg-2")} style={{ width: `${pct}%` }} />
      </div>
      <span className="tnum w-9 shrink-0 text-right text-[12px] text-muted">
        {done}/{total}
      </span>
    </div>
  );
}

type Filter = "active" | "all" | ProjectStatus;
const FILTERS: { value: Filter; label: string }[] = [
  { value: "active", label: "Active" },
  { value: "planned", label: "Planned" },
  { value: "in progress", label: "In progress" },
  { value: "paused", label: "Paused" },
  { value: "delivered", label: "Delivered" },
  { value: "all", label: "All" },
];
const RANK: Record<ProjectStatus, number> = { "in progress": 0, planned: 1, paused: 2, delivered: 3 };

export default function ProjectsPage() {
  const { data, isLoading } = useProjects();
  const companies = useCompanies().data ?? [];
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const [filter, setFilter] = useState<Filter>("active");
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (params.get("new") === "project") {
      setCreating(true);
      const next = new URLSearchParams(params);
      next.delete("new");
      setParams(next, { replace: true });
    }
  }, [params, setParams]);

  const projects = data ?? [];
  const companyName = (id: string | null) => companies.find((c) => c.id === id)?.name ?? null;
  const counts = useMemo(() => {
    const c: Record<string, number> = { all: projects.length, active: projects.filter((p) => p.status === "planned" || p.status === "in progress").length };
    for (const s of PROJECT_STATUSES) c[s] = projects.filter((p) => p.status === s).length;
    return c;
  }, [projects]);

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    return projects
      .filter((p) => (filter === "all" ? true : filter === "active" ? p.status === "planned" || p.status === "in progress" : p.status === filter))
      .filter((p) => !term || p.name.toLowerCase().includes(term) || companyName(p.companyId)?.toLowerCase().includes(term))
      .sort((a, b) => RANK[a.status] - RANK[b.status] || (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999") || a.name.localeCompare(b.name));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projects, filter, q, companies]);

  const inProgress = counts["in progress"] ?? 0;
  return (
    <div>
      <PageHeader
        title="Projects"
        subtitle={isLoading ? " " : `${inProgress} in progress | ${counts.planned ?? 0} planned`}
        actions={
          <Button variant="primary" size="sm" onClick={() => setCreating(true)}>
            <Plus />
            New project
          </Button>
        }
      >
        <div className="flex flex-wrap items-center gap-2 px-4 pb-2.5 md:px-6">
          <div className="no-scrollbar max-w-full overflow-x-auto">
            <Segmented
              value={filter}
              onChange={setFilter}
              options={FILTERS.map((f) => ({
                value: f.value,
                label: (
                  <span className="flex items-center gap-1.5 whitespace-nowrap">
                    {f.label}
                    <span className="tnum text-[11px] text-faint">{counts[f.value] ?? 0}</span>
                  </span>
                ),
              }))}
            />
          </div>
          <div className="relative ml-auto w-full sm:w-56">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-faint" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter by name or client..." className="h-7 pl-8" />
          </div>
        </div>
      </PageHeader>

      <div className="px-2 pb-10 pt-2 md:px-4">
        <div className="hidden h-8 items-center gap-4 border-b border-line px-3 text-[11.5px] font-medium uppercase tracking-[0.05em] text-faint md:flex">
          <span className="flex-1">Project</span>
          <span className="hidden w-44 xl:block">Client</span>
          <span className="w-24">Status</span>
          <span className="w-24">Deadline</span>
          <span className="w-32 xl:w-40">Tasks</span>
        </div>

        {isLoading ? (
          <div className="flex flex-col gap-2 p-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-8" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          projects.length === 0 ? (
            <EmptyState
              icon={<Briefcase />}
              title="When a deal is won, start the project here and track its tasks to delivery."
              action={
                <Button size="sm" variant="primary" onClick={() => setCreating(true)}>
                  <Plus />
                  New project
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={<Search />}
              title={q ? "No project matches this filter." : `No ${filter === "active" ? "active" : PROJECT_STATUS_LABEL[filter as ProjectStatus]?.toLowerCase() ?? ""} projects right now.`}
              action={
                <Button size="sm" onClick={() => (setFilter("all"), setQ(""))}>
                  Show all projects
                </Button>
              }
            />
          )
        ) : (
          <div className="flex flex-col">
            {rows.map((p) => (
              <ProjectListRow key={p.id} p={p} company={companyName(p.companyId)} onOpen={() => navigate(`/projects/${p.id}`)} />
            ))}
          </div>
        )}
      </div>

      <NewProjectDialog open={creating} onOpenChange={setCreating} />
    </div>
  );
}

function ProjectListRow({ p, company, onOpen }: { p: ProjectRow; company: string | null; onOpen: () => void }) {
  const late = p.status !== "delivered" && isOverdue(p.deadline);
  return (
    <div
      role="link"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => e.key === "Enter" && onOpen()}
      className={cn(
        "flex min-h-11 flex-wrap items-center gap-x-4 gap-y-1.5 rounded-lg border-b border-line/60 px-3 py-2 outline-none transition-colors last:border-b-0 hover:bg-hover focus-visible:bg-hover md:flex-nowrap md:py-0",
        p.status === "delivered" && "opacity-70 hover:opacity-100",
      )}
    >
      <div className="flex min-w-0 flex-1 basis-full items-center gap-2.5 md:basis-0">
        <Briefcase className="size-4 shrink-0 text-faint" />
        <div className="min-w-0">
          <div className="truncate text-[13.5px] font-medium">{p.name}</div>
          <div className="hidden truncate text-[12px] text-muted md:block xl:hidden">{company ?? "Internal"}</div>
        </div>
        <ProjectStatusPill status={p.status} className="ml-auto md:hidden" />
      </div>
      <span className="hidden w-44 min-w-0 items-center gap-2 text-[13px] text-fg-2 xl:flex">
        {company ? (
          <>
            <CompanyInitial name={company} size={18} />
            <span className="truncate">{company}</span>
          </>
        ) : (
          <span className="text-faint">Internal</span>
        )}
      </span>
      <span className="hidden w-24 md:block">
        <ProjectStatusPill status={p.status} />
      </span>
      <span className={cn("tnum flex min-w-0 flex-1 items-center gap-1.5 whitespace-nowrap text-[12.5px] md:w-24 md:flex-none", late ? "font-medium text-danger-ink" : "text-muted")}>
        <Calendar className="size-3.5 shrink-0 md:hidden" />
        {p.deadline ? shortDate(p.deadline) : <span className="text-faint">No deadline</span>}
        <span className="truncate font-normal text-faint md:hidden">{company ? `| ${company}` : ""}</span>
      </span>
      <span className="w-24 shrink-0 md:w-32 xl:w-40">{p.tasksTotal ? <Progress done={p.tasksDone} total={p.tasksTotal} /> : <span className="text-[12.5px] text-faint">No tasks yet</span>}</span>
    </div>
  );
}

export function NewProjectDialog({ open, onOpenChange, defaults }: { open: boolean; onOpenChange: (o: boolean) => void; defaults?: { companyId?: string | null; dealId?: string | null } }) {
  const { create } = useProjectActions();
  const navigate = useNavigate();
  const empty = () => ({
    name: "",
    companyId: defaults?.companyId ?? null,
    dealId: defaults?.dealId ?? null,
    status: "planned" as ProjectStatus,
    startDate: null as string | null,
    deadline: null as string | null,
  });
  const [v, setV] = useState(empty);
  useEffect(() => {
    if (open) setV(empty());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!v.name.trim()) return;
    create.mutate(
      { ...v, name: v.name.trim() },
      {
        onSuccess: (p) => {
          onOpenChange(false);
          navigate(`/projects/${p.id}`);
        },
      },
    );
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="New project" description="Usually a won deal. Tasks and the timeline live on the project page.">
        <form onSubmit={submit} className="flex flex-col gap-3 px-5 pb-5 pt-4">
          <Labeled label="Name">
            <Input autoFocus value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} placeholder="Alpenmilch recruiting game" />
          </Labeled>
          <div className="grid grid-cols-[88px_1fr] items-center gap-x-3 gap-y-1 text-[13px]">
            <span className="text-muted">Client</span>
            <div>
              <CompanyField value={v.companyId} onChange={(companyId) => setV({ ...v, companyId, dealId: companyId === v.companyId ? v.dealId : null })} />
            </div>
            <span className="text-muted">Deal</span>
            <div>
              <DealField value={v.dealId} companyId={v.companyId} onChange={(dealId) => setV({ ...v, dealId })} />
            </div>
            <span className="text-muted">Status</span>
            <div>
              <Combo value={v.status} onChange={(s) => s && setV({ ...v, status: s as ProjectStatus })} options={PROJECT_STATUSES.map((s) => ({ value: s, label: PROJECT_STATUS_LABEL[s] }))} width={200}>
                <FieldButton>
                  <ProjectStatusPill status={v.status} />
                </FieldButton>
              </Combo>
            </div>
            <span className="text-muted">Start</span>
            <div>
              <DateField value={v.startDate} onChange={(startDate) => setV({ ...v, startDate })} placeholder="No start date" overdueTone={false} />
            </div>
            <span className="text-muted">Deadline</span>
            <div>
              <DateField value={v.deadline} onChange={(deadline) => setV({ ...v, deadline })} placeholder="No deadline" overdueTone={false} />
            </div>
          </div>
          <div className="mt-2 flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button size="sm" variant="primary" type="submit" disabled={!v.name.trim() || create.isPending}>
              Create project
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
