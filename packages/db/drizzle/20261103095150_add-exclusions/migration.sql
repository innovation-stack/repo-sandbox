CREATE TABLE "exclusions" (
	"organization_id" uuid NOT NULL,
	"project_id" uuid,
	"repository" text,
	"path" text,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "exclusions_pkey" PRIMARY KEY("project_id","repository","path"),
	CONSTRAINT "exclusions_repository_valid" CHECK (char_length("repository") >= 1),
	CONSTRAINT "exclusions_path_valid" CHECK (char_length("path") between 1 and 4096 and "path" !~ '[\x01-\x1f\x7f]' and "path" !~ '(^|/)(\.{0,2})(/|$)')
);
--> statement-breakpoint
ALTER TABLE "exclusions" ADD CONSTRAINT "exclusions_organization_id_organizations_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id");--> statement-breakpoint
ALTER TABLE "exclusions" ADD CONSTRAINT "exclusions_organization_id_project_id_fkey" FOREIGN KEY ("organization_id","project_id") REFERENCES "projects"("organization_id","id") ON DELETE CASCADE;