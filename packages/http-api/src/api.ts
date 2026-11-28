import { HttpApi, OpenApi } from "effect/http-api";
import { RateLimit } from "./middleware/rate-limited";
import { AuditLogGroup } from "./audit-log/group";
import { OrganizationGroup } from "./organization/group";
import { ProjectGroup } from "./project/group";
import { SystemGroup } from "./system/group";

/** RepoSandbox's HTTP API: http-server implements it, and web and api-tests call it through `HttpApiClient`. */
export class Api extends HttpApi.make("repo-sandbox")
    .add(SystemGroup)
    .add(OrganizationGroup)
    .add(ProjectGroup)
    .add(AuditLogGroup)
    .middleware(RateLimit)
    .prefix("/api")
    .annotateMerge(
        OpenApi.annotations({
            title: "RepoSandbox API",
            version: "0.1.0",
            description:
                "RepoSandbox runs code on a customer's repositories inside isolated sandboxes. This API answers its health check, lists, creates and shows organizations, manages an organization's projects and reads its audit log.",
        }),
    ) {}
