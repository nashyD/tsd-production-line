CREATE TABLE `production_line_relay_beats` (
	`project_id` text PRIMARY KEY NOT NULL,
	`last_seen` text NOT NULL,
	`last_carried` text,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action
);
