CREATE TABLE "organizations" (
	"id" uuid PRIMARY KEY,
	"name" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "projects" (
	"id" uuid PRIMARY KEY,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "projects_organization_id_id_key" UNIQUE("organization_id","id"),
	CONSTRAINT "projects_name_trimmed_length" CHECK ("name" = btrim("name") and char_length("name") between 1 and 20),
	CONSTRAINT "projects_status_known" CHECK ("status" in ('active', 'deleting'))
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY,
	"organization_id" uuid NOT NULL,
	"display_name" text NOT NULL,
	"email" text,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "projects_organization_id_lower_name_active_key" ON "projects" ("organization_id",lower("name")) WHERE "status" = 'active';--> statement-breakpoint
CREATE UNIQUE INDEX "users_organization_id_lower_email_key" ON "users" ("organization_id",lower("email")) WHERE "email" is not null;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_organization_id_organizations_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id");--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_organization_id_organizations_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id");