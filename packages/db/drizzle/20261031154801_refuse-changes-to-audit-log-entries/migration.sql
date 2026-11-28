-- Custom SQL migration file, put your code below! --
CREATE FUNCTION "audit_log_entries_refuse_change"() RETURNS trigger LANGUAGE plpgsql AS $f$ BEGIN RAISE insufficient_privilege; END $f$;--> statement-breakpoint

CREATE TRIGGER "audit_log_entries_no_change" BEFORE UPDATE OR DELETE ON "audit_log_entries" FOR EACH ROW EXECUTE FUNCTION "audit_log_entries_refuse_change"();--> statement-breakpoint

CREATE TRIGGER "audit_log_entries_no_truncate" BEFORE TRUNCATE ON "audit_log_entries" FOR EACH STATEMENT EXECUTE FUNCTION "audit_log_entries_refuse_change"();
