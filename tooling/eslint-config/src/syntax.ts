// Selectors for `no-restricted-syntax`. ESLint replaces a rule's options instead of merging them, so every config
// that sets the rule builds its list from these. Each message names the fix.

/** A `no-restricted-syntax` ban: the selector, and the message that names the fix. */
export type Ban = { readonly selector: string; readonly message: string };

const noDoubleCast: Ban = {
    selector: "TSAsExpression > TSAsExpression[typeAnnotation.type='TSUnknownKeyword']",
    message: "No double cast through unknown: decode the value, or type it where it is made.",
};

const noImportMetaEnv: Ban = {
    selector: "MemberExpression[object.type='MetaProperty'][property.name='env']",
    message: "Configuration is read only through Effect Config; only web's src/lib/config.ts reads import.meta.env.",
};

const noBundlerMeta: Ban = {
    selector: "MemberExpression[object.type='MetaProperty'][property.name=/^(main|hot|glob)$/]",
    message:
        "import.meta.main, .hot and .glob tie code to its entry point or bundler: an app's build config and entry files own them, not a source file. A source file may locate itself with import.meta.dirname or .url, in a file its layer's Owns names.",
};

/** Any `import.meta`, for the packages a browser imports: they know neither their build nor where they sit. */
export const noImportMeta: Ban = {
    selector: "MetaProperty[meta.name='import'][property.name='meta']",
    message: "This package is imported by the browser: it reads nothing of its build or its folder. Pass the value in.",
};

const noExportAll: Ban = {
    selector: "ExportAllDeclaration",
    message: "No `export *`: export each name explicitly, through the package's `exports` subpaths.",
};

const effectOnly: readonly Ban[] = [
    {
        selector:
            "CallExpression[callee.object.name='Effect'][callee.property.name='fn'] > FunctionExpression.arguments",
        message: 'Name the span: Effect.fn("Service.method")(function* ...), so traces read as the code.',
    },
    {
        selector: "ThrowStatement",
        message: "No throw: fail with a tagged error, `return yield* new E(…)`.",
    },
    {
        selector: "MemberExpression[object.name='Effect'][property.name='Service']",
        message: "Use `Context.Service` with `static layer` and `layerTest`, never `Effect.Service`.",
    },
    {
        selector: "MemberExpression[object.name='Context'][property.name='Tag']",
        message: "Use `Context.Service` with `static layer` and `layerTest`, never `Context.Tag`.",
    },
    {
        selector: "Identifier[name='ServiceMap']",
        message: "Use `Context.Service` with `static layer` and `layerTest`, never `ServiceMap`.",
    },
];

const composition =
    "Compose layers only in a composition root (main.ts, server.ts, router.tsx, testing.ts, db's client/db.ts) or a test; a service declares what it needs and never provides it.";

const compositionOnly: readonly Ban[] = [
    { selector: "CallExpression[callee.object.name='Layer'][callee.property.name='provide']", message: composition },
    {
        selector: "CallExpression[callee.object.name='Layer'][callee.property.name='provideMerge']",
        message: composition,
    },
    { selector: "CallExpression[callee.object.name='Effect'][callee.property.name='provide']", message: composition },
];

/** Bans for every file. */
export const everywhere: readonly Ban[] = [noDoubleCast, noImportMetaEnv];

/** Bans for every file under `src/`. */
export const inSource: readonly Ban[] = [...everywhere, noBundlerMeta, noExportAll];

/** Bans for `src/` in a layer built on Effect. */
export const inEffectSource: readonly Ban[] = [...inSource, ...effectOnly, ...compositionOnly];

/** Bans for an Effect layer's composition roots and tests, which may compose layers. */
export const inEffectRoot: readonly Ban[] = [...inSource, ...effectOnly];

/** Bans for web's config adapter, the one file that reads `import.meta.env`. */
export const inConfigAdapter: readonly Ban[] = inSource.filter((ban) => ban !== noImportMetaEnv);
