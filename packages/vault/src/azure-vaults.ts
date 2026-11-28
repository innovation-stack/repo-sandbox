import { Effect, Layer, Option } from "effect";
import { makeAzureKeyVault } from "./providers/azure-key-vault";
import { azureClientId, parseVaultAddress } from "./providers/azure-key-vault-config";
import { VaultUnavailable, type VaultProvider } from "./vault";
import { VaultsAt } from "./vaults-at";

/**
 * Azure Key Vault at any address on Azure's Key Vault host. It signs in with the managed identity when its client id
 * is set (a deployed service must set it), else with the person's `az login`; a missing sign-in fails that operation
 * with its fix.
 * @param clientId the managed identity's client id; none signs in as the person's own `az login`
 * @param openClient how a client of one address is opened, which a test replaces with a stub
 * @returns `VaultsAt` over Azure Key Vault; only the composition root builds it, since a test gives its own
 */
export const azureVaultsFrom = (
    clientId: Option.Option<string>,
    openClient?: Parameters<typeof makeAzureKeyVault>[1],
) =>
    Layer.effect(
        VaultsAt,
        Effect.sync(() => {
            const opened = new Map<string, VaultProvider>();
            return VaultsAt.of({
                open: (address) =>
                    Effect.suspend(() => {
                        const held = opened.get(address);
                        if (held !== undefined) {
                            return Effect.succeed(held);
                        }
                        const parsed = parseVaultAddress(address);
                        if (Option.isNone(parsed)) {
                            return Effect.fail(
                                new VaultUnavailable({
                                    provider: "Azure Key Vault",
                                    reason: "misconfigured",
                                    fix: "prepare the organization's secret store again: its address is not https on *.vault.azure.net",
                                }),
                            );
                        }
                        const vault = makeAzureKeyVault({ address: parsed.value, clientId }, openClient);
                        opened.set(address, vault);
                        return Effect.succeed(vault);
                    }),
            });
        }),
    );

/**
 * The Azure secret-store provider with its own settings, which are read only when it is built: the managed identity's
 * client id from `AZURE_CLIENT_ID`.
 */
export const azureVaults = Layer.unwrap(
    Effect.gen(function* () {
        return azureVaultsFrom(yield* azureClientId);
    }),
);
