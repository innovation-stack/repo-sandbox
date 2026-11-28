ALTER TABLE "projects" ADD COLUMN "deletion_state" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "deletion_attempt" integer;--> statement-breakpoint
CREATE INDEX "projects_deleting_idx" ON "projects" ("id") WHERE "deletion_state" = 'deleting';--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_deletion_kept_whole" CHECK (("deletion_state" is null and "deletion_attempt" is null) or ("deletion_state" in ('deleting', 'deletion failed') and "deletion_attempt" >= 1));