import { memo, useEffect, useMemo, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { CalendarDays, ChevronLeft, ChevronRight, Columns3, Lightbulb, Plus } from "lucide-react";
import { toast } from "sonner";
import type { ContentPost, ContentStatus, Member } from "@shared/types";
import { CONTENT_STATUSES } from "@shared/types";
import { addDays, daysInMonth, startOfWeek } from "@shared/dates";
import { PageHeader } from "@/components/AppShell";
import { NewPostDialog, PlatformDot, STATUS_LABEL, StatusIcon, postTime, useOpenPost } from "@/components/PostPanel";
import { Button } from "@/components/ui/button";
import { Avatar, EmptyState, Segmented, Skeleton } from "@/components/ui/misc";
import { Popover, PopoverContent, PopoverTrigger, Tip } from "@/components/ui/overlay";
import { useContent, useContentActions, useMembers } from "@/lib/queries";
import { cn, dueLabel, pluralize, today } from "@/lib/utils";

type View = "calendar" | "board";
type Mode = "month" | "week";

const VIEW_KEY = "hq.content.view";
const MODE_KEY = "hq.content.mode";
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MONTHS_SHORT = MONTHS.map((m) => m.slice(0, 3));

const byTime = (a: ContentPost, b: ContentPost) => (a.publishAt ?? "").localeCompare(b.publishAt ?? "") || a.createdAt.localeCompare(b.createdAt);

function typing(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null;
  return !!t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));
}

export default function ContentPage() {
  const content = useContent();
  const members = useMembers();
  const { update, create } = useContentActions();
  const openPost = useOpenPost();
  const [params, setParams] = useSearchParams();
  const t = today();

  const [view, setView] = useState<View>(() => (localStorage.getItem(VIEW_KEY) as View) || "calendar");
  const [mode, setMode] = useState<Mode>(() => (localStorage.getItem(MODE_KEY) as Mode) || "month");
  useEffect(() => localStorage.setItem(VIEW_KEY, view), [view]);
  useEffect(() => localStorage.setItem(MODE_KEY, mode), [mode]);
  // The calendar cursor: any date inside the shown month or week.
  const [cursor, setCursor] = useState(t);

  const [creating, setCreating] = useState<{ publishAt?: string | null; status?: ContentStatus } | null>(null);
  useEffect(() => {
    if (params.get("new") === "post") {
      setCreating({});
      const next = new URLSearchParams(params);
      next.delete("new");
      setParams(next, { replace: true });
    }
  }, [params, setParams]);

  const posts = useMemo(() => (content.data ?? []).filter((p) => !p.archivedAt), [content.data]);
  const byDay = useMemo(() => {
    const m = new Map<string, ContentPost[]>();
    for (const p of posts) {
      if (!p.publishAt) continue;
      const d = p.publishAt.slice(0, 10);
      m.set(d, [...(m.get(d) ?? []), p]);
    }
    for (const list of m.values()) list.sort(byTime);
    return m;
  }, [posts]);
  const unscheduled = useMemo(() => posts.filter((p) => !p.publishAt).sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [posts]);
  const memberById = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);

  const weekEnd = addDays(t, 6);
  const planned = posts.filter((p) => p.publishAt && p.status !== "posted" && p.publishAt.slice(0, 10) >= t && p.publishAt.slice(0, 10) <= weekEnd).length;
  const ideas = posts.filter((p) => p.status === "idea").length;

  const step = (dir: -1 | 1) => {
    if (mode === "week") setCursor((c) => addDays(c, 7 * dir));
    else
      setCursor((c) => {
        const [y, m] = c.split("-").map(Number);
        const d = new Date(Date.UTC(y, m - 1 + dir, 1));
        return d.toISOString().slice(0, 10);
      });
  };

  useEffect(() => {
    if (view !== "calendar") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || typing(e) || document.querySelector('[role="dialog"]')) return;
      if (e.key === "ArrowLeft") step(-1);
      else if (e.key === "ArrowRight") step(1);
      else if (e.key.toLowerCase() === "t") setCursor(today());
      else if (e.key.toLowerCase() === "w") setMode("week");
      else if (e.key.toLowerCase() === "m") setMode("month");
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, mode]);

  /* ---------- Drag and drop ---------- */

  const [dragging, setDragging] = useState<ContentPost | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 6 } }),
    useSensor(KeyboardSensor),
  );
  const onDragStart = (e: DragStartEvent) => setDragging((e.active.data.current?.post as ContentPost) ?? null);
  const onDragEnd = (e: DragEndEvent) => {
    setDragging(null);
    const post = e.active.data.current?.post as ContentPost | undefined;
    const target = e.over?.id ? String(e.over.id) : null;
    if (!post || !target) return;
    const undo = (patch: Parameters<typeof update.mutate>[0]["patch"]) => ({ label: "Undo", onClick: () => update.mutate({ id: post.id, patch }) });
    if (target.startsWith("day:")) {
      const day = target.slice(4);
      if (post.publishAt?.slice(0, 10) === day) return;
      const time = postTime(post.publishAt);
      update.mutate(
        { id: post.id, patch: { publishAt: time ? `${day}T${time}` : day } },
        { onSuccess: () => toast.success(`Moved to ${dueLabel(day)}${time ? `, ${time}` : ""}`, { description: post.title, action: undo({ publishAt: post.publishAt }) }) },
      );
    } else if (target === "unscheduled") {
      if (!post.publishAt) return;
      update.mutate(
        { id: post.id, patch: { publishAt: null } },
        { onSuccess: () => toast.success("Unscheduled", { description: post.title, action: undo({ publishAt: post.publishAt }) }) },
      );
    } else if (target.startsWith("status:")) {
      const status = target.slice(7) as ContentStatus;
      if (post.status === status) return;
      update.mutate(
        { id: post.id, patch: { status } },
        { onSuccess: () => toast.success(`Moved to ${STATUS_LABEL[status]}`, { description: post.title, action: undo({ status: post.status }) }) },
      );
    }
  };

  /* ---------- Header ---------- */

  const [cy, cm] = cursor.split("-").map(Number);
  const weekStart = startOfWeek(cursor);
  const weekLast = addDays(weekStart, 6);
  const rangeLabel =
    mode === "month"
      ? `${MONTHS[cm - 1]} ${cy}`
      : `${MONTHS_SHORT[Number(weekStart.slice(5, 7)) - 1]} ${Number(weekStart.slice(8))} to ${
          weekStart.slice(5, 7) === weekLast.slice(5, 7) ? "" : `${MONTHS_SHORT[Number(weekLast.slice(5, 7)) - 1]} `
        }${Number(weekLast.slice(8))}, ${weekLast.slice(0, 4)}`;
  const showsToday = mode === "month" ? cursor.slice(0, 7) === t.slice(0, 7) : t >= weekStart && t <= weekLast;

  const subtitle = content.isLoading
    ? " "
    : [`${planned} planned in the next 7 days`, ideas ? pluralize(ideas, "idea") : null].filter(Boolean).join(" | ");

  return (
    <div className="flex min-h-full flex-col">
      <PageHeader
        title="Content"
        subtitle={subtitle}
        actions={
          <>
            <Segmented
              value={view}
              onChange={setView}
              options={[
                { value: "calendar", label: <><CalendarDays /> <span className="hidden sm:inline">Calendar</span></> },
                { value: "board", label: <><Columns3 /> <span className="hidden sm:inline">Board</span></> },
              ]}
            />
            <Button size="sm" variant="primary" onClick={() => setCreating({})}>
              <Plus />
              <span className="hidden sm:inline">New post</span>
            </Button>
          </>
        }
      >
        {view === "calendar" ? (
          <div className="flex items-center gap-2 px-4 pb-2.5 md:px-6">
            <h2 className="font-display min-w-0 truncate text-[15px] font-semibold tracking-tight">{rangeLabel}</h2>
            <div className="ml-auto flex items-center gap-1">
              <Button size="xs" variant="ghost" onClick={() => setCursor(today())} disabled={showsToday}>
                Today
              </Button>
              <Tip content={mode === "month" ? "Previous month" : "Previous week"}>
                <Button size="icon-sm" variant="ghost" onClick={() => step(-1)} aria-label="Previous">
                  <ChevronLeft />
                </Button>
              </Tip>
              <Tip content={mode === "month" ? "Next month" : "Next week"}>
                <Button size="icon-sm" variant="ghost" onClick={() => step(1)} aria-label="Next">
                  <ChevronRight />
                </Button>
              </Tip>
              <Segmented
                size="xs"
                className="ml-1"
                value={mode}
                onChange={setMode}
                options={[
                  { value: "month", label: "Month" },
                  { value: "week", label: "Week" },
                ]}
              />
            </div>
          </div>
        ) : null}
      </PageHeader>

      {content.isLoading ? (
        <div className="grid grid-cols-7 gap-px p-4 md:p-6">
          {Array.from({ length: 28 }, (_, i) => (
            <Skeleton key={i} className="h-24 rounded-none" />
          ))}
        </div>
      ) : (
        <DndContext sensors={sensors} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setDragging(null)}>
          {view === "calendar" ? (
            <div className="flex flex-1 flex-col gap-4 p-4 md:p-6 xl:flex-row xl:items-start">
              <div className="min-w-0 flex-1 overflow-x-auto">
                {mode === "month" ? (
                  <MonthGrid
                    year={cy}
                    month={cm}
                    today={t}
                    byDay={byDay}
                    memberById={memberById}
                    draggingId={dragging?.id ?? null}
                    onOpen={openPost}
                    onAdd={(d) => setCreating({ publishAt: d, status: "drafting" })}
                    onShowWeek={(d) => {
                      setCursor(d);
                      setMode("week");
                    }}
                  />
                ) : (
                  <WeekGrid
                    start={weekStart}
                    today={t}
                    byDay={byDay}
                    memberById={memberById}
                    draggingId={dragging?.id ?? null}
                    onOpen={openPost}
                    onAdd={(d) => setCreating({ publishAt: d, status: "drafting" })}
                  />
                )}
              </div>
              <Unscheduled
                posts={unscheduled}
                draggingId={dragging?.id ?? null}
                dragging={!!dragging}
                onOpen={openPost}
                onQuickAdd={(title) => create.mutate({ title, status: "idea" }, { onSuccess: () => toast.success("Idea saved", { description: title }) })}
              />
            </div>
          ) : posts.length === 0 ? (
            <EmptyState
              className="flex-1"
              icon={<CalendarDays />}
              title="No posts yet. Capture an idea now and schedule it when it is ready."
              action={
                <Button size="sm" variant="primary" onClick={() => setCreating({})}>
                  <Plus />
                  New post
                </Button>
              }
            />
          ) : (
            <Board posts={posts} memberById={memberById} today={t} draggingId={dragging?.id ?? null} draggingStatus={dragging?.status ?? null} onOpen={openPost} onAdd={(status) => setCreating({ status })} />
          )}
          <DragOverlay dropAnimation={null}>
            {dragging ? (
              view === "board" ? (
                <PostCard post={dragging} owner={dragging.ownerId ? memberById.get(dragging.ownerId) : undefined} today={t} overlay />
              ) : (
                <Chip post={dragging} overlay />
              )
            ) : null}
          </DragOverlay>
        </DndContext>
      )}

      <NewPostDialog open={!!creating} onOpenChange={(o) => !o && setCreating(null)} defaults={creating ?? undefined} onCreated={(p) => openPost(p.id)} />
    </div>
  );
}

/* ---------- Calendar: month ---------- */

function MonthGrid({
  year,
  month,
  today,
  byDay,
  memberById,
  draggingId,
  onOpen,
  onAdd,
  onShowWeek,
}: {
  year: number;
  month: number;
  today: string;
  byDay: Map<string, ContentPost[]>;
  memberById: Map<string, Member>;
  draggingId: string | null;
  onOpen: (id: string) => void;
  onAdd: (day: string) => void;
  onShowWeek: (day: string) => void;
}) {
  const first = `${year}-${String(month).padStart(2, "0")}-01`;
  const last = `${first.slice(0, 8)}${String(daysInMonth(year, month)).padStart(2, "0")}`;
  const start = startOfWeek(first);
  const weeks = Math.ceil((Math.round((Date.parse(last) - Date.parse(start)) / 86400000) + 1) / 7);
  const days = Array.from({ length: weeks * 7 }, (_, i) => addDays(start, i));
  return (
    <div className="min-w-[680px] overflow-hidden rounded-2xl border border-line bg-panel shadow-sm">
      <div className="grid grid-cols-7 border-b border-line">
        {WEEKDAYS.map((d, i) => (
          <div key={d} className={cn("px-2.5 py-2 text-[11.5px] font-medium text-muted", i >= 5 && "text-faint")}>
            {d}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7 [&>*:nth-child(7n)]:border-r-0">
        {days.map((d, i) => (
          <DayCell
            key={d}
            day={d}
            inMonth={d.slice(0, 7) === first.slice(0, 7)}
            isToday={d === today}
            isPast={d < today}
            weekend={i % 7 >= 5}
            lastRow={i >= days.length - 7}
            posts={byDay.get(d) ?? []}
            memberById={memberById}
            draggingId={draggingId}
            onOpen={onOpen}
            onAdd={onAdd}
            onShowWeek={onShowWeek}
          />
        ))}
      </div>
    </div>
  );
}

const MAX_CHIPS = 3;

function DayCell({
  day,
  inMonth,
  isToday,
  isPast,
  weekend,
  lastRow,
  posts,
  memberById,
  draggingId,
  onOpen,
  onAdd,
  onShowWeek,
}: {
  day: string;
  inMonth: boolean;
  isToday: boolean;
  isPast: boolean;
  weekend: boolean;
  lastRow: boolean;
  posts: ContentPost[];
  memberById: Map<string, Member>;
  draggingId: string | null;
  onOpen: (id: string) => void;
  onAdd: (day: string) => void;
  onShowWeek: (day: string) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `day:${day}` });
  const shown = posts.length > MAX_CHIPS + 1 ? posts.slice(0, MAX_CHIPS) : posts;
  const more = posts.length - shown.length;
  const n = Number(day.slice(8));
  return (
    <div
      ref={setNodeRef}
      className={cn(
        "group relative flex min-h-[116px] flex-col gap-1 border-r border-b border-line p-1.5 transition-colors duration-150",
        lastRow && "border-b-0",
        weekend && "bg-subtle/40",
        !inMonth && "bg-subtle/60",
        isOver && "bg-accent-soft/70",
      )}
    >
      <div className="flex h-6 items-center justify-between pl-1">
        <button
          onClick={() => onShowWeek(day)}
          className={cn(
            "tnum flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-[12px] font-medium hover:bg-hover",
            !inMonth && "text-faint",
            inMonth && isPast && "text-muted",
            isToday && "bg-accent text-accent-fg hover:bg-accent",
          )}
          aria-label={`Show week of ${day}`}
        >
          {n === 1 ? `${MONTHS_SHORT[Number(day.slice(5, 7)) - 1]} 1` : n}
        </button>
        <button
          onClick={() => onAdd(day)}
          aria-label={`New post on ${day}`}
          className="flex size-6 items-center justify-center rounded-md text-faint opacity-0 transition-opacity hover:bg-hover hover:text-fg group-hover:opacity-100 focus-visible:opacity-100"
        >
          <Plus className="size-3.5" />
        </button>
      </div>
      {shown.map((p) => (
        <DraggableChip key={p.id} post={p} owner={p.ownerId ? memberById.get(p.ownerId) : undefined} hidden={draggingId === p.id} onOpen={() => onOpen(p.id)} />
      ))}
      {more > 0 ? (
        <Popover>
          <PopoverTrigger asChild>
            <button className="h-5 rounded-md px-1.5 text-left text-[11.5px] font-medium text-muted hover:bg-hover hover:text-fg">{more} more</button>
          </PopoverTrigger>
          <PopoverContent className="flex w-64 flex-col gap-1 p-1.5">
            <div className="px-1.5 pb-1 pt-0.5 text-[11.5px] font-medium text-muted">{dueLabel(day)}</div>
            {posts.map((p) => (
              <button key={p.id} onClick={() => onOpen(p.id)} className="text-left">
                <Chip post={p} />
              </button>
            ))}
          </PopoverContent>
        </Popover>
      ) : null}
    </div>
  );
}

const DraggableChip = memo(function DraggableChip({ post, owner, hidden, onOpen }: { post: ContentPost; owner?: Member; hidden: boolean; onOpen: () => void }) {
  const { setNodeRef, attributes, listeners } = useDraggable({ id: post.id, data: { post } });
  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      role="button"
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === "Enter") onOpen();
        else listeners?.onKeyDown?.(e);
      }}
      title={owner ? `${post.title} | ${owner.name}` : post.title}
      className={cn("touch-manipulation rounded-md outline-none focus-visible:ring-2 focus-visible:ring-fg/30", hidden && "opacity-30")}
    >
      <Chip post={post} />
    </div>
  );
});

function Chip({ post, overlay }: { post: ContentPost; overlay?: boolean }) {
  const time = postTime(post.publishAt);
  const posted = post.status === "posted";
  return (
    <div
      className={cn(
        "flex h-6 cursor-pointer select-none items-center gap-1.5 rounded-md border border-line bg-panel px-1.5 text-[12px] shadow-xs transition-[border-color,box-shadow] duration-150 hover:border-line-strong",
        post.status === "idea" && "border-dashed",
        posted && "bg-subtle text-muted shadow-none",
        overlay && "w-56 cursor-grabbing border-line-strong shadow-lg",
      )}
    >
      <PlatformDot platform={post.platform} className={cn(posted && "opacity-60")} />
      {time ? <span className="tnum shrink-0 text-[11px] text-muted">{time}</span> : null}
      <span className={cn("min-w-0 flex-1 truncate", posted ? "text-muted" : "text-fg-2")}>{post.title}</span>
      {posted ? <StatusIcon status="posted" size={11} className="opacity-70" /> : null}
    </div>
  );
}

/* ---------- Calendar: week ---------- */

function WeekGrid({
  start,
  today,
  byDay,
  memberById,
  draggingId,
  onOpen,
  onAdd,
}: {
  start: string;
  today: string;
  byDay: Map<string, ContentPost[]>;
  memberById: Map<string, Member>;
  draggingId: string | null;
  onOpen: (id: string) => void;
  onAdd: (day: string) => void;
}) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  return (
    <div className="grid min-w-[760px] grid-cols-7 overflow-hidden rounded-2xl border border-line bg-panel shadow-sm">
      {days.map((d, i) => (
        <WeekColumn
          key={d}
          day={d}
          label={WEEKDAYS[i]}
          isToday={d === today}
          isPast={d < today}
          weekend={i >= 5}
          last={i === 6}
          posts={byDay.get(d) ?? []}
          memberById={memberById}
          draggingId={draggingId}
          onOpen={onOpen}
          onAdd={onAdd}
        />
      ))}
    </div>
  );
}

function WeekColumn({
  day,
  label,
  isToday,
  isPast,
  weekend,
  last,
  posts,
  memberById,
  draggingId,
  onOpen,
  onAdd,
}: {
  day: string;
  label: string;
  isToday: boolean;
  isPast: boolean;
  weekend: boolean;
  last: boolean;
  posts: ContentPost[];
  memberById: Map<string, Member>;
  draggingId: string | null;
  onOpen: (id: string) => void;
  onAdd: (day: string) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `day:${day}` });
  return (
    <div
      ref={setNodeRef}
      className={cn("group flex min-h-[460px] flex-col border-r border-line transition-colors duration-150", last && "border-r-0", weekend && "bg-subtle/40", isOver && "bg-accent-soft/70")}
    >
      <div className="flex items-center gap-1.5 border-b border-line px-2.5 py-2">
        <span className={cn("text-[11.5px] font-medium text-muted", weekend && "text-faint")}>{label}</span>
        <span
          className={cn(
            "tnum flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-[13px] font-semibold",
            isPast && !isToday && "text-muted",
            isToday && "bg-accent text-accent-fg",
          )}
        >
          {Number(day.slice(8))}
        </span>
        <button
          onClick={() => onAdd(day)}
          aria-label={`New post on ${day}`}
          className="ml-auto flex size-6 items-center justify-center rounded-md text-faint opacity-0 transition-opacity hover:bg-hover hover:text-fg group-hover:opacity-100 focus-visible:opacity-100"
        >
          <Plus className="size-3.5" />
        </button>
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-1.5">
        {posts.map((p) => (
          <DraggableCard key={p.id} post={p} owner={p.ownerId ? memberById.get(p.ownerId) : undefined} today={day} compact hidden={draggingId === p.id} onOpen={() => onOpen(p.id)} />
        ))}
      </div>
    </div>
  );
}

/* ---------- Unscheduled list ---------- */

function Unscheduled({
  posts,
  draggingId,
  dragging,
  onOpen,
  onQuickAdd,
}: {
  posts: ContentPost[];
  draggingId: string | null;
  dragging: boolean;
  onOpen: (id: string) => void;
  onQuickAdd: (title: string) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: "unscheduled" });
  const [title, setTitle] = useState("");
  return (
    <aside
      ref={setNodeRef}
      className={cn(
        "flex w-full shrink-0 flex-col rounded-2xl border border-line bg-panel shadow-sm transition-colors duration-150 xl:sticky xl:top-[120px] xl:w-[264px]",
        dragging && "border-dashed border-line-strong",
        isOver && "bg-accent-soft/50",
      )}
    >
      <div className="flex h-10 items-center gap-2 px-3">
        <Lightbulb className="size-3.5 text-muted" />
        <h3 className="text-[13px] font-semibold">Unscheduled</h3>
        <span className="tnum text-[12px] text-faint">{posts.length}</span>
      </div>
      <div className="flex max-h-[60vh] flex-col gap-1 overflow-y-auto px-1.5">
        {posts.map((p) => (
          <DraggableRow key={p.id} post={p} hidden={draggingId === p.id} onOpen={() => onOpen(p.id)} />
        ))}
        {posts.length === 0 ? <p className="px-1.5 py-2 text-[12.5px] text-muted">Every post has a date. Drop one here to unschedule it.</p> : null}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!title.trim()) return;
          onQuickAdd(title.trim());
          setTitle("");
        }}
        className="mt-1 flex items-center gap-2 border-t border-line px-3 py-2"
      >
        <Plus className="size-3.5 shrink-0 text-faint" />
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Capture an idea"
          className="h-7 min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-faint"
        />
      </form>
    </aside>
  );
}

const DraggableRow = memo(function DraggableRow({ post, hidden, onOpen }: { post: ContentPost; hidden: boolean; onOpen: () => void }) {
  const { setNodeRef, attributes, listeners } = useDraggable({ id: post.id, data: { post } });
  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      role="button"
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === "Enter") onOpen();
        else listeners?.onKeyDown?.(e);
      }}
      className={cn(
        "flex h-8 cursor-pointer touch-manipulation select-none items-center gap-2 rounded-lg px-1.5 text-[13px] outline-none hover:bg-hover focus-visible:ring-2 focus-visible:ring-fg/30",
        hidden && "opacity-30",
      )}
    >
      <StatusIcon status={post.status} size={13} />
      <span className="min-w-0 flex-1 truncate text-fg-2">{post.title}</span>
      <PlatformDot platform={post.platform} />
    </div>
  );
});

/* ---------- Board by status ---------- */

function Board({
  posts,
  memberById,
  today,
  draggingId,
  draggingStatus,
  onOpen,
  onAdd,
}: {
  posts: ContentPost[];
  memberById: Map<string, Member>;
  today: string;
  draggingId: string | null;
  draggingStatus: ContentStatus | null;
  onOpen: (id: string) => void;
  onAdd: (s: ContentStatus) => void;
}) {
  const sorted = (s: ContentStatus) => {
    const list = posts.filter((p) => p.status === s);
    if (s === "posted") return list.sort((a, b) => (b.publishAt ?? b.updatedAt).localeCompare(a.publishAt ?? a.updatedAt));
    // Dated posts first, soonest on top; undated ideas after, newest first.
    return list.sort((a, b) => {
      if (a.publishAt && b.publishAt) return a.publishAt.localeCompare(b.publishAt);
      if (a.publishAt) return -1;
      if (b.publishAt) return 1;
      return b.createdAt.localeCompare(a.createdAt);
    });
  };
  return (
    <div className="flex-1 overflow-x-auto">
      <div className="flex min-w-max gap-3 p-4 md:px-6">
        {CONTENT_STATUSES.map((s) => {
          const list = sorted(s);
          return (
            <StatusColumn key={s} status={s} count={list.length} canDrop={draggingStatus !== null && draggingStatus !== s} onAdd={() => onAdd(s)}>
              {list.map((p) => (
                <DraggableCard key={p.id} post={p} owner={p.ownerId ? memberById.get(p.ownerId) : undefined} today={today} hidden={draggingId === p.id} onOpen={() => onOpen(p.id)} />
              ))}
            </StatusColumn>
          );
        })}
      </div>
    </div>
  );
}

function StatusColumn({ status, count, canDrop, onAdd, children }: { status: ContentStatus; count: number; canDrop: boolean; onAdd: () => void; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: `status:${status}` });
  return (
    <section
      ref={setNodeRef}
      aria-label={STATUS_LABEL[status]}
      className={cn(
        "flex w-[85vw] shrink-0 flex-col self-start rounded-2xl border border-transparent bg-subtle/60 transition-[background,border-color] duration-150 sm:w-[272px] dark:bg-subtle/40",
        canDrop && "border-dashed border-line-strong",
        isOver && canDrop && "border-solid bg-hover",
      )}
    >
      <header className="flex h-10 items-center gap-2 px-3">
        <StatusIcon status={status} />
        <h2 className="text-[13px] font-semibold">{STATUS_LABEL[status]}</h2>
        <span className="tnum text-[12px] text-faint">{count}</span>
      </header>
      <div className="flex flex-col gap-2 px-2 pb-2">
        {children}
        {count === 0 ? (
          <div className={cn("flex h-16 items-center justify-center rounded-xl text-[12.5px] text-faint", canDrop && "border border-dashed border-line-strong")}>
            {canDrop ? "Drop here" : "Nothing here"}
          </div>
        ) : null}
        {status !== "posted" ? (
          <button onClick={onAdd} className="flex h-8 items-center gap-1.5 rounded-lg px-2 text-[12.5px] text-faint transition-colors hover:bg-hover hover:text-fg-2">
            <Plus className="size-3.5" />
            Add post
          </button>
        ) : null}
      </div>
    </section>
  );
}

const DraggableCard = memo(function DraggableCard({
  post,
  owner,
  today,
  compact,
  hidden,
  onOpen,
}: {
  post: ContentPost;
  owner?: Member;
  today: string;
  compact?: boolean;
  hidden: boolean;
  onOpen: () => void;
}) {
  const { setNodeRef, attributes, listeners } = useDraggable({ id: post.id, data: { post } });
  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      role="button"
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === "Enter") onOpen();
        else listeners?.onKeyDown?.(e);
      }}
      className={cn("touch-manipulation rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-fg/30", hidden && "opacity-30")}
    >
      <PostCard post={post} owner={owner} today={today} compact={compact} />
    </div>
  );
});

function PostCard({ post, owner, today, compact, overlay }: { post: ContentPost; owner?: Member; today: string; compact?: boolean; overlay?: boolean }) {
  const time = postTime(post.publishAt);
  const date = post.publishAt?.slice(0, 10);
  const late = !!date && date < today && post.status !== "posted";
  return (
    <article
      className={cn(
        "cursor-pointer select-none rounded-xl border border-line bg-panel shadow-sm transition-[border-color,box-shadow] duration-150 hover:border-line-strong",
        compact ? "p-2" : "p-3",
        post.status === "idea" && "border-dashed",
        post.status === "posted" && compact && "bg-subtle shadow-none",
        overlay && "w-[256px] cursor-grabbing border-line-strong shadow-lg",
      )}
    >
      <div className="flex items-center gap-1.5 text-[11.5px] text-muted">
        <PlatformDot platform={post.platform} />
        <span>{post.platform}</span>
        {compact ? (
          time ? <span className="tnum ml-auto">{time}</span> : null
        ) : date ? (
          <span className={cn("tnum ml-auto", late && "font-medium text-danger-ink")}>
            {dueLabel(date, today)}
            {time ? `, ${time}` : ""}
          </span>
        ) : null}
      </div>
      <h3 className={cn("mt-1 font-medium leading-snug", compact ? "line-clamp-3 text-[12.5px]" : "text-[13px]", post.status === "posted" && "text-muted")}>{post.title}</h3>
      {!compact && post.copy ? <p className="mt-1 line-clamp-2 text-[12px] leading-snug text-muted">{post.copy}</p> : null}
      <div className={cn("flex items-center gap-1.5", compact ? "mt-1.5" : "mt-2.5")}>
        {owner ? <Avatar member={owner} size={compact ? 16 : 18} /> : <Avatar member={null} size={compact ? 16 : 18} />}
        {compact ? <StatusIcon status={post.status} size={12} className="ml-auto" /> : null}
        {!compact && post.assetLinks.length ? <span className="tnum ml-auto text-[11.5px] text-faint">{pluralize(post.assetLinks.length, "asset")}</span> : null}
      </div>
    </article>
  );
}
