import { guardRails } from "@repo-sandbox/azure/guard-rails";
import { labelsOf } from "@repo-sandbox/azure/tag-rules";
import { OrganizationId } from "@repo-sandbox/domain/organization/model";
import { Sandbox } from "@repo-sandbox/domain/sandbox/model";
import { labelsOf as domainLabelsOf } from "@repo-sandbox/domain/sandbox/operations";
import { Effect, Option, Redacted } from "effect";
import { describe, expect, it } from "vitest";
import type { SandboxProvider, SandboxRequest } from "../src/sandbox";
import { azureSandboxesFrom } from "../src/azure-sandboxes";
import { SandboxesAt } from "../src/sandboxes-at";
import { standInService } from "../src/testing/stand-in-service";
import { useSandbox } from "../src/use-sandbox";

// A Run's sandbox through the sandbox door, against a stand-in for Azure's sandbox service that answers in the
// envelopes recorded from the real one and keeps every sandbox it is asked to make, with its labels.

const groupOf = (name: string) =>
    `/subscriptions/0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1b/resourceGroups/rg-${name}/providers/Microsoft.App/sandboxGroups/sg-${name}`;

const acme = "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1b";
const beta = "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0b1b";
const project = "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a2a";
const runA = "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a3a";
const runB = "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a3b";

const askedOf = (organization: string): SandboxRequest => ({
    sandbox: Sandbox.make({
        organizationId: OrganizationId.make(organization),
        cpuCores: 2,
        memoryGib: 4,
        diskGib: 10,
        hosts: [],
    }),
    diskImage: "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a77",
});

const service = () => {
    const standIn = standInService();
    const door = azureSandboxesFrom(Option.none(), () => standIn.http);
    const open = (group: string) =>
        Effect.runPromise(
            Effect.gen(function* () {
                return yield* (yield* SandboxesAt).open(group, new Date(0));
            }).pipe(Effect.provide(door)),
        );
    return { ...standIn, open };
};

/**
 * Makes a sandbox of a Run that stays in the group, as another Run's or organization's would.
 * @param provider the group's door
 * @param organization the organization the Run is of
 * @param run the Run
 * @returns its handle
 */
const leftBy = (provider: SandboxProvider, organization: string, run: string) =>
    Effect.runPromise(provider.create(askedOf(organization), labelsOf({ organization, project, run })));

/** A create refused for its labels: what it does, the label it lacks and the refusal's own name. */
type Refusal = readonly [
    kind: string,
    create: (provider: SandboxProvider) => Effect.Effect<unknown, { readonly _tag: string }>,
    missing: string,
    refusedAs: string,
];

describe("the labels of a Run's resources", () => {
    it.each([
        [
            "sandbox",
            (provider: SandboxProvider) => provider.create(askedOf(acme), labelsOf({ organization: acme, project })),
            "repo-sandbox-run",
            "SandboxRefused",
        ],
        [
            "volume",
            () =>
                guardRails.checkResource({
                    kind: "volume",
                    tags: labelsOf({ project, run: runA }),
                    belongsTo: { kind: "organization", id: acme },
                }),
            "repo-sandbox-organization",
            "GuardRailRefused",
        ],
    ] as readonly Refusal[])(
        "refuse a create without its required labels and name the missing label: %s",
        async (_kind, create, missing, refusedAs) => {
            const { requests, open } = service();
            const provider = await open(groupOf("acme"));
            const opening = requests.length;

            const refusal = await Effect.runPromise(Effect.flip(create(provider)));

            expect(refusal).toMatchObject({ _tag: refusedAs, rule: "missing-tags", detail: missing });
            expect(requests).toHaveLength(opening);
        },
    );

    it("are named as the Azure rule names them, whichever provider holds the sandbox", () => {
        const ids = { organization: acme, project, run: runA, action: runB, imageRelease: beta };

        expect(domainLabelsOf(ids)).toEqual(labelsOf(ids));
    });

    it("find the sandbox of a Run by its run label, and nothing of another Run", async () => {
        const { open } = service();
        const provider = await open(groupOf("acme"));
        const other = await leftBy(provider, acme, runB);

        const { mine, found } = await Effect.runPromise(
            useSandbox(
                provider,
                askedOf(acme),
                { project, run: runA },
                (sandbox) =>
                    Effect.map(provider.listLabelled("run", runA), (labelled) => ({ mine: sandbox, found: labelled })),
                undefined,
                [{ name: `${runA}-clone`, value: Redacted.make("a-value") }],
            ),
        );

        expect(found.sandboxes).toEqual([mine.id]);
        expect(found.sandboxes).not.toContain(other.id);
    });

    it("find the sandboxes of an organization by its label, and none of another organization", async () => {
        const { open } = service();
        const ours = await open(groupOf("acme"));
        const theirs = await open(groupOf("beta"));
        const own = await leftBy(ours, acme, runA);
        const another = await leftBy(theirs, beta, runB);

        const found = await Effect.runPromise(ours.listLabelled("organization", acme));

        expect(found).toEqual({ sandboxes: [own.id] });
        expect(found.sandboxes).not.toContain(another.id);
    });
});
