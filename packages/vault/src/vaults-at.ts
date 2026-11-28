import { Context, type Effect } from "effect";
import type { VaultProvider, VaultUnavailable } from "./vault";

/**
 * RepoSandbox's door to a vault found at an address that was prepared for one customer. A caller that finds an
 * organization's secret store opens it here. The secret-store provider the application is started with composes it.
 */
export class VaultsAt extends Context.Service<
    VaultsAt,
    {
        /**
         * Opens the vault at the address, once for each address.
         * @param address where the organization's secret store was prepared
         * @returns the vault, or `VaultUnavailable` (misconfigured) when the address is not one the secret-store
         * provider's cloud made, so no sign-in token can be sent anywhere else
         */
        readonly open: (address: string) => Effect.Effect<VaultProvider, VaultUnavailable>;
    }
>()("repo-sandbox/vault/vaults-at/VaultsAt") {}
