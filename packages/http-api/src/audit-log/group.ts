import { AuditLogEntryId, AuditLogKind, AuditLogReason } from "@repo-sandbox/domain/audit-log/model";
import { ProjectId } from "@repo-sandbox/domain/project/model";
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema, OpenApi } from "effect/http-api";
import { OrganizationNotFoundBody } from "../middleware/organization-not-found";
import { StorageUnavailableBody } from "../middleware/storage-unavailable";

export { OrganizationNotFoundBody, StorageUnavailableBody };

/** One audit log entry, as a read answers it: what happened, to which project, when, at which attempt and why it failed. */
export class ListedAuditLogEntry extends Schema.Class<ListedAuditLogEntry>(
    "repo-sandbox/http-api/groups/audit-log/ListedAuditLogEntry",
)(
    Schema.Struct({
        id: AuditLogEntryId.annotate({ description: "The entry's identifier, which orders entries by time." }),
        project: Schema.NullOr(ProjectId).annotate({
            description: "The identifier of the project it happened to; null for what happened to the organization.",
        }),
        kind: AuditLogKind.annotate({ description: "What happened, one of a closed set." }),
        attempt: Schema.Int.annotate({ description: "Which attempt it was, from 1." }),
        reason: Schema.NullOr(AuditLogReason).annotate({
            description: "Why it failed, one of a closed set; null unless the kind is a failure.",
        }),
        occurredAt: Schema.String.annotate({ description: "When it happened, as an ISO 8601 time in UTC." }),
    }).annotate({ description: "One thing that happened to an organization or a project." }),
) {}

/** What `/api/organizations/{organization}/audit-log` answers: one page of entries, latest first, and the way to the earlier ones. */
export class AuditLogPage extends Schema.Class<AuditLogPage>("repo-sandbox/http-api/groups/audit-log/AuditLogPage")(
    Schema.Struct({
        entries: Schema.Array(ListedAuditLogEntry).annotate({
            description: "The latest entries, latest first; empty when nothing has happened yet.",
        }),
        earlier: Schema.NullOr(AuditLogEntryId).annotate({
            description:
                "Pass it as `before` to read the entries before this page; null when this page reaches the first.",
        }),
    }).annotate({ description: "One page of an audit log." }),
) {}

/** The address of an organization, as the audit log's endpoint takes it. */
const organizationAddress = {
    organization: Schema.String.annotate({
        description: "The organization's address name; text that is not an address name names no organization.",
    }),
};

/** Endpoints about an organization's audit log: `client.auditLog.list()`. */
export class AuditLogGroup extends HttpApiGroup.make("auditLog")
    .add(
        HttpApiEndpoint.get("list", "/organizations/:organization/audit-log", {
            params: organizationAddress,
            query: {
                project: Schema.optional(
                    ProjectId.annotate({ description: "Only the entries of the project with this identifier." }),
                ),
                before: Schema.optional(
                    AuditLogEntryId.annotate({
                        description: "Only the entries before the one with this identifier: a page's `earlier`.",
                    }),
                ),
            },
            success: AuditLogPage,
            error: [
                OrganizationNotFoundBody.pipe(HttpApiSchema.status(404)),
                StorageUnavailableBody.pipe(HttpApiSchema.status(503)),
            ],
        }).annotateMerge(
            OpenApi.annotations({
                summary: "Read the audit log of the organization an address names",
                description:
                    "Answers one page of the organization's audit log, latest first, narrowed to one project when `project` is given, which also reads a deleted project's log. Only the organization's own entries are ever answered. Fails with 404 when no organization has the address name and with 503 while the store cannot be reached.",
            }),
        ),
    )
    .annotateMerge(
        OpenApi.annotations({ title: "Audit log", description: "What happened to an organization and its projects." }),
    ) {}
