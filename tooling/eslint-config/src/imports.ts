import { defineConfig } from "eslint/config";
import { undeclaredPackages } from "./layers";

// Per-layer import bans, built in one `no-restricted-imports` because ESLint replaces a rule's options instead of
// merging them, so every call names its layer. Each ban's message names what to use instead.

/** A package only one layer may import. */
type Door =
    | "drizzle-orm"
    | "drizzle-kit"
    | "@azure/identity"
    | "@azure/keyvault-secrets"
    | "@azure/arm-authorization"
    | "@azure/arm-msi"
    | "@azure/arm-resources"
    | "@assistant-ui/*";

const doors: Record<Door, string> = {
    "drizzle-orm": "Only db imports drizzle-orm; call its repositories.",
    "drizzle-kit": "Only db imports drizzle-kit.",
    "@azure/identity":
        "Only vault's src/providers/, sandbox's src/azure-sandboxes.ts, the provisioner's src/providers/azure/clients.ts and infra-azure sign in to Azure; call `Vaults` or `SandboxesAt`.",
    "@azure/keyvault-secrets": "Only vault's src/providers/ talk to Key Vault; call `Vaults`.",
    "@azure/arm-authorization":
        "Only the provisioner's Azure door (src/providers/azure/door.ts) and infra-azure grant roles in Azure.",
    "@azure/arm-msi": "Only infra-azure makes the services' identities in Azure.",
    "@azure/arm-resources":
        "Only the provisioner's Azure door (src/providers/azure/door.ts) and infra-azure manage resources in Azure.",
    "@assistant-ui/*": "assistant-ui is ui's: pass the data to a ui component as props.",
};

const effectPaths = [
    { name: "@effect/platform", message: "Effect v4 has the platform in `effect`: import `effect/http` and friends." },
    { name: "@effect/schema", message: "Effect v4 has Schema in `effect`: import `effect/Schema`." },
    { name: "@effect/sql-drizzle", message: "Use drizzle-orm's own Effect driver in db." },
];

const effectPatterns = [{ group: ["effect/unstable/*"], message: "No unstable Effect modules." }];

/** An import pattern one layer refuses: the paths it matches, and the message that names the fix. */
type Pattern = { readonly group: readonly string[]; readonly message: string };

/**
 * The seams between layers that a Layers row cannot express, since a row lets a layer import a whole package. Each
 * layer passes the ones it keeps as `patterns`, and a file matched by two `importBans` blocks gets the last one's
 * patterns only, so a block lists every seam its files keep.
 */
export const seams = {
    /** web and http-api read a capability's model and errors, and nothing behind them. */
    domainBehind: {
        group: ["@repo-sandbox/domain/*/ports", "@repo-sandbox/domain/*/operations"],
        message:
            "Read only a capability's model and errors from the domain: its operations run in the server, and its ports are db's to implement.",
    },
    /** db implements ports and never calls operations. */
    domainOperations: {
        group: ["@repo-sandbox/domain/*/operations"],
        message: "db implements a capability's ports and never calls its operations.",
    },
    /** A handler calls operations; db implements ports. */
    domainPorts: {
        group: ["@repo-sandbox/domain/*/ports"],
        message: "A handler calls the capability's operations; db implements its ports.",
    },
    /** Only the composition root reaches the database. */
    database: {
        group: ["@repo-sandbox/db", "@repo-sandbox/db/*"],
        message:
            "Only src/main.ts reaches the database, to compose db's layers: a handler calls its capability's operations from @repo-sandbox/domain.",
    },
    /** web starts the server for its journeys and never imports it. */
    server: {
        group: ["@repo-sandbox/http-server", "@repo-sandbox/http-server/*"],
        message: "web starts http-server for its journeys and never imports it: reach the server over HTTP.",
    },
    /** No production file imports a layer's black-box tests. */
    tests: {
        group: ["**/__tests__/**"],
        message: "Production code never imports __tests__.",
    },
    /** A black-box suite drives the running system and never imports its layer's code. */
    source: {
        group: ["**/src", "**/src/**"],
        message: "A black-box suite drives the running system and never imports src/: use the contract and a URL.",
    },
} as const satisfies Record<string, Pattern>;

type Options = {
    /** The layer's name, as its row in the root AGENTS.md's Layers table writes it: every workspace package its row
     * doesn't list is banned. */
    readonly layer: string;
    /** The layer builds on Effect: ban the v3 and unstable packages. */
    readonly effect?: boolean;
    /** The vendor doors this layer owns. */
    readonly allow?: readonly Door[];
    /** The files these bans cover; every file when absent. */
    readonly files?: readonly string[];
    /** Files left out of `files`, such as a folder's unit tests. */
    readonly ignores?: readonly string[];
    /** Extra pattern groups, for a rule one layer alone has. */
    readonly patterns?: readonly { readonly group: readonly string[]; readonly message: string }[];
};

/**
 * The layer's import bans: Effect's retired packages, every vendor door it does not own, and every workspace package
 * its row in the Layers table doesn't list.
 * @param options the layer, what it builds on and which doors it owns
 * @returns the config
 */
export const importBans = (options: Options) => {
    const allowed = new Set(options.allow ?? []);
    const closed = (Object.keys(doors) as Door[])
        .filter((door) => !allowed.has(door))
        .map((door) => ({ group: [door, `${door}/*`], message: doors[door] }));
    const undeclared = undeclaredPackages(options.layer).map((pkg) => ({
        group: [pkg.name, `${pkg.name}/*`],
        message: pkg.message,
    }));
    return defineConfig({
        ...(options.files === undefined ? {} : { files: [...options.files] }),
        ...(options.ignores === undefined ? {} : { ignores: [...options.ignores] }),
        rules: {
            "no-restricted-imports": [
                "error",
                {
                    paths: options.effect === true ? effectPaths : [],
                    patterns: [
                        ...(options.effect === true ? effectPatterns : []),
                        ...closed,
                        ...undeclared,
                        ...(options.patterns ?? []),
                    ],
                },
            ],
        },
    });
};
