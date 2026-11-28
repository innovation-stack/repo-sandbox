import { Effect } from "effect";
import { expect, test } from "vitest";
import { ApiClient } from "@/lib/api-client";
import { deleteProjectNamed, listProjectsOfOrganization, showFolder, showProject } from "./answers-by-name";

const calls: unknown[] = [];

const client = {
    organization: {
        get: ({ params }: { params: { organization: string } }) =>
            Effect.sync(() => {
                calls.push(["organization.get", params]);
                return { name: "Acme", slug: params.organization, status: "failed", failureReason: "quota exceeded" };
            }),
    },
    project: {
        listOfOrganization: ({ params }: { params: { organization: string } }) =>
            Effect.sync(() => {
                calls.push(["project.listOfOrganization", params]);
                return {
                    organizationName: "Acme",
                    projects: [
                        { name: "Café", slug: "cafe", status: "configured" },
                        { name: "Cafe", slug: "cafe-2", status: "needs setup" },
                    ],
                };
            }),
        getOfOrganization: ({ params }: { params: { organization: string; project: string } }) =>
            Effect.sync(() => {
                calls.push(["project.getOfOrganization", params]);
                return { name: "Cafe", slug: params.project, status: "needs setup" };
            }),
        listFolder: ({
            params,
            query,
        }: {
            params: { organization: string; project: string };
            query: { repository: string; folder?: string };
        }) =>
            Effect.sync(() => {
                calls.push(["project.listFolder", params, query]);
                return {
                    entries: [
                        { name: "web", type: "folder" },
                        { name: "main.ts", type: "file" },
                    ],
                };
            }),
        deleteOfOrganization: ({ params }: { params: { organization: string; project: string } }) =>
            Effect.sync(() => void calls.push(["project.deleteOfOrganization", params])),
    },
};

const run = <A>(effect: Effect.Effect<A, unknown, ApiClient>) =>
    Effect.runPromise(effect.pipe(Effect.provideService(ApiClient, client as never)));

test("an organization and its projects are read, and a project opened and deleted, by address names alone, each project keeping the address name the api gives it", async () => {
    const answer = await run(listProjectsOfOrganization("acme"));
    expect(answer).toEqual({
        name: "Acme",
        addressName: "acme",
        status: "failed",
        failureReason: "quota exceeded",
        projects: [
            { name: "Café", addressName: "cafe", status: "configured" },
            { name: "Cafe", addressName: "cafe-2", status: "needs setup" },
        ],
    });

    expect(await run(showProject("acme", "cafe-2"))).toEqual({
        name: "Cafe",
        addressName: "cafe-2",
        status: "needs setup",
    });
    await run(deleteProjectNamed("acme", "cafe-2"));

    expect(calls).toEqual([
        ["organization.get", { organization: "acme" }],
        ["project.listOfOrganization", { organization: "acme" }],
        ["project.getOfOrganization", { organization: "acme", project: "cafe-2" }],
        ["project.deleteOfOrganization", { organization: "acme", project: "cafe-2" }],
    ]);
});

test("a folder is read by the project's address names and the repository's full name, the first level with no folder, and each entry is told by its kind", async () => {
    calls.length = 0;

    const first = await run(showFolder("acme", "cafe", "acme/shop", ""));
    await run(showFolder("acme", "cafe", "acme/shop", "apps/web"));

    expect(first).toEqual([
        { name: "web", kind: "folder" },
        { name: "main.ts", kind: "file" },
    ]);
    expect(calls).toEqual([
        ["project.listFolder", { organization: "acme", project: "cafe" }, { repository: "acme/shop" }],
        [
            "project.listFolder",
            { organization: "acme", project: "cafe" },
            { repository: "acme/shop", folder: "apps/web" },
        ],
    ]);
});
