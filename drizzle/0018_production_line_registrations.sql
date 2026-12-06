-- Additive: a new commercial drafted on the owner's words, one row for each version of the draft, with his own decision on it. An approved row
-- is read beside PROJECT_POLICY in lib/production-line/rollout.ts, so registering a commercial needs no release. Nothing here touches another table.
-- server/production-line/registration-store.ts also creates it if missing, so a copy that skipped this file still works.
CREATE TABLE IF NOT EXISTS `production_line_registrations` (
	`project_id` text NOT NULL,
	`version` integer NOT NULL,
	`state` text NOT NULL,
	`draft` text NOT NULL,
	`his_words` text NOT NULL,
	`said_at` text NOT NULL,
	`via` text NOT NULL,
	`token_id` text,
	`drafted_by` text NOT NULL,
	`drafted_label` text NOT NULL,
	`drafted_at` text NOT NULL,
	`request_id` text NOT NULL UNIQUE,
	`request_hash` text NOT NULL,
	`decided_by` text,
	`decided_at` text,
	`lines` text,
	`decided_request_id` text UNIQUE,
	`decided_hash` text,
	PRIMARY KEY (`project_id`, `version`)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `production_line_registrations_via` ON `production_line_registrations` (`via`,`state`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `production_line_registrations_state` ON `production_line_registrations` (`state`,`drafted_at`);
