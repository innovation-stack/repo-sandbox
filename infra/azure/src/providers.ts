import { sandboxServiceProvider } from "@repo-sandbox/azure/sandbox-service";

/** Every Azure resource provider the product needs, so a resource or a role of its kind can be made in the subscription. */
export const requiredProviders = [
    "Microsoft.Authorization",
    "Microsoft.ContainerRegistry",
    "Microsoft.Insights",
    "Microsoft.KeyVault",
    "Microsoft.ManagedIdentity",
    "Microsoft.OperationalInsights",
    "Microsoft.Resources",
    sandboxServiceProvider,
] as const;
