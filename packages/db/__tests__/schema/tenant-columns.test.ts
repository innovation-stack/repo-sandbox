import { Effect, ManagedRuntime } from "effect";
import { SqlClient } from "effect/sql";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DbTest } from "../../src/testing";

const runtime = ManagedRuntime.make(DbTest);
beforeAll(() => runtime.runPromise(Effect.void), 30_000);
afterAll(() => runtime.dispose());

// Their rows outlive the organization: the audit log cannot be changed or removed, and the cloud resource record is what the operator uses to destroy a deleted organization's secret store.
const outliveTheOrganization = ["audit_log_entries", "cloud_resources"];

describe("the tables of an organization", () => {
    it("every table with an organization column requires it and, but for those that outlive it, refers to an organization", async () => {
        const { columns, references } = await runtime.runPromise(
            Effect.gen(function* () {
                const sql = yield* SqlClient.SqlClient;
                const columns = yield* sql<{ table_name: string; is_nullable: string }>`
                    select table_name, is_nullable from information_schema.columns
                    where table_schema = 'public' and column_name = 'organization_id' order by table_name`;
                const references = yield* sql<{ table_name: string }>`
                    select cl.relname as table_name
                    from pg_constraint con
                    join pg_class cl on cl.oid = con.conrelid
                    join pg_class target on target.oid = con.confrelid
                    join pg_attribute a on a.attrelid = con.conrelid and a.attnum = any (con.conkey)
                    where con.contype = 'f' and target.relname = 'organizations' and a.attname = 'organization_id'
                    order by cl.relname`;
                return { columns, references };
            }).pipe(Effect.orDie),
        );

        expect(columns.length).toBeGreaterThan(0);
        expect(columns.filter((column) => column.is_nullable !== "NO")).toEqual([]);
        expect(references.map((row) => row.table_name)).toEqual(
            columns.map((column) => column.table_name).filter((name) => !outliveTheOrganization.includes(name)),
        );
    });
});
