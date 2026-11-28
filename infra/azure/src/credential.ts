import { AzureCliCredential, ManagedIdentityCredential, type TokenCredential } from "@azure/identity";

/** Who the installer is. */
type InstallerIdentity =
    /** The identity of a deployment: a managed identity the environment names, which asks nobody. */
    | { readonly kind: "installer"; readonly credential: TokenCredential }
    /** A developer's own account, signed in with `az login`. */
    | { readonly kind: "developer"; readonly credential: TokenCredential };

/**
 * The identity the installer signs in with: the managed identity named by `AZURE_CLIENT_ID` when a deployment sets it,
 * else the developer's own `az login`. Neither asks for anything, and neither needs a directory call.
 * @param clientId the value of `AZURE_CLIENT_ID`, if the environment sets it
 * @returns the identity and which of the two it is
 */
export const identityOf = (clientId: string | undefined): InstallerIdentity =>
    clientId === undefined || clientId === ""
        ? { kind: "developer", credential: new AzureCliCredential() }
        : { kind: "installer", credential: new ManagedIdentityCredential({ clientId }) };

/**
 * The object id of whoever a token is for, read from the token's own claims, so no directory call is made to learn it.
 * @param credential the signed-in identity
 * @returns the object id
 */
export const objectIdOf = async (credential: TokenCredential) => {
    const token = await credential.getToken("https://management.azure.com/.default");
    if (token === null) {
        return Promise.reject(new Error("The sign-in gave no token"));
    }
    const payload = token.token.split(".")[1] ?? "";
    const claims: unknown = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    const oid = typeof claims === "object" && claims !== null && "oid" in claims ? claims.oid : undefined;
    if (typeof oid !== "string") {
        return Promise.reject(new Error("The sign-in's token names no object id"));
    }
    return oid;
};
