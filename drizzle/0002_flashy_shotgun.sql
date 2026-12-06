CREATE TABLE `thread_tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`data` text NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`last_event_id` text NOT NULL,
	`updated_at` text NOT NULL
);
