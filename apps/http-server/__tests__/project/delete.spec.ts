import { AuditLogPage } from "@repo-sandbox/http-api/audit-log/group";
import { PROJECT_DELETING, PROJECT_NOT_FOUND } from "@repo-sandbox/http-api/error-codes";
import {
    NamedCodeHost,
    NamedProject,
    NamedProjectList,
    ProjectDeletingBody,
    ProjectNotFoundBody,
} from "@repo-sandbox/http-api/project/group";
import { expect, test, type APIRequestContext } from "@playwright/test";
import { chooseRepositories } from "../support/choose";
import { createProject, createReadyOrganization, freshName } from "../support/create";
import { decodeBody } from "../support/decode";
import { startServerWithBroker, type ServerWithBroker } from "../support/server-with-broker";

const credentials = { appId: "412873", installationId: "50219338", privateKey: "SECRETKEYBODY" };

// A removal that passes is asked again after 5 seconds, give or take a fifth, then 10, so the tests here wait for that.
test.describe.configure({ mode: "serial", timeout: 90_000 });

test.describe("deleting a project and removing its secrets", () => {
    let started: ServerWithBroker;

    test.beforeAll(async () => {
        started = await startServerWithBroker();
    });

    test.afterAll(async () => {
        await started.stop();
    });

    const keyRemovals = () => started.broker.calls().filter((call) => /^DELETE .*\/key$/.test(call)).length;

    /** A project of an organization of its own, connected to a code host and with a path excluded, and its addresses. */
    const newProject = async (request: APIRequestContext, connected = true) => {
        const organization = await createReadyOrganization(request);
        const name = freshName("Doomed");
        const { slug } = await createProject(request, organization.slug, name);
        const address = `${started.url}/api/organizations/${organization.slug}/projects/${slug}`;
        if (connected) {
            await chooseRepositories(request, started, address, ["acme/shop"]);
            const excluded = { repository: "acme/shop", path: "src/vendor", excluded: true };
            expect((await request.put(`${address}/exclusions`, { data: excluded })).status()).toBe(204);
        }
        return { organization: organization.slug, name, slug, address };
    };

    const statusOf = async (request: APIRequestContext, address: string) => {
        const response = await request.get(address);
        return response.status() === 200 ? (await decodeBody(NamedProject, response)).status : response.status();
    };

    const expectGone = async (request: APIRequestContext, address: string, timeout = 40_000) => {
        await expect.poll(() => statusOf(request, address), { timeout }).toBe(404);
    };

    const readLog = async (request: APIRequestContext, organization: string) => {
        const response = await request.get(`${started.url}/api/organizations/${organization}/audit-log`);
        expect(response.status()).toBe(200);
        return decodeBody(AuditLogPage, response);
    };

    /** What the project's deletion left in the audit log, oldest first, as its kind, attempt and reason. */
    const deletionEntries = async (request: APIRequestContext, organization: string) =>
        (await readLog(request, organization)).entries
            .filter((entry) => entry.kind.startsWith("deletion"))
            .reverse()
            .map(({ kind, attempt, reason }) => ({ kind, attempt, reason }));

    test("removes the project's key, connection and exclusions, and the project leaves the list so its name can be used again", async ({
        request,
    }) => {
        started.broker.answerKeyRemovals("removed");
        const project = await newProject(request);
        const removalsBefore = keyRemovals();

        expect((await request.delete(project.address)).status()).toBe(204);

        await expectGone(request, project.address);
        expect(keyRemovals()).toBe(removalsBefore + 1);
        const listed = await decodeBody(
            NamedProjectList,
            await request.get(`${started.url}/api/organizations/${project.organization}/projects`),
        );
        expect(listed.projects.map(({ name }) => name)).not.toContain(project.name);
        const again = await createProject(request, project.organization, project.name);
        const connection = await decodeBody(
            NamedCodeHost,
            await request.get(
                `${started.url}/api/organizations/${project.organization}/projects/${again.slug}/code-host`,
            ),
        );
        expect(connection.connected).toBe(false);
    });

    test("answers 404 for a project already deleted and for an address that is not a project's address name", async ({
        request,
    }) => {
        started.broker.answerKeyRemovals("removed");
        const { organization, address, slug } = await newProject(request, false);
        expect((await request.delete(address)).status()).toBe(204);
        await expectGone(request, address);
        for (const other of [slug, "abc", encodeURIComponent("Has Capitals")]) {
            const response = await request.delete(`${started.url}/api/organizations/${organization}/projects/${other}`);
            expect(response.status()).toBe(404);
            expect(await decodeBody(ProjectNotFoundBody, response)).toEqual(
                new ProjectNotFoundBody({ code: PROJECT_NOT_FOUND }),
            );
        }
    });

    test("shows the status deleting and refuses every change to the project while its key is being removed", async ({
        request,
    }) => {
        started.broker.answerKeyRemovals("failed");
        const project = await newProject(request);

        expect((await request.delete(project.address)).status()).toBe(204);

        expect(await statusOf(request, project.address)).toBe("deleting");
        const changes = [
            await request.put(`${project.address}/exclusions`, {
                data: { repository: "acme/shop", path: "docs", excluded: true },
            }),
            await request.put(`${project.address}/code-host`, { data: credentials }),
            await request.delete(`${project.address}/code-host`),
        ];
        expect(changes.map((response) => response.status())).toEqual([409, 409, 409]);
        for (const response of changes) {
            expect(await decodeBody(ProjectDeletingBody, response)).toEqual(
                new ProjectDeletingBody({ code: PROJECT_DELETING }),
            );
        }
        expect(await statusOf(request, project.address)).toBe("deleting");

        started.broker.answerKeyRemovals("removed");
        await expectGone(request, project.address);
    });

    test("asks to remove the key again after a wait and the project leaves the list once removing it succeeds", async ({
        request,
    }) => {
        started.broker.answerKeyRemovals("failed");
        const project = await newProject(request);
        const removalsBefore = keyRemovals();

        expect((await request.delete(project.address)).status()).toBe(204);

        await expect.poll(keyRemovals, { timeout: 30_000 }).toBeGreaterThanOrEqual(removalsBefore + 2);
        expect(await statusOf(request, project.address)).toBe("deleting");
        started.broker.answerKeyRemovals("removed");
        await expectGone(request, project.address);
    });

    test("shows deletion failed without asking again when the secret store refuses in a way only a person can fix, and Retry starts the removal again", async ({
        request,
    }) => {
        started.broker.answerKeyRemovals("refused");
        const project = await newProject(request);
        const removalsBefore = keyRemovals();

        expect((await request.delete(project.address)).status()).toBe(204);

        await expect.poll(() => statusOf(request, project.address)).toBe("deletion failed");
        // Longer than the first wait of a removal that passes, in which time a refusal would have been asked again.
        await new Promise((resolve) => setTimeout(resolve, 7_000));
        expect(keyRemovals()).toBe(removalsBefore + 1);
        expect(await statusOf(request, project.address)).toBe("deletion failed");

        started.broker.answerKeyRemovals("removed");
        expect((await request.post(`${project.address}/deletion`)).status()).toBe(204);
        await expectGone(request, project.address);
        expect(keyRemovals()).toBe(removalsBefore + 2);
    });

    test("makes one removal and records one entry when Delete is pressed twice at once", async ({ request }) => {
        started.broker.answerKeyRemovals("failed");
        const project = await newProject(request, false);
        const removalsBefore = keyRemovals();

        const [first, second] = await Promise.all([request.delete(project.address), request.delete(project.address)]);

        expect([first.status(), second.status()]).toEqual([204, 204]);
        await expect.poll(keyRemovals).toBe(removalsBefore + 1);
        await new Promise((resolve) => setTimeout(resolve, 1_000));
        expect(keyRemovals()).toBe(removalsBefore + 1);
        expect(await deletionEntries(request, project.organization)).toEqual([
            { kind: "deletion started", attempt: 1, reason: null },
        ]);
        started.broker.answerKeyRemovals("removed");
        await expectGone(request, project.address);
    });

    test("makes one removal and records one entry for the attempt when Retry is pressed twice at once", async ({
        request,
    }) => {
        started.broker.answerKeyRemovals("refused");
        const project = await newProject(request, false);
        expect((await request.delete(project.address)).status()).toBe(204);
        await expect.poll(() => statusOf(request, project.address)).toBe("deletion failed");
        started.broker.answerKeyRemovals("failed");
        const removalsBefore = keyRemovals();

        const [first, second] = await Promise.all([
            request.post(`${project.address}/deletion`),
            request.post(`${project.address}/deletion`),
        ]);

        expect([first.status(), second.status()]).toEqual([204, 204]);
        await expect.poll(keyRemovals).toBe(removalsBefore + 1);
        await new Promise((resolve) => setTimeout(resolve, 1_000));
        expect(keyRemovals()).toBe(removalsBefore + 1);
        expect((await deletionEntries(request, project.organization)).filter(({ attempt }) => attempt === 2)).toEqual([
            { kind: "deletion started", attempt: 2, reason: null },
        ]);
        started.broker.answerKeyRemovals("removed");
        await expectGone(request, project.address);
    });

    test("holds an entry for each deletion that starts, fails or finishes, with the attempt number and, for a failure, the reason", async ({
        request,
    }) => {
        started.broker.answerKeyRemovals("refused");
        const project = await newProject(request, false);
        expect((await request.delete(project.address)).status()).toBe(204);
        await expect.poll(() => statusOf(request, project.address)).toBe("deletion failed");
        started.broker.answerKeyRemovals("removed");
        expect((await request.post(`${project.address}/deletion`)).status()).toBe(204);
        await expectGone(request, project.address);

        expect(await deletionEntries(request, project.organization)).toEqual([
            { kind: "deletion started", attempt: 1, reason: null },
            { kind: "deletion failed", attempt: 1, reason: "forbidden" },
            { kind: "deletion started", attempt: 2, reason: null },
            { kind: "deletion finished", attempt: 2, reason: null },
        ]);
    });
});

test.describe("a deletion when the server restarts", () => {
    test("carries on after the restart and the project leaves the list instead of staying deleting for ever", async ({
        request,
    }) => {
        const first = await startServerWithBroker();
        first.broker.answerKeyRemovals("failed");
        const organization = await createReadyOrganization(request);
        const { slug } = await createProject(request, organization.slug, freshName("Restarted"));
        const path = `/api/organizations/${organization.slug}/projects/${slug}`;
        expect((await request.delete(`${first.url}${path}`)).status()).toBe(204);
        await expect
            .poll(async () => (await decodeBody(NamedProject, await request.get(`${first.url}${path}`))).status)
            .toBe("deleting");
        await first.stop();

        const second = await startServerWithBroker();
        try {
            await expect
                .poll(async () => (await request.get(`${second.url}${path}`)).status(), { timeout: 40_000 })
                .toBe(404);
        } finally {
            await second.stop();
        }
    });
});
