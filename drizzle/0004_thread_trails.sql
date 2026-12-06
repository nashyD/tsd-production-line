CREATE TABLE `trails_report_events` (
	`id` text PRIMARY KEY NOT NULL,
	`task_id` text NOT NULL,
	`request` text NOT NULL,
	`data` text NOT NULL,
	`actor` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `trails_reports` (
	`id` text PRIMARY KEY NOT NULL,
	`data` text NOT NULL,
	`revision` integer NOT NULL,
	`last_event_id` text NOT NULL,
	`updated_at` text NOT NULL
);
