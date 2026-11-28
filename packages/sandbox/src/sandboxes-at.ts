import { Context, type Effect } from "effect";
import type { SandboxProvider, SandboxUnavailable } from "./sandbox";

/**
 * RepoSandbox's door to the sandboxes of a customer's sandbox group, found at the address that was prepared for it. A
 * caller finds the organization's own group and opens it here; a provider made for one group reaches no other. The
 * sandbox provider the application is started with composes it.
 */
export class SandboxesAt extends Context.Service<
    SandboxesAt,
    {
        /**
         * Opens the provider of the group at the address, once for each address.
         * @param address the id of the organization's sandbox group
         * @param createdAt when the group was made, so a refusal is retried only for the two minutes after it, as a role
         * that has not yet taken hold; a refusal of an older group is a wrong role and is told at once
         * @returns the provider, or `SandboxUnavailable` (misconfigured) when the address is not one the sandbox
         * provider's cloud made, so no sign-in token can be sent anywhere else
         */
        readonly open: (address: string, createdAt: Date) => Effect.Effect<SandboxProvider, SandboxUnavailable>;
    }
>()("repo-sandbox/sandbox/sandboxes-at/SandboxesAt") {}
