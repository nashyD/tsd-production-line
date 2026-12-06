-- Additive: who leads each commercial. One row per change, never rewritten; the newest row for a commercial is its lead, and an
-- empty person_id means the owner leads it. server/production-line/leads.ts also creates it if missing, so a copy that skipped this file still works.
CREATE TABLE IF NOT EXISTS `production_line_leads` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`person_id` text NOT NULL,
	`set_at` text NOT NULL,
	`set_by` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `production_line_leads_project` ON `production_line_leads` (`project_id`,`set_at`);
