import { Schema } from "effect";

/**
 * @definition The Application environment is development or production: which of the two an application runs in; it is
 * one of the Application settings and not an organization's own.
 */
export const ApplicationEnvironment = Schema.Literals(["development", "production"]);

/**
 * @definition Sandbox provider: the part of the application that makes and runs sandboxes in one cloud, chosen by a
 * setting; not a sandbox and not a cloud.
 */
export const SandboxProviderName = Schema.Literals(["azure"]);

/**
 * @definition Secret-store provider: the part of the application that keeps and reads secrets in one cloud, chosen by a
 * setting; not a secret and not a cloud.
 */
export const SecretStoreProviderName = Schema.Literals(["azure"]);

/**
 * @definition Application settings: the values the application reads from its environment when it starts, such as the
 * environment and the addresses of resources created beforehand; they are the same for every organization and are never
 * created by starting the application.
 */
export const ApplicationSettingName = Schema.Literals([
    "APP_ENVIRONMENT",
    "PROVISIONER_PROVIDER",
    "APPLICATION_VAULT_ADDRESS",
    "MODEL_PROVIDER",
    "MODEL_ID",
    "MODEL_ENDPOINT",
    "MODEL_PATH",
    "MODEL_KEY_HEADER",
    "MODEL_KEY_PREFIX",
    "SANDBOX_PROVIDER",
    "SECRET_STORE_PROVIDER",
]);

/** An http or https address with no sign-in, query or fragment in it. */
const isEndpoint = (text: string) => {
    if (!URL.canParse(text)) {
        return false;
    }
    const address = new URL(text);
    return (
        (address.protocol === "https:" || address.protocol === "http:") &&
        address.username === "" &&
        address.password === "" &&
        address.search === "" &&
        address.hash === ""
    );
};

/**
 * @definition Model setting: where and how the application reaches its model: the provider, the model, the endpoint, the
 * path calls go to and the header the key goes in; not a project's choice.
 */
export class ModelSetting extends Schema.Class<ModelSetting>(
    "repo-sandbox/domain/application-setting/model/ModelSetting",
)({
    // The id of a provider in the library the agents program asks the model through: lowercase letters, digits and dashes.
    provider: Schema.String.check(Schema.isPattern(/^[a-z0-9][a-z0-9-]{0,63}$/)),
    // The id the provider knows the model by, such as an Azure deployment's name.
    model: Schema.String.check(Schema.isPattern(/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/)),
    endpoint: Schema.String.check(
        Schema.makeFilter(isEndpoint, { expected: "an http or https address with no sign-in, query or fragment" }),
    ),
    // The path calls go to after the endpoint's own path: it starts with a slash and holds no query or space.
    path: Schema.String.check(Schema.isPattern(/^\/[^\s?#]*$/)),
    header: Schema.String.check(Schema.isPattern(/^[A-Za-z][A-Za-z0-9-]{0,63}$/)),
    // What comes before the key in its header's value, such as `Bearer `.
    prefix: Schema.optional(Schema.String.check(Schema.isPattern(/^[A-Za-z0-9 ._~+/-]{0,32}$/))),
}) {}
