CREATE TABLE `admin_login_limits` (
	`key` text PRIMARY KEY NOT NULL,
	`failures` integer DEFAULT 0 NOT NULL,
	`reset_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `admin_auth_state` (
	`id` text PRIMARY KEY NOT NULL,
	`token_version` integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `admin_revoked_tokens` (
	`jti` text PRIMARY KEY NOT NULL,
	`expires_at` integer NOT NULL
);
--> statement-breakpoint
DELETE FROM `ratings` WHERE `rowid` NOT IN (
	SELECT MIN(`rowid`) FROM `ratings` GROUP BY `photo_id`, `client_fingerprint`
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ratings_photo_fingerprint` ON `ratings` (`photo_id`,`client_fingerprint`);
--> statement-breakpoint
UPDATE `photos` SET `r2_key` = NULL WHERE `r2_key` IS NOT NULL AND `rowid` NOT IN (
	SELECT MIN(`rowid`) FROM `photos` WHERE `r2_key` IS NOT NULL GROUP BY `r2_key`
);
--> statement-breakpoint
UPDATE `photos` SET `preview_r2_key` = NULL WHERE `preview_r2_key` IS NOT NULL AND `rowid` NOT IN (
	SELECT MIN(`rowid`) FROM `photos` WHERE `preview_r2_key` IS NOT NULL GROUP BY `preview_r2_key`
);
--> statement-breakpoint
CREATE UNIQUE INDEX `photos_r2_key` ON `photos` (`r2_key`);
--> statement-breakpoint
CREATE UNIQUE INDEX `photos_preview_r2_key` ON `photos` (`preview_r2_key`);
