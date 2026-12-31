CREATE TABLE IF NOT EXISTS `events` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`message` text NOT NULL,
	`percent` integer,
	`email_status` text NOT NULL,
	`recipient_count` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `events_time_idx` ON `events` (`created_at`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `readings` (
	`id` text PRIMARY KEY NOT NULL,
	`distance` real,
	`percent` integer,
	`quality` text NOT NULL,
	`recorded_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `readings_time_idx` ON `readings` (`recorded_at`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `recipients` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`role` text NOT NULL,
	`enabled` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `recipients_email_unique` ON `recipients` (`email`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `tank_runtime` (
	`id` integer PRIMARY KEY NOT NULL,
	`last_status` text DEFAULT 'waiting' NOT NULL,
	`last_alert_at` integer DEFAULT 0 NOT NULL,
	`last_alert_status` text DEFAULT '' NOT NULL,
	`last_test_at` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `tank_settings` (
	`id` integer PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`name` text NOT NULL,
	`location` text NOT NULL,
	`low` integer DEFAULT 20 NOT NULL,
	`high` integer DEFAULT 90 NOT NULL,
	`cooldown` integer DEFAULT 30 NOT NULL,
	`created_at` integer NOT NULL
);
