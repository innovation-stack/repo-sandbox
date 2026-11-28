import { Schema } from "effect";
import { OrganizationId } from "../organization/model";

/** A hostname as an egress rule names it: letters, digits, dots and dashes, never a scheme, a port, a path or a wildcard. */
const Hostname = Schema.String.check(
    Schema.isPattern(/^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/),
);

/** One exact path on a host: it starts with a slash and holds no query, fragment, space or wildcard. */
const ExactPath = Schema.String.check(Schema.isPattern(/^\/[A-Za-z0-9._~!$&'()+,;=:@%/-]{0,511}$/));

/**
 * @definition An Allowed host is a website address and one exact path on it to which a value from one of the customer's
 * stored secrets is added, as a header, on the Sandbox's requests for what it may do there (read only, or also send),
 * without the Sandbox seeing the value; it is not the only host a Sandbox can reach, since its outbound traffic is open.
 */
export class AllowedHost extends Schema.Class<AllowedHost>("repo-sandbox/domain/sandbox/model/AllowedHost")(
    Schema.Struct({
        host: Hostname,
        // The one path the header is added on, so a key reaches no other path of its host.
        path: ExactPath,
        methods: Schema.NonEmptyArray(Schema.Literals(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"])),
        // The header's name and the name of the secret whose value it carries, never the value itself.
        header: Schema.Struct({
            name: Schema.String.check(Schema.isPattern(/^[A-Za-z][A-Za-z0-9-]{0,63}$/)),
            secret: Schema.String.check(Schema.isPattern(/^[A-Za-z0-9-]{1,127}$/)),
        }),
    }),
) {}

/**
 * @definition Workspace: the one parent folder in a run's sandbox that holds `.agents` (the release's skill) and the
 * repositories the run works on, and is the agents' working folder; not the sandbox and not a repository.
 */
export const Workspace = Schema.String.check(Schema.isPattern(/^\/work\/[A-Za-z0-9-]{1,110}$/)).pipe(
    Schema.brand("Workspace"),
);

/**
 * @definition Analysis request: the file written in a run's workspace for its agents to read, naming the source folders,
 * the folder to keep the analysis in and what to leave out; not a run's request key.
 */
export const AnalysisRequest = Schema.String.pipe(Schema.brand("AnalysisRequest"));

/**
 * @definition Sandbox: the isolated machine one Run's code works in, inside its customer's sandbox group; it is not
 * shared with another Run or customer, and it stays after its Run's work ends, however that ends, until the Run's own
 * policy or the reaper deletes it.
 *
 * What is asked for one: its size from the organization's configuration, and the hosts a key's header is added for.
 * Its outbound traffic is open: a sandbox may call any host; not a sandbox with open inbound traffic. It asks for no
 * lifetime: no call's end deletes it.
 */
export class Sandbox extends Schema.Class<Sandbox>("repo-sandbox/domain/sandbox/model/Sandbox")(
    Schema.Struct({
        organizationId: OrganizationId,
        cpuCores: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
        memoryGib: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
        diskGib: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
        hosts: Schema.Array(AllowedHost),
    }).check(
        Schema.makeFilter(
            (sandbox) =>
                new Set(sandbox.hosts.map((allowed) => `${allowed.host}${allowed.path}`)).size ===
                    sandbox.hosts.length || "a host's path has one rule, so no two rules add a header to it",
        ),
    ),
) {}
