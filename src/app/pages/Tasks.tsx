import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { DndContext, DragOverlay, PointerSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { Briefcase, Building2, CheckCircle2, ChevronDown, Columns3, Flag, List, Plus, User, X } from "lucide-react";
import type { Task, TaskStatus } from "@shared/types";
import { cn, dueLabel, isOverdue, today } from "@/lib/utils";
import { ui } from "@/lib/store";
import { rowKey, useActiveMembers, useCompanies, useMe, useProjects, useTaskActions, useTasks } from "@/lib/queries";
import { PageHeader } from "@/components/AppShell";
import { TaskList, useOpenTask, useToggleTask } from "@/components/TaskRow";
import { Combo, type ComboOption } from "@/components/ui/combo";
import { Chip } from "@/components/ui/chip";
import { Avatar, EmptyState, Kbd, Segmented, SectionTitle, Skeleton } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import { TaskCheck } from "@/components/ui/task-check";

type View = "list" | "board";

interface Filters {
  owner: string | null; // member id, or "none" for unassigned
  company: string | null;
  project: string | null;
  high: boolean;
}

function useFilters() {
  const [params, setParams] = useSearchParams();
  const filters: Filters = {
    owner: params.get("owner"),
    company: params.get("company"),
    project: params.get("project"),
    high: params.get("priority") === "high",
  };
  const set = (patch: Partial<Filters>) => {
    const next = new URLSearchParams(params);
    const write = (k: string, v: string | null) => (v ? next.set(k, v) : next.delete(k));
    if ("owner" in patch) write("owner", patch.owner ?? null);
    if ("company" in patch) write("company", patch.company ?? null);
    if ("project" in patch) write("project", patch.project ?? null);
    if ("high" in patch) write("priority", patch.high ? "high" : null);
    setParams(next, { replace: true });
  };
  const active = !!(filters.owner || filters.company || filters.project || filters.high);
  return { filters, set, active, clear: () => set({ owner: null, company: null, project: null, high: false }) };
}

function applyFilters(tasks: Task[], f: Filters) {
  return tasks.filter(
    (t) =>
      (!f.owner || (f.owner === "none" ? !t.ownerId : t.ownerId === f.owner)) &&
      (!f.company || t.companyId === f.company) &&
      (!f.project || t.projectId === f.project) &&
      (!f.high || t.priority === "high"),
  );
}

const byPriorityThenDate = (a: Task, b: Task) =>
  (a.priority === "high" ? 0 : 1) - (b.priority === "high" ? 0 : 1) || (a.dueDate ?? "").localeCompare(b.dueDate ?? "") || a.createdAt.localeCompare(b.createdAt);

export default function TasksPage() {
  const tasksQ = useTasks();
  const { filters, set, active, clear } = useFilters();
  const [view, setViewState] = useState<View>(() => (localStorage.getItem("hq-tasks-view") as View) || "list");
  const setView = (v: View) => {
    setViewState(v);
    localStorage.setItem("hq-tasks-view", v);
  };
  const tasks = useMemo(() => applyFilters(tasksQ.data ?? [], filters), [tasksQ.data, filters]);
  const openCount = tasks.filter((t) => t.status !== "done").length;

  const newTask = () =>
    ui.openQuickAdd({
      ownerId: filters.owner && filters.owner !== "none" ? filters.owner : undefined,
      companyId: filters.company ?? undefined,
      projectId: filters.project ?? undefined,
      priority: filters.high ? "high" : undefined,
    });

  return (
    <div className="flex min-h-full flex-col">
      <PageHeader
        title="Tasks"
        subtitle={tasksQ.data ? `${openCount} open${active ? " | filtered" : ""}` : undefined}
        actions={
          <>
            <Segmented<View>
              value={view}
              onChange={setView}
              options={[
                { value: "list", label: <><List /> <span className="hidden sm:inline">List</span></> },
                { value: "board", label: <><Columns3 /> <span className="hidden sm:inline">Board</span></> },
              ]}
            />
            <Button variant="accent" size="sm" onClick={newTask} className="hidden md:inline-flex">
              <Plus strokeWidth={2.5} />
              New task
              <Kbd className="ml-0.5 border-accent-fg/15 bg-accent-fg/10 text-accent-fg/70">C</Kbd>
            </Button>
          </>
        }
      >
        <FilterBar filters={filters} set={set} active={active} clear={clear} />
      </PageHeader>

      {tasksQ.isLoading ? (
        <div className="space-y-2 px-4 py-6 md:px-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-8" />
          ))}
        </div>
      ) : view === "list" ? (
        <ListView tasks={tasks} filtered={active} onNew={newTask} onClear={clear} />
      ) : (
        <BoardView tasks={tasks} />
      )}
    </div>
  );
}

/* ---------- Filters ---------- */

function FilterBar({ filters, set, active, clear }: { filters: Filters; set: (p: Partial<Filters>) => void; active: boolean; clear: () => void }) {
  const me = useMe().data?.member;
  const members = useActiveMembers();
  const companies = useCompanies().data ?? [];
  const projects = useProjects().data ?? [];
  const ownerOptions: ComboOption[] = [
    ...members.map((m) => ({ value: m.id, label: m.id === me?.id ? `${m.name} (you)` : m.name, icon: <Avatar member={m} size={16} /> })),
    { value: "none", label: "Unassigned", icon: <Avatar member={null} size={16} /> },
  ];
  const owner = members.find((m) => m.id === filters.owner);
  const company = companies.find((c) => c.id === filters.company);
  const project = projects.find((p) => p.id === filters.project);

  return (
    <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto px-4 pb-2.5 md:px-6">
      <Chip active={!!me && filters.owner === me.id} onClick={() => set({ owner: filters.owner === me?.id ? null : (me?.id ?? null) })}>
        Mine
      </Chip>
      <Combo value={filters.owner} options={ownerOptions} onChange={(v) => set({ owner: v })} placeholder="Owner">
        <Chip active={!!filters.owner && filters.owner !== me?.id} icon={owner ? <Avatar member={owner} size={14} /> : <User />} caret>
          {filters.owner === "none" ? "Unassigned" : owner && owner.id !== me?.id ? owner.name.split(" ")[0] : "Owner"}
        </Chip>
      </Combo>
      <Combo
        value={filters.company}
        options={companies.map((c) => ({ value: c.id, label: c.name, icon: <Building2 className="size-3.5 text-muted" /> }))}
        onChange={(v) => set({ company: v })}
        placeholder="Client"
      >
        <Chip active={!!company} icon={<Building2 />} caret>
          {company?.name ?? "Client"}
        </Chip>
      </Combo>
      <Combo
        value={filters.project}
        options={projects.filter((p) => p.status !== "delivered" || p.id === filters.project).map((p) => ({ value: p.id, label: p.name, icon: <Briefcase className="size-3.5 text-muted" /> }))}
        onChange={(v) => set({ project: v })}
        placeholder="Project"
      >
        <Chip active={!!project} icon={<Briefcase />} caret>
          {project?.name ?? "Project"}
        </Chip>
      </Combo>
      <Chip active={filters.high} icon={<Flag />} onClick={() => set({ high: !filters.high })}>
        High priority
      </Chip>
      {active ? (
        <button onClick={clear} className="ml-1 inline-flex h-7 shrink-0 items-center gap-1 rounded-md px-2 text-[12.5px] text-muted transition-colors hover:bg-hover hover:text-fg">
          <X className="size-3.5" />
          Clear
        </button>
      ) : null}
    </div>
  );
}


/* ---------- List ---------- */

function ListView({ tasks, filtered, onNew, onClear }: { tasks: Task[]; filtered: boolean; onNew: () => void; onClear: () => void }) {
  const t = today();
  const [showDone, setShowDone] = useState(false);
  const groups = useMemo(() => {
    const open = tasks.filter((x) => x.status !== "done");
    return {
      overdue: open.filter((x) => isOverdue(x.dueDate, t)).sort(byPriorityThenDate),
      today: open.filter((x) => x.dueDate === t).sort(byPriorityThenDate),
      upcoming: open.filter((x) => x.dueDate && x.dueDate > t).sort((a, b) => a.dueDate!.localeCompare(b.dueDate!) || byPriorityThenDate(a, b)),
      noDate: open.filter((x) => !x.dueDate).sort((a, b) => (a.priority === "high" ? 0 : 1) - (b.priority === "high" ? 0 : 1) || b.createdAt.localeCompare(a.createdAt)),
      done: tasks.filter((x) => x.status === "done").sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? "")),
    };
  }, [tasks, t]);
  const openTotal = groups.overdue.length + groups.today.length + groups.upcoming.length + groups.noDate.length;

  if (!tasks.length)
    return filtered ? (
      <EmptyState icon={<CheckCircle2 />} title="No tasks match these filters." action={<Button size="sm" onClick={onClear}>Clear filters</Button>} className="flex-1" />
    ) : (
      <EmptyState icon={<CheckCircle2 />} title="No tasks yet. Press C anywhere to add one." action={<Button size="sm" variant="accent" onClick={onNew}><Plus /> New task</Button>} className="flex-1" />
    );

  return (
    <div className="mx-auto w-full max-w-[920px] px-2 pb-24 pt-3 md:px-6">
      {openTotal === 0 ? (
        <EmptyState icon={<CheckCircle2 />} title="All clear. Nothing open here." action={<Button size="sm" onClick={onNew}><Plus /> New task</Button>} />
      ) : null}
      <Group title="Overdue" tasks={groups.overdue} tone="danger" />
      <Group title="Today" tasks={groups.today} onAdd={() => ui.openQuickAdd({ dueDate: t })} />
      <Group title="Upcoming" tasks={groups.upcoming} />
      <Group title="No date" tasks={groups.noDate} />
      {groups.done.length ? (
        <section className="mt-4">
          <SectionTitle
            count={groups.done.length}
            right={
              <button onClick={() => setShowDone((v) => !v)} className="inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-[12px] text-muted hover:bg-hover hover:text-fg">
                {showDone ? "Hide" : "Show"}
                <ChevronDown className={cn("size-3.5 transition-transform duration-150", showDone && "rotate-180")} />
              </button>
            }
          >
            Done
          </SectionTitle>
          {showDone ? <TaskList tasks={groups.done} showDone /> : null}
        </section>
      ) : null}
    </div>
  );
}

function Group({ title, tasks, tone, onAdd }: { title: string; tasks: Task[]; tone?: "danger"; onAdd?: () => void }) {
  if (!tasks.length && !onAdd) return null;
  return (
    <section className="mt-4 first:mt-0">
      <SectionTitle
        tone={tone}
        count={tasks.length}
        right={
          onAdd ? (
            <button onClick={onAdd} aria-label={`Add task for ${title.toLowerCase()}`} className="inline-flex size-6 items-center justify-center rounded-md text-faint hover:bg-hover hover:text-fg">
              <Plus className="size-3.5" />
            </button>
          ) : null
        }
      >
        {title}
      </SectionTitle>
      {tasks.length ? <TaskList tasks={tasks} /> : <p className="px-2 py-1.5 text-[13px] text-faint">Nothing due today.</p>}
    </section>
  );
}

/* ---------- Board ---------- */

const COLUMNS: { status: TaskStatus; label: string }[] = [
  { status: "todo", label: "To do" },
  { status: "doing", label: "Doing" },
  { status: "done", label: "Done" },
];

function BoardView({ tasks }: { tasks: Task[] }) {
  const { update, complete, reopen } = useTaskActions();
  const [dragging, setDragging] = useState<Task | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }));
  const columns = useMemo(() => {
    const sorted = (s: TaskStatus) =>
      tasks
        .filter((x) => x.status === s)
        .sort(s === "done" ? (a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? "") : (a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") || byPriorityThenDate(a, b));
    return { todo: sorted("todo"), doing: sorted("doing"), done: sorted("done") };
  }, [tasks]);

  const onDragEnd = (e: DragEndEvent) => {
    setDragging(null);
    const task = tasks.find((x) => x.id === e.active.id);
    const to = e.over?.id as TaskStatus | undefined;
    if (!task || !to || to === task.status) return;
    if (to === "done") complete.mutate(task.id);
    else if (task.status === "done") {
      reopen.mutate(task.id, { onSuccess: () => to !== "todo" && update.mutate({ id: task.id, patch: { status: to } }) });
    } else update.mutate({ id: task.id, patch: { status: to } });
  };

  return (
    <DndContext sensors={sensors} onDragStart={(e) => setDragging(tasks.find((x) => x.id === e.active.id) ?? null)} onDragEnd={onDragEnd} onDragCancel={() => setDragging(null)}>
      <div className="no-scrollbar flex flex-1 gap-3 overflow-x-auto px-4 pb-24 pt-4 md:px-6">
        {COLUMNS.map((c) => (
          <Column key={c.status} status={c.status} label={c.label} tasks={columns[c.status]} />
        ))}
      </div>
      <DragOverlay dropAnimation={{ duration: 160, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }}>{dragging ? <BoardCard task={dragging} overlay /> : null}</DragOverlay>
    </DndContext>
  );
}

function Column({ status, label, tasks }: { status: TaskStatus; label: string; tasks: Task[] }) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  const shown = status === "done" ? tasks.slice(0, 30) : tasks;
  return (
    <div
      ref={setNodeRef}
      className={cn("flex w-[300px] shrink-0 flex-col rounded-2xl border border-transparent bg-subtle/60 p-2 transition-colors duration-150 md:w-auto md:min-w-0 md:flex-1", isOver && "border-line-strong bg-hover")}
    >
      <div className="flex h-8 items-center gap-2 px-1.5">
        <span className={cn("size-2 rounded-full", status === "todo" ? "border-[1.5px] border-faint" : status === "doing" ? "bg-warn" : "bg-accent")} />
        <h3 className="text-[13px] font-semibold">{label}</h3>
        <span className="tnum text-[12px] text-faint">{tasks.length}</span>
        {status !== "done" ? (
          <button
            onClick={() => ui.openQuickAdd()}
            aria-label={`Add to ${label}`}
            className="ml-auto inline-flex size-6 items-center justify-center rounded-md text-faint hover:bg-hover hover:text-fg"
          >
            <Plus className="size-3.5" />
          </button>
        ) : null}
      </div>
      <div className="mt-1 flex min-h-24 flex-col gap-1.5">
        {shown.map((t) => (
          <DraggableCard key={rowKey(t.id)} task={t} />
        ))}
        {!tasks.length ? <p className="px-2 py-6 text-center text-[12.5px] text-faint">Drop tasks here</p> : null}
      </div>
    </div>
  );
}

function DraggableCard({ task }: { task: Task }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: task.id, disabled: task.id.startsWith("tmp-") });
  return (
    <div ref={setNodeRef} {...attributes} {...listeners} className={cn("touch-manipulation outline-none", isDragging && "opacity-30")}>
      <BoardCard task={task} />
    </div>
  );
}

function BoardCard({ task, overlay }: { task: Task; overlay?: boolean }) {
  const open = useOpenTask();
  const toggle = useToggleTask();
  const members = useActiveMembers();
  const companies = useCompanies().data;
  const owner = members.find((m) => m.id === task.ownerId);
  const company = task.companyId ? companies?.find((c) => c.id === task.companyId) : undefined;
  const done = task.status === "done";
  const overdue = !done && isOverdue(task.dueDate);
  return (
    <div
      onClick={() => open(task.id)}
      className={cn(
        "cursor-pointer rounded-xl border border-line bg-panel p-2.5 shadow-sm transition-[border,box-shadow] duration-150 hover:border-line-strong",
        overlay && "rotate-[1.5deg] cursor-grabbing shadow-lg",
      )}
    >
      <div className="flex items-start gap-2">
        <span className="pt-px" onPointerDown={(e) => e.stopPropagation()}>
          <TaskCheck done={done} onToggle={() => toggle(task)} high={task.priority === "high"} size={16} />
        </span>
        <p className={cn("min-w-0 flex-1 text-[13px] leading-snug", done && "text-faint line-through")}>{task.title}</p>
      </div>
      <div className="mt-2 flex items-center gap-2 pl-6 text-[12px] text-muted">
        {company ? (
          <span className="inline-flex min-w-0 items-center gap-1 truncate">
            <Building2 className="size-3 shrink-0" />
            <span className="truncate">{company.name}</span>
          </span>
        ) : null}
        {task.priority === "high" && !done ? <Flag className="size-3 shrink-0 text-danger-ink" /> : null}
        <span className="ml-auto flex shrink-0 items-center gap-2">
          {task.dueDate && !done ? <span className={cn("tnum", overdue && "font-medium text-danger-ink")}>{dueLabel(task.dueDate)}</span> : null}
          <Avatar member={owner} size={18} />
        </span>
      </div>
    </div>
  );
}
