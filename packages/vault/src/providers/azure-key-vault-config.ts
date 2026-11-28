import { Config, Schema, type Option } from "effect";

/**
 * Whether a URL is a Key Vault's address: `https` on `*.vault.azure.net`.
 * @param url the configured value
 * @returns true for an https URL on Azure's Key Vault host
 */
const isVaultAddress = (url: string) =>
    URL.canParse(url) && new URL(url).protocol === "https:" && new URL(url).hostname.endsWith(".vault.azure.net");

/** A vault's address. Only Azure's host is accepted, so an Entra token can never be sent anywhere else. */
const VaultAddress = Schema.String.check(
    Schema.makeFilter(isVaultAddress, { expected: "an https URL on *.vault.azure.net" }),
).pipe(Schema.brand("VaultAddress"));

/** Reads a vault address from text: the address, or none when it is not `https` on Azure's Key Vault host. */
export const parseVaultAddress = Schema.decodeUnknownOption(VaultAddress);

/** The managed identity's client id: a UUID. */
const ClientId = Schema.String.check(Schema.isUUID());

/** The managed identity's client id from `AZURE_CLIENT_ID`; none means only a person's own `az login` signs in. */
export const azureClientId: Config.Config<Option.Option<string>> = Config.option(
    Config.schema(ClientId, "AZURE_CLIENT_ID"),
);

/**
 * What the Azure provider needs: the address of one vault, which an organization's preparation recorded, and the
 * identity to sign in with. Nothing in it is a credential: with no identity set only a person's own `az login` signs in,
 * so a deployed service must set the identity.
 */
export type AzureKeyVaultSettings = {
    readonly address: typeof VaultAddress.Type;
    readonly clientId: Option.Option<string>;
};
