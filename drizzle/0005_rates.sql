CREATE TABLE `rate_prices` (
	`rate_id` int unsigned NOT NULL,
	`pax_max` int NOT NULL,
	`price` decimal(10,2) NOT NULL,
	CONSTRAINT `rate_prices_rate_id_pax_max_pk` PRIMARY KEY(`rate_id`,`pax_max`)
);
--> statement-breakpoint
CREATE TABLE `rates` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`pickup_location_id` int unsigned NOT NULL,
	`drop_location_id` int unsigned NOT NULL,
	`trip_type` enum('one_way','round_trip') NOT NULL,
	`business_surcharge` decimal(10,2) NOT NULL DEFAULT 0,
	`legacy_id` int,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `rates_id` PRIMARY KEY(`id`),
	CONSTRAINT `rates_route_trip_unique` UNIQUE(`pickup_location_id`,`drop_location_id`,`trip_type`),
	CONSTRAINT `rates_legacy_unique` UNIQUE(`legacy_id`)
);
--> statement-breakpoint
ALTER TABLE `rate_prices` ADD CONSTRAINT `rate_prices_rate_id_rates_id_fk` FOREIGN KEY (`rate_id`) REFERENCES `rates`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `rates` ADD CONSTRAINT `rates_pickup_location_id_locations_id_fk` FOREIGN KEY (`pickup_location_id`) REFERENCES `locations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `rates` ADD CONSTRAINT `rates_drop_location_id_locations_id_fk` FOREIGN KEY (`drop_location_id`) REFERENCES `locations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `rates_drop_idx` ON `rates` (`drop_location_id`);