import { CodeHostBusyBody, CodeHostRefusedBody, NamedCodeHost } from "@repo-sandbox/http-api/project/group";
import { expect, test, type APIRequestContext } from "@playwright/test";
import { createProject, createReadyOrganization, freshName } from "../support/create";
import { decodeBody } from "../support/decode";
import { startServerWithBroker, type ServerWithBroker } from "../support/server-with-broker";

const credentials = { appId: "412873", installationId: "50219338", privateKey: "SECRETKEYBODY" };

test.describe("connecting a project's code host through the broker", () => {
    let started: ServerWithBroker;

    test.beforeAll(async () => {
        started = await startServerWithBroker();
    });

    test.afterAll(async () => {
        await started.stop();
    });

    const connect = async (request: APIRequestContext) => {
        const organization = await createReadyOrganization(request);
        const { slug } = await createProject(request, organization.slug, freshName("Linked"));
        const address = `${started.url}/api/organizations/${organization.slug}/projects/${slug}/code-host`;
        return { address, response: await request.put(address, { data: credentials }) };
    };

    test("is answered with 204 and read as connected, with the key in no answer, when the code host accepts the credentials", async ({
        request,
    }) => {
        started.broker.answerChecks("accepted");
        const { address, response } = await connect(request);
        expect(response.status()).toBe(204);
        const read = await request.get(address);
        expect(await decodeBody(NamedCodeHost, read)).toMatchObject({
            appId: "412873",
            installationId: "50219338",
            connected: true,
        });
        expect(await response.text()).not.toContain("SECRETKEYBODY");
        expect(await read.text()).not.toContain("SECRETKEYBODY");
    });

    test("is answered with 422 CODE_HOST_REFUSED, the key removed and the project not connected, when the code host refuses the credentials", async ({
        request,
    }) => {
        started.broker.answerChecks("refused");
        const { address, response } = await connect(request);
        expect(response.status()).toBe(422);
        expect(await decodeBody(CodeHostRefusedBody, response)).toMatchObject({ code: "CODE_HOST_REFUSED" });
        const calls = started.broker.calls();
        expect(calls.at(-1)).toMatch(/^DELETE .*\/key$/);
        expect(calls.at(-2)).toMatch(/^GET .*\/connection$/);
        expect((await decodeBody(NamedCodeHost, await request.get(address))).connected).toBe(false);
    });

    test("is answered with 503 CODE_HOST_BUSY, the key removed and the project not connected, when the code host is busy", async ({
        request,
    }) => {
        started.broker.answerChecks("busy");
        const { address, response } = await connect(request);
        expect(response.status()).toBe(503);
        expect(await decodeBody(CodeHostBusyBody, response)).toMatchObject({ code: "CODE_HOST_BUSY" });
        const calls = started.broker.calls();
        expect(calls.at(-1)).toMatch(/^DELETE .*\/key$/);
        expect(calls.at(-2)).toMatch(/^GET .*\/connection$/);
        expect((await decodeBody(NamedCodeHost, await request.get(address))).connected).toBe(false);
    });
});
