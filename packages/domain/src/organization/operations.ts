import { Effect, Option, Schema } from "effect";
import { OrganizationNameNeedsLettersOrDigits, OrganizationNotFound, OrganizationSlugReserved } from "./errors";
import {
    nextFreeSlug,
    type Organization,
    type OrganizationId,
    OrganizationSlug,
    Placement,
    slugOf,
    type OrganizationName,
} from "./model";
import { OrganizationDirectory, OrganizationRepository } from "./ports";

const toOrganizationSlug = Schema.decodeSync(OrganizationSlug);
const decodeOrganizationSlug = Schema.decodeUnknownOption(OrganizationSlug);

/**
 * The words of the product's own addresses, which no organization's address name may be: the server's routes and the
 * pages the product will have. It is a product decision, so it is written here once and not derived from any routes.
 */
const reservedSlugs: ReadonlySet<string> = new Set([
    "api",
    "projects",
    "settings",
    "inbox",
    "new",
    "admin",
    "docs",
    "health",
]);

/**
 * Marks the work as done for one organization: the span running now carries its id, and so do the spans it starts and
 * the logs it writes. Only the id, never the organization's name or address name.
 * @param id the organization's id
 */
export const forOrganization =
    (id: typeof OrganizationId.Type) =>
    <A, E, R>(work: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
        Effect.annotateCurrentSpan("organization.id", id).pipe(
            Effect.andThen(work),
            Effect.annotateSpans({ "organization.id": id }),
            Effect.annotateLogs({ "organization.id": id }),
        );

/**
 * Does the work for the organization an address names, which is then the organization the work acts for. An address
 * that is not an address name names no organization, so it is not found like any other.
 * @param address the organization's address name as a person's address holds it
 * @param work what to do for the organization found
 */
export const inOrganization = <A, E, R>(
    address: string,
    work: (organization: Organization) => Effect.Effect<A, E, R>,
) =>
    Effect.gen(function* () {
        const slug = Option.getOrUndefined(decodeOrganizationSlug(address));
        if (slug === undefined) {
            return yield* new OrganizationNotFound();
        }
        const directory = yield* OrganizationDirectory;
        const organization = yield* directory.getBySlug(slug);
        return yield* work(organization).pipe(
            Effect.provideService(OrganizationRepository, { id: organization.id }),
            forOrganization(organization.id),
        );
    });

/**
 * The address name for a new organization: what its name makes, with -2, -3 and so on when another organization has it.
 * @param name a name that follows the name rules
 * @param taken the address names of every organization
 * @returns the address name; refused when the name holds no Latin letter or digit, or makes a word the product uses
 */
export const makeOrganizationSlug = (
    name: typeof OrganizationName.Type,
    taken: ReadonlySet<string>,
): Effect.Effect<typeof OrganizationSlug.Type, OrganizationNameNeedsLettersOrDigits | OrganizationSlugReserved> => {
    const slug = slugOf(name);
    if (slug === undefined) {
        return Effect.fail(new OrganizationNameNeedsLettersOrDigits());
    }
    return reservedSlugs.has(slug)
        ? Effect.fail(new OrganizationSlugReserved())
        : Effect.succeed(toOrganizationSlug(nextFreeSlug(slug, taken)));
};

/**
 * Where a new organization's cloud resources go until a person can choose: the one place the default is written. Each
 * organization keeps a copy of the one it was given, so changing it moves no organization already placed.
 */
export const defaultPlacement = new Placement({ cloud: "azure", region: "centralindia" });

/** How many times a creation asks for the next address name after another organization took the one it was given. */
const addressNameAttempts = 3;

/**
 * Creates an organization preparing, in the default placement, from a name alone: its address name is made from the
 * name. Refused when the name makes no address name or a word the product uses, and when another organization has the
 * name whatever its case; in each case nothing is created.
 * @param name a name that follows the name rules
 * @returns the created organization
 */
export const createOrganization = (name: typeof OrganizationName.Type) =>
    Effect.gen(function* () {
        const directory = yield* OrganizationDirectory;
        const base = slugOf(name);
        const attempt = Effect.gen(function* () {
            const taken = base === undefined ? new Set<string>() : yield* directory.addressNamesFrom(base);
            const slug = yield* makeOrganizationSlug(name, taken);
            return yield* directory.create({ name, slug, placement: defaultPlacement });
        });
        // The loser of a race reads the winner's address name and takes the next one; three losses in a row is a defect.
        return yield* attempt.pipe(
            Effect.retry({
                while: (error) => error._tag === "OrganizationAddressNameRaced",
                times: addressNameAttempts,
            }),
            Effect.catchTag("OrganizationAddressNameRaced", Effect.die),
        );
    });

/**
 * Whether no organization has the name, whatever its letter case, so a form can say so before the name is submitted.
 * @param name a name that follows the name rules
 * @returns true when the name is free
 */
export const isOrganizationNameFree = (name: typeof OrganizationName.Type) =>
    OrganizationDirectory.use((directory) => directory.isNameFree(name));

/**
 * Every organization, A to Z ignoring letter case, for any caller: until sign-in exists the list is not limited to the
 * organizations a person belongs to.
 * @returns the organizations; none when none exists
 */
export const listOrganizations = OrganizationDirectory.use((directory) => directory.list);

/**
 * Starts the deletion of the organization an address name names, once it has no project and is not preparing: it shows
 * deleting, and its name and address name stay reserved until the provisioner has removed its cloud resources and then
 * its record. Deleting one whose deletion failed starts it again, and one already deleting is left as it is. Text that is
 * not an address name names no organization, so it is not found like any other. It never deletes or asks anything of a
 * project: a project's deletion stays the one place that knows what a project owns.
 * @param address the organization's address name as a person's address holds it
 * @returns done once the deletion has started; refused, with nothing changed, when the organization has a project or is
 * preparing
 */
export const deleteOrganization = (address: string) =>
    Effect.gen(function* () {
        const addressName = Option.getOrUndefined(decodeOrganizationSlug(address));
        if (addressName === undefined) {
            return yield* new OrganizationNotFound();
        }
        const directory = yield* OrganizationDirectory;
        const id = yield* directory.startRemoval(addressName);
        yield* Effect.annotateCurrentSpan("organization.id", id);
    });

/**
 * The organization an address name names. Text that is not an address name names no organization, so it is not found
 * like any other.
 * @param address the organization's address name as a person's address holds it
 * @returns the organization
 */
export const getOrganizationByAddressName = (address: string) =>
    Effect.gen(function* () {
        const addressName = Option.getOrUndefined(decodeOrganizationSlug(address));
        if (addressName === undefined) {
            return yield* new OrganizationNotFound();
        }
        const directory = yield* OrganizationDirectory;
        return yield* directory.findByAddressName(addressName);
    });
