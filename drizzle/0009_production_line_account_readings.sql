CREATE TABLE `production_line_account_readings` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`request_hash` text NOT NULL,
	`actor` text NOT NULL,
	`account_id` text NOT NULL,
	`amount_minor` integer NOT NULL,
	`scale` integer NOT NULL,
	`unit` text NOT NULL,
	`plan` text,
	`observed_at` text NOT NULL,
	`reported_by` text NOT NULL,
	`source` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action
);
