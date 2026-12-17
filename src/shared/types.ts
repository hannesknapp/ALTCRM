export const ROLES = ["owner", "member"] as const;
export const COMPANY_STATUSES = ["lead", "active client", "past client", "not a fit"] as const;
export const DEAL_STAGES = ["Lead", "Contacted", "Call booked", "Pitch sent", "Negotiation", "Won", "Lost"] as const;
export const OPEN_DEAL_STAGES = ["Lead", "Contacted", "Call booked", "Pitch sent", "Negotiation"] as const;
export const PROJECT_STATUSES = ["planned", "in progress", "delivered", "paused"] as const;
export const TASK_STATUSES = ["todo", "doing", "done"] as const;
export const PRIORITIES = ["normal", "high"] as const;
export const PLATFORMS = ["LinkedIn", "Instagram", "TikTok", "X", "Other"] as const;
export const CONTENT_STATUSES = ["idea", "drafting", "scheduled", "posted"] as const;
export const ACTIVITY_TYPES = ["note", "call", "email", "meeting", "stage change", "task done"] as const;
export const LOGGABLE_ACTIVITY_TYPES = ["note", "call", "email", "meeting"] as const;
export const ENTITY_TYPES = [
  "member",
  "company",
  "contact",
  "deal",
  "project",
  "task",
  "content_post",
  "activity",
  "attachment",
] as const;

export type Role = (typeof ROLES)[number];
export type CompanyStatus = (typeof COMPANY_STATUSES)[number];
export type DealStage = (typeof DEAL_STAGES)[number];
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];
export type TaskStatus = (typeof TASK_STATUSES)[number];
export type Priority = (typeof PRIORITIES)[number];
export type Platform = (typeof PLATFORMS)[number];
export type ContentStatus = (typeof CONTENT_STATUSES)[number];
export type ActivityType = (typeof ACTIVITY_TYPES)[number];
export type EntityType = (typeof ENTITY_TYPES)[number];

/** Member colours. Lime stays reserved for the brand accent. */
export const MEMBER_COLORS = ["#7c8cff", "#ff8a4c", "#2fbf8f", "#e85d9c", "#f2c14e", "#55b4f0", "#a77bff"];

export interface Base {
  id: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string | null;
  archivedAt: string | null;
}

export interface MemberPrefs {
  theme?: "system" | "light" | "dark";
  browserNotifications?: boolean;
  /** Notification types the member muted. */
  muted?: NotificationType[];
  /** The member finished or skipped the welcome tour. */
  tourDone?: boolean;
}

export interface Member extends Base {
  name: string;
  email: string;
  avatarUrl: string | null;
  role: Role;
  color: string;
  prefs: MemberPrefs;
}

export interface Company extends Base {
  name: string;
  website: string | null;
  industry: string | null;
  size: string | null;
  source: string | null;
  status: CompanyStatus;
  notes: string | null;
}

export interface Contact extends Base {
  companyId: string | null;
  name: string;
  role: string | null;
  email: string | null;
  phone: string | null;
  linkedin: string | null;
  lastContactedAt: string | null;
}

export interface Deal extends Base {
  companyId: string | null;
  title: string;
  stage: DealStage;
  valueEur: number | null;
  offer: string | null;
  ownerId: string | null;
  expectedClose: string | null;
  nextStep: string | null;
  nextStepDue: string | null;
  lostReason: string | null;
  stageChangedAt: string | null;
  lastActivityAt: string | null;
}

export interface Project extends Base {
  name: string;
  companyId: string | null;
  dealId: string | null;
  status: ProjectStatus;
  startDate: string | null;
  deadline: string | null;
  notes: string | null;
}

export interface Task extends Base {
  title: string;
  notes: string | null;
  status: TaskStatus;
  ownerId: string | null;
  dueDate: string | null;
  priority: Priority;
  companyId: string | null;
  dealId: string | null;
  projectId: string | null;
  completedAt: string | null;
  completedBy: string | null;
  recurrence: string | null;
}

export interface ContentPost extends Base {
  title: string;
  platform: Platform;
  status: ContentStatus;
  ownerId: string | null;
  publishAt: string | null;
  copy: string | null;
  assetLinks: string[];
  postedUrl: string | null;
}

export interface Activity extends Base {
  type: ActivityType;
  body: string;
  companyId: string | null;
  dealId: string | null;
  projectId: string | null;
  occurredAt: string;
  meta: Record<string, unknown> | null;
}

export interface Attachment extends Base {
  r2Key: string;
  fileName: string;
  contentType: string | null;
  size: number | null;
  entityType: string;
  entityId: string;
}

export type ActorType = "human" | "claude" | "system";
export type Source = "ui" | "mcp" | "cron";

export interface AuditEntry extends Base {
  actorType: ActorType;
  actorMemberId: string | null;
  source: Source;
  toolName: string | null;
  entityType: string;
  entityId: string;
  action: string;
  summary: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  parentId: string | null;
  undoneAt: string | null;
  undoneBy: string | null;
}

export const NOTIFICATION_TYPES = [
  "task_assigned",
  "task_due_tomorrow",
  "task_overdue",
  "deal_next_step_due",
  "deal_stale",
  "content_due_tomorrow",
  "content_due_today",
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const NOTIFICATION_LABELS: Record<NotificationType, string> = {
  task_assigned: "A task is assigned to you",
  task_due_tomorrow: "Your task is due tomorrow",
  task_overdue: "Your task is overdue",
  deal_next_step_due: "A deal next step is due",
  deal_stale: "A deal had no activity for 7 days",
  content_due_tomorrow: "A post goes out tomorrow",
  content_due_today: "A post goes out today and is not posted yet",
};

export interface Notification extends Base {
  memberId: string;
  type: NotificationType;
  entityType: string | null;
  entityId: string | null;
  title: string;
  body: string | null;
  readAt: string | null;
  dedupeKey: string | null;
}

/** Messages the realtime Durable Object sends to browsers. */
export type LiveMessage =
  | { type: "change"; entities: EntityType[]; actorMemberId: string | null; actorType: ActorType }
  | { type: "presence"; memberIds: string[] }
  | { type: "notification"; memberIds: string[]; title: string }
  | { type: "pong" };

/** Where an entity lives in the app, used for links in the UI and in MCP results. */
export function appPath(entityType: string, id: string, extra?: { companyId?: string | null }): string {
  switch (entityType) {
    case "task":
      return `/tasks?task=${id}`;
    case "deal":
      return `/pipeline?deal=${id}`;
    case "company":
      return `/clients/${id}`;
    case "contact":
      return extra?.companyId ? `/clients/${extra.companyId}` : "/clients";
    case "project":
      return `/projects/${id}`;
    case "content_post":
      return `/content?post=${id}`;
    case "activity":
      return extra?.companyId ? `/clients/${extra.companyId}` : "/";
    default:
      return "/";
  }
}

export const ENTITY_LABELS: Record<string, string> = {
  member: "member",
  company: "company",
  contact: "contact",
  deal: "deal",
  project: "project",
  task: "task",
  content_post: "post",
  activity: "activity",
  attachment: "file",
};
