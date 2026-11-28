import { defineConfig } from "eslint/config";
import boundaries from "eslint-plugin-boundaries";

// Folder import rules with eslint-plugin-boundaries: elements are folders, files are classified by category, and a
// composition root sits outside every element, where nothing may import it. They mirror the DI seams.

type Element = { readonly type: string; readonly pattern: string; readonly capture?: readonly string[] };
type FileCategory = { readonly category: string; readonly pattern: string };
type Policy = Readonly<Record<string, unknown>>;

type Slices = {
    /** The layer's folder; element patterns are relative to it. */
    readonly root: string;
    readonly elements: readonly Element[];
    readonly files?: readonly FileCategory[];
    readonly policies: readonly Policy[];
    /** Files outside every element that nothing may import: the composition root. */
    readonly roots: readonly string[];
    /** What a blocked import should do instead, and where the rule is explained. */
    readonly message: string;
};

const outside: Policy = {
    allow: { to: [{ module: { origin: "external" } }, { module: { origin: "core" } }] },
};

/**
 * A policy letting an element reach the element with the same captured name.
 * @param type which elements the policy governs
 * @param capture the captured folder name both ends must share
 * @returns a boundaries policy
 */
const sameElement = (type: string, capture: string): Policy => ({
    from: { element: { type } },
    allow: { to: { element: { type, captured: { [capture]: `{{from.element.captured.${capture}}}` } } } },
});

/**
 * Folder import rules for one layer.
 * @param options the layer's elements, file categories, policies and composition roots
 * @returns the config
 */
export const slices = (options: Slices) =>
    defineConfig(
        {
            files: ["src/**"],
            plugins: { boundaries },
            settings: {
                // Relative imports carry no file extension, so the resolver must try the TypeScript ones.
                "import/resolver": { node: { extensions: [".ts", ".tsx"] } },
                "boundaries/root-path": options.root,
                "boundaries/elements": options.elements.map((element) => ({ ...element, partialMatch: false })),
                "boundaries/files": options.files ?? [],
                "boundaries/ignore": options.roots,
            },
            rules: {
                "boundaries/dependencies": [
                    "error",
                    {
                        default: "disallow",
                        message: `{{from.element.types}} may not import {{to.element.types}}{{to.file.categories}}. ${options.message}`,
                        policies: [outside, ...options.policies],
                    },
                ],
                "boundaries/no-ignored-dependencies": "error",
                "boundaries/no-unknown-dependencies": "error",
            },
        },
        // A file directly under src/ is an entry point (a composition root, the test layer); one in a folder must
        // belong to an element.
        { files: ["src/*/**"], rules: { "boundaries/no-unknown-files": "error" } },
        // Tests may import the test layer, which nothing in production may.
        { files: ["src/**/*.test.ts", "src/**/*.test.tsx"], rules: { "boundaries/no-ignored-dependencies": "off" } },
    );

/**
 * For http-server: a feature reaches its own folder and `shared` only, so one capability reaches another through its
 * operations in the domain layer, never through its feature. The composition root is `main.ts`, with `server.ts` (the
 * server's routes) beside it.
 * @param root the layer's folder
 * @returns the config
 */
export const featureSlices = (root: string) =>
    slices({
        root,
        message:
            "A feature reaches its own folder and src/shared; reach another capability through its operations in @repo-sandbox/domain, and move shared code to src/shared.",
        roots: ["src/main.ts", "src/server.ts"],
        elements: [
            { type: "feature", pattern: "src/features/*", capture: ["feature"] },
            { type: "shared", pattern: "src/shared" },
        ],
        policies: [
            sameElement("feature", "feature"),
            { from: { element: { type: "feature" } }, allow: { to: { element: { type: "shared" } } } },
            { from: { element: { type: "shared" } }, allow: { to: { element: { type: "shared" } } } },
        ],
    });

/**
 * For web: routes reach features and lib; a feature reaches its own folder, lib, and another feature's `queries.ts`.
 * @param root the layer's folder
 * @returns the config
 */
export const webSlices = (root: string) =>
    slices({
        root,
        message:
            "Routes reach features, src/lib and @repo-sandbox/ui; a feature reaches its own folder, src/lib and another feature's queries.ts; nothing imports src/routes, main.tsx or router.tsx.",
        roots: ["src/main.tsx", "src/router.tsx", "src/routeTree.gen.ts"],
        elements: [
            { type: "routes", pattern: "src/routes" },
            { type: "feature", pattern: "src/features/*", capture: ["feature"] },
            { type: "lib", pattern: "src/lib" },
        ],
        files: [{ category: "queries", pattern: "**/queries.ts" }],
        policies: [
            {
                from: { element: { type: "routes" } },
                allow: { to: { element: { type: ["routes", "feature", "lib"] } } },
            },
            sameElement("feature", "feature"),
            { from: { element: { type: "feature" } }, allow: { to: { element: { type: "lib" } } } },
            {
                from: { element: { type: "feature" } },
                allow: { to: { element: { type: "feature" }, file: { categories: "queries" } } },
            },
            { from: { element: { type: "lib" } }, allow: { to: { element: { type: "lib" } } } },
        ],
    });

/**
 * For domain: a capability (`src/<capability>/`) reaches its own folder, and another capability's `model.ts` and
 * `errors.ts`; only its `ports.ts` reaches another capability's `ports.ts`, never its operations.
 * @param root the layer's folder
 * @returns the config
 */
export const domainSlices = (root: string) =>
    slices({
        root,
        message:
            "A capability reaches its own folder, and another capability's model.ts and errors.ts; only a ports.ts reaches another's ports.ts. Call its operations from the server, not from here.",
        roots: [],
        elements: [{ type: "capability", pattern: "src/*", capture: ["capability"] }],
        files: [
            { category: "model", pattern: "**/model.ts" },
            { category: "errors", pattern: "**/errors.ts" },
            { category: "ports", pattern: "**/ports.ts" },
        ],
        policies: [
            sameElement("capability", "capability"),
            {
                from: { element: { type: "capability" } },
                allow: { to: { element: { type: "capability" }, file: { categories: ["model", "errors"] } } },
            },
            {
                from: { element: { type: "capability" }, file: { categories: "ports" } },
                allow: { to: { element: { type: "capability" }, file: { categories: "ports" } } },
            },
        ],
    });

/**
 * For http-api: a capability reaches its own folder and `middleware`; `api.ts` composes the capabilities.
 * @param root the layer's folder
 * @returns the config
 */
export const httpApiSlices = (root: string) =>
    slices({
        root,
        message: "A capability reaches its own folder and src/middleware; src/api.ts composes the capabilities.",
        roots: ["src/api.ts"],
        elements: [
            { type: "middleware", pattern: "src/middleware" },
            { type: "capability", pattern: "src/*", capture: ["capability"] },
        ],
        policies: [
            sameElement("capability", "capability"),
            { from: { element: { type: "capability" } }, allow: { to: { element: { type: "middleware" } } } },
            { from: { element: { type: "middleware" } }, allow: { to: { element: { type: "middleware" } } } },
        ],
    });

/**
 * For db: a capability (`src/<capability>/`, holding its tables and its repository) reaches its own folder and
 * `client`; `client` reaches `client`, and only its `relations.ts`, the one file that joins several capabilities'
 * tables, reaches the capabilities. A repository never reaches another capability, so never another repository; only a
 * table (`schema/<table>.ts`) reaches another capability's table, to declare a foreign key to it.
 * @param root the layer's folder
 * @returns the config
 */
export const dbSlices = (root: string) =>
    slices({
        root,
        message:
            "A capability reaches its own folder and client; client reaches client, and only client/relations.ts reaches the capabilities. A repository never imports another capability's; only a table imports another capability's table, for a foreign key.",
        roots: ["src/testing.ts", "src/effect-sql-shim.d.ts"],
        elements: [
            { type: "client", pattern: "src/client" },
            { type: "capability", pattern: "src/*", capture: ["capability"] },
        ],
        files: [
            { category: "relations", pattern: "**/relations.ts" },
            { category: "table", pattern: "**/schema/*.ts" },
        ],
        policies: [
            sameElement("capability", "capability"),
            { from: { element: { type: "capability" } }, allow: { to: { element: { type: "client" } } } },
            {
                from: { element: { type: "capability" }, file: { categories: "table" } },
                allow: { to: { element: { type: "capability" }, file: { categories: "table" } } },
            },
            { from: { element: { type: "client" } }, allow: { to: { element: { type: "client" } } } },
            {
                from: { element: { type: "client" }, file: { categories: "relations" } },
                allow: { to: { element: { type: "capability" } } },
            },
        ],
    });

/**
 * For ui: a component reaches components and hooks, a hook reaches hooks, and the Foundations pages read theme.css,
 * so they can't drift from it. "Nothing imports a story" is a ban in ui's config,
 * since a story sits in its component's folder.
 * @param root the layer's folder
 * @returns the config
 */
export const uiSlices = (root: string) =>
    slices({
        root,
        message: "A component reaches components and hooks; a hook reaches hooks; foundations reach styles.",
        roots: [],
        elements: [
            { type: "components", pattern: "src/components" },
            { type: "hooks", pattern: "src/hooks" },
            { type: "foundations", pattern: "src/foundations" },
            { type: "styles", pattern: "src/styles" },
        ],
        policies: [
            {
                from: { element: { type: "components" } },
                allow: { to: { element: { type: ["components", "hooks"] } } },
            },
            { from: { element: { type: "hooks" } }, allow: { to: { element: { type: "hooks" } } } },
            {
                from: { element: { type: "foundations" } },
                allow: { to: { element: { type: ["foundations", "styles"] } } },
            },
        ],
    });

/**
 * Ban imports between sibling files of one folder, which boundaries treats as internal: a group never imports another
 * group, a repository never imports another repository. The folder's unit tests may import their subject.
 * @param folder the folder, relative to the layer
 * @param message why
 * @returns the pattern options for `importBans`
 */
export const sameFolderBan = (folder: string, message: string) =>
    ({
        files: [`${folder}/*.ts`],
        ignores: [`${folder}/*.test.ts`],
        patterns: [{ group: ["./*"], message }],
    }) as const;
