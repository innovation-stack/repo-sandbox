/** The kinds of principal a role is given to, as Azure's role assignments name them. */
export const principalTypes = ["User", "ServicePrincipal"] as const;

/** A kind of principal: a person's own account, or an identity of the services (a managed identity or a service principal). */
export type PrincipalType = (typeof principalTypes)[number];

/**
 * Who a role is given to, as Azure names it. A `ServicePrincipal` is an identity of the services; a `User` is a person's
 * own account, which stands in for a service on a developer's machine and never in production. Azure refuses a grant
 * whose type does not match the principal's, so the type is never guessed or defaulted.
 */
export type Principal = {
    readonly type: PrincipalType;
    /** The principal's object id, a GUID in lower case, so the same principal always has the same text. */
    readonly id: string;
};

const guid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Reads a principal from its setting text, `Type:id`, such as `ServicePrincipal:<id>` or `User:<id>`.
 * @param text the setting's value
 * @returns the principal, or none when the type is not exactly one of `principalTypes`, or the id is not a GUID
 */
export const parsePrincipal = (text: string): Principal | undefined => {
    const [word, id, ...rest] = text.trim().split(":");
    const type = principalTypes.find((each) => each === word);
    if (type === undefined || id === undefined || rest.length > 0 || !guid.test(id)) {
        return undefined;
    }
    return { type, id: id.toLowerCase() };
};

/**
 * The kinds of principal an environment may give a role to: a `User` only in development, where a person's own account
 * stands in for a service; a deployment gives roles to its services' identities alone.
 * @param environment the application environment
 * @returns the allowed kinds
 */
export const principalTypesAllowedIn = (environment: "development" | "production"): readonly PrincipalType[] =>
    environment === "development" ? principalTypes : ["ServicePrincipal"];
