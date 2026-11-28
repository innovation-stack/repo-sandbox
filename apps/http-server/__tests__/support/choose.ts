import { expect, type APIRequestContext } from "@playwright/test";
import type { ServerWithBroker } from "./server-with-broker";

const credentials = { appId: "412873", installationId: "50219338", privateKey: "SECRETKEYBODY" };

/**
 * Connects a project's code host through the stand-in broker, which reaches exactly the given repositories, each with
 * the default branch `main`, and saves them as the set the project analyses, the way a client would.
 * @param request the api client of the test
 * @param started the server under test and its stand-in broker
 * @param project the project's address, up to its name, on that server
 * @param repositories the full names the installation reaches and the project chooses
 */
export const chooseRepositories = async (
    request: APIRequestContext,
    started: ServerWithBroker,
    project: string,
    repositories: readonly string[],
) => {
    started.broker.answerChecks("accepted");
    expect((await request.put(`${project}/code-host`, { data: credentials })).status()).toBe(204);
    started.broker.answerRepositories({
        repositories: repositories.map((name) => ({ name, defaultBranch: "main" })),
    });
    expect((await request.put(`${project}/chosen-repositories`, { data: { repositories } })).status()).toBe(204);
};
