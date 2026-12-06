-- Removes the tables of the old task tracker, which this app no longer has. Nothing in the production line reads or writes them.
DROP TABLE IF EXISTS `thread_tasks`;
--> statement-breakpoint
DROP TABLE IF EXISTS `trails_reports`;
--> statement-breakpoint
DROP TABLE IF EXISTS `trails_report_events`;
