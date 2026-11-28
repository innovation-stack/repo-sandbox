import { Effect } from "effect";
import type { ProjectId } from "../project/model";
import type { AuditLogEntryId } from "./model";
import { AuditLogRepository } from "./ports";

/** How many entries one read of an audit log returns. */
const auditLogPageSize = 50;

/**
 * One page of the audit log of the organization a call acts for, latest first, so a log that grows without bound is
 * never read whole.
 * @param from `project` narrows it to one project's entries, deleted or not; `before` is the `earlier` an earlier page
 *     answered, and leaves the entries before it
 * @returns the entries, and the id to pass as `before` to read the ones before them, or null when there are none
 */
export const readAuditLog = (from: {
    readonly project: typeof ProjectId.Type | undefined;
    readonly before: typeof AuditLogEntryId.Type | undefined;
}) =>
    Effect.gen(function* () {
        const repository = yield* AuditLogRepository;
        // One more than a page: its presence says earlier entries exist.
        const found = yield* repository.list({ ...from, limit: auditLogPageSize + 1 });
        const entries = found.slice(0, auditLogPageSize);
        const earlier = found.length > auditLogPageSize ? (entries.at(-1)?.id ?? null) : null;
        return { entries, earlier };
    });
