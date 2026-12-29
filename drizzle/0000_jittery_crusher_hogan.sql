CREATE TABLE `bills` (
	`code` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`data` text NOT NULL,
	`summary` text NOT NULL,
	`rev` integer NOT NULL,
	`created` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `bills_owner_time` ON `bills` (`owner`,`created`);