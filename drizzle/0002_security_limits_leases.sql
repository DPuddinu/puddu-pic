CREATE TABLE `request_limits` (
	`key` text PRIMARY KEY NOT NULL,
	`hits` integer DEFAULT 0 NOT NULL,
	`reset_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `claimed_storage_keys` (
	`key` text PRIMARY KEY NOT NULL,
	`photo_id` text NOT NULL,
	FOREIGN KEY (`photo_id`) REFERENCES `photos`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT OR IGNORE INTO `claimed_storage_keys` (`key`, `photo_id`)
SELECT `r2_key`, `id` FROM `photos` WHERE `r2_key` IS NOT NULL;
--> statement-breakpoint
INSERT OR IGNORE INTO `claimed_storage_keys` (`key`, `photo_id`)
SELECT `preview_r2_key`, `id` FROM `photos` WHERE `preview_r2_key` IS NOT NULL;
--> statement-breakpoint
ALTER TABLE `gallery_download_jobs` ADD `lease_id` text;
