-- Additive: every act a producing session did on the owner's words in its own chat. One row per act, kept: what the act was,
-- its body, what it answered, what stood before it, his words and when he said them, who carried it, and whether it was undone and by whom.
-- server/production-line/acts-store.ts also creates it if missing, so a copy that skipped this file still works.
CREATE TABLE IF NOT EXISTS `production_line_acts` (
	`event_id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`request_id` text NOT NULL,
	`act` text NOT NULL,
	`body` text NOT NULL,
	`result` text NOT NULL,
	`before` text NOT NULL,
	`summary` text NOT NULL,
	`his_words` text NOT NULL,
	`said_at` text NOT NULL,
	`done_by` text NOT NULL,
	`done_at` text NOT NULL,
	`undone_at` text,
	`undone_by` text,
	`undone_event_id` text
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `production_line_acts_project` ON `production_line_acts` (`project_id`,`done_at`);
