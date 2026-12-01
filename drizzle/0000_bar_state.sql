CREATE TABLE IF NOT EXISTS `bar_state` (
 `id` text PRIMARY KEY NOT NULL,
 `body` text NOT NULL,
 `version` integer DEFAULT 0 NOT NULL,
 `owner` text
);
