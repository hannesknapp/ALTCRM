import { useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { toast } from "sonner";
import { Archive, Briefcase, Building2, CalendarClock, CalendarDays, ChevronRight, CircleDot, Copy, LayoutGrid, MoreHorizontal, Plus, Trash2 } from "lucide-react";
import { PROJECT_STATUSES, type ProjectStatus } from "@shared/types";
import { diffDays, isOverdue, today } from "@/lib/utils";
import { ui } from "@/lib/store";
import { ApiError } from "@/lib/api";
import { useActivities, useHardDelete, useMe, useProject, useProjectActions, type ProjectDetail } from "@/lib/queries";
import { PageHeader } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/overlay";
import { Card, EmptyState, SectionTitle, Spinner } from "@/components/ui/misc";
import { Combo } from "@/components/ui/combo";
import { CompanyField, DateField, DealField, FieldButton, PropRow } from "@/components/fields";
import { ActivityComposer, History, Timeline } from "@/components/Timeline";
import { TaskList } from "@/components/TaskRow";
import { NameInput, NotesField, FilesSection } from "./Company";
import { Progress, PROJECT_STATUS_LABEL, ProjectStatusPill } from "./Projects";

export default function ProjectPage() {
  const { id } = useParams();
  const project = useProject(id);
  const err = project.error as ApiError | null;
  if (project.isLoading)
    return (
      <div>
        <PageHeader title={<Crumb />} />
        <div className="flex justify-center py-20">
          <Spinner />
        </div>
      </div>
    );
  if (err || !project.data)
    return (
      <div>
        <PageHeader title={<Crumb />} />
        <EmptyState
          className="py-20"
          icon={<Briefcase />}
          title={err?.status === 404 ? "This project was archived or does not exist." : (err?.message ?? "Could not load this project.")}
          action={
            <Link to="/projects" className="text-[13px] font-medium underline underline-offset-4">
              Back to projects
            </Link>
          }
        />
      </div>
    );
  return <ProjectView p={project.data} />;
}

function Crumb({ name }: { name?: string }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <Link to="/projects" className="text-muted hover:text-fg">
        Projects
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

function ProjectView({ p }: { p: ProjectDetail }) {
  const { update, archive } = useProjectActions();
  const del = useHardDelete();
  const me = useMe().data?.member;
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [showDone, setShowDone] = useState(false);
  const timeline = useActivities({ projectId: p.id, limit: 200 });
  const save = (patch: Parameters<typeof update.mutate>[0]["patch"]) => update.mutate({ id: p.id, patch });

  const { open, done } = useMemo(() => {
    const live = p.tasks.filter((t) => !t.archivedAt);
    return {
      open: live.filter((t) => t.status !== "done").sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999")),
      done: live.filter((t) => t.status === "done").sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? "")),
    };
  }, [p.tasks]);
  const total = open.length + done.length;

  const late = p.status !== "delivered" && isOverdue(p.deadline);
  const daysLeft = p.deadline ? diffDays(today(), p.deadline) : null;
  const deadlineNote =
    p.status === "delivered" || daysLeft === null ? null : daysLeft < 0 ? `${-daysLeft} ${-daysLeft === 1 ? "day" : "days"} late` : daysLeft === 0 ? "Due today" : `${daysLeft} ${daysLeft === 1 ? "day" : "days"} left`;

  const openDeal = (id: string) => {
    const next = new URLSearchParams(params);
    next.delete("task");
    next.set("deal", id);
    setParams(next);
  };

  return (
    <div>
      <PageHeader
        title={<Crumb name={p.name} />}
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
                  navigator.clipboard.writeText(`${location.origin}/projects/${p.id}`);
                  toast.success("Link copied");
                }}
              >
                <Copy />
                Copy link
              </MenuItem>
              <MenuItem
                onSelect={() =>
                  archive.mutate(p.id, {
                    onSuccess: () => {
                      toast.success(`${p.name} archived`);
                      navigate("/projects");
                    },
                  })
                }
              >
                <Archive />
                Archive project
              </MenuItem>
              {me?.role === "owner" ? (
                <>
                  <MenuSeparator />
                  <MenuItem
                    danger
                    onSelect={() => {
                      if (confirm(`Delete ${p.name} for good? Its tasks stay but lose the project link. This cannot be undone.`)) {
                        del.mutate({ collection: "projects", id: p.id }, { onSuccess: () => navigate("/projects") });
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
        <div className="flex items-start gap-3.5">
          <span className="hidden size-11 shrink-0 items-center justify-center rounded-xl border border-line bg-subtle text-fg-2 sm:flex">
            <Briefcase className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <NameInput value={p.name} onSave={(name) => save({ name })} className="font-display text-[22px] font-semibold leading-tight sm:text-[26px]" />
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-muted sm:gap-x-1">
              <ProjectStatusPill status={p.status} />
              {p.company ? (
                <Link to={`/clients/${p.company.id}`} className="inline-flex items-center gap-1 hover:text-fg sm:ml-1.5">
                  <Building2 className="size-3.5" />
                  {p.company.name}
                </Link>
              ) : null}
              {p.deal ? (
                <button onClick={() => openDeal(p.deal!.id)} className="inline-flex items-center gap-1 hover:text-fg sm:before:mx-1.5 before:text-faint sm:before:content-['|']">
                  <LayoutGrid className="size-3.5" />
                  {p.deal.title}
                </button>
              ) : null}
              {deadlineNote ? <span className={late ? "font-medium text-danger-ink sm:before:mx-1.5 before:font-normal before:text-faint sm:before:content-['|']" : "sm:before:mx-1.5 before:text-faint sm:before:content-['|']"}>{deadlineNote}</span> : null}
            </div>
          </div>
        </div>

        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="flex min-w-0 flex-col gap-7">
            <section>
              <SectionTitle
                count={open.length}
                right={
                  <Button size="xs" variant="ghost" onClick={() => ui.openQuickAdd({ projectId: p.id, companyId: p.companyId })}>
                    <Plus />
                    Add task
                  </Button>
                }
              >
                Tasks
              </SectionTitle>
              {total ? <Progress done={done.length} total={total} className="mb-2 px-1" /> : null}
              {open.length ? (
                <TaskList tasks={open} showOwner showCompany={false} />
              ) : total ? (
                <p className="px-1 py-3 text-[13px] text-muted">Every task is done. Mark the project delivered when it ships.</p>
              ) : (
                <EmptyState
                  icon={<CircleDot />}
                  title="Break the project into tasks so everyone sees what is left."
                  action={
                    <Button size="sm" variant="primary" onClick={() => ui.openQuickAdd({ projectId: p.id, companyId: p.companyId })}>
                      <Plus />
                      Add the first task
                    </Button>
                  }
                />
              )}
              {done.length ? (
                <div className="mt-2">
                  <button onClick={() => setShowDone((s) => !s)} className="flex items-center gap-1 px-1 py-1 text-[12.5px] font-medium text-muted hover:text-fg">
                    <ChevronRight className={showDone ? "size-3.5 rotate-90 transition-transform" : "size-3.5 transition-transform"} />
                    {done.length} done
                  </button>
                  {showDone ? <TaskList tasks={done} showOwner showCompany={false} showDone /> : null}
                </div>
              ) : null}
            </section>

            <section>
              <SectionTitle>Timeline</SectionTitle>
              <div className="mt-1 flex flex-col gap-5">
                <ActivityComposer links={{ projectId: p.id, companyId: p.companyId }} />
                {timeline.isLoading ? <Spinner className="mx-auto" /> : <Timeline items={timeline.data ?? p.activities} empty="Nothing logged yet. Notes from client calls and reviews go here." />}
              </div>
            </section>
          </div>

          <div className="flex min-w-0 flex-col gap-4">
            <Card className="p-2">
              <PropRow label="Status">
                <Combo value={p.status} onChange={(s) => s && save({ status: s as ProjectStatus })} options={PROJECT_STATUSES.map((s) => ({ value: s, label: PROJECT_STATUS_LABEL[s] }))} width={200}>
                  <FieldButton icon={<CircleDot />}>{PROJECT_STATUS_LABEL[p.status]}</FieldButton>
                </Combo>
              </PropRow>
              <PropRow label="Client">
                <CompanyField value={p.companyId} onChange={(companyId) => save({ companyId })} placeholder="Internal" />
              </PropRow>
              <PropRow label="Deal">
                <DealField value={p.dealId} companyId={p.companyId} onChange={(dealId) => save({ dealId })} />
              </PropRow>
              <PropRow label="Start">
                <DateField value={p.startDate} onChange={(startDate) => save({ startDate })} placeholder="No start date" overdueTone={false} icon={<CalendarDays />} />
              </PropRow>
              <PropRow label="Deadline">
                <DateField value={p.deadline} onChange={(deadline) => save({ deadline })} placeholder="No deadline" overdueTone={p.status !== "delivered"} icon={<CalendarClock />} />
              </PropRow>
              <div className="px-1.5 pb-1 pt-2">
                <NotesField value={p.notes} onSave={(notes) => save({ notes })} placeholder="Scope, links to the build, what the client signed off..." />
              </div>
            </Card>

            <FilesSection entityType="project" entityId={p.id} />

            <Card className="p-4">
              <h4 className="mb-2.5 text-[11.5px] font-semibold uppercase tracking-[0.06em] text-faint">History</h4>
              <History entityType="project" id={p.id} />
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
