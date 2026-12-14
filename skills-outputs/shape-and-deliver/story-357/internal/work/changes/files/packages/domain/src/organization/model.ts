import { Schema, SchemaTransformation } from "effect";

/**
 * @definition The name rules say what a name inside the product may be: one to twenty letters, digits or spaces, with
 * no space at either end; they are not the rules of an address name.
 */
// The checks keep their order: apps/web/src/features/project/name-rules.ts reads them by position.
export const nameRules = {
    composed: SchemaTransformation.transform<string, string>({
        decode: (name) => name.normalize("NFC"),
        encode: (name) => name,
    }),
    checks: [
        Schema.isTrimmed(),
        Schema.isBetweenCodePoints(1, 20),
        Schema.isPattern(/^[\p{L}\p{M}\p{N} ]+$/u, { message: "letters, digits or spaces only" }),
    ],
} as const;

/**
 * @definition The slug rules say what a short address name may be: lowercase, with single hyphens between its parts;
 * they are not the rules of a name.
 */
export const slugRules = Schema.isPattern(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message: "lowercase letters and digits, joined by single hyphens",
});

/**
 * @definition Making a slug is making the short address name of an organization or a project from its name, lowercase
 * with single hyphens; it is not the name and not the identifier.
 * @param name a name that follows the name rules
 * @returns the address name, or undefined when the name holds no Latin letter or digit
 */
export const slugOf = (name: string): string | undefined => {
    const slug = name
        .normalize("NFKD")
        .replace(/\p{M}/gu, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
    return slug === "" ? undefined : slug;
};

/**
 * @definition The next free slug is the address name a name makes, or that name followed by -2, -3 and so on when it
 * is taken; once given it is never changed, and it is not the name or the identifier.
 * @param slug the address name a name makes
 * @param taken the address names already used
 * @param number the suffix to try, 1 meaning none; callers leave it out
 * @returns the first address name not in `taken`
 */
export const nextFreeSlug = (slug: string, taken: ReadonlySet<string>, number = 1): string => {
    const candidate = number === 1 ? slug : `${slug}-${number}`;
    return taken.has(candidate) ? nextFreeSlug(slug, taken, number + 1) : candidate;
};

/** @definition An Organization id is the identifier of one organization; it is not a project's or a user's id. */
export const OrganizationId = Schema.String.check(Schema.isUUID(7)).pipe(Schema.brand("OrganizationId"));

/**
 * @definition An Organization name is what a person calls an organization, with the same rules as a project name and
 * unique ignoring case; it is not its address name.
 */
export const OrganizationName = Schema.String.pipe(
    Schema.decode(nameRules.composed),
    Schema.check(...nameRules.checks),
    Schema.brand("OrganizationName"),
);

/**
 * @definition An Organization slug is the short, unique address name of an organization, made from its name and never
 * changed; it is not its name or its identifier.
 */
export const OrganizationSlug = Schema.String.check(slugRules).pipe(Schema.brand("OrganizationSlug"));

/**
 * @definition A Failure reason says why a failure happened, one of a closed set; it is not a message.
 */
export const FailureReason = Schema.Literals([
    "unauthorized",
    "forbidden",
    "misconfigured",
    "quota exceeded",
    "unreachable",
    "configuration missing",
    "configuration unreadable",
    "timeout",
    "unknown",
]);

/**
 * @definition A Placement is where an organization's cloud resources live: the cloud and any region that cloud accepts;
 * it changes only before preparation starts; it is not where a project's code is stored.
 */
export class Placement extends Schema.Class<Placement>("repo-sandbox/domain/organization/model/Placement")(
    Schema.Struct({
        // The cloud stays a closed set: the provisioner chooses its resources by it.
        cloud: Schema.Literals(["azure"]),
        // Any region name: the provisioner refuses one the platform cannot serve before anything is created,
        // and the organization then fails.
        region: Schema.NonEmptyString,
    }),
) {}

/**
 * @definition An Organization status is preparing, ready or failed, and also deleting or deletion failed: whether an
 * organization's resources are being prepared, are ready, failed to prepare, are being removed, or could not be removed;
 * only a ready or failed organization takes projects; it is not a project's status.
 */
export const OrganizationStatus = Schema.Literals(["preparing", "ready", "failed", "deleting", "deletion failed"]);

/**
 * @definition Taking projects is whether an organization accepts a new project: a ready or failed one does; one preparing,
 * being removed or whose removal failed does not.
 * @param status an Organization status
 * @returns true for ready and failed
 */
export const takesProjects = (status: typeof OrganizationStatus.Type) => status === "ready" || status === "failed";

/** The statuses that carry a failure reason: the two failures. */
const failedStatuses: readonly (typeof OrganizationStatus.Type)[] = ["failed", "deletion failed"];

/**
 * Whether a status is a failure, so its organization holds a reason.
 * @param status an Organization status
 * @returns true for failed and deletion failed
 */
const isFailureStatus = (status: typeof OrganizationStatus.Type) => failedStatuses.includes(status);

/**
 * @definition The status moves say which Organization status may follow which: a preparing organization moves on to
 * ready or failed; a ready or failed one, and one whose deletion failed, moves to deleting; a deleting one moves to
 * deletion failed, or ends by being removed; they are not a retry of a preparation, which is never made.
 */
export const statusMoves: Readonly<
    Record<typeof OrganizationStatus.Type, readonly (typeof OrganizationStatus.Type)[]>
> = {
    preparing: ["ready", "failed"],
    ready: ["deleting"],
    failed: ["deleting"],
    deleting: ["deletion failed"],
    "deletion failed": ["deleting"],
};

/**
 * @definition An Organization is the customer whose people and projects are kept apart from every other customer's,
 * created by a person with a name and opened at its own address; it is not a team or one person.
 */
export class Organization extends Schema.Class<Organization>("repo-sandbox/domain/organization/model/Organization")(
    Schema.Struct({
        id: OrganizationId,
        name: OrganizationName,
        slug: OrganizationSlug,
        placement: Placement,
        status: OrganizationStatus,
        failureReason: Schema.NullOr(FailureReason),
        createdAt: Schema.Date,
    }).check(
        Schema.makeFilter(
            (organization) =>
                isFailureStatus(organization.status) === (organization.failureReason !== null) ||
                "an organization has a failure reason when, and only when, it has failed or its deletion failed",
        ),
    ),
) {}

/**
 * @definition Organization registry: the container registry in an organization's own resource group and region that
 * holds its copies of releases; not the application registry.
 */
export const organizationRegistry = "organization registry";

/**
 * @definition Organization network: an organization's own virtual network and delegated subnet for its sandbox group, in
 * its own resource group; not shared with any other organization and not the file store.
 */
export const organizationNetwork = "organization network";

/**
 * @definition File store: an organization's own container in its own Azure account where its runs keep checkpoints and results; not the database and not the secret store.
 */
export const fileStore = "file store";

/**
 * The kinds of cloud resource an organization owns, in the order they are prepared: each is made inside the one before
 * it, so removing the resource group removes the rest. The file store comes last: it needs the sandbox group and its
 * identity. Other kinds join this set when the work that first needs each arrives.
 */
const cloudResourceKinds = Schema.Literals([
    "resource group",
    "audit workspace",
    "secret store",
    organizationNetwork,
    "sandbox group",
    organizationRegistry,
    fileStore,
]);

/**
 * @definition A Cloud resource is one piece of cloud an organization owns, such as its resource group, audit workspace,
 * secret store, organization network, sandbox group, organization registry or file store, with where it can be reached; it is not a
 * customer's software or data.
 */
export class CloudResource extends Schema.Class<CloudResource>("repo-sandbox/domain/organization/model/CloudResource")(
    Schema.Struct({
        organizationId: OrganizationId,
        kind: cloudResourceKinds,
        address: Schema.String.check(Schema.isTrimmed(), Schema.isNonEmpty()),
        createdAt: Schema.Date,
    }),
) {}

/**
 * @definition Configuration ceilings are the most the platform allows for each number of an Organization configuration;
 * no organization's number may exceed its ceiling, and a ceiling is not an organization's own limit.
 */
export const configurationCeilings = {
    // Each stays within the resource tiers Azure's sandbox service documents, the largest 16 cores, 32 GiB of memory
    // and 320 GiB of disk (https://learn.microsoft.com/azure/container-apps/sandboxes-overview#resource-tiers). 8 cores
    // is the 2XL tier's CPU and 32 GiB the 3XL tier's memory; 200 GiB is no tier's disk, so the three are ceilings
    // within the tiers, not one tier.
    sandboxCpuCores: 8,
    sandboxMemoryGib: 32,
    sandboxDiskGib: 200,
} as const;

const upTo = (ceiling: number) => Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: ceiling }));

/**
 * @definition Organization configuration: the numbers of one organization, such as the size of each of its sandboxes,
 * kept in one row that is the only place they live; it is not a mode, a named size or an override, and it does not
 * hold where the organization's cloud resources are.
 */
export class OrganizationConfiguration extends Schema.Class<OrganizationConfiguration>(
    "repo-sandbox/domain/organization/model/OrganizationConfiguration",
)(
    Schema.Struct({
        organizationId: OrganizationId,
        // What each sandbox gets: CPU cores, memory and disk in GiB.
        sandboxCpuCores: upTo(configurationCeilings.sandboxCpuCores),
        sandboxMemoryGib: upTo(configurationCeilings.sandboxMemoryGib),
        sandboxDiskGib: upTo(configurationCeilings.sandboxDiskGib),
    }),
) {}
