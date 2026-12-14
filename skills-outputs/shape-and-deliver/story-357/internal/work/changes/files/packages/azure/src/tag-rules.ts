// The one rule every resource of RepoSandbox is labelled by, whatever its kind and whoever makes it. Azure calls a label
// on a resource it manages a tag; a sandbox and a volume carry the same labels. An organization's file store and its
// volume point at the organization alone. A kind says only which labels it
// requires: adding a kind is one line of `labelRules`, and `labelsOf` and the guard rails need nothing new.

/** The tags of the product itself on every Azure resource it manages; their values are fixed words, never an id or a name. */
export const requiredTags = ["environment", "application", "owner", "managed-by"] as const;

/** The labels that point at what a resource belongs to, by the name each carries; every value is an id. */
export const labelNames = {
    organization: "repo-sandbox-organization",
    project: "repo-sandbox-project",
    run: "repo-sandbox-run",
    action: "repo-sandbox-action",
    imageRelease: "repo-sandbox-image-release",
} as const;

/** What a label points at. */
export type IdLabel = keyof typeof labelNames;

/** The ids a resource is labelled with, each where it applies. */
export type LabelIds = Readonly<Partial<Record<IdLabel, string>>>;

/** The labels a resource carries, by name, as a request sends them. */
export type Labels = Readonly<Record<string, string>>;

/** What a kind of resource requires: the product's own tags when Azure manages it, and the ids it must point at. */
type LabelRule = { readonly productTags: boolean; readonly requires: readonly IdLabel[] };

/**
 * Every kind of resource RepoSandbox labels, with the labels it requires. An organization's own resources point at it; a
 * Run's sandbox and volume point at its organization, project and Run, so they are found by its run label alone. A Run's
 * secrets carry no label: the sandbox service keeps none on a secret, so each is named with the Run's id instead. An
 * action or an image release is required of no kind yet, and is carried wherever a caller knows it.
 */
export const labelRules = {
    "resource group": { productTags: true, requires: ["organization"] },
    "audit workspace": { productTags: true, requires: ["organization"] },
    "secret store": { productTags: true, requires: ["organization"] },
    "diagnostic setting": { productTags: true, requires: ["organization"] },
    "sandbox group": { productTags: true, requires: ["organization"] },
    "organization registry": { productTags: true, requires: ["organization"] },
    "organization network": { productTags: true, requires: ["organization"] },
    "network connection": { productTags: true, requires: ["organization"] },
    "file store": { productTags: true, requires: ["organization"] },
    "file store volume": { productTags: false, requires: ["organization"] },
    sandbox: { productTags: false, requires: ["organization", "project", "run"] },
    volume: { productTags: false, requires: ["organization", "project", "run"] },
} as const satisfies Record<string, LabelRule>;

/** A kind of resource RepoSandbox makes. */
export type ResourceKind = keyof typeof labelRules;

/**
 * Whom a resource belongs to; a caller states it, so a customer's resource never passes as the platform's by omission.
 * The platform is the product itself, which owns its services' identities; an organization owns its own resources.
 */
export type Owner = { readonly kind: "platform" } | { readonly kind: "organization"; readonly id: string };

const anId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Whether a label's value is an id: a UUID in lower case, as every id of the product is, so it holds no name a person
 * chose, no path and nothing a customer wrote.
 * @param value the value
 * @returns true for an id
 */
const isLabelId = (value: string) => anId.test(value);

/**
 * The product's own tags, the same on every resource Azure manages for RepoSandbox.
 * @param environment the application environment
 * @param managedBy the service that makes the resource
 * @returns the tags
 */
export const productTagsOf = (environment: string, managedBy: string) => ({
    environment,
    application: "repo-sandbox",
    owner: "platform",
    "managed-by": managedBy,
});

/**
 * The labels of a resource of any kind: a label for each id given, and the product's own tags when given.
 * @param ids the ids the resource points at
 * @param productTags the product's own tags, for a resource Azure manages
 * @returns the labels to send
 */
export const labelsOf = (ids: LabelIds, productTags: Labels = {}): Labels => {
    const labels: Record<string, string> = { ...productTags };
    for (const [label, name] of Object.entries(labelNames) as [IdLabel, string][]) {
        const id = ids[label];
        if (id !== undefined) {
            labels[name] = id;
        }
    }
    return labels;
};

/** How a request's labels break the rule, each list naming the labels at fault. */
export type LabelBreaches = {
    /** Required and absent or empty; the organization's too when it names another organization than the request's. */
    readonly missing: readonly string[];
    /** Neither one of the product's own tags nor a label of `labelNames`. */
    readonly notAllowed: readonly string[];
    /** A label of `labelNames` whose value is not an id. */
    readonly notAnId: readonly string[];
};

/**
 * How a request's labels break the rule for its kind.
 * @param kind what the request makes
 * @param labels the labels the request carries, if any
 * @param belongsTo whom the resource belongs to: the platform, or an organization by its id
 * @returns the breaches; every list empty when the request is whole
 */
export const labelBreaches = (kind: ResourceKind, labels: Labels | undefined, belongsTo: Owner): LabelBreaches => {
    const rule: LabelRule = labelRules[kind];
    const held = labels ?? {};
    const valued = (name: string) => (held[name] ?? "") !== "";
    const missing: string[] = rule.productTags ? requiredTags.filter((tag) => !valued(tag)) : [];
    for (const label of rule.requires) {
        if (!valued(labelNames[label])) {
            missing.push(labelNames[label]);
        }
    }
    const organization = held[labelNames.organization];
    if (belongsTo.kind === "organization" && organization !== undefined && organization !== belongsTo.id) {
        missing.push(labelNames.organization);
    }
    const idNames: readonly string[] = Object.values(labelNames);
    const allowed = new Set<string>([...requiredTags, ...idNames]);
    return {
        missing,
        notAllowed: Object.keys(held).filter((name) => !allowed.has(name)),
        notAnId: idNames.filter((name) => valued(name) && !isLabelId(held[name] ?? "")),
    };
};
