CREATE TABLE `settings` (
	`key` varchar(64) NOT NULL,
	`value` text NOT NULL,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `settings_key` PRIMARY KEY(`key`)
);
--> statement-breakpoint
-- Default night charge from the old website bookings: mostly EUR 10 per transfer between 21:00 and 06:00. Editable on the Rates page.
INSERT INTO `settings` (`key`, `value`) VALUES ('night_charge', '{"amount":10,"start":"21:00","end":"06:00"}');
