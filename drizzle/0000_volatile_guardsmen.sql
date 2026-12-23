CREATE TABLE `rooms` (
	`code` text PRIMARY KEY NOT NULL,
	`host` text NOT NULL,
	`guest` text,
	`revision` integer DEFAULT 0 NOT NULL,
	`updated` integer NOT NULL,
	`battle` text NOT NULL
);
