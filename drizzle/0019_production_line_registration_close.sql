-- Additive: his own tap on a commercial registered on the Site takes it back (while nothing is offered on it) or marks it Delivered.
-- The tap is kept on the registration row: who, when, and the request it came in, which no other request may reuse. No row is changed.
ALTER TABLE `production_line_registrations` ADD COLUMN `closed_by` text;
--> statement-breakpoint
ALTER TABLE `production_line_registrations` ADD COLUMN `closed_at` text;
--> statement-breakpoint
ALTER TABLE `production_line_registrations` ADD COLUMN `closed_request_id` text;
--> statement-breakpoint
ALTER TABLE `production_line_registrations` ADD COLUMN `closed_hash` text;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `production_line_registrations_closed` ON `production_line_registrations` (`closed_request_id`);
