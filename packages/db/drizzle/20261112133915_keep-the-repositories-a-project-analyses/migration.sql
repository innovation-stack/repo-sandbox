CREATE TABLE "chosen_repositories" (
	"organization_id" uuid NOT NULL,
	"project_id" uuid,
	"repository" text,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "chosen_repositories_pkey" PRIMARY KEY("project_id","repository"),
	CONSTRAINT "chosen_repositories_repository_valid" CHECK (char_length("repository") >= 1)
);
--> statement-breakpoint
ALTER TABLE "chosen_repositories" ADD CONSTRAINT "chosen_repositories_organization_id_organizations_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id");--> statement-breakpoint
ALTER TABLE "chosen_repositories" ADD CONSTRAINT "chosen_repositories_organization_id_project_id_fkey" FOREIGN KEY ("organization_id","project_id") REFERENCES "projects"("organization_id","id") ON DELETE CASCADE;