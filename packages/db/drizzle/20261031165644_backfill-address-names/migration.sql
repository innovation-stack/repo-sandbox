-- Custom SQL migration file, put your code below! --
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
SET LOCAL statement_timeout = '30s';--> statement-breakpoint
UPDATE "organizations" SET "name" = 'Default', "slug" = 'default' WHERE "id" = '01900000-0000-7000-8000-000000000000' AND "slug" IS NULL;--> statement-breakpoint
DO $$
DECLARE
	project record;
	base text;
	candidate text;
	suffix integer;
BEGIN
	FOR project IN SELECT "id", "organization_id", "name" FROM "projects" WHERE "slug" IS NULL ORDER BY "created_at", "id" LOOP
		base := trim(both '-' from regexp_replace(lower(regexp_replace(normalize(project."name", NFKD), '[\u0300-\u036f]', '', 'g')), '[^a-z0-9]+', '-', 'g'));
		IF base = '' THEN
			base := 'project';
		END IF;
		candidate := base;
		suffix := 1;
		WHILE EXISTS (SELECT 1 FROM "projects" WHERE "organization_id" = project."organization_id" AND "slug" = candidate) LOOP
			suffix := suffix + 1;
			candidate := base || '-' || suffix;
		END LOOP;
		UPDATE "projects" SET "slug" = candidate WHERE "id" = project."id";
	END LOOP;
END $$;
