SET LOCAL lock_timeout = '5s';--> statement-breakpoint
SET LOCAL statement_timeout = '30s';--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "disk_image_id" text;--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_disk_image_id_valid" CHECK ("disk_image_id" ~ '^[A-Za-z0-9-]{1,63}$');