import { AuditLogRepository } from "@repo-sandbox/domain/audit-log/ports";
import { OrganizationRepository } from "@repo-sandbox/domain/organization/ports";
import { ProjectName } from "@repo-sandbox/domain/project/model";
import { ProjectRepository } from "@repo-sandbox/domain/project/ports";
import { Effect, Exit, Layer, ManagedRuntime, Schema } from "effect";
import { SqlClient, SqlError } from "effect/sql";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AuditLogRepositoryDb } from "../../src/audit-log/repository";
import { ProjectRepositoryDb } from "../../src/project/repository";
import { DbTest, newOrganization } from "../../src/testing";

const runtime = ManagedRuntime.make(
    ProjectRepositoryDb.pipe(Layer.provideMerge(AuditLogRepositoryDb), Layer.provideMerge(DbTest)),
);
beforeAll(() => runtime.runPromise(Effect.void), 30_000);
afterAll(() => runtime.dispose());

const name = Schema.decodeSync(ProjectName);
const entriesOfOrganization = Effect.flatMap(AuditLogRepository, (log) =>
    log.list({ project: undefined, before: undefined, limit: 50 }),
);

/** The constraint or the privilege failure the database named when it refused the statement, or "accepted". */
const refusalOf = <E>(statement: Effect.Effect<unknown, E, SqlClient.SqlClient>) =>
    runtime.runPromise(
        statement.pipe(
            Effect.as("accepted"),
            Effect.catch((error) => {
                const cause = SqlError.isSqlError(error) ? error.reason.cause : undefined;
                return Effect.succeed(
                    typeof cause === "object" && cause !== null && "constraint" in cause
                        ? String(cause.constraint)
                        : typeof cause === "object" && cause !== null && "code" in cause
                          ? String(cause.code)
                          : "not a database failure",
                );
            }),
        ),
    );

/** Inserts an entry of the organization straight into the table, as anything with access to the database could. */
const insertEntry = (organizationId: string, kind: string, reason: string | null) =>
    Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* sql`insert into audit_log_entries (id, organization_id, project_id, kind, attempt, reason, occurred_at)
            values (${Bun.randomUUIDv7()}, ${organizationId}, null, ${kind}, 1, ${reason}, now())`;
    });

describe("the audit log", () => {
    it("holds no entry for a project change that fails part way", async () => {
        const { createRefused, createdListed, deleteRefused, stillThere, entries } = await runtime.runPromise(
            Effect.gen(function* () {
                const projects = yield* ProjectRepository;
                const sql = yield* SqlClient.SqlClient;
                const organization = yield* newOrganization;
                const inOrganization = Effect.provideService(OrganizationRepository, organization);
                const kept = yield* projects.create(name("Kept")).pipe(inOrganization);

                // A failure the entry's own save raises, after the project's change has been made in the same step.
                yield* sql`create function fail_audit_entry() returns trigger language plpgsql as $f$ begin raise exception 'refused'; end $f$`;
                yield* sql`create trigger fail_audit_entry before insert on audit_log_entries for each row execute function fail_audit_entry()`;
                const createRefused = yield* projects.create(name("Lost")).pipe(inOrganization, Effect.exit);
                const deleteRefused = yield* projects.startDeletion(kept.id, false).pipe(inOrganization, Effect.exit);
                yield* sql`drop trigger fail_audit_entry on audit_log_entries`;

                const createdListed = (yield* projects.list.pipe(inOrganization)).map((project) => project.name);
                const stillThere = yield* projects.get(kept.id).pipe(inOrganization, Effect.exit);
                const entries = yield* entriesOfOrganization.pipe(inOrganization);
                return { createRefused, createdListed, deleteRefused, stillThere, entries };
            }),
        );

        expect(Exit.isFailure(createRefused)).toBe(true);
        expect(Exit.isFailure(deleteRefused)).toBe(true);
        expect(createdListed).toEqual(["Kept"]);
        expect(Exit.isSuccess(stillThere)).toBe(true);
        expect(entries.map((entry) => entry.kind)).toEqual(["project created"]);
    });

    it("refuses an entry whose kind or reason is outside the closed sets", async () => {
        const organization = await runtime.runPromise(newOrganization);
        const outcomes = [
            await refusalOf(insertEntry(organization.id, "project renamed", null)),
            await refusalOf(insertEntry(organization.id, "deletion failed", "bad luck")),
            await refusalOf(insertEntry(organization.id, "deletion failed", "unknown")),
        ];
        expect(outcomes).toEqual(["audit_log_entries_kind_known", "audit_log_entries_reason_known", "accepted"]);

        const recorded = await runtime.runPromise(
            Effect.gen(function* () {
                const log = yield* AuditLogRepository;
                return yield* log
                    .record({ kind: "project renamed" as "project created", projectId: null, attempt: 1, reason: null })
                    .pipe(Effect.provideService(OrganizationRepository, organization), Effect.exit);
            }),
        );
        expect(Exit.isFailure(recorded)).toBe(true);
    });

    it("refuses to change, remove or empty an existing entry, even for the account that created the database", async () => {
        const organization = await runtime.runPromise(newOrganization);
        await runtime.runPromise(insertEntry(organization.id, "organization created", null));
        const sql = (statement: (client: SqlClient.SqlClient) => Effect.Effect<unknown, SqlError.SqlError>) =>
            Effect.flatMap(SqlClient.SqlClient, statement);

        const outcomes = [
            await refusalOf(
                sql((c) => c`update audit_log_entries set attempt = 2 where organization_id = ${organization.id}`),
            ),
            await refusalOf(sql((c) => c`delete from audit_log_entries where organization_id = ${organization.id}`)),
            await refusalOf(sql((c) => c`truncate audit_log_entries`)),
        ];
        // 42501 is Postgres's insufficient_privilege, which the table's rule raises for every account.
        expect(outcomes).toEqual(["42501", "42501", "42501"]);

        const entries = await runtime.runPromise(
            entriesOfOrganization.pipe(Effect.provideService(OrganizationRepository, organization)),
        );
        expect(entries.map((entry) => [entry.kind, entry.attempt])).toEqual([["organization created", 1]]);
    });

    it("holds nothing of another organization when an organization reads its own", async () => {
        const { first, second } = await runtime.runPromise(
            Effect.gen(function* () {
                const projects = yield* ProjectRepository;
                const one = yield* newOrganization;
                const other = yield* newOrganization;
                yield* projects.create(name("Alpha")).pipe(Effect.provideService(OrganizationRepository, one));
                yield* projects.create(name("Beta")).pipe(Effect.provideService(OrganizationRepository, other));
                yield* projects.create(name("Gamma")).pipe(Effect.provideService(OrganizationRepository, other));
                return {
                    first: yield* entriesOfOrganization.pipe(Effect.provideService(OrganizationRepository, one)),
                    second: yield* entriesOfOrganization.pipe(Effect.provideService(OrganizationRepository, other)),
                };
            }),
        );

        expect(first).toHaveLength(1);
        expect(second).toHaveLength(2);
        expect(first.every((entry) => entry.organizationId !== second[0]?.organizationId)).toBe(true);
    });
});
