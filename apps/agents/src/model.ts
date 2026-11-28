import { ApplicationSettingInvalid } from "@repo-sandbox/domain/application-setting/errors";
import type { Api, Model } from "@earendil-works/pi-ai";
import { createModels, type MutableModels } from "@earendil-works/pi-ai/models";
import { builtinProviders } from "@earendil-works/pi-ai/providers/all";
import { Effect } from "effect";
import type { ModelSetting } from "@repo-sandbox/domain/application-setting/model";
import type { ModelSettings } from "./settings";

/**
 * The key the library is handed in place of the real one. A sandbox holds no key: the sandbox service adds the real key
 * to each call to the model's endpoint, so this value only lets a call be made.
 */
const placeholderKey = "added-by-the-sandbox-service";

/**
 * The models the library knows: the one model of the setting, under the provider it names. The library's catalog has no
 * entry for a deployment of ours, so the provider is wrapped to list this model, built on a model of the provider's own
 * catalog (the one of the same id, else the first) for how the provider is spoken to, call the endpoint the setting names,
 * and hold a placeholder in place of the key.
 * @param settings the Model setting and the limits
 * @returns the library's models with the model among them, or `ApplicationSettingInvalid` naming `MODEL_PROVIDER` when
 * the library knows no such provider, or one with no catalog to build the model on
 */
export const modelsOf = (settings: ModelSettings): Effect.Effect<MutableModels, ApplicationSettingInvalid> =>
    Effect.gen(function* () {
        const { setting } = settings;
        const provider = builtinProviders().find((known) => known.id === setting.provider);
        const catalog = provider?.getModels() ?? [];
        const template = catalog.find((known) => known.id === setting.model) ?? catalog[0];
        if (provider === undefined || template === undefined) {
            return yield* new ApplicationSettingInvalid({
                setting: "MODEL_PROVIDER",
                fix: "set it to a provider id pi-ai knows, which has models listed, such as azure",
            });
        }
        const model: Model<Api> = {
            ...template,
            id: setting.model,
            name: setting.model,
            provider: provider.id,
            baseUrl: setting.endpoint,
            reasoning: false,
            input: ["text"],
            cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
            contextWindow: settings.contextWindow,
            maxTokens: settings.maxTokens,
        };
        const models = createModels();
        models.setProvider({
            ...provider,
            auth: {
                apiKey: {
                    name: "Placeholder: the sandbox service adds the key",
                    resolve: () => Promise.resolve({ auth: { apiKey: placeholderKey }, source: "placeholder" }),
                },
            },
            getModels: () => [model],
            getAllModels: () => [model],
        });
        return models;
    });

/**
 * Makes every call to the setting's endpoint go to the endpoint and the setting's path, whatever path the library adds
 * of its own, so the path the sandbox service's rule names is the path the program calls. The query stays as the
 * library wrote it; other addresses are untouched.
 * @param setting the Model setting
 */
export const callModelAtSettingPath = (setting: ModelSetting): void => {
    const endpoint = setting.endpoint.replace(/\/+$/, "");
    const send = globalThis.fetch;
    globalThis.fetch = Object.assign((input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
        const url = new URL(input instanceof Request ? input.url : String(input));
        if (!url.href.startsWith(`${endpoint}/`) && url.href !== endpoint) {
            return send(input, init);
        }
        const target = `${endpoint}${setting.path}${url.search}`;
        return send(input instanceof Request ? new Request(target, input) : target, init);
    }, send);
};
