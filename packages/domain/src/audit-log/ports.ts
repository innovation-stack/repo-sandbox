import { Context, type Duration, type Effect, type Option } from "effect";
import type { OrganizationRepository } from "../organization/ports";
import type { ProjectId } from "../project/model";
import type { StorageUnavailable } from "../storage/errors";
import type { AuditLogEntry, AuditLogEntryId, AuditLogKind } from "./model";

/** What an operation says of a change: the entry without what the store adds, its id, its organization and its time. */
export type AuditedChange = Pick<AuditLogEntry, "kind" | "projectId" | "attempt" | "reason">;

/** Which entries a read returns: of one project when named, before one entry when named, at most `limit`. */
export type AuditLogQuery = {
    readonly project: typeof ProjectId.Type | undefined;
    readonly before: typeof AuditLogEntryId.Type | undefined;
    readonly limit: number;
};

/** @effect-expect-leaking OrganizationRepository */
export class AuditLogRepository extends Context.Service<
    AuditLogRepository,
    {
        /**
         * Appends an entry for the organization, stamped with its id, its time and the organization in scope. Inside
         * another port's atomic method it is saved with that method's change, or not at all.
         */
        readonly record: (change: AuditedChange) => Effect.Effect<void, StorageUnavailable, OrganizationRepository>;
        /**
         * Up to `limit` entries of the organization, latest first, only those of the project when one is named, and only
         * those before the entry named by `before` when one is. Another organization's entries are never returned.
         */
        readonly list: (
            query: AuditLogQuery,
        ) => Effect.Effect<readonly AuditLogEntry[], StorageUnavailable, OrganizationRepository>;
        /** How many entries of the kind the organization in scope has, so a caller can number the next one. */
        readonly count: (
            kind: typeof AuditLogKind.Type,
        ) => Effect.Effect<number, StorageUnavailable, OrganizationRepository>;
        /**
         * How long ago the organization in scope's latest entry of the kind was saved, by the store's own clock, so the
         * asking process's clock plays no part; none when it has no entry of the kind.
         */
        readonly ageOfLatest: (
            kind: typeof AuditLogKind.Type,
        ) => Effect.Effect<Option.Option<Duration.Duration>, StorageUnavailable, OrganizationRepository>;
    }
>()("repo-sandbox/domain/audit-log/ports/AuditLogRepository") {}
