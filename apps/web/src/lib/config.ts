import { Config, ConfigProvider, Effect } from "effect";

// The one file that reads import.meta.env, through Effect Config like every other layer.

/** The api's origin; empty means this page's own, where the ingress (or Vite's proxy) routes `/api`. */
const apiOrigin = Config.String("VITE_API_ORIGIN").pipe(Config.withDefault(""));

/** The web app's configuration, read from Vite's build-time environment. */
export const webConfig = Effect.runSync(
    Effect.provideService(
        Config.all({ apiOrigin }),
        ConfigProvider.ConfigProvider,
        ConfigProvider.fromUnknown(import.meta.env),
    ),
);
