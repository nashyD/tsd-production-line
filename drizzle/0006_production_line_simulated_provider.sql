CREATE TABLE `production_line_simulated_provider` (
	`job_id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`manifest_hash` text NOT NULL,
	`provider_job_id` text NOT NULL,
	`outcome` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action
);
