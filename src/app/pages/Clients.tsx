import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { Building2, Plus, Search } from "lucide-react";
import { COMPANY_STATUSES, type CompanyStatus } from "@shared/types";
import { formatEur } from "@shared/overview";
import { ago, cn } from "@/lib/utils";
import { useCompanies, useCompanyActions, type CompanyRow } from "@/lib/queries";
import { PageHeader } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent } from "@/components/ui/overlay";
import { EmptyState, Pill, Segmented, Skeleton } from "@/components/ui/misc";
import { Combo } from "@/components/ui/combo";
import { FieldButton } from "@/components/fields";

export const COMPANY_STATUS_LABEL: Record<CompanyStatus, string> = {
  lead: "Lead",
  "active client": "Active client",
  "past client": "Past client",
  "not a fit": "Not a fit",
};

export function CompanyStatusPill({ status, className }: { status: CompanyStatus; className?: string }) {
  if (status === "active client") return <Pill tone="accent" className={className}>{COMPANY_STATUS_LABEL[status]}</Pill>;
  if (status === "past client") return <Pill tone="outline" className={className}>{COMPANY_STATUS_LABEL[status]}</Pill>;
  if (status === "not a fit") return <Pill tone="neutral" className={cn("text-faint", className)}>{COMPANY_STATUS_LABEL[status]}</Pill>;
  return <Pill tone="neutral" className={className}>{COMPANY_STATUS_LABEL[status]}</Pill>;
}

export function CompanyInitial({ name, size = 22 }: { name: string; size?: number }) {
  return (
    <span
      style={{ width: size, height: size, fontSize: Math.round(size * 0.5) }}
      className="inline-flex shrink-0 select-none items-center justify-center rounded-md border border-line bg-subtle font-semibold leading-none text-fg-2"
    >
      {name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}

export function websiteHref(w: string) {
  return /^https?:\/\//i.test(w) ? w : `https://${w}`;
}
export function websiteLabel(w: string) {
  return w.replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/$/, "");
}

type Filter = "all" | CompanyStatus;
const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "lead", label: "Leads" },
  { value: "active client", label: "Clients" },
  { value: "past client", label: "Past" },
  { value: "not a fit", label: "Not a fit" },
];

export default function ClientsPage() {
  const { data, isLoading } = useCompanies();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (params.get("new") === "company") {
      setCreating(true);
      const next = new URLSearchParams(params);
      next.delete("new");
      setParams(next, { replace: true });
    }
  }, [params, setParams]);

  const companies = data ?? [];
  const counts = useMemo(() => {
    const c: Record<string, number> = { all: companies.length };
    for (const s of COMPANY_STATUSES) c[s] = companies.filter((x) => x.status === s).length;
    return c;
  }, [companies]);

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    return companies
      .filter((c) => filter === "all" || c.status === filter)
      .filter((c) => !term || [c.name, c.website, c.industry, c.source].some((v) => v?.toLowerCase().includes(term)))
      .sort((a, b) => statusRank(a.status) - statusRank(b.status) || a.name.localeCompare(b.name));
  }, [companies, filter, q]);

  return (
    <div>
      <PageHeader
        title="Clients"
        subtitle={isLoading ? " " : `${counts["active client"] ?? 0} active clients | ${counts.lead ?? 0} leads`}
        actions={
          <Button variant="primary" size="sm" onClick={() => setCreating(true)}>
            <Plus />
            New company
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
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter by name, industry..." className="h-7 pl-8" />
          </div>
        </div>
      </PageHeader>

      <div className="px-2 pb-10 pt-2 md:px-4">
        <div className="hidden h-8 items-center gap-4 border-b border-line px-3 text-[11.5px] font-medium uppercase tracking-[0.05em] text-faint md:flex">
          <span className="flex-1">Company</span>
          <span className="w-28">Status</span>
          <span className="w-28 text-right">Open deals</span>
          <span className="hidden w-14 text-right lg:block">Tasks</span>
          <span className="hidden w-24 text-right lg:block">Last contact</span>
          <span className="hidden w-40 xl:block">Website</span>
        </div>

        {isLoading ? (
          <div className="flex flex-col gap-2 p-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-8" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          companies.length === 0 ? (
            <EmptyState
              icon={<Building2 />}
              title="Add the first company you are talking to. Deals, contacts and the timeline all hang off it."
              action={
                <Button size="sm" variant="primary" onClick={() => setCreating(true)}>
                  <Plus />
                  New company
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={<Search />}
              title="No company matches this filter."
              action={
                <Button size="sm" onClick={() => (setFilter("all"), setQ(""))}>
                  Clear filter
                </Button>
              }
            />
          )
        ) : (
          <div className="flex flex-col">
            {rows.map((c) => (
              <ClientRow key={c.id} c={c} onOpen={() => navigate(`/clients/${c.id}`)} />
            ))}
          </div>
        )}
      </div>

      <NewCompanyDialog open={creating} onOpenChange={setCreating} />
    </div>
  );
}

function statusRank(s: CompanyStatus) {
  return s === "active client" ? 0 : s === "lead" ? 1 : s === "past client" ? 2 : 3;
}

function ClientRow({ c, onOpen }: { c: CompanyRow; onOpen: () => void }) {
  const muted = c.status === "not a fit";
  const dealsPart = c.openDeals ? `${c.openDeals} ${c.openDeals === 1 ? "deal" : "deals"} | ${formatEur(c.openDealValue, true)}` : null;
  const rest = [c.openTasks ? `${c.openTasks} open ${c.openTasks === 1 ? "task" : "tasks"}` : null, c.lastContactAt ? `contacted ${ago(c.lastContactAt)}` : null].filter(Boolean);
  const meta = [dealsPart, ...rest].filter(Boolean);
  return (
    <div
      role="link"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => e.key === "Enter" && onOpen()}
      className={cn(
        "group flex min-h-11 items-center gap-4 rounded-lg border-b border-line/60 px-3 py-2 outline-none transition-colors last:border-b-0 hover:bg-hover focus-visible:bg-hover md:py-0",
        muted && "opacity-60 hover:opacity-100",
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <CompanyInitial name={c.name} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="max-w-full shrink-0 truncate text-[13.5px] font-medium">{c.name}</span>
            {c.industry ? <span className="hidden min-w-0 truncate text-[12px] text-faint sm:inline">{c.industry}</span> : null}
          </div>
          {meta.length ? <p className="truncate text-[12px] text-muted md:hidden">{meta.join(" | ")}</p> : null}
          {rest.length ? <p className="hidden truncate text-[12px] text-muted md:block lg:hidden">{rest.join(" | ")}</p> : null}
        </div>
        <CompanyStatusPill status={c.status} className="md:hidden" />
      </div>
      <span className="hidden w-28 md:block">
        <CompanyStatusPill status={c.status} />
      </span>
      <span className="tnum hidden w-28 text-right text-[13px] md:block">
        {c.openDeals ? (
          <>
            <span className="text-fg-2">{c.openDeals}</span>
            <span className="text-faint"> | </span>
            <span className="font-medium">{formatEur(c.openDealValue, true)}</span>
          </>
        ) : (
          <span className="text-faint">0</span>
        )}
      </span>
      <span className={cn("tnum hidden w-14 text-right text-[13px] lg:block", c.openTasks ? "text-fg-2" : "text-faint")}>{c.openTasks}</span>
      <span className="tnum hidden w-24 text-right text-[12.5px] text-muted lg:block">{c.lastContactAt ? ago(c.lastContactAt) : <span className="text-faint">Never</span>}</span>
      <span className="hidden w-40 truncate text-[12.5px] xl:block">
        {c.website ? (
          <a
            href={websiteHref(c.website)}
            target="_blank"
            rel="noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="text-muted underline-offset-4 hover:text-fg hover:underline"
          >
            {websiteLabel(c.website)}
          </a>
        ) : (
          <span className="text-faint">No website</span>
        )}
      </span>
    </div>
  );
}

export function NewCompanyDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { create } = useCompanyActions();
  const navigate = useNavigate();
  const empty = { name: "", website: "", industry: "", size: "", source: "", status: "lead" as CompanyStatus };
  const [v, setV] = useState(empty);
  useEffect(() => {
    if (open) setV(empty);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((x) => ({ ...x, [k]: e.target.value }));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!v.name.trim()) return;
    create.mutate(
      {
        name: v.name.trim(),
        website: v.website.trim() || null,
        industry: v.industry.trim() || null,
        size: v.size.trim() || null,
        source: v.source.trim() || null,
        status: v.status,
      },
      {
        onSuccess: (c) => {
          onOpenChange(false);
          navigate(`/clients/${c.id}`);
        },
      },
    );
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="New company" description="A lead or a client. You can add contacts and deals next.">
        <form onSubmit={submit} className="flex flex-col gap-3 px-5 pb-5 pt-4">
          <Labeled label="Name">
            <Input autoFocus value={v.name} onChange={set("name")} placeholder="Storck" />
          </Labeled>
          <div className="grid grid-cols-2 gap-3">
            <Labeled label="Website">
              <Input value={v.website} onChange={set("website")} placeholder="storck.com" />
            </Labeled>
            <Labeled label="Industry">
              <Input value={v.industry} onChange={set("industry")} placeholder="Confectionery" />
            </Labeled>
            <Labeled label="Size">
              <Input value={v.size} onChange={set("size")} placeholder="200-500" />
            </Labeled>
            <Labeled label="Source">
              <Input value={v.source} onChange={set("source")} placeholder="Referral, LinkedIn..." />
            </Labeled>
          </div>
          <Labeled label="Status">
            <Combo
              value={v.status}
              onChange={(s) => s && setV((x) => ({ ...x, status: s as CompanyStatus }))}
              options={COMPANY_STATUSES.map((s) => ({ value: s, label: COMPANY_STATUS_LABEL[s] }))}
              width={200}
            >
              <FieldButton className="-ml-2">
                <CompanyStatusPill status={v.status} />
              </FieldButton>
            </Combo>
          </Labeled>
          <div className="mt-2 flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button size="sm" variant="primary" type="submit" disabled={!v.name.trim() || create.isPending}>
              Add company
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function Labeled({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[12px] font-medium text-muted">{label}</span>
      {children}
    </label>
  );
}
