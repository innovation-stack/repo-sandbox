import { AuthorizationManagementClient } from "@azure/arm-authorization";
import { ResourceManagementClient } from "@azure/arm-resources";
import { DefaultAzureCredential } from "@azure/identity";
import { isSandboxDataPlaneAddress, sandboxDataPlaneAudience } from "@repo-sandbox/azure/sandbox-service";
import type { AzureClients } from "./door";

const managementHost = "https://management.azure.com";

/** A refusal as the door reads it: Azure's status and code, and a message that quotes nothing of the answer. */
const refusal = (status: number, body: unknown) =>
    Object.assign(new Error("The call was refused"), {
        statusCode: status,
        code:
            typeof body === "object" &&
            body !== null &&
            "error" in body &&
            typeof body.error === "object" &&
            body.error !== null &&
            "code" in body.error &&
            typeof body.error.code === "string"
                ? body.error.code
                : undefined,
    });

const parsed = (text: string): unknown => {
    try {
        return text === "" ? undefined : JSON.parse(text);
    } catch {
        return undefined;
    }
};

/** One call with a bearer token; a status outside 200 to 299 rejects with `refusal`. */
const send = async (token: string, method: "GET" | "POST" | "PUT" | "DELETE", url: string, body?: unknown) => {
    const response = await fetch(url, {
        method,
        headers: {
            authorization: `Bearer ${token}`,
            ...(body === undefined ? {} : { "content-type": "application/json" }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(30_000),
    });
    const answer = parsed(await response.text());
    if (!response.ok) {
        return Promise.reject(refusal(response.status, answer));
    }
    return { response, body: answer };
};

/** Looks at a long-running operation every 2 seconds, up to 5 minutes, and answers its end; a failed one is refused as a 422. */
const untilEnded = async (token: string, url: string, byOperation: boolean) => {
    // The token goes to Azure's management service and nowhere else, whatever address the answer named.
    if (!url.startsWith(`${managementHost}/`)) {
        return Promise.reject(refusal(502, undefined));
    }
    for (let attempt = 0; attempt < 150; attempt += 1) {
        await Bun.sleep(2000);
        const { response, body } = await send(token, "GET", url);
        const status = typeof body === "object" && body !== null && "status" in body ? body.status : undefined;
        if (byOperation ? status === "Succeeded" : response.status !== 202) {
            return body;
        }
        if (byOperation && (status === "Failed" || status === "Canceled")) {
            return Promise.reject(refusal(422, body));
        }
    }
    return Promise.reject(refusal(504, undefined));
};

/**
 * Azure's management clients, signed in as the provisioner: the managed identity `AZURE_CLIENT_ID` names when a
 * deployment sets it, else a developer's own `az login`. Signing in reads no secret and needs no directory.
 * @param subscriptionId the subscription the provisioner works in
 * @returns the clients the door makes its calls through
 */
export const makeAzureClients = (subscriptionId: string): AzureClients => {
    const credential = new DefaultAzureCredential();
    const resources = new ResourceManagementClient(credential, subscriptionId);
    const authorization = new AuthorizationManagementClient(credential, subscriptionId);
    // A second client whose every request asks for a permanent delete: only audit workspaces are deleted through it.
    const permanent = new ResourceManagementClient(credential, subscriptionId);
    permanent.pipeline.addPolicy({
        name: "permanentDelete",
        sendRequest: (request, next) => {
            const url = new URL(request.url);
            url.searchParams.set("force", "true");
            request.url = url.toString();
            return next(request);
        },
    });
    const managementToken = async () => (await credential.getToken(`${managementHost}/.default`)).token;
    return {
        providers: resources.providers,
        resourceGroups: resources.resourceGroups,
        resources: resources.resources,
        roleAssignments: authorization.roleAssignments,
        roleDefinitions: authorization.roleDefinitions,
        management: {
            post: async (id, apiVersion, body) => {
                const token = await managementToken();
                const { response, body: answer } = await send(
                    token,
                    "POST",
                    `${managementHost}${id}?api-version=${apiVersion}`,
                    body,
                );
                if (response.status !== 202) {
                    return answer;
                }
                const operation = response.headers.get("azure-asyncoperation");
                const location = response.headers.get("location");
                return operation !== null
                    ? untilEnded(token, operation, true)
                    : location === null
                      ? answer
                      : untilEnded(token, location, false);
            },
        },
        dataPlane: async (request) => {
            // The sandbox service's token goes to a sandbox group's own host and nowhere else.
            if (!isSandboxDataPlaneAddress(new URL(request.url).origin)) {
                return Promise.reject(refusal(400, undefined));
            }
            const token = (await credential.getToken(`${sandboxDataPlaneAudience}/.default`)).token;
            return (await send(token, request.method, request.url, request.body)).body;
        },
        workspaces: {
            forceDeleteById: (id, apiVersion) => permanent.resources.deleteById(id, apiVersion).pollUntilDone(),
        },
    };
};
