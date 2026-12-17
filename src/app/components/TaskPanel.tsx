import { useEffect, useState } from "react";
import { Link } from "react-router";
import { Archive, Building2, Copy, MoreHorizontal, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import type { Task, TaskStatus } from "@shared/types";
import { cn, ago } from "@/lib/utils";
import { useHardDelete, useMe, useMembers, useTaskActions, useTasks } from "@/lib/queries";
import { Sheet, SheetClose, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "./ui/overlay";
import { Segmented, Spinner } from "./ui/misc";
import { Textarea } from "./ui/input";
import { TaskCheck } from "./ui/task-check";
import { CompanyField, DateField, DealField, MemberField, PriorityField, ProjectField, PropRow, RecurrenceField } from "./fields";
import { History } from "./Timeline";
import { useToggleTask } from "./TaskRow";

export function TaskPanel({ id, onClose }: { id: string | null; onClose: () => void }) {
  const tasks = useTasks();
  // Keep showing the last task while the sheet slides out, so it does not flash "archived".
  const [lastId, setLastId] = useState(id);
  if (id && id !== lastId) setLastId(id);
  const task = tasks.data?.find((t) => t.id === (id ?? lastId));
  return (
    <Sheet open={!!id} onOpenChange={(o) => !o && onClose()} title={task?.title ?? "Task"}>
      {task ? <TaskBody task={task} onClose={onClose} /> : <Missing loading={tasks.isLoading} onClose={onClose} />}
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
          <p className="text-[13px] text-muted">This task is archived or was finished more than 30 days ago.</p>
          <button onClick={onClose} className="text-[13px] font-medium underline underline-offset-4">
            Close
          </button>
        </>
      )}
    </div>
  );
}

function TaskBody({ task, onClose }: { task: Task; onClose: () => void }) {
  const { update, archive } = useTaskActions();
  const toggle = useToggleTask();
  const del = useHardDelete();
  const me = useMe().data?.member;
  const members = useMembers();
  const [title, setTitle] = useState(task.title);
  const [notes, setNotes] = useState(task.notes ?? "");
  useEffect(() => setTitle(task.title), [task.title]);
  useEffect(() => setNotes(task.notes ?? ""), [task.notes]);
  const save = (patch: Parameters<typeof update.mutate>[0]["patch"]) => update.mutate({ id: task.id, patch });
  const completedBy = members.find((m) => m.id === task.completedBy);

  return (
    <>
      <div className="flex h-12 shrink-0 items-center gap-1 border-b border-line px-3">
        <span className="text-[12.5px] font-medium text-muted">Task</span>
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
                  navigator.clipboard.writeText(`${location.origin}/tasks?task=${task.id}`);
                  toast.success("Link copied");
                }}
              >
                <Copy />
                Copy link
              </MenuItem>
              <MenuItem
                onSelect={() => {
                  archive.mutate(task.id);
                  onClose();
                  toast.success("Task archived");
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
                      if (confirm(`Delete "${task.title}" for good? This cannot be undone.`)) {
                        del.mutate({ collection: "tasks", id: task.id });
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
        <div className="flex items-start gap-3 px-5 pt-5">
          <TaskCheck done={task.status === "done"} onToggle={() => toggle(task)} high={task.priority === "high"} size={22} className="mt-1" />
          <textarea
            value={title}
            rows={1}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => title.trim() && title !== task.title && save({ title: title.trim() })}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                (e.target as HTMLTextAreaElement).blur();
              }
            }}
            className={cn("field-sizing-content w-full resize-none bg-transparent text-[19px] font-semibold leading-snug outline-none", task.status === "done" && "text-muted line-through")}
          />
        </div>
        {task.status === "done" && task.completedAt ? (
          <p className="px-5 pl-[52px] pt-1 text-[12px] text-muted">
            Done by {completedBy?.name.split(" ")[0] ?? "someone"} {ago(task.completedAt)}
          </p>
        ) : null}

        <div className="flex flex-col gap-0.5 px-5 py-4">
          <PropRow label="Status">
            <Segmented<TaskStatus>
              value={task.status}
              onChange={(v) => save({ status: v })}
              options={[
                { value: "todo", label: "To do" },
                { value: "doing", label: "Doing" },
                { value: "done", label: "Done" },
              ]}
            />
          </PropRow>
          <PropRow label="Owner">
            <MemberField value={task.ownerId} onChange={(v) => save({ ownerId: v })} />
          </PropRow>
          <PropRow label="Due">
            <DateField value={task.dueDate} onChange={(v) => save({ dueDate: v })} overdueTone={task.status !== "done"} />
          </PropRow>
          <PropRow label="Priority">
            <PriorityField value={task.priority} onChange={(v) => save({ priority: v })} />
          </PropRow>
          <PropRow label="Repeat">
            <RecurrenceField value={task.recurrence} dueDate={task.dueDate} onChange={(v) => save({ recurrence: v })} />
          </PropRow>
          <div className="my-2 h-px bg-line" />
          <PropRow label="Company">
            <div className="flex items-center gap-1">
              <CompanyField value={task.companyId} onChange={(v) => save({ companyId: v })} />
              {task.companyId ? (
                <Link to={`/clients/${task.companyId}`} className="text-muted hover:text-fg" aria-label="Open company">
                  <Building2 className="size-3.5" />
                </Link>
              ) : null}
            </div>
          </PropRow>
          <PropRow label="Deal">
            <DealField value={task.dealId} companyId={task.companyId} onChange={(v) => save({ dealId: v })} />
          </PropRow>
          <PropRow label="Project">
            <ProjectField value={task.projectId} onChange={(v) => save({ projectId: v })} />
          </PropRow>
        </div>

        <div className="px-5 pb-5">
          <Textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            onBlur={() => notes !== (task.notes ?? "") && save({ notes: notes || null })}
            minRows={4}
            placeholder="Add notes, links, context..."
            className="border-transparent bg-subtle shadow-none hover:border-line"
          />
        </div>

        <div className="border-t border-line px-5 py-4">
          <h4 className="mb-2.5 text-[11.5px] font-semibold uppercase tracking-[0.06em] text-faint">History</h4>
          <History entityType="task" id={task.id} />
        </div>
      </div>
    </>
  );
}
