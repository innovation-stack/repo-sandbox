import { Effect, Schema } from "effect";

/** An environment RepoSandbox runs in. */
export const Environment = Schema.Literals(["development", "production"]);
export type Environment = typeof Environment.Type;

/** The environments built so far; production is left as parameters until its own story. */
export const builtEnvironments: readonly Environment[] = ["development"];

/** The subscription asked for cannot be used: `shared` holds both environments, `not-built` is an environment not built yet, `missing` is not named. */
export class SubscriptionRefused extends Schema.TaggedError<SubscriptionRefused>()("SubscriptionRefused", {
    reason: Schema.Literals(["shared", "not-built", "missing"]),
}) {}

/**
 * The subscription an environment is built in. One subscription never holds both environments, so naming the same one
 * for both refuses each.
 * @param environment the environment to build
 * @param subscriptions the subscription named for each environment, if any
 * @returns the environment's subscription, or `SubscriptionRefused`
 */
export const subscriptionFor = Effect.fn("Subscriptions.subscriptionFor")(function* (
    environment: Environment,
    subscriptions: Readonly<Partial<Record<Environment, string>>>,
) {
    const { development, production } = subscriptions;
    if (development !== undefined && development.toLowerCase() === production?.toLowerCase()) {
        return yield* new SubscriptionRefused({ reason: "shared" });
    }
    if (!builtEnvironments.includes(environment)) {
        return yield* new SubscriptionRefused({ reason: "not-built" });
    }
    const chosen = subscriptions[environment];
    if (chosen === undefined || chosen === "") {
        return yield* new SubscriptionRefused({ reason: "missing" });
    }
    return chosen;
});
