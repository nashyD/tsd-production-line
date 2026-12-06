ALTER TABLE `assets` ADD `expected_sha256` text;--> statement-breakpoint
ALTER TABLE `assets` ADD `expected_size` integer DEFAULT 0 NOT NULL;