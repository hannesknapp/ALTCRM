import { useMutation, useQuery, useQueryClient, type QueryClient, type QueryKey } from "@tanstack/react-query";
import { toast } from "sonner";
import type {
  Activity,
  Attachment,
  AuditEntry,
  Company,
  Contact,
  ContentPost,
  Deal,
  DealStage,
  Member,
  Notification,
  Project,
  Task,
} from "@shared/types";
import type {
  ActivityCreate,
  CompanyCreate,
  CompanyUpdate,
  ContactCreate,
  ContactUpdate,
  ContentCreate,
  ContentUpdate,
  DealCreate,
  DealUpdate,
  ProjectCreate,
  ProjectUpdate,
  TaskCreate,
  TaskUpdate,
} from "@shared/schemas";
import { api, qs } from "./api";

/* ---------- Types returned by the API ---------- */

export interface MeResponse {
  member: Member;
  members: Member[];
  devMode: boolean;
  /** Invites are mirrored into a Cloudflare Access policy. Off when Access lets any verified email through and HQ checks membership. */
  accessSync: boolean;
  mcpUrl: string;
  appUrl: string;
  timezone: string;
}
export interface CompanyRow extends Company {
  openDeals: number;
  openDealValue: number;
  openTasks: number;
  lastContactAt: string | null;
}
export interface CompanyDetail extends Company {
  contacts: Contact[];
  deals: Deal[];
  projects: Project[];
  openTasks: Task[];
  activities: Activity[];
  attachments: Attachment[];
}
export interface DealDetail extends Deal {
  company: Company | null;
  activities: Activity[];
  tasks: Task[];
}
export interface ProjectRow extends Project {
  tasksDone: number;
  tasksTotal: number;
}
export interface ProjectDetail extends Project {
  company: Company | null;
  deal: Deal | null;
  tasks: Task[];
  activities: Activity[];
}
export interface AuditItem extends AuditEntry {
  children: Pick<AuditEntry, "id" | "action" | "entityType" | "entityId" | "summary">[];
}
export interface AuditStats {
  days: number;
  perDay: { day: string; count: number }[];
  perMember: { memberId: string | null; count: number }[];
  perTool: { tool: string; count: number }[];
  writes: number;
  total: number;
}
export interface SearchHit {
  type: "company" | "contact" | "deal" | "project" | "task" | "content_post" | "activity";
  id: string;
  title: string;
  subtitle: string | null;
  url: string;
}

/* ---------- Queries ---------- */

export const useMe = () => useQuery({ queryKey: ["me"], queryFn: () => api.get<MeResponse>("/me"), staleTime: 60_000, retry: false });
export const useMembers = () => {
  const me = useMe();
  return me.data?.members ?? [];
};
export const useActiveMembers = () => useMembers().filter((m) => !m.archivedAt);

export const useTasks = () => useQuery({ queryKey: ["tasks"], queryFn: () => api.get<Task[]>("/tasks") });
export const useDeals = () => useQuery({ queryKey: ["deals"], queryFn: () => api.get<Deal[]>("/deals") });
export const useDeal = (id: string | null) =>
  useQuery({ queryKey: ["deal", id], queryFn: () => api.get<DealDetail>(`/deals/${id}`), enabled: !!id });
export const useCompanies = () => useQuery({ queryKey: ["companies"], queryFn: () => api.get<CompanyRow[]>("/companies") });
export const useCompany = (id: string | undefined) =>
  useQuery({ queryKey: ["company", id], queryFn: () => api.get<CompanyDetail>(`/companies/${id}`), enabled: !!id });
export const useProjects = () => useQuery({ queryKey: ["projects"], queryFn: () => api.get<ProjectRow[]>("/projects") });
export const useProject = (id: string | undefined) =>
  useQuery({ queryKey: ["project", id], queryFn: () => api.get<ProjectDetail>(`/projects/${id}`), enabled: !!id });
export const useContent = () => useQuery({ queryKey: ["content"], queryFn: () => api.get<ContentPost[]>("/content") });
export const useActivities = (f: { companyId?: string; dealId?: string; projectId?: string; limit?: number }) =>
  useQuery({ queryKey: ["activities", f], queryFn: () => api.get<Activity[]>(`/activities${qs(f)}`) });
export const useAudit = (f: { member?: string; tool?: string; writes?: boolean; limit?: number } = {}) =>
  useQuery({
    queryKey: ["audit", f],
    queryFn: () => api.get<AuditItem[]>(`/audit${qs({ actor: "claude", member: f.member, tool: f.tool, writes: f.writes ? 1 : undefined, limit: f.limit })}`),
  });
export const useAuditStats = () => useQuery({ queryKey: ["audit-stats"], queryFn: () => api.get<AuditStats>("/audit/stats") });
export const useEntityAudit = (type: string, id: string | null) =>
  useQuery({ queryKey: ["entity-audit", type, id], queryFn: () => api.get<AuditEntry[]>(`/audit/entity/${type}/${id}`), enabled: !!id });
export const useNotifications = () =>
  useQuery({ queryKey: ["notifications"], queryFn: () => api.get<{ items: Notification[]; unread: number }>("/notifications") });
export const useSearch = (q: string) =>
  useQuery({ queryKey: ["search", q], queryFn: () => api.get<SearchHit[]>(`/search${qs({ q })}`), enabled: q.trim().length > 1, placeholderData: (p) => p });
export const useAttachments = (entityType: string, entityId: string | undefined) =>
  useQuery({
    queryKey: ["attachments", entityType, entityId],
    queryFn: () => api.get<Attachment[]>(`/attachments${qs({ entityType, entityId })}`),
    enabled: !!entityId,
  });

/* ---------- Cache helpers ---------- */

/** Refetch everything the live channel says changed. Data is small, so we keep it simple. */
export function invalidateAll(qc: QueryClient) {
  return qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "search" });
}

type WithId = { id: string };
function patchLists<T extends WithId>(qc: QueryClient, key: QueryKey, id: string, patch: Partial<T>) {
  const prev = qc.getQueryData<T[]>(key);
  if (prev) qc.setQueryData<T[]>(key, prev.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  return prev;
}

function errorToast(err: unknown) {
  toast.error(err instanceof Error ? err.message : "Something went wrong");
}

function useOptimistic<TVars, TRes>(opts: {
  key: QueryKey;
  fn: (v: TVars) => Promise<TRes>;
  apply?: (qc: QueryClient, v: TVars) => void;
  success?: (res: TRes, v: TVars) => void;
}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: opts.fn,
    onMutate: async (v: TVars) => {
      await qc.cancelQueries({ queryKey: opts.key });
      const prev = qc.getQueryData(opts.key);
      opts.apply?.(qc, v);
      return { prev };
    },
    onError: (err, _v, c) => {
      if (c?.prev !== undefined) qc.setQueryData(opts.key, c.prev);
      errorToast(err);
    },
    onSuccess: (res, v) => opts.success?.(res, v),
    onSettled: () => invalidateAll(qc),
  });
}

/* ---------- Tasks ---------- */

/**
 * A created task first shows with a temporary id. When the server answers, the real task takes its
 * place under the same React key, so the row does not fade out and back in.
 */
const tempIds = new WeakMap<object, string>();
const rowKeys = new Map<string, string>();
export const rowKey = (id: string) => rowKeys.get(id) ?? id;

export function useTaskActions() {
  const qc = useQueryClient();
  const me = useMe().data?.member;
  const create = useOptimistic<TaskCreate, Task>({
    key: ["tasks"],
    fn: (v) => api.post<Task>("/tasks", v),
    apply: (qc, v) => {
      const now = new Date().toISOString();
      const temp: Task = {
        id: `tmp-${Math.random().toString(36).slice(2)}`,
        createdAt: now,
        updatedAt: now,
        createdBy: me?.id ?? null,
        archivedAt: null,
        title: v.title,
        notes: v.notes ?? null,
        status: v.status ?? "todo",
        ownerId: (v.ownerId as string | null | undefined) === undefined ? (me?.id ?? null) : (v.ownerId ?? null),
        dueDate: v.dueDate ?? null,
        priority: v.priority ?? "normal",
        companyId: v.companyId ?? null,
        dealId: v.dealId ?? null,
        projectId: v.projectId ?? null,
        completedAt: null,
        completedBy: null,
        recurrence: v.recurrence ?? null,
      };
      tempIds.set(v as object, temp.id);
      qc.setQueryData<Task[]>(["tasks"], (old) => [...(old ?? []), temp]);
    },
    success: (res, v) => {
      const tmp = tempIds.get(v as object);
      if (!tmp) return;
      rowKeys.set(res.id, tmp);
      qc.setQueryData<Task[]>(["tasks"], (old) => old?.map((t) => (t.id === tmp ? res : t)));
    },
  });
  const update = useOptimistic<{ id: string; patch: TaskUpdate }, Task>({
    key: ["tasks"],
    fn: ({ id, patch }) => api.patch<Task>(`/tasks/${id}`, patch),
    apply: (qc, { id, patch }) => patchLists<Task>(qc, ["tasks"], id, patch as Partial<Task>),
  });
  const complete = useOptimistic<string, Task>({
    key: ["tasks"],
    fn: (id) => api.post<Task>(`/tasks/${id}/complete`),
    apply: (qc, id) => patchLists<Task>(qc, ["tasks"], id, { status: "done", completedAt: new Date().toISOString(), completedBy: me?.id ?? null }),
  });
  const reopen = useOptimistic<string, Task>({
    key: ["tasks"],
    fn: (id) => api.post<Task>(`/tasks/${id}/reopen`),
    apply: (qc, id) => patchLists<Task>(qc, ["tasks"], id, { status: "todo", completedAt: null, completedBy: null }),
  });
  const archive = useOptimistic<string, Task>({
    key: ["tasks"],
    fn: (id) => api.post<Task>(`/tasks/${id}/archive`),
    apply: (qc, id) => qc.setQueryData<Task[]>(["tasks"], (old) => old?.filter((t) => t.id !== id)),
  });
  return { create, update, complete, reopen, archive };
}

/* ---------- Deals ---------- */

export function useDealActions() {
  const create = useOptimistic<DealCreate, Deal>({ key: ["deals"], fn: (v) => api.post<Deal>("/deals", v) });
  const update = useOptimistic<{ id: string; patch: DealUpdate }, Deal>({
    key: ["deals"],
    fn: ({ id, patch }) => api.patch<Deal>(`/deals/${id}`, patch),
    apply: (qc, { id, patch }) => patchLists<Deal>(qc, ["deals"], id, patch as Partial<Deal>),
  });
  const move = useOptimistic<{ id: string; stage: DealStage; lostReason?: string }, Deal>({
    key: ["deals"],
    fn: ({ id, stage, lostReason }) => api.post<Deal>(`/deals/${id}/stage`, { stage, lostReason }),
    apply: (qc, { id, stage, lostReason }) =>
      patchLists<Deal>(qc, ["deals"], id, { stage, lostReason: lostReason ?? null, stageChangedAt: new Date().toISOString(), lastActivityAt: new Date().toISOString() }),
  });
  const archive = useOptimistic<string, Deal>({
    key: ["deals"],
    fn: (id) => api.post<Deal>(`/deals/${id}/archive`),
    apply: (qc, id) => qc.setQueryData<Deal[]>(["deals"], (old) => old?.filter((d) => d.id !== id)),
  });
  return { create, update, move, archive };
}

/* ---------- Companies, contacts, projects, content, timeline ---------- */

export function useCompanyActions() {
  const create = useOptimistic<CompanyCreate, Company>({ key: ["companies"], fn: (v) => api.post<Company>("/companies", v) });
  const update = useOptimistic<{ id: string; patch: CompanyUpdate }, Company>({
    key: ["companies"],
    fn: ({ id, patch }) => api.patch<Company>(`/companies/${id}`, patch),
    apply: (qc, { id, patch }) => {
      patchLists<Company>(qc, ["companies"], id, patch as Partial<Company>);
      const detail = qc.getQueryData<CompanyDetail>(["company", id]);
      if (detail) qc.setQueryData(["company", id], { ...detail, ...patch });
    },
  });
  const archive = useOptimistic<string, Company>({ key: ["companies"], fn: (id) => api.post<Company>(`/companies/${id}/archive`) });
  return { create, update, archive };
}

export function useContactActions() {
  const create = useOptimistic<ContactCreate, Contact>({ key: ["contacts"], fn: (v) => api.post<Contact>("/contacts", v) });
  const update = useOptimistic<{ id: string; patch: ContactUpdate }, Contact>({
    key: ["contacts"],
    fn: ({ id, patch }) => api.patch<Contact>(`/contacts/${id}`, patch),
  });
  const archive = useOptimistic<string, Contact>({ key: ["contacts"], fn: (id) => api.post<Contact>(`/contacts/${id}/archive`) });
  return { create, update, archive };
}

export function useProjectActions() {
  const create = useOptimistic<ProjectCreate, Project>({ key: ["projects"], fn: (v) => api.post<Project>("/projects", v) });
  const update = useOptimistic<{ id: string; patch: ProjectUpdate }, Project>({
    key: ["projects"],
    fn: ({ id, patch }) => api.patch<Project>(`/projects/${id}`, patch),
    apply: (qc, { id, patch }) => {
      patchLists<Project>(qc, ["projects"], id, patch as Partial<Project>);
      const detail = qc.getQueryData<ProjectDetail>(["project", id]);
      if (detail) qc.setQueryData(["project", id], { ...detail, ...patch });
    },
  });
  const archive = useOptimistic<string, Project>({ key: ["projects"], fn: (id) => api.post<Project>(`/projects/${id}/archive`) });
  return { create, update, archive };
}

export function useContentActions() {
  const create = useOptimistic<ContentCreate, ContentPost>({ key: ["content"], fn: (v) => api.post<ContentPost>("/content", v) });
  const update = useOptimistic<{ id: string; patch: ContentUpdate }, ContentPost>({
    key: ["content"],
    fn: ({ id, patch }) => api.patch<ContentPost>(`/content/${id}`, patch),
    apply: (qc, { id, patch }) => patchLists<ContentPost>(qc, ["content"], id, patch as Partial<ContentPost>),
  });
  const archive = useOptimistic<string, ContentPost>({
    key: ["content"],
    fn: (id) => api.post<ContentPost>(`/content/${id}/archive`),
    apply: (qc, id) => qc.setQueryData<ContentPost[]>(["content"], (old) => old?.filter((p) => p.id !== id)),
  });
  return { create, update, archive };
}

export function useActivityActions() {
  const log = useOptimistic<ActivityCreate, Activity>({ key: ["activities"], fn: (v) => api.post<Activity>("/activities", v) });
  const archive = useOptimistic<string, Activity>({ key: ["activities"], fn: (id) => api.post<Activity>(`/activities/${id}/archive`) });
  return { log, archive };
}

export function useUndo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (auditId: string) => api.post<{ undone: string; restored: string[]; conflicts: string[] }>(`/audit/${auditId}/undo`),
    onSuccess: (res) => {
      toast.success("Undone", { description: res.conflicts.length ? `Skipped: ${res.conflicts.join("; ")}` : (res.undone ?? undefined) });
    },
    onError: errorToast,
    onSettled: () => invalidateAll(qc),
  });
}

export function useHardDelete() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ collection, id }: { collection: string; id: string }) => api.del(`/${collection}/${id}`),
    onError: errorToast,
    onSettled: () => invalidateAll(qc),
  });
}

export function useNotificationActions() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id?: string) => api.post("/notifications/read", { id }),
    onMutate: async (id) => {
      const prev = qc.getQueryData<{ items: Notification[]; unread: number }>(["notifications"]);
      if (prev) {
        const now = new Date().toISOString();
        const items = prev.items.map((n) => (!id || n.id === id ? { ...n, readAt: n.readAt ?? now } : n));
        qc.setQueryData(["notifications"], { items, unread: items.filter((n) => !n.readAt).length });
      }
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ["notifications"] }),
  });
}

export function useMemberActions() {
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({ queryKey: ["me"] });
  const invite = useMutation({
    mutationFn: (v: { name: string; email: string }) =>
      api.post<{ member: Member; access: { synced: boolean; configured?: false; reason?: string } }>("/members", v),
    onSuccess: (r) =>
      toast.success(`Invited ${r.member.name}`, {
        description:
          r.access.synced || r.access.configured === false
            ? `They can sign in now with a code sent to ${r.member.email}.`
            : r.access.reason,
      }),
    onError: errorToast,
    onSettled: done,
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.del<{ member: Member }>(`/members/${id}`),
    onSuccess: (r) => toast.success(`Removed ${r.member.name}`),
    onError: errorToast,
    onSettled: done,
  });
  const updateProfile = useMutation({
    mutationFn: (patch: Partial<Pick<Member, "name" | "color" | "avatarUrl" | "prefs">>) => api.patch<Member>("/me", patch),
    onMutate: (patch) => {
      const prev = qc.getQueryData<MeResponse>(["me"]);
      if (prev) {
        const member = { ...prev.member, ...patch, prefs: { ...prev.member.prefs, ...(patch.prefs ?? {}) } };
        qc.setQueryData<MeResponse>(["me"], { ...prev, member, members: prev.members.map((m) => (m.id === member.id ? member : m)) });
      }
    },
    onError: errorToast,
    onSettled: done,
  });
  return { invite, remove, updateProfile };
}

export function useUpload() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ file, entityType, entityId }: { file: File; entityType: string; entityId: string }) => {
      const form = new FormData();
      form.set("file", file);
      form.set("entityType", entityType);
      form.set("entityId", entityId);
      return api.upload<Attachment>("/attachments", form);
    },
    onSuccess: (a) => toast.success(`Uploaded ${a.fileName}`),
    onError: errorToast,
    onSettled: () => invalidateAll(qc),
  });
}
