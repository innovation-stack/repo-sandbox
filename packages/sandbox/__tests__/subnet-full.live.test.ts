import { namesOf } from "@repo-sandbox/azure/resource-names";
import { OrganizationId } from "@repo-sandbox/domain/organization/model";
import { Sandbox } from "@repo-sandbox/domain/sandbox/model";
import { labelsOf } from "@repo-sandbox/domain/sandbox/operations";
import { Config, Effect, Exit, Option } from "effect";
import { describe, expect, it } from "vitest";
import { azureSandboxesFrom } from "../src/azure-sandboxes";
import { SandboxesAt } from "../src/sandboxes-at";
import type { SandboxHandle, SandboxRequest } from "../src/sandbox";

// The live check of a full subnet, against a real sandbox group whose organization was prepared with the smallest subnet
// (AZURE_ORGANIZATION_SUBNET_PREFIX_LENGTH=28, which holds eleven sandboxes). It asks for sandboxes that name the
// organization's network connection until the service's own count of free addresses runs out, then asks once more, and
// reads what the group holds. `bun run azure:live-check` runs it against the organization it prepared, with the smallest
// subnet, and supplies its id, its sandbox group and its disk image; a missing one stops it, named. Every sandbox it made is
// deleted when it ends.

const text = (name: string) => Config.option(Config.String(name));
const live = Effect.runSync(
    Config.all({
        organization: text("REPO_SANDBOX_LIVE_ORGANIZATION"),
        group: text("REPO_SANDBOX_LIVE_SANDBOX_GROUP"),
        diskImage: text("REPO_SANDBOX_LIVE_DISK_IMAGE"),
    }),
);
const settingNames: Record<keyof typeof live, string> = {
    organization: "REPO_SANDBOX_LIVE_ORGANIZATION",
    group: "REPO_SANDBOX_LIVE_SANDBOX_GROUP",
    diskImage: "REPO_SANDBOX_LIVE_DISK_IMAGE",
};
// A live suite never skips: one missing a setting stops naming it, since a skipped test proves nothing.
const missing = (Object.keys(live) as (keyof typeof live)[]).filter((name) => Option.isNone(live[name]));
if (missing.length > 0) {
    throw new Error(
        `The live suite needs ${missing.map((name) => settingNames[name]).join(", ")}: run it with \`bun run azure:live-check\`, which supplies every one`,
    );
}
const value = (option: Option.Option<string>) => Option.getOrElse(option, () => "");

/** The most sandboxes a subnet of the smallest size can hold, plus the one that does not fit. */
const mostToAsk = 12;

describe("a full subnet, live", () => {
    it("answers a sandbox with a connection, asked for when the subnet has no address left, with a named capacity reason and creates nothing", async () => {
        const organizationId = value(live.organization);
        const names = await Effect.runPromise(namesOf(organizationId));
        const asked: SandboxRequest = {
            sandbox: Sandbox.make({
                organizationId: OrganizationId.make(organizationId),
                cpuCores: 1,
                memoryGib: 1,
                diskGib: 4,
                hosts: [],
            }),
            diskImage: value(live.diskImage),
            network: names.networkConnection,
        };
        // Every sandbox the service makes carries its project; this check stands for one of its own.
        const project = Bun.randomUUIDv7();
        const made: SandboxHandle[] = [];
        const outcome = await Effect.runPromise(
            Effect.gen(function* () {
                const provider = yield* (yield* SandboxesAt).open(value(live.group), new Date(0));
                const refused: { rule: string | undefined; runs: string } = { rule: undefined, runs: "" };
                try {
                    for (let asking = 0; asking < mostToAsk && refused.rule === undefined; asking += 1) {
                        const run = Bun.randomUUIDv7();
                        const labels = labelsOf({ organization: organizationId, project, run });
                        const exit = yield* Effect.exit(provider.create(asked, labels));
                        if (Exit.isSuccess(exit)) {
                            made.push(exit.value);
                        } else {
                            const failure = exit.cause.reasons.flatMap((reason) =>
                                reason._tag === "Fail" ? [reason.error] : [],
                            )[0];
                            refused.rule =
                                failure?._tag === "SandboxRefused" ? failure.rule : (failure?._tag ?? "unknown");
                            refused.runs = run;
                        }
                    }
                    const leftBehind =
                        refused.runs === "" ? [] : (yield* provider.listLabelled("run", refused.runs)).sandboxes;
                    return { rule: refused.rule, leftBehind, madeBefore: made.length };
                } finally {
                    // The sandboxes this made, whatever the outcome.
                    yield* Effect.forEach(made, (sandbox) => Effect.ignore(provider.delete(sandbox)), {
                        discard: true,
                    });
                }
            }).pipe(Effect.provide(azureSandboxesFrom(Option.none()))),
        );

        expect(outcome.madeBefore, "the subnet was never filled").toBeGreaterThan(0);
        expect(outcome.rule).toBe("subnet-full");
        expect(outcome.leftBehind).toEqual([]);
    }, 1_800_000);
});
