import { NamedProject, NamedProjectList } from "@repo-sandbox/http-api/project/group";
import { expect, test, type APIRequestContext } from "@playwright/test";
import { createProject, createReadyOrganization, freshName } from "../support/create";
import { decodeBody } from "../support/decode";
import { startServerWithBroker, type ServerWithBroker } from "../support/server-with-broker";

const credentials = { appId: "412873", installationId: "50219338", privateKey: "SECRETKEYBODY" };

test.describe("a project's status", () => {
    let started: ServerWithBroker;

    test.beforeAll(async () => {
        started = await startServerWithBroker();
    });

    test.afterAll(async () => {
        await started.stop();
    });

    /** A project of an organization of its own, and the address of its answer and of its code host. */
    const newProject = async (request: APIRequestContext) => {
        const organization = await createReadyOrganization(request);
        const { slug } = await createProject(request, organization.slug, freshName("Status"));
        const base = `${started.url}/api/organizations/${organization.slug}`;
        return { slug, list: `${base}/projects`, address: `${base}/projects/${slug}` };
    };

    /** The status the project's own answer and the organization's list give it. */
    const statusesOf = async (request: APIRequestContext, project: { slug: string; list: string; address: string }) => {
        const own = await decodeBody(NamedProject, await request.get(project.address));
        const listed = (await decodeBody(NamedProjectList, await request.get(project.list))).projects.find(
            (listedProject) => listedProject.slug === project.slug,
        );
        return { own: own.status, listed: listed?.status };
    };

    test("is configured in the list and in the project's own answer once its code host is connected", async ({
        request,
    }) => {
        const project = await newProject(request);
        started.broker.answerChecks("accepted");
        expect((await request.put(`${project.address}/code-host`, { data: credentials })).status()).toBe(204);
        expect(await statusesOf(request, project)).toEqual({ own: "configured", listed: "configured" });
    });

    test("needs setup in the list and in the project's own answer when no code host is connected, and again after it is disconnected", async ({
        request,
    }) => {
        const project = await newProject(request);
        expect(await statusesOf(request, project)).toEqual({ own: "needs setup", listed: "needs setup" });

        started.broker.answerChecks("accepted");
        started.broker.answerKeyRemovals("removed");
        expect((await request.put(`${project.address}/code-host`, { data: credentials })).status()).toBe(204);
        expect((await request.delete(`${project.address}/code-host`)).status()).toBe(204);
        expect(await statusesOf(request, project)).toEqual({ own: "needs setup", listed: "needs setup" });
    });
});
