CREATE TABLE `production_line_source_files` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`mode` text NOT NULL,
	`expected_sha256` text NOT NULL,
	`expected_size` integer NOT NULL,
	`r2_key` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action
);
