-- Tell every api replica a Run has a new event. The payload is the event's id only: NOTIFY caps payloads at 8 KB,
-- and a listener reads the row (scoped to its workspace) from run_events.
CREATE FUNCTION run_events_notify() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    PERFORM pg_notify('run_events', NEW.run_id::text || ':' || NEW.id::text);
    RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER run_events_notify AFTER INSERT ON run_events FOR EACH ROW EXECUTE FUNCTION run_events_notify();
