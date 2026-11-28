import { readAuditLog } from "@repo-sandbox/domain/audit-log/operations";
import { inOrganization } from "@repo-sandbox/domain/organization/operations";
import { forProject } from "@repo-sandbox/domain/project/operations";
import { Api } from "@repo-sandbox/http-api";
import { AuditLogPage, ListedAuditLogEntry } from "@repo-sandbox/http-api/audit-log/group";
import { Effect } from "effect";
import { organizationNotFound, storageUnavailable } from "../../shared/failures";
import { HttpApiBuilder } from "effect/http-api";

/**
 * `/organizations/{organization}/audit-log`: one page of the audit log of the organization the address names, in the
 * order the domain reads it, narrowed to a project when asked; an address that names no organization is refused as not
 * found before anything is read. The domain's failures keep no code; each becomes the contract's body with its code here.
 */
export const AuditLogHandlers = HttpApiBuilder.group(Api, "auditLog", (handlers) =>
    handlers.handle("list", ({ params, query }) =>
        inOrganization(params.organization, () =>
            readAuditLog({ project: query.project, before: query.before }).pipe(
                // A call that names a project records its id on the request's span.
                (read) => (query.project === undefined ? read : read.pipe(forProject(query.project))),
            ),
        ).pipe(
            Effect.map(
                ({ entries, earlier }) =>
                    new AuditLogPage({
                        entries: entries.map(
                            ({ id, projectId, kind, attempt, reason, occurredAt }) =>
                                new ListedAuditLogEntry({
                                    id,
                                    project: projectId,
                                    kind,
                                    attempt,
                                    reason,
                                    occurredAt: occurredAt.toISOString(),
                                }),
                        ),
                        earlier,
                    }),
            ),
            Effect.catchTags({
                OrganizationNotFound: organizationNotFound,
                StorageUnavailable: storageUnavailable,
            }),
        ),
    ),
);
