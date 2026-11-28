import { join } from "node:path";
import {
    brokerOpenApiDocument,
    cloudResourcePointers,
    openApiDocument,
    renderedDocument,
    undocumented,
} from "../src/openapi-document";

/** The documents of this package and where each committed copy lives, so a pull request shows each contract's diff. */
const documents = [
    { document: openApiDocument, file: "openapi.json" },
    { document: brokerOpenApiDocument, file: "broker-openapi.json" },
] as const;

/**
 * `openapi:generate` writes each committed copy; `openapi:check` fails, naming each fix, when a copy is stale or any
 * part of an API is undescribed. Both fail when a field, a parameter or a value of an API names a piece of cloud.
 * @param command `generate` or `check`
 * @returns the process's exit code
 */
const run = async (command: string | undefined) => {
    let failed = false;
    for (const { document, file } of documents) {
        const gaps = undocumented(document);
        for (const gap of gaps) {
            console.error(
                `${file} ${gap}: no description. Fix: annotate its schema or endpoint (packages/http-api/docs/endpoints.md)`,
            );
        }
        failed ||= gaps.length > 0;
        const clouds = cloudResourcePointers(document);
        for (const pointer of clouds) {
            console.error(
                `${file} ${pointer}: names a piece of cloud. Fix: no answer or error body of an API carries a cloud resource, its address, id or name, or the subscription, tenant, principal or region`,
            );
        }
        failed ||= clouds.length > 0;
        const committedPath = join(import.meta.dirname, "..", file);
        if (command === "generate") {
            await Bun.write(committedPath, renderedDocument(document));
            continue;
        }
        const committed = await Bun.file(committedPath)
            .text()
            .catch(() => "");
        if (committed !== renderedDocument(document)) {
            console.error(`packages/http-api/${file} is stale. Fix: bun run openapi:generate`);
            failed = true;
        }
    }
    return failed ? 1 : 0;
};

process.exitCode = await run(process.argv[2]);
