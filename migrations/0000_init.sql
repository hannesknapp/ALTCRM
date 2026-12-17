CREATE TABLE `activities` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`created_by` text,
	`archived_at` text,
	`type` text NOT NULL,
	`body` text DEFAULT '' NOT NULL,
	`company_id` text,
	`deal_id` text,
	`project_id` text,
	`occurred_at` text NOT NULL,
	`meta` text
);
--> statement-breakpoint
CREATE INDEX `activities_company_idx` ON `activities` (`company_id`);--> statement-breakpoint
CREATE INDEX `activities_deal_idx` ON `activities` (`deal_id`);--> statement-breakpoint
CREATE INDEX `activities_project_idx` ON `activities` (`project_id`);--> statement-breakpoint
CREATE INDEX `activities_occurred_idx` ON `activities` (`occurred_at`);--> statement-breakpoint
CREATE TABLE `attachments` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`created_by` text,
	`archived_at` text,
	`r2_key` text NOT NULL,
	`file_name` text NOT NULL,
	`content_type` text,
	`size` integer,
	`entity_type` text NOT NULL,
	`entity_id` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `attachments_entity_idx` ON `attachments` (`entity_type`,`entity_id`);--> statement-breakpoint
CREATE TABLE `audit_log` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`created_by` text,
	`archived_at` text,
	`actor_type` text NOT NULL,
	`actor_member_id` text,
	`source` text NOT NULL,
	`tool_name` text,
	`entity_type` text NOT NULL,
	`entity_id` text NOT NULL,
	`action` text NOT NULL,
	`summary` text,
	`before` text,
	`after` text,
	`parent_id` text,
	`undone_at` text,
	`undone_by` text
);
--> statement-breakpoint
CREATE INDEX `audit_created_idx` ON `audit_log` (`created_at`);--> statement-breakpoint
CREATE INDEX `audit_actor_idx` ON `audit_log` (`actor_type`,`created_at`);--> statement-breakpoint
CREATE INDEX `audit_entity_idx` ON `audit_log` (`entity_type`,`entity_id`);--> statement-breakpoint
CREATE INDEX `audit_parent_idx` ON `audit_log` (`parent_id`);--> statement-breakpoint
CREATE TABLE `companies` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`created_by` text,
	`archived_at` text,
	`name` text NOT NULL,
	`website` text,
	`industry` text,
	`size` text,
	`source` text,
	`status` text DEFAULT 'lead' NOT NULL,
	`notes` text
);
--> statement-breakpoint
CREATE INDEX `companies_name_idx` ON `companies` (`name`);--> statement-breakpoint
CREATE TABLE `contacts` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`created_by` text,
	`archived_at` text,
	`company_id` text,
	`name` text NOT NULL,
	`role` text,
	`email` text,
	`phone` text,
	`linkedin` text,
	`last_contacted_at` text
);
--> statement-breakpoint
CREATE INDEX `contacts_company_idx` ON `contacts` (`company_id`);--> statement-breakpoint
CREATE TABLE `content_posts` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`created_by` text,
	`archived_at` text,
	`title` text NOT NULL,
	`platform` text DEFAULT 'LinkedIn' NOT NULL,
	`status` text DEFAULT 'idea' NOT NULL,
	`owner_id` text,
	`publish_at` text,
	`copy` text,
	`asset_links` text DEFAULT '[]' NOT NULL,
	`posted_url` text
);
--> statement-breakpoint
CREATE INDEX `content_publish_idx` ON `content_posts` (`publish_at`);--> statement-breakpoint
CREATE TABLE `deals` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`created_by` text,
	`archived_at` text,
	`company_id` text,
	`title` text NOT NULL,
	`stage` text DEFAULT 'Lead' NOT NULL,
	`value_eur` integer,
	`offer` text,
	`owner_id` text,
	`expected_close` text,
	`next_step` text,
	`next_step_due` text,
	`lost_reason` text,
	`stage_changed_at` text,
	`last_activity_at` text
);
--> statement-breakpoint
CREATE INDEX `deals_company_idx` ON `deals` (`company_id`);--> statement-breakpoint
CREATE INDEX `deals_stage_idx` ON `deals` (`stage`);--> statement-breakpoint
CREATE TABLE `members` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`created_by` text,
	`archived_at` text,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`avatar_url` text,
	`role` text DEFAULT 'member' NOT NULL,
	`color` text NOT NULL,
	`prefs` text DEFAULT '{}' NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `members_email_idx` ON `members` (`email`);--> statement-breakpoint
CREATE TABLE `notifications` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`created_by` text,
	`archived_at` text,
	`member_id` text NOT NULL,
	`type` text NOT NULL,
	`entity_type` text,
	`entity_id` text,
	`title` text NOT NULL,
	`body` text,
	`read_at` text,
	`dedupe_key` text
);
--> statement-breakpoint
CREATE INDEX `notifications_member_idx` ON `notifications` (`member_id`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `notifications_dedupe_idx` ON `notifications` (`dedupe_key`);--> statement-breakpoint
CREATE TABLE `projects` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`created_by` text,
	`archived_at` text,
	`name` text NOT NULL,
	`company_id` text,
	`deal_id` text,
	`status` text DEFAULT 'planned' NOT NULL,
	`start_date` text,
	`deadline` text,
	`notes` text
);
--> statement-breakpoint
CREATE INDEX `projects_company_idx` ON `projects` (`company_id`);--> statement-breakpoint
CREATE TABLE `tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`created_by` text,
	`archived_at` text,
	`title` text NOT NULL,
	`notes` text,
	`status` text DEFAULT 'todo' NOT NULL,
	`owner_id` text,
	`due_date` text,
	`priority` text DEFAULT 'normal' NOT NULL,
	`company_id` text,
	`deal_id` text,
	`project_id` text,
	`completed_at` text,
	`completed_by` text,
	`recurrence` text
);
--> statement-breakpoint
CREATE INDEX `tasks_owner_idx` ON `tasks` (`owner_id`);--> statement-breakpoint
CREATE INDEX `tasks_status_idx` ON `tasks` (`status`);--> statement-breakpoint
CREATE INDEX `tasks_due_idx` ON `tasks` (`due_date`);--> statement-breakpoint
CREATE INDEX `tasks_company_idx` ON `tasks` (`company_id`);--> statement-breakpoint
CREATE INDEX `tasks_deal_idx` ON `tasks` (`deal_id`);--> statement-breakpoint
CREATE INDEX `tasks_project_idx` ON `tasks` (`project_id`);