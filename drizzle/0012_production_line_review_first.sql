CREATE TABLE `production_line_asks` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`step` text,
	`question` text NOT NULL,
	`choices` text NOT NULL,
	`recommended` text,
	`session` text NOT NULL,
	`created_at` text NOT NULL,
	`answered_at` text,
	`answer_key` text,
	`answered_by` text,
	`dismissed_at` text,
	`dismissed_by` text,
	`request_id` text NOT NULL,
	`request_hash` text NOT NULL,
	`actor` text NOT NULL,
	`received_at` text NOT NULL,
	`settled_request_id` text,
	`settled_hash` text,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `production_line_asks_request` ON `production_line_asks` (`request_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `production_line_asks_settled` ON `production_line_asks` (`settled_request_id`);--> statement-breakpoint
CREATE TABLE `production_line_cards` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`shot_id` text NOT NULL,
	`number` integer NOT NULL,
	`sha256` text NOT NULL,
	`body` text NOT NULL,
	`event_id` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `production_line_guard_beats` (
	`project_id` text PRIMARY KEY NOT NULL,
	`state` text NOT NULL,
	`seen_at` text NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `production_line_lessons` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`request_hash` text NOT NULL,
	`actor` text NOT NULL,
	`kind` text NOT NULL,
	`lesson_id` text NOT NULL,
	`number` integer,
	`words` text,
	`rule` text,
	`scope` text,
	`family` text,
	`from_ref` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `production_line_lessons_number` ON `production_line_lessons` (`number`) WHERE kind='add';--> statement-breakpoint
CREATE UNIQUE INDEX `production_line_lessons_retired` ON `production_line_lessons` (`lesson_id`) WHERE kind='retire';