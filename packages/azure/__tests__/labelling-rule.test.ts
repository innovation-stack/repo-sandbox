import { Effect, Exit } from "effect";
import { describe, expect, it } from "vitest";
import { guardRails } from "../src/guard-rails";
import { labelRules, labelsOf, productTagsOf, type Labels, type ResourceKind } from "../src/tag-rules";

// The one labelling rule through the guard rail every create passes, for every kind of resource the rule knows.

const organization = "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1b";
const everyId = {
    organization,
    project: "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a2a",
    run: "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a3a",
    action: "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a4a",
    imageRelease: "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a5a",
};
const productTags = productTagsOf("production", "provisioner");
const kinds = Object.keys(labelRules) as ResourceKind[];

const request = (kind: ResourceKind, tags: Labels) =>
    guardRails.checkResource({ kind, tags, belongsTo: { kind: "organization", id: organization } });
const refusalOf = (kind: ResourceKind, tags: Labels) => Effect.runSync(Effect.flip(request(kind, tags)));

describe("the labelling rule", () => {
    it("labels every kind of resource by the same rule, a volume that nothing makes yet included", () => {
        expect(kinds).toContain("volume");
        for (const kind of kinds) {
            const refusal = refusalOf(kind, labelsOf({}, productTags));
            // The kind is kept beside what is checked, so a failure names it.
            expect({
                kind,
                passes: Exit.isSuccess(Effect.runSyncExit(request(kind, labelsOf(everyId, productTags)))),
                rule: refusal.rule,
                namesOrganization: refusal.detail.includes("repo-sandbox-organization"),
            }).toEqual({ kind, passes: true, rule: "missing-tags", namesOrganization: true });
        }
    });

    it.each([
        [
            "a name a person chose",
            labelsOf({ ...everyId, run: "payments-service" }),
            "label-not-an-id",
            "repo-sandbox-run",
        ],
        [
            "a path",
            labelsOf({ ...everyId, project: "/home/runner/work/payments/src" }),
            "label-not-an-id",
            "repo-sandbox-project",
        ],
        [
            "customer content",
            labelsOf({ ...everyId, action: "Fix the login bug Jane reported" }),
            "label-not-an-id",
            "repo-sandbox-action",
        ],
        [
            "a label outside the rule",
            { ...labelsOf(everyId), repository: "acme/payments" },
            "label-not-allowed",
            "repository",
        ],
    ] as const)(
        "refuses a label that holds anything but an id, naming the label and never its value: %s",
        (_case, labels, rule, detail) => {
            const refusal = refusalOf("sandbox", labels);

            expect(refusal).toMatchObject({ rule, detail });
            const values = Object.values(labels).filter((value) => !Object.values(everyId).includes(value));
            for (const value of values) {
                expect(JSON.stringify(refusal)).not.toContain(value);
            }
        },
    );
});
