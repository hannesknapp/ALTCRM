import { sqliteTable, text, integer, index, uniqueIndex } from "drizzle-orm/sqlite-core";
import type {
  ActivityType,
  CompanyStatus,
  ContentStatus,
  DealStage,
  MemberPrefs,
  Platform,
  Priority,
  ProjectStatus,
  Role,
  TaskStatus,
} from "@shared/types";

/** Columns every table carries: ULID id, timestamps, author and soft delete. */
const base = {
  id: text("id").primaryKey(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
  createdBy: text("created_by"),
  archivedAt: text("archived_at"),
};

export const members = sqliteTable(
  "members",
  {
    ...base,
    name: text("name").notNull(),
    email: text("email").notNull(),
    avatarUrl: text("avatar_url"),
    role: text("role").$type<Role>().notNull().default("member"),
    color: text("color").notNull(),
    prefs: text("prefs", { mode: "json" }).$type<MemberPrefs>().notNull().default({}),
  },
  (t) => [uniqueIndex("members_email_idx").on(t.email)],
);

export const companies = sqliteTable(
  "companies",
  {
    ...base,
    name: text("name").notNull(),
    website: text("website"),
    industry: text("industry"),
    size: text("size"),
    source: text("source"),
    status: text("status").$type<CompanyStatus>().notNull().default("lead"),
    notes: text("notes"),
  },
  (t) => [index("companies_name_idx").on(t.name)],
);

export const contacts = sqliteTable(
  "contacts",
  {
    ...base,
    companyId: text("company_id"),
    name: text("name").notNull(),
    role: text("role"),
    email: text("email"),
    phone: text("phone"),
    linkedin: text("linkedin"),
    lastContactedAt: text("last_contacted_at"),
  },
  (t) => [index("contacts_company_idx").on(t.companyId)],
);

export const deals = sqliteTable(
  "deals",
  {
    ...base,
    companyId: text("company_id"),
    title: text("title").notNull(),
    stage: text("stage").$type<DealStage>().notNull().default("Lead"),
    valueEur: integer("value_eur"),
    offer: text("offer"),
    ownerId: text("owner_id"),
    expectedClose: text("expected_close"),
    nextStep: text("next_step"),
    nextStepDue: text("next_step_due"),
    lostReason: text("lost_reason"),
    stageChangedAt: text("stage_changed_at"),
    lastActivityAt: text("last_activity_at"),
  },
  (t) => [index("deals_company_idx").on(t.companyId), index("deals_stage_idx").on(t.stage)],
);

export const projects = sqliteTable(
  "projects",
  {
    ...base,
    name: text("name").notNull(),
    companyId: text("company_id"),
    dealId: text("deal_id"),
    status: text("status").$type<ProjectStatus>().notNull().default("planned"),
    startDate: text("start_date"),
    deadline: text("deadline"),
    notes: text("notes"),
  },
  (t) => [index("projects_company_idx").on(t.companyId)],
);

export const tasks = sqliteTable(
  "tasks",
  {
    ...base,
    title: text("title").notNull(),
    notes: text("notes"),
    status: text("status").$type<TaskStatus>().notNull().default("todo"),
    ownerId: text("owner_id"),
    dueDate: text("due_date"),
    priority: text("priority").$type<Priority>().notNull().default("normal"),
    companyId: text("company_id"),
    dealId: text("deal_id"),
    projectId: text("project_id"),
    completedAt: text("completed_at"),
    completedBy: text("completed_by"),
    recurrence: text("recurrence"),
  },
  (t) => [
    index("tasks_owner_idx").on(t.ownerId),
    index("tasks_status_idx").on(t.status),
    index("tasks_due_idx").on(t.dueDate),
    index("tasks_company_idx").on(t.companyId),
    index("tasks_deal_idx").on(t.dealId),
    index("tasks_project_idx").on(t.projectId),
  ],
);

export const contentPosts = sqliteTable(
  "content_posts",
  {
    ...base,
    title: text("title").notNull(),
    platform: text("platform").$type<Platform>().notNull().default("LinkedIn"),
    status: text("status").$type<ContentStatus>().notNull().default("idea"),
    ownerId: text("owner_id"),
    publishAt: text("publish_at"),
    copy: text("copy"),
    assetLinks: text("asset_links", { mode: "json" }).$type<string[]>().notNull().default([]),
    postedUrl: text("posted_url"),
  },
  (t) => [index("content_publish_idx").on(t.publishAt)],
);

export const activities = sqliteTable(
  "activities",
  {
    ...base,
    type: text("type").$type<ActivityType>().notNull(),
    body: text("body").notNull().default(""),
    companyId: text("company_id"),
    dealId: text("deal_id"),
    projectId: text("project_id"),
    occurredAt: text("occurred_at").notNull(),
    meta: text("meta", { mode: "json" }).$type<Record<string, unknown>>(),
  },
  (t) => [
    index("activities_company_idx").on(t.companyId),
    index("activities_deal_idx").on(t.dealId),
    index("activities_project_idx").on(t.projectId),
    index("activities_occurred_idx").on(t.occurredAt),
  ],
);

export const attachments = sqliteTable(
  "attachments",
  {
    ...base,
    r2Key: text("r2_key").notNull(),
    fileName: text("file_name").notNull(),
    contentType: text("content_type"),
    size: integer("size"),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
  },
  (t) => [index("attachments_entity_idx").on(t.entityType, t.entityId)],
);

export const auditLog = sqliteTable(
  "audit_log",
  {
    ...base,
    actorType: text("actor_type").$type<"human" | "claude" | "system">().notNull(),
    actorMemberId: text("actor_member_id"),
    source: text("source").$type<"ui" | "mcp" | "cron">().notNull(),
    toolName: text("tool_name"),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    action: text("action").notNull(),
    summary: text("summary"),
    before: text("before", { mode: "json" }).$type<Record<string, unknown> | null>(),
    after: text("after", { mode: "json" }).$type<Record<string, unknown> | null>(),
    parentId: text("parent_id"),
    undoneAt: text("undone_at"),
    undoneBy: text("undone_by"),
  },
  (t) => [
    index("audit_created_idx").on(t.createdAt),
    index("audit_actor_idx").on(t.actorType, t.createdAt),
    index("audit_entity_idx").on(t.entityType, t.entityId),
    index("audit_parent_idx").on(t.parentId),
  ],
);

export const notifications = sqliteTable(
  "notifications",
  {
    ...base,
    memberId: text("member_id").notNull(),
    type: text("type").notNull(),
    entityType: text("entity_type"),
    entityId: text("entity_id"),
    title: text("title").notNull(),
    body: text("body"),
    readAt: text("read_at"),
    dedupeKey: text("dedupe_key"),
  },
  (t) => [
    index("notifications_member_idx").on(t.memberId, t.createdAt),
    uniqueIndex("notifications_dedupe_idx").on(t.dedupeKey),
  ],
);

export const tables = {
  member: members,
  company: companies,
  contact: contacts,
  deal: deals,
  project: projects,
  task: tasks,
  content_post: contentPosts,
  activity: activities,
  attachment: attachments,
} as const;

export type EntityTable = keyof typeof tables;
