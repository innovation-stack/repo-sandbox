-- Custom SQL migration file, put your code below! --
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
SET LOCAL statement_timeout = '30s';--> statement-breakpoint
-- The default organization an early migration created goes, unless it holds a project: a database starts empty, and an organization is made through the product.
DELETE FROM "cloud_resources" WHERE "organization_id" = '01900000-0000-7000-8000-000000000000' AND NOT EXISTS (SELECT 1 FROM "projects" WHERE "organization_id" = '01900000-0000-7000-8000-000000000000');--> statement-breakpoint
DELETE FROM "organizations" WHERE "id" = '01900000-0000-7000-8000-000000000000' AND NOT EXISTS (SELECT 1 FROM "projects" WHERE "organization_id" = '01900000-0000-7000-8000-000000000000');
