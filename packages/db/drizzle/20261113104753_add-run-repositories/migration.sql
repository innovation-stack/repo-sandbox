CREATE TABLE "run_repositories" (
	"organization_id" uuid NOT NULL,
	"run_id" uuid,
	"repository" text,
	CONSTRAINT "run_repositories_pkey" PRIMARY KEY("run_id","repository"),
	CONSTRAINT "run_repositories_repository_valid" CHECK (char_length("repository") >= 1)
);
--> statement-breakpoint
ALTER TABLE "run_repositories" ADD CONSTRAINT "run_repositories_organization_id_organizations_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id");--> statement-breakpoint
ALTER TABLE "run_repositories" ADD CONSTRAINT "run_repositories_organization_id_run_id_fkey" FOREIGN KEY ("organization_id","run_id") REFERENCES "runs"("organization_id","id") ON DELETE CASCADE;