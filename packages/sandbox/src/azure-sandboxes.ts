import { AzureCliCredential, ManagedIdentityCredential, type TokenCredential } from "@azure/identity";
import { sandboxDataPlaneAudience } from "@repo-sandbox/azure/sandbox-service";
import { Config, Effect, Layer, Option, Schema } from "effect";
import {
    isSandboxGroupId,
    openAzureSandboxGroup,
    serviceHttpOf,
    type ServiceHttp,
    type ServicePlane,
} from "./providers/azure-sandbox-service";
import { SandboxUnavailable, type SandboxProvider } from "./sandbox";
import { SandboxesAt } from "./sandboxes-at";

/** The orchestrator's client id from `ORCHESTRATOR_CLIENT_ID`; none means only a person's own `az login` signs in. */
const orchestratorClientId: Config.Config<Option.Option<string>> = Config.option(
    Config.schema(Schema.String.check(Schema.isUUID()), "ORCHESTRATOR_CLIENT_ID"),
);

/** The scope of the token each plane takes: Azure's management service for the group, the data plane for its sandboxes. */
const tokenScopes: Readonly<Record<ServicePlane, string>> = {
    management: "https://management.azure.com/.default",
    sandboxes: `${sandboxDataPlaneAudience}/.default`,
};

/**
 * The credential for the orchestrator: its managed identity when the client id is set, else only the person's own
 * `az login`, which a deployed service cannot use.
 * @param clientId the orchestrator's client id
 * @returns the credential; no secret is ever read
 */
const credentialOf = (clientId: Option.Option<string>): TokenCredential =>
    Option.isSome(clientId) ? new ManagedIdentityCredential({ clientId: clientId.value }) : new AzureCliCredential();

/**
 * Azure's sandbox service in any sandbox group of the subscription's resource groups, signing in as the orchestrator.
 * @param clientId the orchestrator's client id; none signs in as the person's own `az login`
 * @param httpOf how a request is sent, which a test replaces with a stub
 * @returns `SandboxesAt` over Azure; only the composition root builds it, since a test gives its own
 */
export const azureSandboxesFrom = (
    clientId: Option.Option<string>,
    httpOf: (credential: TokenCredential) => ServiceHttp = (credential) =>
        serviceHttpOf(async (plane) => {
            const token = await credential.getToken(tokenScopes[plane]);
            return token === null
                ? Promise.reject(Object.assign(new Error("no token"), { name: "CredentialUnavailableError" }))
                : token.token;
        }),
) =>
    Layer.effect(
        SandboxesAt,
        Effect.sync(() => {
            const opened = new Map<string, SandboxProvider>();
            const http = httpOf(credentialOf(clientId));
            return SandboxesAt.of({
                open: (address, createdAt) =>
                    Effect.suspend(() => {
                        const held = opened.get(address);
                        if (held !== undefined) {
                            return Effect.succeed(held);
                        }
                        if (!isSandboxGroupId(address)) {
                            return Effect.fail(
                                new SandboxUnavailable({
                                    provider: "Azure sandbox service",
                                    reason: "misconfigured",
                                    fix: "prepare the organization's sandbox group again: its address is not a sandbox group's id",
                                }),
                            );
                        }
                        return openAzureSandboxGroup(address, createdAt, http).pipe(
                            Effect.tap((made) => Effect.sync(() => opened.set(address, made))),
                        );
                    }),
            });
        }),
    );

/**
 * The Azure sandbox provider with its own settings, which are read only when it is built: the orchestrator's client id
 * from `ORCHESTRATOR_CLIENT_ID`.
 */
export const azureSandboxes = Layer.unwrap(
    Effect.gen(function* () {
        return azureSandboxesFrom(yield* orchestratorClientId);
    }),
);
