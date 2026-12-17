import { memo, useEffect, useMemo, useState } from "react";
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
import { Check, ChevronDown, Hourglass, LayoutGrid, Plus } from "lucide-react";
import { toast } from "sonner";
import type { Deal, DealStage, Member } from "@shared/types";
import { DEAL_STAGES } from "@shared/types";
import { formatEur, isNextStepOverdue, isOpenDeal, isStale, staleDays } from "@shared/overview";
import { PageHeader } from "@/components/AppShell";
import { CompanyInitial, LostReasonDialog, NewDealDialog, StageIcon, useOpenDeal } from "@/components/DealPanel";
import { Button } from "@/components/ui/button";
import { Avatar, EmptyState, Skeleton } from "@/components/ui/misc";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, Tip } from "@/components/ui/overlay";
import { useActiveMembers, useCompanies, useDealActions, useDeals, useMe, useMembers } from "@/lib/queries";
import { ago, cn, dueLabel, firstName, pluralize, today } from "@/lib/utils";

const OWNER_KEY = "hq.pipeline.owner";

function sortDeals(stage: DealStage, deals: Deal[]) {
  if (stage === "Won" || stage === "Lost")
    return [...deals].sort((a, b) => (b.stageChangedAt ?? b.updatedAt).localeCompare(a.stageChangedAt ?? a.updatedAt));
  // Open deals: the next thing due first, deals without a next step last, then the bigger ones.
  return [...deals].sort((a, b) => {
    const ad = a.nextStepDue ?? "9999";
    const bd = b.nextStepDue ?? "9999";
    if (ad !== bd) return ad.localeCompare(bd);
    return (b.valueEur ?? 0) - (a.valueEur ?? 0);
  });
}

export default function PipelinePage() {
  const deals = useDeals();
  const companies = useCompanies().data ?? [];
  const members = useMembers();
  const activeMembers = useActiveMembers();
  const me = useMe().data?.member;
  const { move } = useDealActions();
  const openDeal = useOpenDeal();
  const [params, setParams] = useSearchParams();

  const [owner, setOwner] = useState<string>(() => localStorage.getItem(OWNER_KEY) ?? "all");
  useEffect(() => localStorage.setItem(OWNER_KEY, owner), [owner]);

  const [creating, setCreating] = useState<{ stage?: DealStage } | null>(null);
  useEffect(() => {
    if (params.get("new") === "deal") {
      setCreating({});
      const next = new URLSearchParams(params);
      next.delete("new");
      setParams(next, { replace: true });
    }
  }, [params, setParams]);

  const [lostFor, setLostFor] = useState<Deal | null>(null);
  const [dragging, setDragging] = useState<Deal | null>(null);

  const t = today();
  const visible = useMemo(() => {
    const all = (deals.data ?? []).filter((d) => !d.archivedAt);
    if (owner === "all") return all;
    if (owner === "none") return all.filter((d) => !d.ownerId);
    return all.filter((d) => d.ownerId === owner);
  }, [deals.data, owner]);

  const byStage = useMemo(() => {
    const m = new Map<DealStage, Deal[]>();
    for (const s of DEAL_STAGES) m.set(s, sortDeals(s, visible.filter((d) => d.stage === s)));
    return m;
  }, [visible]);

  const open = visible.filter(isOpenDeal);
  const openValue = open.reduce((s, d) => s + (d.valueEur ?? 0), 0);
  const attention = open.filter((d) => isStale(d, t) || isNextStepOverdue(d, t)).length;

  const companyName = useMemo(() => new Map(companies.map((c) => [c.id, c.name])), [companies]);
  const memberById = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 6 } }),
    useSensor(KeyboardSensor),
  );

  const moveTo = (deal: Deal, stage: DealStage) => {
    if (deal.stage === stage) return;
    if (stage === "Lost") {
      setLostFor(deal);
      return;
    }
    const from = deal.stage;
    move.mutate(
      { id: deal.id, stage },
      {
        onSuccess: () =>
          toast.success(stage === "Won" ? `Won | ${deal.title}` : `Moved to ${stage}`, {
            description: stage === "Won" ? "Nice. The company is now marked as an active client." : deal.title,
            action: { label: "Undo", onClick: () => move.mutate({ id: deal.id, stage: from }) },
          }),
      },
    );
  };

  const onDragStart = (e: DragStartEvent) => setDragging((e.active.data.current?.deal as Deal) ?? null);
  const onDragEnd = (e: DragEndEvent) => {
    setDragging(null);
    const deal = e.active.data.current?.deal as Deal | undefined;
    const stage = e.over?.id as DealStage | undefined;
    if (deal && stage) moveTo(deal, stage);
  };

  const ownerMember = owner !== "all" && owner !== "none" ? memberById.get(owner) : undefined;
  const ownerLabel = owner === "all" ? "Everyone" : owner === "none" ? "No owner" : owner === me?.id ? "Mine" : firstName(ownerMember?.name);

  const subtitle = deals.isLoading
    ? " "
    : [
        `${formatEur(openValue) || "€0"} open`,
        pluralize(open.length, "deal"),
        attention ? `${attention} need${attention === 1 ? "s" : ""} attention` : null,
      ]
        .filter(Boolean)
        .join(" | ");

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Pipeline"
        subtitle={subtitle}
        actions={
          <>
            <Menu>
              <MenuTrigger asChild>
                <Button size="sm" variant="ghost" className="gap-1.5">
                  {ownerMember ? <Avatar member={ownerMember} size={16} /> : null}
                  {ownerLabel}
                  <ChevronDown className="!size-3.5 text-muted" />
                </Button>
              </MenuTrigger>
              <MenuContent align="end" className="w-48">
                <MenuItem onSelect={() => setOwner("all")}>
                  <span className="flex size-4 items-center justify-center">{owner === "all" ? <Check /> : null}</span>
                  Everyone
                </MenuItem>
                <MenuSeparator />
                {activeMembers.map((m) => (
                  <MenuItem key={m.id} onSelect={() => setOwner(m.id)}>
                    <span className="flex size-4 items-center justify-center">{owner === m.id ? <Check /> : null}</span>
                    <Avatar member={m} size={16} />
                    {m.id === me?.id ? `${firstName(m.name)} (me)` : m.name}
                  </MenuItem>
                ))}
                <MenuItem onSelect={() => setOwner("none")}>
                  <span className="flex size-4 items-center justify-center">{owner === "none" ? <Check /> : null}</span>
                  <Avatar member={null} size={16} />
                  No owner
                </MenuItem>
              </MenuContent>
            </Menu>
            <Button size="sm" variant="primary" onClick={() => setCreating({})}>
              <Plus />
              <span className="hidden sm:inline">New deal</span>
            </Button>
          </>
        }
      />

      {deals.isLoading ? (
        <BoardSkeleton />
      ) : (deals.data ?? []).filter((d) => !d.archivedAt).length === 0 ? (
        <EmptyState
          className="flex-1"
          icon={<LayoutGrid />}
          title="No deals yet. Add the first opportunity and track it from lead to won."
          action={
            <Button size="sm" variant="primary" onClick={() => setCreating({})}>
              <Plus />
              New deal
            </Button>
          }
        />
      ) : (
        <DndContext sensors={sensors} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setDragging(null)} autoScroll>
          <div className="min-h-0 flex-1 overflow-x-auto overscroll-x-contain">
            <div className="flex h-full min-w-max snap-x snap-mandatory gap-3 px-4 py-4 md:snap-none md:px-6">
              {DEAL_STAGES.map((stage) => (
                <Column
                  key={stage}
                  stage={stage}
                  deals={byStage.get(stage) ?? []}
                  draggingFrom={dragging?.stage ?? null}
                  onAdd={() => setCreating({ stage })}
                >
                  {(byStage.get(stage) ?? []).map((d) => (
                    <DraggableCard
                      key={d.id}
                      deal={d}
                      company={d.companyId ? companyName.get(d.companyId) : undefined}
                      owner={d.ownerId ? memberById.get(d.ownerId) : undefined}
                      today={t}
                      hidden={dragging?.id === d.id}
                      onOpen={() => openDeal(d.id)}
                    />
                  ))}
                </Column>
              ))}
            </div>
          </div>
          <DragOverlay dropAnimation={null}>
            {dragging ? (
              <DealCard
                deal={dragging}
                company={dragging.companyId ? companyName.get(dragging.companyId) : undefined}
                owner={dragging.ownerId ? memberById.get(dragging.ownerId) : undefined}
                today={t}
                overlay
              />
            ) : null}
          </DragOverlay>
        </DndContext>
      )}

      <NewDealDialog
        open={!!creating}
        onOpenChange={(o) => !o && setCreating(null)}
        defaults={{ stage: creating?.stage }}
        onCreated={(d) => openDeal(d.id)}
      />
      <LostReasonDialog
        deal={lostFor}
        onCancel={() => setLostFor(null)}
        onConfirm={(reason) => {
          const deal = lostFor;
          setLostFor(null);
          if (!deal) return;
          const from = deal.stage;
          move.mutate(
            { id: deal.id, stage: "Lost", lostReason: reason },
            {
              onSuccess: () =>
                toast.success("Moved to Lost", {
                  description: deal.title,
                  action: { label: "Undo", onClick: () => move.mutate({ id: deal.id, stage: from }) },
                }),
            },
          );
        }}
      />
    </div>
  );
}

function Column({
  stage,
  deals,
  draggingFrom,
  onAdd,
  children,
}: {
  stage: DealStage;
  deals: Deal[];
  draggingFrom: DealStage | null;
  onAdd: () => void;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: stage });
  const total = deals.reduce((s, d) => s + (d.valueEur ?? 0), 0);
  const closed = stage === "Won" || stage === "Lost";
  const canDrop = draggingFrom !== null && draggingFrom !== stage;
  return (
    <section
      ref={setNodeRef}
      aria-label={stage}
      className={cn(
        "flex max-h-full w-[85vw] shrink-0 snap-start flex-col rounded-2xl border border-transparent bg-subtle/60 transition-[background,border-color,box-shadow] duration-150 ease-out sm:w-[272px] dark:bg-subtle/40",
        canDrop && "border-dashed border-line-strong",
        isOver && canDrop && "border-solid border-fg/25 bg-hover shadow-[inset_0_0_0_1px_var(--line-strong)]",
        isOver && canDrop && stage === "Won" && "border-accent bg-accent-soft",
      )}
    >
      <header className="flex h-10 shrink-0 items-center gap-2 px-3">
        <StageIcon stage={stage} />
        <h2 className="text-[13px] font-semibold">{stage}</h2>
        <span className="tnum text-[12px] text-faint">{deals.length}</span>
        {total ? <span className={cn("tnum ml-auto text-[12px] text-muted", stage === "Lost" && "text-faint line-through decoration-faint/60")}>{formatEur(total, true)}</span> : null}
      </header>
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-2 pb-2">
        {children}
        {deals.length === 0 ? (
          <div className={cn("flex h-16 items-center justify-center rounded-xl text-[12.5px] text-faint", canDrop && "border border-dashed border-line-strong")}>
            {canDrop ? "Drop here" : closed ? (stage === "Won" ? "Nothing won yet" : "Nothing lost") : "No deals"}
          </div>
        ) : null}
        {!closed ? (
          <button
            onClick={onAdd}
            className="flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2 text-[12.5px] text-faint transition-colors hover:bg-hover hover:text-fg-2"
          >
            <Plus className="size-3.5" />
            Add deal
          </button>
        ) : null}
      </div>
    </section>
  );
}

const DraggableCard = memo(function DraggableCard({
  deal,
  company,
  owner,
  today,
  hidden,
  onOpen,
}: {
  deal: Deal;
  company?: string;
  owner?: Member;
  today: string;
  hidden: boolean;
  onOpen: () => void;
}) {
  const { setNodeRef, attributes, listeners } = useDraggable({ id: deal.id, data: { deal } });
  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      role="button"
      aria-roledescription="Draggable deal"
      onClick={onOpen}
      onKeyDown={(e) => {
        // Space starts a keyboard drag (dnd-kit); Enter opens the deal.
        if (e.key === "Enter") onOpen();
        else listeners?.onKeyDown?.(e);
      }}
      className={cn("touch-manipulation rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-fg/30", hidden && "opacity-30")}
    >
      <DealCard deal={deal} company={company} owner={owner} today={today} />
    </div>
  );
});

function DealCard({ deal, company, owner, today, overlay }: { deal: Deal; company?: string; owner?: Member; today: string; overlay?: boolean }) {
  const stale = isStale(deal, today);
  const overdue = isNextStepOverdue(deal, today);
  const closed = deal.stage === "Won" || deal.stage === "Lost";
  return (
    <article
      className={cn(
        "group cursor-pointer select-none rounded-xl border border-line bg-panel p-3 shadow-sm transition-[border-color,box-shadow] duration-150 ease-out hover:border-line-strong",
        overlay && "cursor-grabbing border-line-strong shadow-lg ring-1 ring-black/5",
        deal.stage === "Lost" && "bg-panel/70",
      )}
    >
      <div className="flex items-start gap-2">
        <h3 className={cn("min-w-0 flex-1 text-[13px] font-medium leading-snug", deal.stage === "Lost" && "text-muted")}>{deal.title}</h3>
        {deal.valueEur ? <span className={cn("tnum shrink-0 pt-px text-[12.5px] text-fg-2", deal.stage === "Lost" && "text-faint")}>{formatEur(deal.valueEur, true)}</span> : null}
      </div>
      {company ? (
        <div className="mt-1.5 flex items-center gap-1.5 text-[12px] text-muted">
          <CompanyInitial name={company} />
          <span className="truncate">{company}</span>
        </div>
      ) : null}
      {deal.stage === "Lost" && deal.lostReason ? <p className="mt-2 line-clamp-2 text-[12px] leading-snug text-muted">{deal.lostReason}</p> : null}
      {!closed && (deal.nextStep || stale) ? (
        <div className="mt-2.5 flex flex-col gap-1.5 border-t border-line pt-2">
          {deal.nextStep ? (
            <div className="flex items-start gap-1.5 text-[12px] leading-snug">
              <span className={cn("mt-[5px] size-1.5 shrink-0 rounded-full bg-line-strong", overdue && "bg-danger")} />
              <span className="line-clamp-2 min-w-0 flex-1 text-fg-2">{deal.nextStep}</span>
              {deal.nextStepDue ? (
                <span className={cn("tnum shrink-0 text-[11.5px] text-muted", overdue && "font-medium text-danger-ink")}>{dueLabel(deal.nextStepDue, today)}</span>
              ) : null}
            </div>
          ) : null}
          {stale ? (
            <span className="inline-flex w-fit items-center gap-1 rounded-full bg-warn-soft px-1.5 py-0.5 text-[11px] font-medium text-warn-ink">
              <Hourglass className="size-3" />
              Quiet for {staleDays(deal, today)} days
            </span>
          ) : null}
        </div>
      ) : null}
      <div className="mt-2.5 flex items-center gap-2">
        {owner ? (
          <Tip content={owner.name}>
            <span className="inline-flex">
              <Avatar member={owner} size={18} />
            </span>
          </Tip>
        ) : (
          <Avatar member={null} size={18} />
        )}
        {deal.expectedClose && !closed ? <span className="tnum text-[11.5px] text-faint">Close {dueLabel(deal.expectedClose, today)}</span> : null}
        {closed && deal.stageChangedAt ? (
          <span className="tnum text-[11.5px] text-faint">
            {deal.stage} {ago(deal.stageChangedAt)}
          </span>
        ) : null}
      </div>
    </article>
  );
}

function BoardSkeleton() {
  return (
    <div className="flex gap-3 overflow-hidden px-4 py-4 md:px-6">
      {DEAL_STAGES.slice(0, 5).map((s) => (
        <div key={s} className="flex w-[272px] shrink-0 flex-col gap-2 rounded-2xl bg-subtle/60 p-2">
          <Skeleton className="m-1 h-4 w-24" />
          <Skeleton className="h-24 rounded-xl" />
          <Skeleton className="h-20 rounded-xl" />
        </div>
      ))}
    </div>
  );
}
