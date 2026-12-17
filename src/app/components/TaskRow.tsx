import { useState, type ReactNode } from "react";
import { useSearchParams } from "react-router";
import { AnimatePresence, motion } from "motion/react";
import { toast } from "sonner";
import { Building2, Briefcase, Flag, Repeat } from "lucide-react";
import type { Task } from "@shared/types";
import { cn, dueLabel, isOverdue, ago } from "@/lib/utils";
import { rowKey, useCompanies, useMembers, useProjects, useTaskActions } from "@/lib/queries";
import { TaskCheck } from "./ui/task-check";
import { Avatar } from "./ui/misc";
import { Tip } from "./ui/overlay";

/** Opens a task in the side panel by setting ?task=id on the current page. */
export function useOpenTask() {
  const [params, setParams] = useSearchParams();
  return (id: string) => {
    const next = new URLSearchParams(params);
    next.delete("deal");
    next.delete("post");
    next.set("task", id);
    setParams(next);
  };
}

export function useToggleTask() {
  const { complete, reopen } = useTaskActions();
  return (t: Task) => {
    if (t.status === "done") {
      reopen.mutate(t.id);
      return;
    }
    complete.mutate(t.id, {
      onSuccess: () =>
        toast.success("Done", {
          description: t.title,
          action: { label: "Undo", onClick: () => reopen.mutate(t.id) },
        }),
    });
  };
}

export function TaskRow({
  task,
  showOwner = true,
  showCompany = true,
  showDone = false,
  dense,
  right,
}: {
  task: Task;
  showOwner?: boolean;
  showCompany?: boolean;
  showDone?: boolean;
  dense?: boolean;
  right?: ReactNode;
}) {
  const open = useOpenTask();
  const toggle = useToggleTask();
  const members = useMembers();
  const companies = useCompanies().data;
  const projects = useProjects().data;
  const [completing, setCompleting] = useState(false);
  const done = task.status === "done" || completing;
  const owner = members.find((m) => m.id === task.ownerId);
  const company = task.companyId ? companies?.find((c) => c.id === task.companyId) : undefined;
  const project = !company && task.projectId ? projects?.find((p) => p.id === task.projectId) : undefined;
  const overdue = task.status !== "done" && isOverdue(task.dueDate);
  const pending = task.id.startsWith("tmp-");

  const onToggle = () => {
    if (task.status === "done") return toggle(task);
    setCompleting(true);
    // Let the check animation play before the row leaves its group.
    setTimeout(() => toggle(task), 420);
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => !pending && open(task.id)}
      onKeyDown={(e) => {
        if (e.key === "Enter") open(task.id);
        if (e.key === " ") {
          e.preventDefault();
          onToggle();
        }
      }}
      className={cn(
        "group flex items-center gap-2.5 rounded-lg px-2 outline-none transition-colors hover:bg-hover focus-visible:bg-hover",
        dense ? "h-8" : "h-9",
        pending && "opacity-60",
      )}
    >
      <TaskCheck done={done} onToggle={onToggle} high={task.priority === "high"} size={dense ? 16 : 18} />
      <span className={cn("min-w-0 flex-1 truncate text-[13.5px] transition-colors duration-200", done && "text-faint line-through decoration-faint/70")}>{task.title}</span>
      {task.recurrence ? <Repeat className="size-3 shrink-0 text-faint" /> : null}
      {showCompany && company ? (
        <span className="hidden max-w-[140px] shrink-0 items-center gap-1 truncate text-[12px] text-muted sm:inline-flex">
          <Building2 className="size-3 shrink-0" />
          <span className="truncate">{company.name}</span>
        </span>
      ) : null}
      {showCompany && project ? (
        <span className="hidden max-w-[140px] shrink-0 items-center gap-1 truncate text-[12px] text-muted sm:inline-flex">
          <Briefcase className="size-3 shrink-0" />
          <span className="truncate">{project.name}</span>
        </span>
      ) : null}
      {task.priority === "high" && !done ? <Flag className="size-3.5 shrink-0 text-danger-ink" /> : null}
      {showDone && task.completedAt ? (
        <span className="tnum shrink-0 text-[12px] text-faint">{ago(task.completedAt)}</span>
      ) : task.dueDate ? (
        <span className={cn("tnum w-[68px] shrink-0 text-right text-[12px]", overdue ? "font-medium text-danger-ink" : "text-muted")}>{dueLabel(task.dueDate)}</span>
      ) : null}
      {right}
      {showOwner ? (
        <Tip content={owner?.name ?? "Unassigned"}>
          <span className="inline-flex shrink-0">
            <Avatar member={owner} size={20} />
          </span>
        </Tip>
      ) : null}
    </div>
  );
}

/** A list of tasks where finished rows fold away smoothly. */
export function TaskList({ tasks, ...rowProps }: { tasks: Task[] } & Omit<Parameters<typeof TaskRow>[0], "task">) {
  return (
    <div className="flex flex-col">
      <AnimatePresence initial={false}>
        {tasks.map((t) => (
          <motion.div
            key={rowKey(t.id)}
            layout="position"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <TaskRow task={t} {...rowProps} />
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
