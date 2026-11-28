import { AuditLogRepository } from "@repo-sandbox/domain/audit-log/ports";
import { OrganizationName, OrganizationSlug, Placement } from "@repo-sandbox/domain/organization/model";
import { OrganizationDirectory, OrganizationRepository } from "@repo-sandbox/domain/organization/ports";
import { Effect, Layer, ManagedRuntime, Schema } from "effect";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AuditLogRepositoryDb } from "../../src/audit-log/repository";
import { OrganizationDirectoryDb } from "../../src/organization/repository";
import { DbTest } from "../../src/testing";

const runtime = ManagedRuntime.make(
    OrganizationDirectoryDb.pipe(Layer.provideMerge(AuditLogRepositoryDb), Layer.provideMerge(DbTest)),
);
beforeAll(() => runtime.runPromise(Effect.void), 30_000);
afterAll(() => runtime.dispose());

const name = Schema.decodeSync(OrganizationName);
const slug = Schema.decodeSync(OrganizationSlug);
const placement = new Placement({ cloud: "azure", region: "swedencentral" });

describe("creating an organization in the store", () => {
    it("holds an entry for its creation in the new organization's own audit log, and none for a refusal", async () => {
        const kinds = await runtime.runPromise(
            Effect.gen(function* () {
                const directory = yield* OrganizationDirectory;
                const log = yield* AuditLogRepository;
                const created = yield* directory.create({ name: name("Recorded"), slug: slug("recorded"), placement });
                // The name is taken, so this one is refused and records nothing.
                yield* directory.create({ name: name("recorded"), slug: slug("refused"), placement }).pipe(Effect.flip);
                const read = yield* log
                    .list({ project: undefined, before: undefined, limit: 50 })
                    .pipe(Effect.provideService(OrganizationRepository, { id: created.id }));
                return read.map((entry) => entry.kind);
            }),
        );

        expect(kinds).toEqual(["organization created"]);
    });

    it("refuses all but one of several organizations created at the same moment with the same address name, so the operation can take the next one", async () => {
        const outcomes = await runtime.runPromise(
            Effect.gen(function* () {
                const directory = yield* OrganizationDirectory;
                return yield* Effect.all(
                    ["Same Slug", "Same  Slug"].map((text) =>
                        directory.create({ name: name(text), slug: slug("same-slug"), placement }).pipe(
                            Effect.map(() => "created" as const),
                            Effect.catchTag("OrganizationAddressNameRaced", () => Effect.succeed("raced" as const)),
                        ),
                    ),
                    { concurrency: "unbounded" },
                );
            }),
        );

        expect(outcomes.filter((outcome) => outcome === "created")).toHaveLength(1);
        expect(outcomes.filter((outcome) => outcome === "raced")).toHaveLength(1);
    });
});
