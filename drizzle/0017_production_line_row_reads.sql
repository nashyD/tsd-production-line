-- Additive: the reads the relay's check, the gate, the page and the home page make every few seconds, kept to the rows they
-- need. Turso bills every row a statement scans, and before this file each check scanned the whole assets and source-files tables to count them, and each
-- page read scanned every event, delivery report and account reading of every commercial. Nothing here changes a row or a column the code reads.
-- An index on every column those reads filter or sort on.
CREATE INDEX IF NOT EXISTS `production_line_assets_project` ON `production_line_assets` (`project_id`,`stage_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `production_line_validation_assets_project` ON `production_line_validation_assets` (`project_id`,`stage_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `assets_project` ON `assets` (`project_id`,`stage_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `production_line_source_files_project` ON `production_line_source_files` (`project_id`,`mode`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `production_line_events_project` ON `production_line_events` (`project_id`,`created_at`,`id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `production_line_validation_events_project` ON `production_line_validation_events` (`project_id`,`created_at`,`id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `production_line_delivery_project` ON `production_line_delivery` (`project_id`,`kind`,`line_revision`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `production_line_account_readings_account` ON `production_line_account_readings` (`account_id`,`observed_at`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `production_line_asks_project` ON `production_line_asks` (`project_id`,`created_at`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `production_line_asks_open` ON `production_line_asks` (`created_at`) WHERE answered_at IS NULL AND dismissed_at IS NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `production_line_rollout_events_project` ON `production_line_rollout_events` (`project_id`,`revision`);
--> statement-breakpoint
-- THE CHECK'S NUMBERS. Each number the relay's check answers with is kept in one row here and moved by the database itself, in the same transaction as the
-- write that moves it, so the check reads a few rows where it counted whole tables. Each row holds what the count it replaces would say:
--   assets:<project>             production_line_assets rows of the commercial with stage_id LIKE 'line:%' and bytes stored (r2_key set)
--   pilot_assets:<project>       the same in the original pilot's assets table
--   validation_assets:<project>  the same in the validation workspace, stage_id LIKE 'validation-line:%'
--   sources:<mode>:<project>     production_line_source_files rows of the commercial in that workspace with bytes stored
--   lessons                      every row of production_line_lessons
--   asks:<project>               the questions of the commercial, plus those answered, plus those dismissed
--   acts:<project>               the acts of the commercial, plus those undone
-- A missing row reads as 0, which is what the count says of a commercial with none.
CREATE TABLE IF NOT EXISTS `production_line_counts` (
	`name` text PRIMARY KEY NOT NULL,
	`n` integer NOT NULL
);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `production_line_assets_count_insert` AFTER INSERT ON `production_line_assets` WHEN NEW.r2_key IS NOT NULL AND NEW.stage_id LIKE 'line:%' BEGIN
	INSERT INTO `production_line_counts` (`name`,`n`) VALUES ('assets:'||NEW.project_id,1) ON CONFLICT(`name`) DO UPDATE SET `n`=`n`+1;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `production_line_assets_count_update` AFTER UPDATE OF `project_id`,`stage_id`,`r2_key` ON `production_line_assets` BEGIN
	INSERT INTO `production_line_counts` (`name`,`n`) VALUES ('assets:'||OLD.project_id,-(OLD.r2_key IS NOT NULL AND OLD.stage_id LIKE 'line:%')) ON CONFLICT(`name`) DO UPDATE SET `n`=`n`+excluded.`n`;
	INSERT INTO `production_line_counts` (`name`,`n`) VALUES ('assets:'||NEW.project_id,(NEW.r2_key IS NOT NULL AND NEW.stage_id LIKE 'line:%')) ON CONFLICT(`name`) DO UPDATE SET `n`=`n`+excluded.`n`;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `production_line_assets_count_delete` AFTER DELETE ON `production_line_assets` WHEN OLD.r2_key IS NOT NULL AND OLD.stage_id LIKE 'line:%' BEGIN
	UPDATE `production_line_counts` SET `n`=`n`-1 WHERE `name`='assets:'||OLD.project_id;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `assets_count_insert` AFTER INSERT ON `assets` WHEN NEW.r2_key IS NOT NULL AND NEW.stage_id LIKE 'line:%' BEGIN
	INSERT INTO `production_line_counts` (`name`,`n`) VALUES ('pilot_assets:'||NEW.project_id,1) ON CONFLICT(`name`) DO UPDATE SET `n`=`n`+1;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `assets_count_update` AFTER UPDATE OF `project_id`,`stage_id`,`r2_key` ON `assets` BEGIN
	INSERT INTO `production_line_counts` (`name`,`n`) VALUES ('pilot_assets:'||OLD.project_id,-(OLD.r2_key IS NOT NULL AND OLD.stage_id LIKE 'line:%')) ON CONFLICT(`name`) DO UPDATE SET `n`=`n`+excluded.`n`;
	INSERT INTO `production_line_counts` (`name`,`n`) VALUES ('pilot_assets:'||NEW.project_id,(NEW.r2_key IS NOT NULL AND NEW.stage_id LIKE 'line:%')) ON CONFLICT(`name`) DO UPDATE SET `n`=`n`+excluded.`n`;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `assets_count_delete` AFTER DELETE ON `assets` WHEN OLD.r2_key IS NOT NULL AND OLD.stage_id LIKE 'line:%' BEGIN
	UPDATE `production_line_counts` SET `n`=`n`-1 WHERE `name`='pilot_assets:'||OLD.project_id;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `production_line_validation_assets_count_insert` AFTER INSERT ON `production_line_validation_assets` WHEN NEW.r2_key IS NOT NULL AND NEW.stage_id LIKE 'validation-line:%' BEGIN
	INSERT INTO `production_line_counts` (`name`,`n`) VALUES ('validation_assets:'||NEW.project_id,1) ON CONFLICT(`name`) DO UPDATE SET `n`=`n`+1;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `production_line_validation_assets_count_update` AFTER UPDATE OF `project_id`,`stage_id`,`r2_key` ON `production_line_validation_assets` BEGIN
	INSERT INTO `production_line_counts` (`name`,`n`) VALUES ('validation_assets:'||OLD.project_id,-(OLD.r2_key IS NOT NULL AND OLD.stage_id LIKE 'validation-line:%')) ON CONFLICT(`name`) DO UPDATE SET `n`=`n`+excluded.`n`;
	INSERT INTO `production_line_counts` (`name`,`n`) VALUES ('validation_assets:'||NEW.project_id,(NEW.r2_key IS NOT NULL AND NEW.stage_id LIKE 'validation-line:%')) ON CONFLICT(`name`) DO UPDATE SET `n`=`n`+excluded.`n`;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `production_line_validation_assets_count_delete` AFTER DELETE ON `production_line_validation_assets` WHEN OLD.r2_key IS NOT NULL AND OLD.stage_id LIKE 'validation-line:%' BEGIN
	UPDATE `production_line_counts` SET `n`=`n`-1 WHERE `name`='validation_assets:'||OLD.project_id;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `production_line_source_files_count_insert` AFTER INSERT ON `production_line_source_files` WHEN NEW.r2_key IS NOT NULL BEGIN
	INSERT INTO `production_line_counts` (`name`,`n`) VALUES ('sources:'||NEW.mode||':'||NEW.project_id,1) ON CONFLICT(`name`) DO UPDATE SET `n`=`n`+1;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `production_line_source_files_count_update` AFTER UPDATE OF `project_id`,`mode`,`r2_key` ON `production_line_source_files` BEGIN
	INSERT INTO `production_line_counts` (`name`,`n`) VALUES ('sources:'||OLD.mode||':'||OLD.project_id,-(OLD.r2_key IS NOT NULL)) ON CONFLICT(`name`) DO UPDATE SET `n`=`n`+excluded.`n`;
	INSERT INTO `production_line_counts` (`name`,`n`) VALUES ('sources:'||NEW.mode||':'||NEW.project_id,(NEW.r2_key IS NOT NULL)) ON CONFLICT(`name`) DO UPDATE SET `n`=`n`+excluded.`n`;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `production_line_source_files_count_delete` AFTER DELETE ON `production_line_source_files` WHEN OLD.r2_key IS NOT NULL BEGIN
	UPDATE `production_line_counts` SET `n`=`n`-1 WHERE `name`='sources:'||OLD.mode||':'||OLD.project_id;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `production_line_lessons_count_insert` AFTER INSERT ON `production_line_lessons` BEGIN
	INSERT INTO `production_line_counts` (`name`,`n`) VALUES ('lessons',1) ON CONFLICT(`name`) DO UPDATE SET `n`=`n`+1;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `production_line_lessons_count_delete` AFTER DELETE ON `production_line_lessons` BEGIN
	UPDATE `production_line_counts` SET `n`=`n`-1 WHERE `name`='lessons';
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `production_line_asks_count_insert` AFTER INSERT ON `production_line_asks` BEGIN
	INSERT INTO `production_line_counts` (`name`,`n`) VALUES ('asks:'||NEW.project_id,1+(NEW.answered_at IS NOT NULL)+(NEW.dismissed_at IS NOT NULL)) ON CONFLICT(`name`) DO UPDATE SET `n`=`n`+excluded.`n`;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `production_line_asks_count_update` AFTER UPDATE OF `project_id`,`answered_at`,`dismissed_at` ON `production_line_asks` BEGIN
	INSERT INTO `production_line_counts` (`name`,`n`) VALUES ('asks:'||OLD.project_id,-(1+(OLD.answered_at IS NOT NULL)+(OLD.dismissed_at IS NOT NULL))) ON CONFLICT(`name`) DO UPDATE SET `n`=`n`+excluded.`n`;
	INSERT INTO `production_line_counts` (`name`,`n`) VALUES ('asks:'||NEW.project_id,1+(NEW.answered_at IS NOT NULL)+(NEW.dismissed_at IS NOT NULL)) ON CONFLICT(`name`) DO UPDATE SET `n`=`n`+excluded.`n`;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `production_line_asks_count_delete` AFTER DELETE ON `production_line_asks` BEGIN
	UPDATE `production_line_counts` SET `n`=`n`-(1+(OLD.answered_at IS NOT NULL)+(OLD.dismissed_at IS NOT NULL)) WHERE `name`='asks:'||OLD.project_id;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `production_line_acts_count_insert` AFTER INSERT ON `production_line_acts` BEGIN
	INSERT INTO `production_line_counts` (`name`,`n`) VALUES ('acts:'||NEW.project_id,1+(NEW.undone_at IS NOT NULL)) ON CONFLICT(`name`) DO UPDATE SET `n`=`n`+excluded.`n`;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `production_line_acts_count_update` AFTER UPDATE OF `project_id`,`undone_at` ON `production_line_acts` BEGIN
	INSERT INTO `production_line_counts` (`name`,`n`) VALUES ('acts:'||OLD.project_id,-(1+(OLD.undone_at IS NOT NULL))) ON CONFLICT(`name`) DO UPDATE SET `n`=`n`+excluded.`n`;
	INSERT INTO `production_line_counts` (`name`,`n`) VALUES ('acts:'||NEW.project_id,1+(NEW.undone_at IS NOT NULL)) ON CONFLICT(`name`) DO UPDATE SET `n`=`n`+excluded.`n`;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `production_line_acts_count_delete` AFTER DELETE ON `production_line_acts` BEGIN
	UPDATE `production_line_counts` SET `n`=`n`-(1+(OLD.undone_at IS NOT NULL)) WHERE `name`='acts:'||OLD.project_id;
END;
--> statement-breakpoint
-- The counts as they stand, written after every trigger above exists, so a row that goes in while this file runs is counted once: by its trigger
-- and then by the seed, which replaces whatever the triggers wrote with the count itself.
INSERT OR REPLACE INTO `production_line_counts` (`name`,`n`) SELECT 'assets:'||project_id,COUNT(*) FROM `production_line_assets` WHERE r2_key IS NOT NULL AND stage_id LIKE 'line:%' GROUP BY project_id;
--> statement-breakpoint
INSERT OR REPLACE INTO `production_line_counts` (`name`,`n`) SELECT 'pilot_assets:'||project_id,COUNT(*) FROM `assets` WHERE r2_key IS NOT NULL AND stage_id LIKE 'line:%' GROUP BY project_id;
--> statement-breakpoint
INSERT OR REPLACE INTO `production_line_counts` (`name`,`n`) SELECT 'validation_assets:'||project_id,COUNT(*) FROM `production_line_validation_assets` WHERE r2_key IS NOT NULL AND stage_id LIKE 'validation-line:%' GROUP BY project_id;
--> statement-breakpoint
INSERT OR REPLACE INTO `production_line_counts` (`name`,`n`) SELECT 'sources:'||mode||':'||project_id,COUNT(*) FROM `production_line_source_files` WHERE r2_key IS NOT NULL GROUP BY project_id,mode;
--> statement-breakpoint
INSERT OR REPLACE INTO `production_line_counts` (`name`,`n`) SELECT 'lessons',COUNT(*) FROM `production_line_lessons`;
--> statement-breakpoint
INSERT OR REPLACE INTO `production_line_counts` (`name`,`n`) SELECT 'asks:'||project_id,COUNT(*)+COUNT(answered_at)+COUNT(dismissed_at) FROM `production_line_asks` GROUP BY project_id;
--> statement-breakpoint
INSERT OR REPLACE INTO `production_line_counts` (`name`,`n`) SELECT 'acts:'||project_id,COUNT(*)+COUNT(undone_at) FROM `production_line_acts` GROUP BY project_id;
