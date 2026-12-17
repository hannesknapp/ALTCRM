import { z } from "zod";
import {
  NOTIFICATION_TYPES,
  COMPANY_STATUSES,
  CONTENT_STATUSES,
  DEAL_STAGES,
  LOGGABLE_ACTIVITY_TYPES,
  PLATFORMS,
  PRIORITIES,
  PROJECT_STATUSES,
  TASK_STATUSES,
} from "./types";

/** Shared input schemas. The API, the MCP tools and the UI all validate with these. */

export const dateStr = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
  .describe("Calendar date, YYYY-MM-DD");

export const dateTimeStr = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/, "Use YYYY-MM-DD or YYYY-MM-DDTHH:mm")
  .describe("Local Berlin time, YYYY-MM-DD or YYYY-MM-DDTHH:mm");

export const recurrence = z
  .string()
  .regex(/^(daily|weekly:[1-7]|monthly:([1-9]|[12]\d|3[01]))$/, "Use daily, weekly:1-7 (1 = Monday) or monthly:1-31")
  .describe("Repeat rule: 'daily', 'weekly:N' (N = weekday, 1 = Monday ... 7 = Sunday) or 'monthly:D' (D = day of month). When a repeating task is completed, the next one is created.");

const id = z.string().min(1).max(64);
const memberRef = z
  .string()
  .min(1)
  .max(200)
  .describe("Member id, email or first name (for example 'Zaid')");
const text = (max: number) => z.string().trim().max(max);
const optionalText = (max: number) => text(max).nullable().optional();

export const taskCreate = z.object({
  title: text(300).min(1).describe("Short imperative title, for example 'Send Storck deck'"),
  notes: optionalText(20000).describe("Longer notes, markdown allowed"),
  status: z.enum(TASK_STATUSES).optional().describe("Defaults to 'todo'"),
  ownerId: memberRef.nullable().optional().describe("Who does it. Member id, email or first name. Defaults to the creator."),
  dueDate: dateStr.nullable().optional(),
  priority: z.enum(PRIORITIES).optional().describe("'normal' (default) or 'high'"),
  companyId: id.nullable().optional().describe("Linked company id"),
  dealId: id.nullable().optional().describe("Linked deal id"),
  projectId: id.nullable().optional().describe("Linked project id"),
  recurrence: recurrence.nullable().optional(),
});
export const taskUpdate = taskCreate.partial();
export type TaskCreate = z.infer<typeof taskCreate>;
export type TaskUpdate = z.infer<typeof taskUpdate>;

export const companyCreate = z.object({
  name: text(200).min(1),
  website: optionalText(500),
  industry: optionalText(200),
  size: optionalText(100).describe("Company size, for example '50-200'"),
  source: optionalText(200).describe("Where the lead came from, for example 'Referral' or 'LinkedIn'"),
  status: z.enum(COMPANY_STATUSES).optional().describe("Defaults to 'lead'"),
  notes: optionalText(20000),
});
export const companyUpdate = companyCreate.partial();
export type CompanyCreate = z.infer<typeof companyCreate>;
export type CompanyUpdate = z.infer<typeof companyUpdate>;

export const contactCreate = z.object({
  companyId: id.nullable().optional(),
  name: text(200).min(1),
  role: optionalText(200),
  email: optionalText(320),
  phone: optionalText(100),
  linkedin: optionalText(500),
  lastContactedAt: z.string().nullable().optional(),
});
export const contactUpdate = contactCreate.partial();
export type ContactCreate = z.infer<typeof contactCreate>;
export type ContactUpdate = z.infer<typeof contactUpdate>;

export const dealCreate = z.object({
  companyId: id.nullable().optional().describe("Company id. Create the company first if it does not exist."),
  title: text(300).min(1).describe("Deal name, for example 'Recruiting game 2027'"),
  stage: z.enum(DEAL_STAGES).optional().describe("Defaults to 'Lead'"),
  valueEur: z.number().int().min(0).nullable().optional().describe("Deal value in whole euros"),
  offer: optionalText(500).describe("What we offer, free text, for example 'KAS package'"),
  ownerId: memberRef.nullable().optional().describe("Deal owner. Member id, email or first name. Defaults to the creator."),
  expectedClose: dateStr.nullable().optional(),
  nextStep: optionalText(500),
  nextStepDue: dateStr.nullable().optional(),
  lostReason: optionalText(1000),
});
export const dealUpdate = dealCreate.partial();
export type DealCreate = z.infer<typeof dealCreate>;
export type DealUpdate = z.infer<typeof dealUpdate>;

export const dealStageMove = z.object({
  stage: z.enum(DEAL_STAGES),
  lostReason: optionalText(1000).describe("Required when moving to 'Lost': one short sentence why"),
});

export const projectCreate = z.object({
  name: text(200).min(1),
  companyId: id.nullable().optional(),
  dealId: id.nullable().optional(),
  status: z.enum(PROJECT_STATUSES).optional().describe("Defaults to 'planned'"),
  startDate: dateStr.nullable().optional(),
  deadline: dateStr.nullable().optional(),
  notes: optionalText(20000),
});
export const projectUpdate = projectCreate.partial();
export type ProjectCreate = z.infer<typeof projectCreate>;
export type ProjectUpdate = z.infer<typeof projectUpdate>;

export const contentCreate = z.object({
  title: text(300).min(1),
  platform: z.enum(PLATFORMS).optional().describe("Defaults to 'LinkedIn'"),
  status: z.enum(CONTENT_STATUSES).optional().describe("Defaults to 'idea'"),
  ownerId: memberRef.nullable().optional(),
  publishAt: dateTimeStr.nullable().optional(),
  copy: optionalText(20000).describe("The post text"),
  assetLinks: z.array(z.string().max(1000)).max(20).optional(),
  postedUrl: optionalText(1000),
});
export const contentUpdate = contentCreate.partial();
export type ContentCreate = z.infer<typeof contentCreate>;
export type ContentUpdate = z.infer<typeof contentUpdate>;

export const activityCreate = z
  .object({
    type: z.enum(LOGGABLE_ACTIVITY_TYPES).describe("'note', 'call', 'email' or 'meeting'"),
    body: text(20000).min(1).describe("What happened, in a few sentences"),
    companyId: id.nullable().optional(),
    dealId: id.nullable().optional(),
    projectId: id.nullable().optional(),
    occurredAt: z.string().optional().describe("ISO date or date-time. Defaults to now."),
  })
  .refine((v) => v.companyId || v.dealId || v.projectId, {
    message: "Link the activity to a company, deal or project",
  });
export type ActivityCreate = z.infer<typeof activityCreate>;

export const memberInvite = z.object({
  name: text(100).min(1),
  email: z.string().trim().toLowerCase().email(),
  role: z.enum(["owner", "member"]).optional(),
});

export const profileUpdate = z.object({
  name: text(100).min(1).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  avatarUrl: z.string().url().max(1000).nullable().optional(),
  prefs: z
    .object({
      theme: z.enum(["system", "light", "dark"]).optional(),
      browserNotifications: z.boolean().optional(),
      muted: z.array(z.enum(NOTIFICATION_TYPES)).optional(),
      tourDone: z.boolean().optional(),
    })
    .optional(),
});
