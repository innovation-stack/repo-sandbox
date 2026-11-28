import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { ESLint, Linter } from "eslint";
import type { Linter as LinterTypes } from "eslint";
import { importX } from "eslint-plugin-import-x";
import { parser } from "typescript-eslint";
import { describe, expect, it } from "vitest";
import { importBans, seams } from "./imports";
import { isomorphic } from "./isomorphic";
import { dbSlices, domainSlices, featureSlices, httpApiSlices } from "./slices";

// The seams between layers: a Layers row lets a layer import a package, and these rules keep what a row cannot say.
// Import bans run on text in memory; the folder rules resolve imports from disk, so they run on a small tree.

type Patterns = Parameters<typeof importBans>[0]["patterns"];

/**
 * The messages the import bans of a layer give a file.
 * @param code the file's text
 * @param layer the layer's name, as its row in the Layers table writes it
 * @param patterns the seams the layer keeps
 * @param filename the file's path
 * @returns each message
 */
const importsIn = (code: string, layer: string, patterns: Patterns = [], filename = "source.ts") =>
    new Linter()
        .verify(
            code,
            [{ files: ["**/*.ts"], languageOptions: { parser } }, ...importBans({ layer, effect: true, patterns })],
            filename,
        )
        .map((message) => message.message);

describe("the import seams", () => {
    it.each([
        ["db", "domain"],
        ["http-api", "domain"],
        ["http-server", "domain"],
        ["web", "domain"],
    ])("lets %s import the %s layer", (layer) => {
        expect(importsIn('import "@repo-sandbox/domain/project/model";', layer)).toEqual([]);
    });

    it.each(["@repo-sandbox/db", "@repo-sandbox/http-api", "@repo-sandbox/web", "@repo-sandbox/ui"])(
        "refuses the domain layer an import of %s",
        (name) => {
            expect(importsIn(`import "${name}";`, "domain")).toHaveLength(1);
        },
    );

    it("refuses a layer a package its row omits, and says which row to change", () => {
        const [message] = importsIn('import "@repo-sandbox/db";', "ui");
        expect(message).toContain("ui doesn't depend on db");
    });

    it("refuses web and http-api a capability's operations and ports", () => {
        for (const layer of ["web", "http-api"]) {
            expect(
                importsIn('import "@repo-sandbox/domain/project/operations";', layer, [seams.domainBehind]),
            ).toHaveLength(1);
            expect(importsIn('import "@repo-sandbox/domain/project/ports";', layer, [seams.domainBehind])).toHaveLength(
                1,
            );
            expect(importsIn('import "@repo-sandbox/domain/project/model";', layer, [seams.domainBehind])).toEqual([]);
            expect(importsIn('import "@repo-sandbox/domain/project/errors";', layer, [seams.domainBehind])).toEqual([]);
        }
    });

    it("refuses web an import of the server it starts", () => {
        const [message] = importsIn('import "@repo-sandbox/http-server";', "web", [seams.server]);
        expect(message).toContain("never imports it");
    });

    it("refuses db a capability's operations, and a handler its ports", () => {
        expect(
            importsIn('import "@repo-sandbox/domain/project/operations";', "db", [seams.domainOperations]),
        ).toHaveLength(1);
        expect(
            importsIn('import "@repo-sandbox/domain/project/ports";', "http-server", [seams.domainPorts]),
        ).toHaveLength(1);
        expect(
            importsIn('import "@repo-sandbox/domain/project/operations";', "http-server", [seams.domainPorts]),
        ).toEqual([]);
    });

    it("refuses a server file but main.ts the database", () => {
        expect(importsIn('import "@repo-sandbox/db";', "http-server", [seams.database])).toHaveLength(1);
    });

    it("refuses production code an import of __tests__, and a suite an import of src", () => {
        expect(importsIn('import "../__tests__/support/frame";', "web", [seams.tests])).toHaveLength(1);
        expect(importsIn('import "../src/server";', "http-server", [seams.source])).toHaveLength(1);
        expect(importsIn('import "../../src/features/system/handlers";', "http-server", [seams.source])).toHaveLength(
            1,
        );
        expect(importsIn('import "../support/decode";', "http-server", [seams.source])).toEqual([]);
    });
});

describe("the domain layer runs on any host", () => {
    const lint = (code: string) =>
        new Linter()
            .verify(
                code,
                [
                    {
                        files: ["**/*.ts"],
                        languageOptions: { parser },
                        plugins: { "import-x": importX },
                    },
                    ...isomorphic,
                ],
                "src/project/model.ts",
            )
            .map((message) => message.message);

    it("refuses a runtime global", () => {
        expect(lint("export const id = Bun.randomUUIDv7();")).toHaveLength(1);
    });

    it("refuses a Node built-in", () => {
        expect(lint('import { readFileSync } from "node:fs";\nexport const read = readFileSync;')).toHaveLength(1);
    });

    it("lets plain code through", () => {
        expect(lint("export const twice = (n: number) => n * 2;")).toEqual([]);
    });
});

/**
 * The messages the folder rules give a small tree of files.
 * @param files each file's path from the layer's root, and its text
 * @param config the layer's folder rules
 * @returns each message, with the file it is about
 */
const folderRules = async (files: Readonly<Record<string, string>>, config: (root: string) => LinterTypes.Config[]) => {
    const cwd = mkdtempSync(join(tmpdir(), "boundaries-"));
    try {
        for (const [path, text] of Object.entries(files)) {
            mkdirSync(dirname(join(cwd, path)), { recursive: true });
            writeFileSync(join(cwd, path), text);
        }
        const eslint = new ESLint({
            cwd,
            overrideConfigFile: true,
            overrideConfig: [{ files: ["**/*.ts"], languageOptions: { parser } }, ...config(cwd)],
        });
        const results = await eslint.lintFiles(["src/**/*.ts"]);
        return results.flatMap((result) =>
            result.messages.map((message) => `${relative(cwd, result.filePath)}: ${message.message}`),
        );
    } finally {
        rmSync(cwd, { recursive: true, force: true });
    }
};

const empty = "export {};\n";

describe("the folder rules", { timeout: 60_000 }, () => {
    it("lets a domain capability read another's model and errors, its ports only from ports, never its operations", async () => {
        const base = {
            "src/b/model.ts": empty,
            "src/b/errors.ts": empty,
            "src/b/ports.ts": empty,
            "src/b/operations.ts": empty,
        };
        const read = {
            ...base,
            "src/a/operations.ts": 'import "../b/model";\nimport "../b/errors";\nimport "./ports";\n',
            "src/a/ports.ts": 'import "../b/ports";\n',
        };
        expect(await folderRules(read, domainSlices)).toEqual([]);
        for (const [from, behind] of [
            ["operations", "ports"],
            ["operations", "operations"],
            ["ports", "operations"],
        ]) {
            const refused = { ...base, [`src/a/${from}.ts`]: `import "../b/${behind}";\n` };
            expect(await folderRules(refused, domainSlices)).toHaveLength(1);
        }
    });

    it("refuses a repository another capability's code, and lets only relations join the tables", async () => {
        const tree = {
            "src/b/repository.ts": empty,
            "src/a/schema/tables.ts": empty,
            "src/client/db.ts": empty,
        };
        expect(
            await folderRules(
                { ...tree, "src/a/repository.ts": 'import "../client/db";\nimport "./schema/tables";\n' },
                dbSlices,
            ),
        ).toEqual([]);
        expect(
            await folderRules({ ...tree, "src/a/repository.ts": 'import "../b/repository";\n' }, dbSlices),
        ).toHaveLength(1);
        expect(
            await folderRules({ ...tree, "src/client/db.ts": 'import "../a/schema/tables";\n' }, dbSlices),
        ).toHaveLength(1);
        expect(
            await folderRules({ ...tree, "src/client/relations.ts": 'import "../a/schema/tables";\n' }, dbSlices),
        ).toEqual([]);
    });

    it("lets a table import another capability's table for a foreign key, and nothing else of it", async () => {
        const tree = { "src/b/schema/bs.ts": empty, "src/b/repository.ts": empty };
        expect(await folderRules({ ...tree, "src/a/schema/as.ts": 'import "../../b/schema/bs";\n' }, dbSlices)).toEqual(
            [],
        );
        expect(
            await folderRules({ ...tree, "src/a/schema/as.ts": 'import "../../b/repository";\n' }, dbSlices),
        ).toHaveLength(1);
        expect(
            await folderRules({ ...tree, "src/a/repository.ts": 'import "../b/schema/bs";\n' }, dbSlices),
        ).toHaveLength(1);
    });

    it("refuses one http-api capability an import of another's group", async () => {
        const tree = { "src/b/group.ts": empty, "src/middleware/auth.ts": empty };
        expect(
            await folderRules({ ...tree, "src/a/group.ts": 'import "../middleware/auth";\n' }, httpApiSlices),
        ).toEqual([]);
        expect(await folderRules({ ...tree, "src/a/group.ts": 'import "../b/group";\n' }, httpApiSlices)).toHaveLength(
            1,
        );
    });

    it("refuses one server feature an import of another feature", async () => {
        const tree = { "src/features/b/handlers.ts": empty, "src/shared/log.ts": empty };
        expect(
            await folderRules({ ...tree, "src/features/a/handlers.ts": 'import "../../shared/log";\n' }, featureSlices),
        ).toEqual([]);
        expect(
            await folderRules({ ...tree, "src/features/a/handlers.ts": 'import "../b/handlers";\n' }, featureSlices),
        ).toHaveLength(1);
    });
});
