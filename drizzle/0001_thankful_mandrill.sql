CREATE TABLE `scan_inbox` (
	`owner` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`receipt` text NOT NULL,
	`created` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `scan_usage` (
	`owner` text PRIMARY KEY NOT NULL,
	`day` integer NOT NULL,
	`count` integer NOT NULL,
	`last` integer NOT NULL
);
