import type { AuditLogKind } from "@repo-sandbox/domain/audit-log/model";
import { Context } from "effect";

/**
 * The kinds of audit log entry an endpoint that changes state records, whether it succeeds or fails. The contract's
 * check fails for an endpoint that changes state and declares none, or one outside the closed set; an endpoint that
 * only reads declares none.
 */
export class Audited extends Context.Service<Audited, readonly (typeof AuditLogKind.Type)[]>()(
    "repo-sandbox/http-api/middleware/Audited",
) {}
