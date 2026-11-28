import { OrganizationName } from "@repo-sandbox/domain/organization/model";
import { CreateOrganizationPayload } from "@repo-sandbox/http-api/organization/group";
import { queryOptions, type QueryClient } from "@tanstack/react-query";
import { Effect, Schema } from "effect";
import { organizationQuery } from "@/features/project/queries";
import { ApiClient, type AppRuntime } from "@/lib/api-client";

/** The key the list of organizations is cached under, which creating an organization refreshes. */
export const organizationsKey = ["organizations", "list"] as const;

/** How long the list of organizations waits before asking again while one of them is preparing or deleting. */
const preparingPollMilliseconds = 3000;

/**
 * Every organization by name, address name and status, A to Z ignoring letter case, as the api lists them to any
 * caller; it asks again by itself while one is preparing or deleting, so the status in the list turns to ready or failed,
 * or the organization leaves it, unprompted.
 * @param runtime the app's runtime, from the router's context
 * @returns the query options a loader primes and a screen reads
 */
export const organizationsQuery = (runtime: AppRuntime) =>
    queryOptions({
        queryKey: organizationsKey,
        refetchInterval: (query) =>
            query.state.data?.some(
                (organization) => organization.status === "preparing" || organization.status === "deleting",
            ) === true
                ? preparingPollMilliseconds
                : false,
        queryFn: () =>
            runtime.runPromise(
                Effect.gen(function* () {
                    const client = yield* ApiClient;
                    const listed = yield* client.organization.list();
                    return listed.organizations;
                }),
            ),
    });

/**
 * Whether no organization has a name, ignoring letter case, asked once the person paused in typing. It always asks the
 * api afresh, so an organization created since the page opened counts; creating still refuses a name taken after this
 * answer.
 * @param queryClient the app's query client, from the router's context
 * @param runtime the app's runtime, from the router's context
 * @param name a name that follows the name rules
 * @returns true when no organization has the name
 */
export async function isNameFree(queryClient: QueryClient, runtime: AppRuntime, name: string): Promise<boolean> {
    const answer = await queryClient.query({
        ...queryOptions({
            queryKey: ["organizations", "name-free", name.normalize("NFC").toLowerCase()],
            queryFn: () =>
                runtime.runPromise(
                    Effect.gen(function* () {
                        const client = yield* ApiClient;
                        const typed = yield* Schema.decodeEffect(OrganizationName)(name);
                        return yield* client.organization.nameFree({ query: { name: typed } });
                    }),
                ),
        }),
        staleTime: 0,
    });
    return answer.free;
}

/**
 * Creates an organization from a name alone.
 * @param runtime the app's runtime, from the router's context
 * @param name a name that follows the name rules
 * @returns the created organization's name, address name and status, and no identifier; it rejects with the api's
 * failure, whose code says if the name is taken, makes no address name or a kept one, or the limit is reached
 */
export const createOrganization = (runtime: AppRuntime, name: string) =>
    runtime.runPromise(
        Effect.gen(function* () {
            const client = yield* ApiClient;
            const payload = yield* Schema.decodeEffect(CreateOrganizationPayload)({ name });
            return yield* client.organization.create({ payload });
        }),
    );

/**
 * Starts the deletion of an organization by its address name and reads again the list of organizations and the
 * organization's own answer, so both show it deleting.
 * @param runtime the app's runtime, from the router's context
 * @param queryClient the app's query client, from the router's context
 * @param organization the organization's address name
 * @returns resolves once the deletion has started and the answers are read again; it rejects with the api's failure,
 * whose code says if the organization still has projects, is preparing, or the store could not be reached
 */
export const deleteOrganization = async (runtime: AppRuntime, queryClient: QueryClient, organization: string) => {
    await runtime.runPromise(
        Effect.gen(function* () {
            const client = yield* ApiClient;
            yield* client.organization.delete({ params: { organization } });
        }),
    );
    await Promise.all([
        queryClient.invalidateQueries({ queryKey: organizationsKey, refetchType: "all" }),
        queryClient.invalidateQueries({
            queryKey: organizationQuery(runtime, organization).queryKey,
            refetchType: "all",
        }),
    ]).catch(() => undefined);
};

/**
 * Forgets what was read of a deleted organization and of its projects, so one made later at the same address name never
 * shows it. Called once the page has left the organization, because reading it again would fail.
 * @param runtime the app's runtime, from the router's context
 * @param queryClient the app's query client, from the router's context
 * @param organization the organization's address name
 */
export const forgetOrganization = (runtime: AppRuntime, queryClient: QueryClient, organization: string) => {
    queryClient.removeQueries({ queryKey: organizationQuery(runtime, organization).queryKey });
};
