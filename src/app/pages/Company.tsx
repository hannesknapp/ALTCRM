import { useEffect, useRef, useState, type DragEvent, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Archive,
  Briefcase,
  Building2,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FileText,
  LayoutGrid,
  Mail,
  MoreHorizontal,
  Phone,
  Plus,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { COMPANY_STATUSES, type CompanyStatus, type Contact, type Deal, type Project } from "@shared/types";
import { formatEur, isOpenDeal } from "@shared/overview";
import { ago, cn, dueLabel, formatBytes, initials, isOverdue, shortDate } from "@/lib/utils";
import { api, ApiError } from "@/lib/api";
import { ui } from "@/lib/store";
import {
  invalidateAll,
  useActivities,
  useAttachments,
  useCompany,
  useCompanyActions,
  useContactActions,
  useDealActions,
  useHardDelete,
  useMe,
  useMembers,
  useUpload,
  type CompanyDetail,
} from "@/lib/queries";
import { PageHeader } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { InlineInput, Input, Textarea } from "@/components/ui/input";
import { Dialog, DialogContent, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, Tip } from "@/components/ui/overlay";
import { Avatar, Card, EmptyState, Pill, SectionTitle, Spinner } from "@/components/ui/misc";
import { Combo } from "@/components/ui/combo";
import { ActivityComposer, History, Timeline } from "@/components/Timeline";
import { TaskList } from "@/components/TaskRow";
import { COMPANY_STATUS_LABEL, CompanyInitial, CompanyStatusPill, Labeled, websiteHref, websiteLabel } from "./Clients";
import { ProjectStatusPill } from "./Projects";

export default function CompanyPage() {
  const { id } = useParams();
  const company = useCompany(id);
  const err = company.error as ApiError | null;

  if (company.isLoading)
    return (
      <div>
        <PageHeader title={<Crumb />} />
        <div className="flex justify-center py-20">
          <Spinner />
        </div>
      </div>
    );
  if (err || !company.data)
    return (
      <div>
        <PageHeader title={<Crumb />} />
        <EmptyState
          className="py-20"
          icon={<Building2 />}
          title={err?.status === 404 ? "This company was archived or does not exist." : (err?.message ?? "Could not load this company.")}
          action={
            <Link to="/clients" className="text-[13px] font-medium underline underline-offset-4">
              Back to clients
            </Link>
          }
        />
      </div>
    );
  return <CompanyView c={company.data} />;
}

function Crumb({ name }: { name?: string }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <Link to="/clients" className="text-muted hover:text-fg">
        Clients
      </Link>
      {name ? (
        <>
          <ChevronRight className="size-3.5 shrink-0 text-faint" />
          <span className="truncate">{name}</span>
        </>
      ) : null}
    </span>
  );
}

function CompanyView({ c }: { c: CompanyDetail }) {
  const { update, archive } = useCompanyActions();
  const del = useHardDelete();
  const me = useMe().data?.member;
  const navigate = useNavigate();
  const timeline = useActivities({ companyId: c.id, limit: 200 });
  const save = (patch: Parameters<typeof update.mutate>[0]["patch"]) => update.mutate({ id: c.id, patch });

  const openDeals = c.deals.filter(isOpenDeal);
  const pipelineValue = openDeals.reduce((s, d) => s + (d.valueEur ?? 0), 0);
  const lastContact = (timeline.data ?? c.activities).find((a) => a.type === "call" || a.type === "email" || a.type === "meeting");

  return (
    <div>
      <PageHeader
        title={<Crumb name={c.name} />}
        actions={
          <Menu>
            <MenuTrigger asChild>
              <Button size="icon" variant="ghost" aria-label="More">
                <MoreHorizontal />
              </Button>
            </MenuTrigger>
            <MenuContent align="end">
              <MenuItem
                onSelect={() => {
                  navigator.clipboard.writeText(`${location.origin}/clients/${c.id}`);
                  toast.success("Link copied");
                }}
              >
                <Copy />
                Copy link
              </MenuItem>
              <MenuItem
                onSelect={() =>
                  archive.mutate(c.id, {
                    onSuccess: () => {
                      toast.success(`${c.name} archived`);
                      navigate("/clients");
                    },
                  })
                }
              >
                <Archive />
                Archive company
              </MenuItem>
              {me?.role === "owner" ? (
                <>
                  <MenuSeparator />
                  <MenuItem
                    danger
                    onSelect={() => {
                      if (confirm(`Delete ${c.name} for good? Contacts, deals and the timeline stay but lose their company. This cannot be undone.`)) {
                        del.mutate({ collection: "companies", id: c.id }, { onSuccess: () => navigate("/clients") });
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
        }
      />

      <div className="mx-auto max-w-[1180px] px-4 pb-16 pt-6 md:px-6">
        {/* Header with key facts */}
        <div className="flex items-start gap-3.5">
          <CompanyInitial name={c.name} size={44} />
          <div className="min-w-0 flex-1">
            <NameInput value={c.name} onSave={(name) => save({ name })} className="font-display text-[22px] font-semibold leading-tight sm:text-[26px]" />
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-muted sm:gap-x-1">
              <Combo
                value={c.status}
                onChange={(s) => s && save({ status: s as CompanyStatus })}
                options={COMPANY_STATUSES.map((s) => ({ value: s, label: COMPANY_STATUS_LABEL[s] }))}
                width={200}
              >
                <button className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-line-strong">
                  <CompanyStatusPill status={c.status} className="cursor-default hover:brightness-95" />
                </button>
              </Combo>
              {c.website ? (
                <a href={websiteHref(c.website)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-fg sm:ml-1.5">
                  {websiteLabel(c.website)}
                  <ExternalLink className="size-3" />
                </a>
              ) : null}
              {[c.industry, c.size ? `${c.size} people` : null].filter(Boolean).map((x) => (
                <span key={x} className="sm:before:mx-1.5 before:text-faint sm:before:content-['|']">
                  {x}
                </span>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-4">
          <Stat label="Open pipeline" value={pipelineValue ? formatEur(pipelineValue) : "None"} sub={openDeals.length ? `${openDeals.length} ${openDeals.length === 1 ? "deal" : "deals"}` : undefined} />
          <Stat label="Last contact" value={lastContact ? ago(lastContact.occurredAt) : "Never"} sub={lastContact ? lastContact.type : undefined} />
          <Stat label="Open tasks" value={String(c.openTasks.length)} sub={c.openTasks.some((t) => isOverdue(t.dueDate)) ? "some overdue" : undefined} danger={c.openTasks.some((t) => isOverdue(t.dueDate))} />
          <Stat label="Contacts" value={String(c.contacts.length)} sub={c.source ? `via ${c.source}` : undefined} />
        </div>

        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          {/* Main column: facts, notes and the timeline */}
          <div className="flex min-w-0 flex-col gap-6">
            <Card className="@container p-4">
              <div className="grid gap-x-6 gap-y-1 @lg:grid-cols-2">
                <Fact label="Website" value={c.website} placeholder="Add website" onSave={(v) => save({ website: v })} />
                <Fact label="Industry" value={c.industry} placeholder="Add industry" onSave={(v) => save({ industry: v })} />
                <Fact label="Size" value={c.size} placeholder="e.g. 200-500" onSave={(v) => save({ size: v })} />
                <Fact label="Source" value={c.source} placeholder="Referral, LinkedIn..." onSave={(v) => save({ source: v })} />
              </div>
              <div className="mt-3">
                <NotesField value={c.notes} onSave={(v) => save({ notes: v })} />
              </div>
            </Card>

            <section>
              <SectionTitle>Timeline</SectionTitle>
              <div className="mt-1 flex flex-col gap-5">
                <ActivityComposer links={{ companyId: c.id }} />
                {timeline.isLoading ? (
                  <Spinner className="mx-auto" />
                ) : (
                  <Timeline items={timeline.data ?? c.activities} empty="Nothing logged yet. Log the first note, call or meeting above." />
                )}
              </div>
            </section>

            <section className="border-t border-line pt-4">
              <h4 className="mb-2.5 px-1 text-[11.5px] font-semibold uppercase tracking-[0.06em] text-faint">History</h4>
              <div className="px-1">
                <History entityType="company" id={c.id} />
              </div>
            </section>
          </div>

          {/* Side column: first on phones, where calling or mailing a contact matters most */}
          <div className="order-first flex min-w-0 flex-col gap-4 lg:order-none">
            <ContactsSection companyId={c.id} contacts={c.contacts} />
            <DealsSection companyId={c.id} deals={c.deals} />
            <ProjectsSection projects={c.projects} />
            <Side
              title="Open tasks"
              count={c.openTasks.length}
              action={
                <Button size="xs" variant="ghost" onClick={() => ui.openQuickAdd({ companyId: c.id })}>
                  <Plus />
                  Add task
                </Button>
              }
            >
              {c.openTasks.length ? (
                <div className="p-1">
                  <TaskList tasks={c.openTasks} dense showCompany={false} />
                </div>
              ) : (
                <SideEmpty>No open tasks. Add the next thing we owe {c.name}.</SideEmpty>
              )}
            </Side>
            <FilesSection entityType="company" entityId={c.id} />
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------- Small building blocks ---------- */

function Stat({ label, value, sub, danger }: { label: string; value: string; sub?: string; danger?: boolean }) {
  return (
    <div className="bg-panel px-4 py-3">
      <div className="text-[11.5px] font-medium text-muted">{label}</div>
      <div className="tnum mt-0.5 truncate text-[17px] font-semibold">{value}</div>
      {sub ? <div className={cn("truncate text-[12px]", danger ? "text-danger-ink" : "text-faint")}>{sub}</div> : <div className="text-[12px]">&nbsp;</div>}
    </div>
  );
}

export function NameInput({ value, onSave, className }: { value: string; onSave: (v: string) => void; className?: string }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <InlineInput
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => (v.trim() && v.trim() !== value ? onSave(v.trim()) : setV(value))}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") {
          setV(value);
          (e.target as HTMLInputElement).blur();
        }
      }}
      className={className}
    />
  );
}

function Fact({ label, value, placeholder, onSave }: { label: string; value: string | null; placeholder: string; onSave: (v: string | null) => void }) {
  const [v, setV] = useState(value ?? "");
  useEffect(() => setV(value ?? ""), [value]);
  return (
    <label className="flex h-8 items-center gap-2">
      <span className="w-20 shrink-0 text-[12.5px] text-muted">{label}</span>
      <InlineInput
        value={v}
        placeholder={placeholder}
        onChange={(e) => setV(e.target.value)}
        onBlur={() => v.trim() !== (value ?? "") && onSave(v.trim() || null)}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        className="h-7 text-[13px]"
      />
    </label>
  );
}

export function NotesField({ value, onSave, placeholder = "Notes: what they care about, who decides, budget..." }: { value: string | null; onSave: (v: string | null) => void; placeholder?: string }) {
  const [v, setV] = useState(value ?? "");
  useEffect(() => setV(value ?? ""), [value]);
  // Re-fit the height when the column width changes or fonts finish loading.
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight + 2}px`;
    };
    let width = 0;
    const ro = new ResizeObserver(() => {
      if (el.clientWidth === width) return;
      width = el.clientWidth;
      fit();
    });
    ro.observe(el);
    document.fonts?.ready.then(fit);
    return () => ro.disconnect();
  }, []);
  return (
    <Textarea
      ref={ref}
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => v !== (value ?? "") && onSave(v.trim() ? v : null)}
      minRows={2}
      placeholder={placeholder}
      className="overflow-hidden border-transparent bg-subtle shadow-none hover:border-line"
    />
  );
}

function Side({ title, count, action, children }: { title: string; count?: number; action?: ReactNode; children: ReactNode }) {
  return (
    <Card className="overflow-hidden">
      <div className="flex h-10 items-center gap-2 border-b border-line pl-3.5 pr-2">
        <h3 className="text-[12.5px] font-semibold">{title}</h3>
        {count !== undefined ? <span className="tnum text-[12px] text-faint">{count}</span> : null}
        <div className="ml-auto">{action}</div>
      </div>
      {children}
    </Card>
  );
}

function SideEmpty({ children }: { children: ReactNode }) {
  return <p className="px-3.5 py-4 text-[12.5px] text-muted">{children}</p>;
}

function LinkedInIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M4.98 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM3 9.75h4v11H3v-11zm6.5 0h3.8v1.5h.05c.53-.95 1.83-1.95 3.77-1.95 4.03 0 4.78 2.55 4.78 5.87v5.58h-4v-4.95c0-1.18-.02-2.7-1.72-2.7-1.72 0-1.98 1.3-1.98 2.62v5.03h-4v-11z" />
    </svg>
  );
}

const iconLink = "flex size-6 items-center justify-center rounded-md text-faint hover:bg-hover hover:text-fg";

/* ---------- Contacts ---------- */

function ContactsSection({ companyId, contacts }: { companyId: string; contacts: Contact[] }) {
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Contact | null>(null);
  return (
    <Side
      title="Contacts"
      count={contacts.length}
      action={
        <Button size="xs" variant="ghost" onClick={() => setAdding((a) => !a)}>
          {adding ? <X /> : <Plus />}
          {adding ? "Cancel" : "Add"}
        </Button>
      }
    >
      {adding ? <AddContact companyId={companyId} onDone={() => setAdding(false)} /> : null}
      {contacts.length ? (
        <div className="flex flex-col p-1">
          {contacts.map((p) => (
            <div
              key={p.id}
              role="button"
              tabIndex={0}
              onClick={() => setEditing(p)}
              onKeyDown={(e) => e.key === "Enter" && setEditing(p)}
              className="group flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 outline-none hover:bg-hover focus-visible:bg-hover"
            >
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-subtle text-[10.5px] font-semibold text-fg-2">{initials(p.name)}</span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-medium">{p.name}</div>
                <div className="truncate text-[12px] text-muted">{p.role ?? p.email ?? "No role yet"}</div>
              </div>
              <div className="flex shrink-0 items-center" onClick={(e) => e.stopPropagation()}>
                {p.email ? (
                  <Tip content={p.email}>
                    <a href={`mailto:${p.email}`} className={iconLink} aria-label={`Email ${p.name}`}>
                      <Mail className="size-3.5" />
                    </a>
                  </Tip>
                ) : null}
                {p.phone ? (
                  <Tip content={p.phone}>
                    <a href={`tel:${p.phone.replace(/\s/g, "")}`} className={iconLink} aria-label={`Call ${p.name}`}>
                      <Phone className="size-3.5" />
                    </a>
                  </Tip>
                ) : null}
                {p.linkedin ? (
                  <Tip content="LinkedIn">
                    <a href={websiteHref(p.linkedin)} target="_blank" rel="noreferrer" className={iconLink} aria-label={`${p.name} on LinkedIn`}>
                      <LinkedInIcon className="size-3.5" />
                    </a>
                  </Tip>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      ) : !adding ? (
        <SideEmpty>
          No contacts yet.{" "}
          <button onClick={() => setAdding(true)} className="font-medium text-fg underline underline-offset-4">
            Add the person we talk to
          </button>
        </SideEmpty>
      ) : null}
      <ContactDialog contact={editing} onClose={() => setEditing(null)} />
    </Side>
  );
}

function AddContact({ companyId, onDone }: { companyId: string; onDone: () => void }) {
  const { create } = useContactActions();
  const [v, setV] = useState({ name: "", role: "", email: "" });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!v.name.trim()) return;
    create.mutate(
      { companyId, name: v.name.trim(), role: v.role.trim() || null, email: v.email.trim() || null },
      {
        onSuccess: () => {
          toast.success(`Added ${v.name.trim()}`);
          onDone();
        },
      },
    );
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-2 border-b border-line bg-subtle/50 p-3">
      <Input autoFocus value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} placeholder="Name" />
      <div className="grid grid-cols-2 gap-2">
        <Input value={v.role} onChange={(e) => setV({ ...v, role: e.target.value })} placeholder="Role" />
        <Input value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} placeholder="Email" type="email" />
      </div>
      <div className="flex justify-end">
        <Button size="sm" variant="primary" type="submit" disabled={!v.name.trim() || create.isPending}>
          Add contact
        </Button>
      </div>
    </form>
  );
}

function ContactDialog({ contact, onClose }: { contact: Contact | null; onClose: () => void }) {
  const { update, archive } = useContactActions();
  const [v, setV] = useState({ name: "", role: "", email: "", phone: "", linkedin: "" });
  useEffect(() => {
    if (contact) setV({ name: contact.name, role: contact.role ?? "", email: contact.email ?? "", phone: contact.phone ?? "", linkedin: contact.linkedin ?? "" });
  }, [contact]);
  if (!contact) return null;
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((x) => ({ ...x, [k]: e.target.value }));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!v.name.trim()) return;
    update.mutate(
      {
        id: contact.id,
        patch: { name: v.name.trim(), role: v.role.trim() || null, email: v.email.trim() || null, phone: v.phone.trim() || null, linkedin: v.linkedin.trim() || null },
      },
      { onSuccess: onClose },
    );
  };
  return (
    <Dialog open={!!contact} onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={contact.name} description={contact.lastContactedAt ? `Last contacted ${shortDate(contact.lastContactedAt)}` : "Edit contact details"}>
        <form onSubmit={submit} className="flex flex-col gap-3 px-5 pb-5 pt-4">
          <div className="grid grid-cols-2 gap-3">
            <Labeled label="Name">
              <Input value={v.name} onChange={set("name")} />
            </Labeled>
            <Labeled label="Role">
              <Input value={v.role} onChange={set("role")} placeholder="Head of HR" />
            </Labeled>
            <Labeled label="Email">
              <Input value={v.email} onChange={set("email")} type="email" />
            </Labeled>
            <Labeled label="Phone">
              <Input value={v.phone} onChange={set("phone")} />
            </Labeled>
          </div>
          <Labeled label="LinkedIn">
            <Input value={v.linkedin} onChange={set("linkedin")} placeholder="linkedin.com/in/..." />
          </Labeled>
          <div className="mt-2 flex items-center gap-2">
            <Button
              size="sm"
              variant="danger-ghost"
              onClick={() =>
                archive.mutate(contact.id, {
                  onSuccess: () => {
                    toast.success(`${contact.name} archived`);
                    onClose();
                  },
                })
              }
            >
              <Archive />
              Archive
            </Button>
            <div className="ml-auto flex gap-2">
              <Button size="sm" variant="ghost" onClick={onClose}>
                Cancel
              </Button>
              <Button size="sm" variant="primary" type="submit" disabled={!v.name.trim() || update.isPending}>
                Save
              </Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ---------- Deals ---------- */

export function DealStagePill({ stage }: { stage: Deal["stage"] }) {
  if (stage === "Won") return <Pill tone="accent">Won</Pill>;
  if (stage === "Lost") return <Pill tone="outline" className="text-faint">Lost</Pill>;
  return <Pill>{stage}</Pill>;
}

function DealsSection({ companyId, deals }: { companyId: string; deals: Deal[] }) {
  const [params, setParams] = useSearchParams();
  const members = useMembers();
  const [adding, setAdding] = useState(false);
  const open = (id: string) => {
    const next = new URLSearchParams(params);
    next.delete("task");
    next.delete("post");
    next.set("deal", id);
    setParams(next);
  };
  const sorted = [...deals].sort((a, b) => Number(!isOpenDeal(a)) - Number(!isOpenDeal(b)) || b.updatedAt.localeCompare(a.updatedAt));
  return (
    <Side
      title="Deals"
      count={deals.length}
      action={
        <Button size="xs" variant="ghost" onClick={() => setAdding((a) => !a)}>
          {adding ? <X /> : <Plus />}
          {adding ? "Cancel" : "New deal"}
        </Button>
      }
    >
      {adding ? <AddDeal companyId={companyId} onDone={() => setAdding(false)} /> : null}
      {sorted.length ? (
        <div className="flex flex-col p-1">
          {sorted.map((d) => {
            const owner = members.find((m) => m.id === d.ownerId);
            const overdue = isOpenDeal(d) && isOverdue(d.nextStepDue);
            return (
              <button key={d.id} onClick={() => open(d.id)} className={cn("flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left hover:bg-hover", !isOpenDeal(d) && "opacity-70")}>
                <LayoutGrid className="size-3.5 shrink-0 text-faint" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-medium">{d.title}</div>
                  <div className={cn("truncate text-[12px]", overdue ? "text-danger-ink" : "text-muted")}>
                    {d.nextStep ? `${d.nextStep}${d.nextStepDue ? ` | ${dueLabel(d.nextStepDue)}` : ""}` : d.offer ?? "No next step"}
                  </div>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-0.5">
                  <DealStagePill stage={d.stage} />
                  {d.valueEur ? <span className="tnum text-[11.5px] text-muted">{formatEur(d.valueEur, true)}</span> : null}
                </div>
                <Avatar member={owner} size={18} />
              </button>
            );
          })}
        </div>
      ) : !adding ? (
        <SideEmpty>No deals yet. Start one when there is a real opportunity.</SideEmpty>
      ) : null}
    </Side>
  );
}

function AddDeal({ companyId, onDone }: { companyId: string; onDone: () => void }) {
  const { create } = useDealActions();
  const [title, setTitle] = useState("");
  const [value, setValue] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const n = Number(value.replace(/[^\d]/g, ""));
    create.mutate(
      { companyId, title: title.trim(), valueEur: value && Number.isFinite(n) ? n : null },
      {
        onSuccess: () => {
          toast.success("Deal added to the pipeline");
          onDone();
        },
      },
    );
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-2 border-b border-line bg-subtle/50 p-3">
      <Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Deal name, e.g. Recruiting game 2027" />
      <div className="flex gap-2">
        <div className="relative flex-1">
          <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[13px] text-faint">€</span>
          <Input value={value} onChange={(e) => setValue(e.target.value)} placeholder="Value" inputMode="numeric" className="pl-6" />
        </div>
        <Button size="md" variant="primary" type="submit" disabled={!title.trim() || create.isPending}>
          Add deal
        </Button>
      </div>
    </form>
  );
}

/* ---------- Projects ---------- */

function ProjectsSection({ projects }: { projects: Project[] }) {
  if (!projects.length) return null;
  return (
    <Side title="Projects" count={projects.length}>
      <div className="flex flex-col p-1">
        {projects.map((p) => (
          <Link key={p.id} to={`/projects/${p.id}`} className="flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 hover:bg-hover">
            <Briefcase className="size-3.5 shrink-0 text-faint" />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13px] font-medium">{p.name}</div>
              {p.deadline ? (
                <div className={cn("text-[12px]", p.status !== "delivered" && isOverdue(p.deadline) ? "text-danger-ink" : "text-muted")}>Deadline {shortDate(p.deadline)}</div>
              ) : null}
            </div>
            <ProjectStatusPill status={p.status} />
          </Link>
        ))}
      </div>
    </Side>
  );
}

/* ---------- Files ---------- */

export function FilesSection({ entityType, entityId }: { entityType: "company" | "project" | "deal"; entityId: string }) {
  const files = useAttachments(entityType, entityId);
  const upload = useUpload();
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const send = (list: FileList | null) => {
    if (!list) return;
    for (const file of Array.from(list)) upload.mutate({ file, entityType, entityId });
  };
  const remove = async (id: string, name: string) => {
    try {
      await api.post(`/attachments/${id}/archive`);
      toast.success(`Removed ${name}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not remove the file");
    }
    invalidateAll(qc);
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDrag(false);
    send(e.dataTransfer.files);
  };
  const items = files.data ?? [];
  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={onDrop}
      className={cn("rounded-2xl transition-shadow", drag && "ring-2 ring-accent-ink ring-offset-2 ring-offset-bg")}
    >
      <Side
        title="Files"
        count={items.length}
        action={
          <Button size="xs" variant="ghost" onClick={() => input.current?.click()} disabled={upload.isPending}>
            {upload.isPending ? <Spinner className="size-3" /> : <Upload />}
            Upload
          </Button>
        }
      >
        <input ref={input} type="file" multiple className="hidden" onChange={(e) => (send(e.target.files), (e.target.value = ""))} />
        {items.length ? (
          <div className="flex flex-col p-1">
            {items.map((a) => (
              <div key={a.id} className="group flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 hover:bg-hover">
                <FileText className="size-4 shrink-0 text-faint" />
                <a href={`/api/attachments/${a.id}/download`} className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-medium">{a.fileName}</div>
                  <div className="text-[12px] text-muted">
                    {formatBytes(a.size)}
                    {a.size ? " | " : ""}
                    {ago(a.createdAt)}
                  </div>
                </a>
                <Tip content="Download">
                  <a href={`/api/attachments/${a.id}/download`} className={cn(iconLink, "opacity-0 group-hover:opacity-100")} aria-label={`Download ${a.fileName}`}>
                    <Download className="size-3.5" />
                  </a>
                </Tip>
                <Tip content="Remove">
                  <button onClick={() => remove(a.id, a.fileName)} className={cn(iconLink, "opacity-0 group-hover:opacity-100")} aria-label={`Remove ${a.fileName}`}>
                    <X className="size-3.5" />
                  </button>
                </Tip>
              </div>
            ))}
          </div>
        ) : (
          <button onClick={() => input.current?.click()} className="m-2 flex w-[calc(100%-16px)] flex-col items-center gap-1.5 rounded-xl border border-dashed border-line-strong px-3 py-5 text-[12.5px] text-muted hover:border-muted hover:text-fg">
            <Upload className="size-4" />
            Drop a pitch deck or brief here, or click to upload
          </button>
        )}
      </Side>
    </div>
  );
}

