CREATE TABLE `production_line_delivery` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`request_hash` text NOT NULL,
	`actor` text NOT NULL,
	`kind` text NOT NULL,
	`line_revision` integer,
	`decision_ids` text,
	`at` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action
);
