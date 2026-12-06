-- Additive setup: applied0013 already owns subscriptions and review events.
CREATE TABLE `production_line_push_settings` (
	`singleton` integer PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`public_key` text NOT NULL,
	`private_key` text NOT NULL,
	`subject` text NOT NULL,
	`key_id` text NOT NULL,
	`created_at` text NOT NULL,
	`last_test_id` text,
	`last_test_at` integer,
	CONSTRAINT "production_line_push_settings_singleton" CHECK("production_line_push_settings"."singleton"=1)
);
--> statement-breakpoint
ALTER TABLE `production_line_push_subscriptions` ADD `key_id` text;
--> statement-breakpoint
CREATE TABLE `production_line_push_tests` (
	`owner_id` text NOT NULL,
	`request_id` text NOT NULL,
	`endpoint_hash` text NOT NULL,
	`result` text NOT NULL,
	`created_at` text NOT NULL,
	`confirmed_at` text,
	PRIMARY KEY(`owner_id`, `request_id`)
);
