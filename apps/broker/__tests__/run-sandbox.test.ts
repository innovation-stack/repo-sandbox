import { AuditLogRepository, type AuditedChange } from "@repo-sandbox/domain/audit-log/ports";
import { CloudResource, OrganizationConfiguration, OrganizationId } from "@repo-sandbox/domain/organization/model";
import {
    CloudResourceRepository,
    OrganizationConfigurations,
    OrganizationRepository,
} from "@repo-sandbox/domain/organization/ports";
import { ProjectId } from "@repo-sandbox/domain/project/model";
import type { AllowedHost } from "@repo-sandbox/domain/sandbox/model";
import { azureSandboxesFrom } from "@repo-sandbox/sandbox/azure-sandboxes";
import { standInService } from "@repo-sandbox/sandbox/testing/stand-in-service";
import { Deferred, Effect, Exit, Fiber, Layer, Option } from "effect";
import { describe, expect, it } from "vitest";
import { SandboxGroupNotReady, withRunSandbox, type RunPlacement } from "../src/features/broker/sandbox";

// A Run's sandbox as the broker gives it: the organizations' own configurations and cloud resources and the audit log
// stand in for the database, and a stand-in for Azure's sandbox service keeps what each group is asked to make.

const acme = OrganizationId.make("0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1b");
const beta = OrganizationId.make("0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1c");
const gamma = OrganizationId.make("0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1e");
const addresses = new Map([
    [gamma, "/subscriptions/s/resourceGroups/rg-gamma/providers/Microsoft.App/sandboxGroups/sg-gamma"],
    [acme, "/subscriptions/s/resourceGroups/rg-acme/providers/Microsoft.App/sandboxGroups/sg-acme"],
    [beta, "/subscriptions/s/resourceGroups/rg-beta/providers/Microsoft.App/sandboxGroups/sg-beta"],
]);
const settings = new Map([
    [acme, { cpu: 2, memory: 4, disk: 10 }],
    [gamma, { cpu: 1, memory: 2, disk: 5 }],
]);
const project = ProjectId.make("0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1f");
const runId = "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1d";
const placement: RunPlacement = { diskImage: "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a77" };

const world = (prepared: ReadonlyMap<typeof OrganizationId.Type, string> = addresses) => {
    const audited: AuditedChange[] = [];
    const service = standInService();
    const layer = Layer.mergeAll(
        Layer.succeed(CloudResourceRepository)({
            record: () => Effect.die("never recorded here"),
            list: Effect.gen(function* () {
                const scope = yield* OrganizationRepository;
                const address = prepared.get(scope.id);
                return address === undefined
                    ? []
                    : [
                          CloudResource.make({
                              organizationId: scope.id,
                              kind: "sandbox group",
                              address,
                              createdAt: new Date(0),
                          }),
                      ];
            }),
        }),
        Layer.succeed(OrganizationConfigurations)({
            current: Effect.gen(function* () {
                const scope = yield* OrganizationRepository;
                const own = settings.get(scope.id) ?? { cpu: 1, memory: 1, disk: 1 };
                return OrganizationConfiguration.make({
                    organizationId: scope.id,
                    sandboxCpuCores: own.cpu,
                    sandboxMemoryGib: own.memory,
                    sandboxDiskGib: own.disk,
                });
            }),
        }),
        Layer.succeed(AuditLogRepository)({
            record: (change) => Effect.sync(() => void audited.push(change)),
            list: () => Effect.succeed([]),
            count: () => Effect.succeed(0),
            ageOfLatest: () => Effect.succeed(Option.none()),
        }),
        azureSandboxesFrom(Option.none(), () => service.http),
    );
    /** Every sandbox the organization's group holds, by what it was asked with. */
    const made = (organization: typeof OrganizationId.Type) =>
        [...service.sandboxes.values()]
            .filter((kept) => addresses.get(organization)?.endsWith(`/${kept.group}`) === true)
            .map((kept) => kept.asked);
    return { audited, layer, made };
};

const inSandbox = (organization: typeof OrganizationId.Type, hosts: readonly AllowedHost[] = []) =>
    withRunSandbox(organization, project, runId, placement, hosts, () => Effect.void);

describe("a Run's sandbox", () => {
    it("is made in its own organization's group only, never in another customer's", async () => {
        const { layer, made } = world();

        await Effect.runPromise(inSandbox(acme).pipe(Effect.provide(layer)));

        expect(made(acme)).toHaveLength(1);
        expect(made(beta)).toHaveLength(0);
    });

    it("takes its size from the organization's own configuration, and adds a header for no host of its own", async () => {
        const { layer, made } = world();

        await Effect.runPromise(inSandbox(acme).pipe(Effect.provide(layer)));
        await Effect.runPromise(inSandbox(gamma).pipe(Effect.provide(layer)));

        const [one] = made(acme);
        const [other] = made(gamma);
        expect(one?.resources).toEqual({ cpu: "2000m", memory: "4096Mi", disk: "10240Mi" });
        expect(other?.resources).toEqual({ cpu: "1000m", memory: "2048Mi", disk: "5120Mi" });
        expect(one?.egressPolicy.defaultAction).toBe("Allow");
        expect(one?.egressPolicy.rules).toEqual([]);
        expect(other?.egressPolicy.rules).toEqual([]);
    });

    it("boots from the group's disk image and carries its organization's, project's and Run's labels", async () => {
        const { layer, made } = world();

        await Effect.runPromise(inSandbox(acme).pipe(Effect.provide(layer)));

        const [one] = made(acme);
        expect(one?.sourcesRef.diskImage.id).toBe(placement.diskImage);
        expect(one?.labels).toEqual({
            "repo-sandbox-organization": acme,
            "repo-sandbox-project": project,
            "repo-sandbox-run": runId,
        });
    });

    it("waits for the organization's group when none was prepared, and makes nothing", async () => {
        const { layer, made } = world(new Map());

        const exit = await Effect.runPromise(Effect.exit(inSandbox(acme).pipe(Effect.provide(layer))));

        expect(exit._tag === "Failure" && JSON.stringify(exit.cause)).toContain(new SandboxGroupNotReady()._tag);
        expect([acme, beta, gamma].flatMap(made)).toEqual([]);
    });

    it("is still there when the Run succeeds", async () => {
        const { layer, made } = world();

        await Effect.runPromise(inSandbox(acme).pipe(Effect.provide(layer)));

        expect(made(acme)).toHaveLength(1);
    });

    it("is still there when the Run fails", async () => {
        const { layer, made } = world();

        const exit = await Effect.runPromise(
            Effect.exit(
                withRunSandbox(acme, project, runId, placement, [], () => Effect.fail("the Run failed")).pipe(
                    Effect.provide(layer),
                ),
            ),
        );

        expect(Exit.isFailure(exit)).toBe(true);
        expect(made(acme)).toHaveLength(1);
    });

    it("is still there when the Run is interrupted", async () => {
        const { layer, made } = world();
        const started = Effect.runSync(Deferred.make<boolean>());

        await Effect.runPromise(
            Effect.gen(function* () {
                const fiber = yield* Effect.forkChild(
                    withRunSandbox(acme, project, runId, placement, [], () =>
                        Deferred.succeed(started, true).pipe(Effect.andThen(Effect.never)),
                    ),
                );
                yield* Deferred.await(started);
                yield* Fiber.interrupt(fiber);
            }).pipe(Effect.provide(layer)),
        );

        expect(made(acme)).toHaveLength(1);
    });

    it("is recorded in the audit log when made, with the organization and no Run, command or path", async () => {
        const { audited, layer } = world();

        await Effect.runPromise(inSandbox(acme).pipe(Effect.provide(layer)));

        expect(audited.map((entry) => entry.kind)).toEqual(["run environment created"]);
        expect(JSON.stringify(audited)).not.toContain(runId);
    });
});
