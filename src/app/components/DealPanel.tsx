import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { Archive, ArrowUpRight, Calendar, Copy, Hourglass, MoreHorizontal, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import type { Deal, DealStage } from "@shared/types";
import { DEAL_STAGES } from "@shared/types";
import { isStale, staleDays } from "@shared/overview";
import { cn, today } from "@/lib/utils";
import { ui } from "@/lib/store";
import { useCompanies, useDeal, useDealActions, useDeals, useHardDelete, useMe, useTasks } from "@/lib/queries";
import { Dialog, DialogClose, DialogContent, Sheet, SheetClose, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "./ui/overlay";
import { Spinner } from "./ui/misc";
import { Input } from "./ui/input";
import { Button } from "./ui/button";
import { Combo } from "./ui/combo";
import { CompanyField, DateField, FieldButton, MemberField, PropRow } from "./fields";
import { ActivityComposer, History, Timeline } from "./Timeline";
import { TaskList } from "./TaskRow";

/** Stage glyph: a ring that fills as the deal moves on. Won is a lime check, Lost a quiet cross. */
export function StageIcon({ stage, size = 14, className }: { stage: DealStage; size?: number; className?: string }) {
  if (stage === "Won")
    return (
      <svg width={size} height={size} viewBox="0 0 16 16" className={cn("shrink-0", className)} aria-hidden>
        <circle cx="8" cy="8" r="7" className="fill-accent" />
        <path d="M5 8.3 7.1 10.3 11 6" fill="none" className="stroke-accent-fg" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  if (stage === "Lost")
    return (
      <svg width={size} height={size} viewBox="0 0 16 16" className={cn("shrink-0 text-faint", className)} aria-hidden>
        <circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <path d="M5.9 5.9 10.1 10.1M10.1 5.9 5.9 10.1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    );
  const i = DEAL_STAGES.indexOf(stage);
  const frac = i / 5;
  const r = 2.75;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" className={cn("shrink-0 text-muted", i >= 3 && "text-fg-2", className)} aria-hidden>
      <circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray={i === 0 ? "2 2.2" : undefined} />
      {frac > 0 ? (
        <circle cx="8" cy="8" r={r} fill="none" stroke="currentColor" strokeWidth={r * 2} strokeDasharray={`${frac * c} ${c}`} transform="rotate(-90 8 8)" />
      ) : null}
    </svg>
  );
}

export function CompanyInitial({ name, size = 14 }: { name: string | undefined; size?: number }) {
  return (
    <span
      style={{ width: size, height: size, fontSize: Math.round(size * 0.62) }}
      className="inline-flex shrink-0 items-center justify-center rounded-[4px] bg-subtle font-semibold uppercase leading-none text-muted ring-1 ring-line"
    >
      {(name ?? "?").charAt(0)}
    </span>
  );
}

/** Opens a deal in the side panel by setting ?deal=id, keeping the rest of the URL. */
export function useOpenDeal() {
  const [params, setParams] = useSearchParams();
  return (id: string) => {
    const next = new URLSearchParams(params);
    next.delete("task");
    next.delete("post");
    next.set("deal", id);
    setParams(next);
  };
}

export function StagePicker({ value, onChange, children, exclude = [] }: { value: DealStage; onChange: (s: DealStage) => void; children: React.ReactNode; exclude?: DealStage[] }) {
  return (
    <Combo
      value={value}
      onChange={(v) => v && onChange(v as DealStage)}
      width={210}
      options={DEAL_STAGES.filter((s) => !exclude.includes(s)).map((s) => ({ value: s, label: s, icon: <StageIcon stage={s} /> }))}
    >
      {children}
    </Combo>
  );
}

export function DealPanel({ id, onClose }: { id: string | null; onClose: () => void }) {
  const deals = useDeals();
  // Keep showing the last deal while the sheet animates out after the URL param is cleared.
  const [lastId, setLastId] = useState(id);
  useEffect(() => {
    if (id) setLastId(id);
  }, [id]);
  const deal = deals.data?.find((d) => d.id === (id ?? lastId));
  return (
    <Sheet open={!!id} onOpenChange={(o) => !o && onClose()} title={deal?.title ?? "Deal"} width={560}>
      {deal ? <DealBody deal={deal} onClose={onClose} /> : <Missing loading={deals.isLoading} onClose={onClose} />}
    </Sheet>
  );
}

function Missing({ loading, onClose }: { loading: boolean; onClose: () => void }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
      {loading ? (
        <Spinner />
      ) : (
        <>
          <p className="text-[13px] text-muted">This deal is archived or no longer exists.</p>
          <button onClick={onClose} className="text-[13px] font-medium underline underline-offset-4">
            Close
          </button>
        </>
      )}
    </div>
  );
}

function DealBody({ deal, onClose }: { deal: Deal; onClose: () => void }) {
  const { update, move, archive } = useDealActions();
  const del = useHardDelete();
  const me = useMe().data?.member;
  const detail = useDeal(deal.id);
  const companies = useCompanies().data ?? [];
  const tasks = useTasks().data ?? [];
  const company = companies.find((c) => c.id === deal.companyId);
  const dealTasks = tasks.filter((t) => t.dealId === deal.id && t.status !== "done" && !t.archivedAt);
  const doneCount = tasks.filter((t) => t.dealId === deal.id && t.status === "done").length;

  const [title, setTitle] = useState(deal.title);
  const [value, setValue] = useState(deal.valueEur?.toString() ?? "");
  const [offer, setOffer] = useState(deal.offer ?? "");
  const [nextStep, setNextStep] = useState(deal.nextStep ?? "");
  const [lostReason, setLostReason] = useState(deal.lostReason ?? "");
  const [pendingLost, setPendingLost] = useState(false);
  const [reason, setReason] = useState("");
  useEffect(() => setTitle(deal.title), [deal.title]);
  useEffect(() => setValue(deal.valueEur?.toString() ?? ""), [deal.valueEur]);
  useEffect(() => setOffer(deal.offer ?? ""), [deal.offer]);
  useEffect(() => setNextStep(deal.nextStep ?? ""), [deal.nextStep]);
  useEffect(() => setLostReason(deal.lostReason ?? ""), [deal.lostReason]);
  useEffect(() => setPendingLost(false), [deal.id]);

  const save = (patch: Parameters<typeof update.mutate>[0]["patch"]) => update.mutate({ id: deal.id, patch });
  const changeStage = (s: DealStage) => {
    if (s === deal.stage) return;
    if (s === "Lost") {
      setReason("");
      setPendingLost(true);
      return;
    }
    setPendingLost(false);
    move.mutate({ id: deal.id, stage: s });
  };
  const confirmLost = () => {
    if (!reason.trim()) return;
    move.mutate({ id: deal.id, stage: "Lost", lostReason: reason.trim() });
    setPendingLost(false);
  };
  const t = today();
  const stale = isStale(deal, t);

  return (
    <>
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line px-3">
        <StageIcon stage={deal.stage} />
        <span className="text-[12.5px] font-medium text-muted">Deal</span>
        {company ? (
          <>
            <span className="text-faint">|</span>
            <Link to={`/clients/${company.id}`} className="truncate text-[12.5px] text-muted hover:text-fg">
              {company.name}
            </Link>
          </>
        ) : null}
        <div className="ml-auto flex items-center gap-0.5">
          <Menu>
            <MenuTrigger asChild>
              <button aria-label="More" className="flex size-7 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-fg">
                <MoreHorizontal className="size-4" />
              </button>
            </MenuTrigger>
            <MenuContent align="end">
              <MenuItem
                onSelect={() => {
                  navigator.clipboard.writeText(`${location.origin}/pipeline?deal=${deal.id}`);
                  toast.success("Link copied");
                }}
              >
                <Copy />
                Copy link
              </MenuItem>
              <MenuItem
                onSelect={() => {
                  archive.mutate(deal.id);
                  onClose();
                  toast.success("Deal archived");
                }}
              >
                <Archive />
                Archive
              </MenuItem>
              {me?.role === "owner" ? (
                <>
                  <MenuSeparator />
                  <MenuItem
                    danger
                    onSelect={() => {
                      if (confirm(`Delete "${deal.title}" for good? This cannot be undone.`)) {
                        del.mutate({ collection: "deals", id: deal.id });
                        onClose();
                      }
                    }}
                  >
                    <Trash2 />
                    Delete for good
                  </MenuItem>
                </>
              ) : null}
            </MenuContent>
          </Menu>
          <SheetClose asChild>
            <button aria-label="Close" className="flex size-7 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-fg">
              <X className="size-4" />
            </button>
          </SheetClose>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="px-5 pt-5">
          <textarea
            value={title}
            rows={1}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => title.trim() && title !== deal.title && save({ title: title.trim() })}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                (e.target as HTMLTextAreaElement).blur();
              }
            }}
            className={cn("field-sizing-content w-full resize-none bg-transparent text-[19px] font-semibold leading-snug outline-none", deal.stage === "Lost" && "text-muted")}
          />
          {stale ? (
            <div className="mt-2 flex items-center gap-2 rounded-lg bg-warn-soft px-2.5 py-1.5 text-[12.5px] text-warn-ink">
              <Hourglass className="size-3.5 shrink-0" />
              No activity for {staleDays(deal, t)} days. Log a note or a call to keep it warm.
            </div>
          ) : null}
        </div>

        <div className="flex flex-col gap-0.5 px-5 py-4">
          <PropRow label="Stage">
            <StagePicker value={deal.stage} onChange={changeStage}>
              <FieldButton icon={<StageIcon stage={deal.stage} />}>{deal.stage}</FieldButton>
            </StagePicker>
          </PropRow>
          {pendingLost ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                confirmLost();
              }}
              className="my-1 ml-[104px] flex flex-col gap-2 rounded-xl border border-line bg-subtle p-2.5"
            >
              <label className="text-[12.5px] text-muted" htmlFor="lost-reason">
                Why was it lost? One sentence is enough.
              </label>
              <Input id="lost-reason" autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Budget moved to next year" />
              <div className="flex justify-end gap-2">
                <Button size="sm" variant="ghost" onClick={() => setPendingLost(false)}>
                  Cancel
                </Button>
                <Button size="sm" variant="primary" type="submit" disabled={!reason.trim()}>
                  Move to Lost
                </Button>
              </div>
            </form>
          ) : null}
          <PropRow label="Company">
            <div className="flex items-center gap-1">
              <CompanyField value={deal.companyId} onChange={(v) => save({ companyId: v })} />
              {deal.companyId ? (
                <Link to={`/clients/${deal.companyId}`} className="text-muted hover:text-fg" aria-label="Open company">
                  <ArrowUpRight className="size-3.5" />
                </Link>
              ) : null}
            </div>
          </PropRow>
          <PropRow label="Value">
            <div className="flex items-center gap-1 px-2">
              <span className="text-[13px] text-muted">€</span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                value={value}
                onChange={(e) => setValue(e.target.value)}
                onBlur={() => {
                  const v = value.trim() === "" ? null : Math.max(0, Math.round(Number(value)));
                  if (v !== deal.valueEur && !Number.isNaN(v)) save({ valueEur: v });
                }}
                onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                placeholder="0"
                className="tnum h-7 w-32 rounded-md bg-transparent px-1 text-[13px] outline-none [appearance:textfield] hover:bg-hover focus:bg-hover [&::-webkit-inner-spin-button]:appearance-none"
              />
            </div>
          </PropRow>
          <PropRow label="Offer">
            <input
              value={offer}
              onChange={(e) => setOffer(e.target.value)}
              onBlur={() => offer !== (deal.offer ?? "") && save({ offer: offer.trim() || null })}
              onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
              placeholder="For example KAS package"
              className="h-7 w-full rounded-md bg-transparent px-2 text-[13px] outline-none placeholder:text-faint hover:bg-hover focus:bg-hover"
            />
          </PropRow>
          <PropRow label="Owner">
            <MemberField value={deal.ownerId} onChange={(v) => save({ ownerId: v })} />
          </PropRow>
          <PropRow label="Close by">
            <DateField value={deal.expectedClose} onChange={(v) => save({ expectedClose: v })} overdueTone={false} placeholder="Expected close" />
          </PropRow>
          <div className="my-2 h-px bg-line" />
          <PropRow label="Next step">
            <input
              value={nextStep}
              onChange={(e) => setNextStep(e.target.value)}
              onBlur={() => nextStep !== (deal.nextStep ?? "") && save({ nextStep: nextStep.trim() || null })}
              onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
              placeholder="What happens next?"
              className="h-7 w-full rounded-md bg-transparent px-2 text-[13px] outline-none placeholder:text-faint hover:bg-hover focus:bg-hover"
            />
          </PropRow>
          <PropRow label="Due">
            <DateField
              value={deal.nextStepDue}
              onChange={(v) => save({ nextStepDue: v })}
              overdueTone={deal.stage !== "Won" && deal.stage !== "Lost"}
              icon={<Calendar />}
              placeholder="No due date"
            />
          </PropRow>
          {deal.stage === "Lost" ? (
            <PropRow label="Lost because">
              <input
                value={lostReason}
                onChange={(e) => setLostReason(e.target.value)}
                onBlur={() => lostReason.trim() && lostReason !== (deal.lostReason ?? "") && save({ lostReason: lostReason.trim() })}
                onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                className="h-7 w-full rounded-md bg-transparent px-2 text-[13px] text-fg-2 outline-none hover:bg-hover focus:bg-hover"
              />
            </PropRow>
          ) : null}
        </div>

        <section className="border-t border-line px-5 py-4">
          <div className="mb-1.5 flex items-center gap-2">
            <h4 className="text-[11.5px] font-semibold uppercase tracking-[0.06em] text-faint">Tasks</h4>
            {doneCount ? <span className="text-[11.5px] text-faint">{doneCount} done</span> : null}
            <Button size="xs" variant="ghost" className="ml-auto" onClick={() => ui.openQuickAdd({ dealId: deal.id, companyId: deal.companyId })}>
              <Plus />
              Add task
            </Button>
          </div>
          {dealTasks.length ? (
            <div className="-mx-2">
              <TaskList tasks={dealTasks} showCompany={false} dense />
            </div>
          ) : (
            <p className="py-1 text-[13px] text-muted">No open tasks on this deal.</p>
          )}
        </section>

        <section className="border-t border-line px-5 py-4">
          <h4 className="mb-2.5 text-[11.5px] font-semibold uppercase tracking-[0.06em] text-faint">Timeline</h4>
          <ActivityComposer links={{ dealId: deal.id, companyId: deal.companyId }} />
          <div className="mt-4">
            {detail.isLoading ? <Spinner /> : <Timeline items={detail.data?.activities ?? []} empty="Nothing logged on this deal yet. Calls, notes and stage changes appear here." />}
          </div>
        </section>

        <section className="border-t border-line px-5 py-4">
          <h4 className="mb-2.5 text-[11.5px] font-semibold uppercase tracking-[0.06em] text-faint">History</h4>
          <History entityType="deal" id={deal.id} />
        </section>
      </div>
    </>
  );
}

/** Create dialog used by the Pipeline page (?new=deal) and the + buttons on each column. */
export function NewDealDialog({
  open,
  onOpenChange,
  defaults,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  defaults?: { stage?: DealStage; companyId?: string | null };
  onCreated?: (d: Deal) => void;
}) {
  const { create } = useDealActions();
  const me = useMe().data?.member;
  const [title, setTitle] = useState("");
  const [companyId, setCompanyId] = useState<string | null>(null);
  const [stage, setStage] = useState<DealStage>("Lead");
  const [value, setValue] = useState("");
  const [ownerId, setOwnerId] = useState<string | null>(null);
  const [nextStep, setNextStep] = useState("");
  useEffect(() => {
    if (!open) return;
    setTitle("");
    setCompanyId(defaults?.companyId ?? null);
    setStage(defaults?.stage ?? "Lead");
    setValue("");
    setOwnerId(me?.id ?? null);
    setNextStep("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || create.isPending) return;
    const v = value.trim() ? Math.max(0, Math.round(Number(value))) : null;
    create.mutate(
      {
        title: title.trim(),
        companyId,
        stage,
        valueEur: v != null && !Number.isNaN(v) ? v : null,
        ownerId,
        nextStep: nextStep.trim() || null,
      },
      {
        onSuccess: (d) => {
          onOpenChange(false);
          toast.success("Deal added to the pipeline");
          onCreated?.(d);
        },
      },
    );
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="New deal" description="One opportunity with one company. You can log calls and add tasks next.">
        <form onSubmit={submit} className="flex flex-col gap-3 px-5 pb-5 pt-4">
          <Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Deal name, for example Recruiting game 2027" />
          <div className="-mx-2 flex flex-wrap items-center gap-0.5">
            <CompanyField value={companyId} onChange={setCompanyId} />
            <StagePicker value={stage} onChange={setStage}>
              <FieldButton icon={<StageIcon stage={stage} />}>{stage}</FieldButton>
            </StagePicker>
            <MemberField value={ownerId} onChange={setOwnerId} compact />
          </div>
          <div className="grid grid-cols-[140px_1fr] gap-2">
            <div className="relative">
              <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[13px] text-muted">€</span>
              <Input
                type="number"
                inputMode="numeric"
                min={0}
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder="Value"
                className="tnum pl-6 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
              />
            </div>
            <Input value={nextStep} onChange={(e) => setNextStep(e.target.value)} placeholder="Next step (optional)" />
          </div>
          <div className="flex items-center justify-end gap-2 pt-1">
            <DialogClose asChild>
              <Button size="sm" variant="ghost">
                Cancel
              </Button>
            </DialogClose>
            <Button size="sm" variant="primary" type="submit" disabled={!title.trim() || create.isPending}>
              Create deal
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Small dialog that asks for a one-sentence reason before a deal moves to Lost. */
export function LostReasonDialog({ deal, onCancel, onConfirm }: { deal: Deal | null; onCancel: () => void; onConfirm: (reason: string) => void }) {
  const [reason, setReason] = useState("");
  // Keep the last deal while the dialog animates out, so its text does not flash away.
  const [shown, setShown] = useState<Deal | null>(deal);
  useEffect(() => {
    if (!deal) return;
    setShown(deal);
    setReason("");
  }, [deal]);
  return (
    <Dialog open={!!deal} onOpenChange={(o) => !o && onCancel()}>
      <DialogContent title="Why was it lost?" description={shown ? `${shown.title}. One sentence is enough, it helps the next pitch.` : undefined} className="max-w-md">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (reason.trim()) onConfirm(reason.trim());
          }}
          className="flex flex-col gap-3 px-5 pb-5 pt-4"
        >
          <Input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Budget moved to next year" />
          <div className="flex justify-end gap-2">
            <DialogClose asChild>
              <Button size="sm" variant="ghost">
                Cancel
              </Button>
            </DialogClose>
            <Button size="sm" variant="primary" type="submit" disabled={!reason.trim()}>
              Move to Lost
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
