import { AuditLogPage } from "@repo-sandbox/http-api/audit-log/group";
import {
    CodeHostKeyNotRemovedBody,
    CodeHostNotConnectedBody,
    NamedCodeHost,
    ProjectNotFoundBody,
} from "@repo-sandbox/http-api/project/group";
import { expect, test, type APIRequestContext } from "@playwright/test";
import {
    createOrganization,
    createProject,
    createReadyOrganization,
    createSecondOrganization,
    freshName,
} from "../support/create";
import { decodeBody } from "../support/decode";
import { startServerWithBroker, type ServerWithBroker } from "../support/server-with-broker";

const credentials = { appId: "412873", installationId: "50219338", privateKey: "SECRETKEYBODY" };

test.describe("disconnecting a project's code host through the broker", () => {
    let started: ServerWithBroker;

    test.beforeAll(async () => {
        started = await startServerWithBroker();
    });

    test.afterAll(async () => {
        await started.stop();
    });

    const keyRemovals = () => started.broker.calls().filter((call) => /^DELETE .*\/key$/.test(call));

    /** A connected project of an organization of its own: its organization, its address and its code host's address. */
    const connectedProject = async (request: APIRequestContext) => {
        const organization = await createReadyOrganization(request);
        const { slug } = await createProject(request, organization.slug, freshName("Linked"));
        const address = `${started.url}/api/organizations/${organization.slug}/projects/${slug}`;
        started.broker.answerChecks("accepted");
        started.broker.answerKeyRemovals("removed");
        expect((await request.put(`${address}/code-host`, { data: credentials })).status()).toBe(204);
        return { organization: organization.slug, address, codeHost: `${address}/code-host` };
    };

    const readConnected = async (request: APIRequestContext, codeHost: string) =>
        (await decodeBody(NamedCodeHost, await request.get(codeHost))).connected;

    const readAuditLog = async (request: APIRequestContext, organization: string) => {
        const response = await request.get(`${started.url}/api/organizations/${organization}/audit-log`);
        expect(response.status()).toBe(200);
        return decodeBody(AuditLogPage, response);
    };

    test("answers 204 and removes the key, after which the project reads as not connected and offers no repositories", async ({
        request,
    }) => {
        const { address, codeHost } = await connectedProject(request);
        const removalsBefore = keyRemovals().length;
        const response = await request.delete(codeHost);
        expect(response.status()).toBe(204);
        expect(keyRemovals()).toHaveLength(removalsBefore + 1);
        expect(started.broker.calls().at(-1)).toMatch(/^DELETE .*\/key$/);
        expect(await readConnected(request, codeHost)).toBe(false);
        const repositories = await request.get(`${address}/repositories`);
        expect(repositories.status()).toBe(409);
        expect(await decodeBody(CodeHostNotConnectedBody, repositories)).toMatchObject({
            code: "CODE_HOST_NOT_CONNECTED",
        });
    });

    test("answers 503 CODE_HOST_KEY_NOT_REMOVED and leaves the project connected when the key cannot be removed, and a retry then disconnects it", async ({
        request,
    }) => {
        const { organization, codeHost } = await connectedProject(request);
        started.broker.answerKeyRemovals("failed");
        const failed = await request.delete(codeHost);
        expect(failed.status()).toBe(503);
        expect(await decodeBody(CodeHostKeyNotRemovedBody, failed)).toMatchObject({
            code: "CODE_HOST_KEY_NOT_REMOVED",
        });
        expect(await readConnected(request, codeHost)).toBe(true);
        expect((await readAuditLog(request, organization)).entries.map((entry) => entry.kind)).not.toContain(
            "code host disconnected",
        );
        started.broker.answerKeyRemovals("removed");
        expect((await request.delete(codeHost)).status()).toBe(204);
        expect(await readConnected(request, codeHost)).toBe(false);
    });

    test("ends two disconnects at once in one disconnected state, both answered 204 and one entry recorded", async ({
        request,
    }) => {
        const { organization, codeHost } = await connectedProject(request);
        const [first, second] = await Promise.all([request.delete(codeHost), request.delete(codeHost)]);
        expect(first.status()).toBe(204);
        expect(second.status()).toBe(204);
        expect(await readConnected(request, codeHost)).toBe(false);
        const recorded = (await readAuditLog(request, organization)).entries.filter(
            (entry) => entry.kind === "code host disconnected",
        );
        expect(recorded).toHaveLength(1);
    });

    test("keeps the two ids and lets the project connect again to the same installation", async ({ request }) => {
        const { codeHost } = await connectedProject(request);
        expect((await request.delete(codeHost)).status()).toBe(204);
        expect(await decodeBody(NamedCodeHost, await request.get(codeHost))).toMatchObject({
            appId: "412873",
            installationId: "50219338",
            connected: false,
        });
        started.broker.answerChecks("accepted");
        expect((await request.put(codeHost, { data: credentials })).status()).toBe(204);
        expect(await decodeBody(NamedCodeHost, await request.get(codeHost))).toMatchObject({
            appId: "412873",
            installationId: "50219338",
            connected: true,
        });
    });

    test("changes nothing and answers as for a project that does not exist when asked through another organization's address", async ({
        request,
    }) => {
        const second = await createSecondOrganization(request);
        const organization = await createOrganization(request);
        const asked = (project: string) =>
            request.delete(`${started.url}/api/organizations/${organization.slug}/projects/${project}/code-host`);
        const removalsBefore = keyRemovals().length;
        const [theirs, none] = [await asked(second.project.slug), await asked(freshName("missing").toLowerCase())];
        expect(theirs.status()).toBe(404);
        expect(await decodeBody(ProjectNotFoundBody, theirs)).toMatchObject({ code: "PROJECT_NOT_FOUND" });
        expect(theirs.status()).toBe(none.status());
        expect(await theirs.text()).toBe(await none.text());
        expect(keyRemovals()).toHaveLength(removalsBefore);
        const log = await request.get(`${started.url}/api/organizations/${second.slug}/audit-log`);
        expect(
            (await decodeBody(AuditLogPage, log)).entries.filter((entry) => entry.kind === "code host disconnected"),
        ).toHaveLength(0);
    });

    test("is read from the project's audit log as one entry of kind code host disconnected, with no key in it", async ({
        request,
    }) => {
        const { organization, codeHost } = await connectedProject(request);
        const project = (await readAuditLog(request, organization)).entries.find(
            (entry) => entry.kind === "code host connected",
        )?.project;
        expect((await request.delete(codeHost)).status()).toBe(204);
        const response = await request.get(
            `${started.url}/api/organizations/${organization}/audit-log?project=${String(project)}`,
        );
        const entries = (await decodeBody(AuditLogPage, response)).entries.filter(
            (entry) => entry.kind === "code host disconnected",
        );
        expect(entries).toHaveLength(1);
        expect(entries[0]?.project).toBe(project);
        expect(await response.text()).not.toContain("SECRETKEYBODY");
    });
});
