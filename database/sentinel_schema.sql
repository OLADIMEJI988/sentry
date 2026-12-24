-- =====================================================================
-- SENTINEL: database schema for MySQL 5.7+ / 8.x and MariaDB 10.3+
-- Import with phpMyAdmin: Import tab -> choose this file -> Go.
-- Creates the `sentinel` database (if missing) and empty tables only.
-- Note: the range CHECK on asset_signals is enforced on MySQL 8.0.16+ and
-- MariaDB 10.2+; older MySQL accepts but ignores it (the app validates too).
-- Safe to re-run: uses CREATE ... IF NOT EXISTS and never drops data.
--
-- Times are stored as BIGINT milliseconds since 1970-01-01 UTC, exactly
-- as the application uses them (JavaScript Date.now()).
-- Every row that belongs to a company carries org_id, and every foreign
-- key cascades from `organizations`, so deleting an organization removes
-- all of its data and nothing else.
-- =====================================================================
CREATE DATABASE IF NOT EXISTS `sentinel` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `sentinel`;

-- Accounts (people). Passwords are stored as scrypt hash + salt, never plain text.
CREATE TABLE IF NOT EXISTS `users` (
  `id`            CHAR(36)        NOT NULL,
  `email`         VARCHAR(255)    NOT NULL,
  `name`          VARCHAR(200)    NOT NULL,
  `password_salt` CHAR(32)        NOT NULL,
  `password_hash` CHAR(128)       NOT NULL,
  `created_at`    BIGINT UNSIGNED NOT NULL,
  `plan`          VARCHAR(20)     NOT NULL DEFAULT 'free',
  `session_version` INT UNSIGNED  NOT NULL DEFAULT 0,
  `google_sub`    VARCHAR(255)    CHARACTER SET ascii COLLATE ascii_bin NULL,
  `google_picture` VARCHAR(2048)  NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_users_email` (`email`),
  UNIQUE KEY `uq_users_google_sub` (`google_sub`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Tenants (companies). reading_time is the preferred "HH:MM" for scheduled readings.
CREATE TABLE IF NOT EXISTS `organizations` (
  `id`           CHAR(36)        NOT NULL,
  `name`         VARCHAR(200)    NOT NULL,
  `industry`     VARCHAR(60)     NOT NULL,
  `location`     VARCHAR(200)    NOT NULL DEFAULT '',
  `timezone`     VARCHAR(80)     NOT NULL,
  `reading_time` CHAR(5)         NULL,
  `created_at`   BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Who belongs to which organization, and with what role.
CREATE TABLE IF NOT EXISTS `memberships` (
  `org_id`  CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `role`    ENUM('Owner','Admin','Maintenance Manager','Reliability Engineer','Technician','Viewer') NOT NULL,
  PRIMARY KEY (`org_id`,`user_id`),
  KEY `idx_memberships_user` (`user_id`),
  CONSTRAINT `fk_mem_org`  FOREIGN KEY (`org_id`)  REFERENCES `organizations` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_mem_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Equipment. `id` is the company's own asset ID (e.g. P-204), unique within an organization.
CREATE TABLE IF NOT EXISTS `assets` (
  `org_id`       CHAR(36)          NOT NULL,
  `id`           VARCHAR(40)       NOT NULL,
  `name`         VARCHAR(200)      NOT NULL,
  `type`         VARCHAR(40)       NOT NULL,
  `manufacturer` VARCHAR(200)      NOT NULL DEFAULT '',
  `model`        VARCHAR(200)      NOT NULL DEFAULT '',
  `serial`       VARCHAR(200)      NOT NULL DEFAULT '',
  `location`     VARCHAR(200)      NOT NULL DEFAULT '',
  `system_name`  VARCHAR(200)      NOT NULL DEFAULT '',
  `criticality`  ENUM('Low','Medium','High','Critical') NOT NULL DEFAULT 'Medium',
  `lifecycle`    ENUM('Active','Under Maintenance','Out of Service','Retired') NOT NULL DEFAULT 'Active',
  `interval_days` SMALLINT UNSIGNED NOT NULL DEFAULT 7,
  `created_at`   BIGINT UNSIGNED   NOT NULL,
  PRIMARY KEY (`org_id`,`id`),
  CONSTRAINT `fk_asset_org` FOREIGN KEY (`org_id`) REFERENCES `organizations` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The readings monitored on each asset, with their expected operating range.
CREATE TABLE IF NOT EXISTS `asset_signals` (
  `org_id`     CHAR(36)     NOT NULL,
  `asset_id`   VARCHAR(40)  NOT NULL,
  `name`       VARCHAR(60)  NOT NULL,
  `unit`       VARCHAR(20)  NOT NULL DEFAULT '',
  `range_min`  DOUBLE       NOT NULL,
  `range_max`  DOUBLE       NOT NULL,
  `sort_order` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (`org_id`,`asset_id`,`name`),
  CONSTRAINT `fk_sig_asset` FOREIGN KEY (`org_id`,`asset_id`) REFERENCES `assets` (`org_id`,`id`) ON DELETE CASCADE,
  CONSTRAINT `chk_sig_range` CHECK (`range_min` < `range_max`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One row per reading event. The unique key stops the same asset+time being imported twice.
CREATE TABLE IF NOT EXISTS `readings` (
  `id`       CHAR(36)        NOT NULL,
  `org_id`   CHAR(36)        NOT NULL,
  `asset_id` VARCHAR(40)     NOT NULL,
  `taken_at` BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_reading_once` (`org_id`,`asset_id`,`taken_at`),
  CONSTRAINT `fk_reading_asset` FOREIGN KEY (`org_id`,`asset_id`) REFERENCES `assets` (`org_id`,`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The measured values of a reading (one row per signal).
CREATE TABLE IF NOT EXISTS `reading_values` (
  `reading_id` CHAR(36)    NOT NULL,
  `signal_name` VARCHAR(60) NOT NULL,
  `value`      DOUBLE      NOT NULL,
  PRIMARY KEY (`reading_id`,`signal_name`),
  CONSTRAINT `fk_rv_reading` FOREIGN KEY (`reading_id`) REFERENCES `readings` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Latest analysis per asset (replaced each time readings are analyzed).
CREATE TABLE IF NOT EXISTS `analyses` (
  `org_id`             CHAR(36)        NOT NULL,
  `asset_id`           VARCHAR(40)     NOT NULL,
  `status`             ENUM('Normal','Monitor','Investigation recommended','Maintenance recommended','High risk','Critical') NOT NULL,
  `risk_level`         ENUM('Low','Elevated','High') NOT NULL,
  `findings`           JSON            NOT NULL,
  `supporting_signals` JSON            NOT NULL,
  `recommended_action` TEXT            NOT NULL,
  `next_reading_due`   BIGINT UNSIGNED NOT NULL,
  `data_sufficiency`   ENUM('Insufficient history','Limited history','Established baseline') NOT NULL,
  `analyzed_at`        BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (`org_id`,`asset_id`),
  CONSTRAINT `fk_an_asset` FOREIGN KEY (`org_id`,`asset_id`) REFERENCES `assets` (`org_id`,`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `investigations` (
  `id`         CHAR(36)        NOT NULL,
  `org_id`     CHAR(36)        NOT NULL,
  `asset_id`   VARCHAR(40)     NOT NULL,
  `title`      VARCHAR(200)    NOT NULL,
  `status`     ENUM('Detected','Acknowledged','Investigating','Action required','Resolved','Closed') NOT NULL DEFAULT 'Acknowledged',
  `started_at` BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_inv_asset` (`org_id`,`asset_id`),
  CONSTRAINT `fk_inv_asset` FOREIGN KEY (`org_id`,`asset_id`) REFERENCES `assets` (`org_id`,`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `investigation_notes` (
  `id`               CHAR(36)        NOT NULL,
  `investigation_id` CHAR(36)        NOT NULL,
  `author`           VARCHAR(200)    NOT NULL,
  `created_at`       BIGINT UNSIGNED NOT NULL,
  `note_text`        TEXT            NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_note_inv` (`investigation_id`,`created_at`),
  CONSTRAINT `fk_note_inv` FOREIGN KEY (`investigation_id`) REFERENCES `investigations` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Work orders / maintenance activity. Deleting an investigation keeps its work orders.
CREATE TABLE IF NOT EXISTS `maintenance_records` (
  `id`               CHAR(36)        NOT NULL,
  `org_id`           CHAR(36)        NOT NULL,
  `asset_id`         VARCHAR(40)     NOT NULL,
  `title`            VARCHAR(200)    NOT NULL,
  `status`           ENUM('Required','Scheduled','In progress','Completed') NOT NULL DEFAULT 'Scheduled',
  `created_at`       BIGINT UNSIGNED NOT NULL,
  `priority`         VARCHAR(20)     NULL,
  `assignee`         VARCHAR(80)     NULL,
  `description`      TEXT            NULL,
  `investigation_id` CHAR(36)        NULL,
  PRIMARY KEY (`id`),
  KEY `idx_maint_asset` (`org_id`,`asset_id`),
  KEY `idx_maint_inv` (`investigation_id`),
  CONSTRAINT `fk_maint_asset` FOREIGN KEY (`org_id`,`asset_id`) REFERENCES `assets` (`org_id`,`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_maint_inv`   FOREIGN KEY (`investigation_id`) REFERENCES `investigations` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
