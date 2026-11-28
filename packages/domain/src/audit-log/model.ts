import { Schema } from "effect";
import { FailureReason, OrganizationId } from "../organization/model";
import { ProjectId } from "../project/model";

/** @definition An Audit log entry id is the identifier of one audit log entry; it is not a project's or an organization's id. */
export const AuditLogEntryId = Schema.String.check(Schema.isUUID(7)).pipe(Schema.brand("AuditLogEntryId"));

/**
 * @definition An Audit log kind says what happened to an organization or a project, one of a closed set; it is not
 * free text.
 */
export const AuditLogKind = Schema.Literals([
    "organization created",
    "organization deleted",
    "project created",
    "preparation started",
    "preparation succeeded",
    "preparation failed",
    "code host connection started",
    "code host connected",
    "code host disconnected",
    "repositories saved",
    "exclusions changed",
    "deletion started",
    "deletion failed",
    "deletion finished",
    "run environment created",
    "run environment released",
]);

/** @definition An Audit log reason says why a failure happened, one of a closed set; it is not a message. */
export const AuditLogReason = FailureReason;

const failureKinds: readonly (typeof AuditLogKind.Type)[] = ["preparation failed", "deletion failed"];

/**
 * @definition An Audit log entry is one recorded thing that happened to an organization or a project, with when, what
 * kind and the attempt; it is not a log line and holds no free text.
 */
export class AuditLogEntry extends Schema.Class<AuditLogEntry>("repo-sandbox/domain/audit-log/model/AuditLogEntry")(
    Schema.Struct({
        id: AuditLogEntryId,
        organizationId: OrganizationId,
        projectId: Schema.NullOr(ProjectId),
        kind: AuditLogKind,
        attempt: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
        reason: Schema.NullOr(AuditLogReason),
        occurredAt: Schema.Date,
    }).check(
        Schema.makeFilter(
            (entry) =>
                failureKinds.includes(entry.kind) === (entry.reason !== null) ||
                "an entry has a reason when, and only when, it is a failure",
        ),
    ),
) {}
