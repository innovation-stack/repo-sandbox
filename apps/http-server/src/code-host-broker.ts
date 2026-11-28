import { OrganizationRepository } from "@repo-sandbox/domain/organization/ports";
import {
    CodeHostBusy,
    CodeHostGone,
    CodeHostRefused,
    FolderCutShort,
    FolderGone,
    OrganizationNotReady,
    SecretStoreRefused,
} from "@repo-sandbox/domain/project/errors";
import { CodeHostBroker, ReachedRepository } from "@repo-sandbox/domain/project/ports";
import {
    BrokerApi,
    CodeHostUnavailableBody,
    FolderNotFoundBody,
    SecretStoreNotReadyBody,
    SecretStoreUnavailableBody,
} from "@repo-sandbox/http-api/broker/group";
import { Duration, Effect, Layer, Schema } from "effect";
import { HttpClient } from "effect/http";
import { HttpApiClient } from "effect/http-api";

const isNotReady = Schema.is(SecretStoreNotReadyBody);

/**
 * Not ready is an answer of the contract, not a failure of the call: the person is told the organization is not ready.
 * @param answer what the broker answered
 */
const readyOrNot = (answer: unknown) => (isNotReady(answer) ? Effect.fail(new OrganizationNotReady()) : Effect.void);

/**
 * What a failed call to the broker means for a person when only time may fix it: the broker, the secret store or the
 * code host could not answer.
 */
const busy = () => new CodeHostBusy();

/** How long a call to the broker may take before it counts as busy; a hung broker must not leave the screen waiting. */
const patience = Duration.seconds(30);

/**
 * Bounds a call to the broker: one that does not answer in time is a busy one.
 * @param call the call to the broker
 */
const bounded = <A, E, R>(call: Effect.Effect<A, E, R>) =>
    call.pipe(Effect.timeoutOrElse({ duration: patience, orElse: () => Effect.fail(busy()) }));

/**
 * What a failed check means for a person: the code host refused the credentials, which only a person fixes, or somebody
 * could not answer, which time may fix. A call that could not reach the broker is the second.
 * @param failure what the call to the broker failed with
 */
const refusedOrBusy = (failure: unknown) =>
    failure instanceof CodeHostUnavailableBody && (failure.reason === "refused" || failure.reason === "gone")
        ? new CodeHostRefused()
        : new CodeHostBusy();

/**
 * What a failed read of the repositories means for a person: the installation is gone or the credentials are refused,
 * which only a person fixes, each told apart because each is fixed in another place, or somebody could not answer,
 * which time may fix. A call that could not reach the broker is the last.
 * @param failure what the call to the broker failed with
 */
const goneRefusedOrBusy = (failure: unknown) =>
    failure instanceof CodeHostUnavailableBody && failure.reason === "gone"
        ? new CodeHostGone()
        : refusedOrBusy(failure);

/**
 * What a failed read of one folder means for a person: the folder is no longer on the default branch, the repository is no longer reached or the installation is gone,
 * a folder listed only in part is never a shorter list, and the rest is told as a read of the repositories is.
 * @param failure what the call to the broker failed with
 */
const folderFailure = (failure: unknown) =>
    failure instanceof FolderNotFoundBody
        ? new FolderGone()
        : failure instanceof CodeHostUnavailableBody && failure.reason === "truncated"
          ? new FolderCutShort()
          : goneRefusedOrBusy(failure);

/** The refusals of the secret store that only a person fixes; everything else passes by itself. */
const refusals: readonly (typeof SecretStoreRefused.Type.reason)[] = ["unauthorized", "forbidden", "misconfigured"];

/**
 * What a failed removal of a key means: the secret store refused in a way only a person fixes, which is not tried
 * again, or somebody could not answer, which time may fix. A call that could not reach the broker is the second.
 * @param failure what the call to the broker failed with
 */
const refusedOrBusyStore = (failure: unknown) =>
    failure instanceof SecretStoreUnavailableBody &&
    failure.reason !== undefined &&
    refusals.some((reason) => reason === failure.reason)
        ? new SecretStoreRefused({ reason: failure.reason as (typeof refusals)[number] })
        : busy();

/** The name of an entry: the last name of the path the broker answers, which runs from the repository's root. */
const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);

const decodeRepositories = Schema.decodeEffect(Schema.Array(ReachedRepository));

/**
 * The broker, reached through the client generated from its contract, as the domain's port: every call names the
 * organization the work acts for.
 * @param client the client generated from `BrokerApi`
 */
export const throughBroker = (client: HttpApiClient.ForApi<typeof BrokerApi>) =>
    CodeHostBroker.of({
        saveKey: (project, key) =>
            Effect.gen(function* () {
                const organization = yield* OrganizationRepository;
                return yield* bounded(
                    client.broker
                        .saveKey({ params: { organization: organization.id, project }, payload: { key } })
                        .pipe(Effect.mapError(busy)),
                );
            }).pipe(Effect.flatMap(readyOrNot)),
        checkConnection: (project) =>
            Effect.gen(function* () {
                const organization = yield* OrganizationRepository;
                return yield* bounded(
                    client.broker
                        .checkConnection({ params: { organization: organization.id }, query: { project } })
                        .pipe(Effect.mapError(refusedOrBusy)),
                );
            }).pipe(Effect.flatMap(readyOrNot)),
        listRepositories: (project) =>
            Effect.gen(function* () {
                const organization = yield* OrganizationRepository;
                return yield* bounded(
                    client.broker
                        .listRepositories({ params: { organization: organization.id }, query: { project } })
                        .pipe(Effect.mapError(goneRefusedOrBusy)),
                );
            }).pipe(
                Effect.flatMap((answer) =>
                    isNotReady(answer)
                        ? Effect.fail(new OrganizationNotReady())
                        : decodeRepositories(
                              answer.repositories.map(({ name, defaultBranch }) => ({ fullName: name, defaultBranch })),
                          ).pipe(Effect.orDie),
                ),
            ),
        listFolder: (project, repository, folder) =>
            Effect.gen(function* () {
                const organization = yield* OrganizationRepository;
                return yield* bounded(
                    client.broker
                        .listFolder({
                            params: { organization: organization.id },
                            query: { project, repository, ...(folder === "" ? {} : { folder }) },
                        })
                        .pipe(Effect.mapError(folderFailure)),
                );
            }).pipe(
                // The address of this call holds the repository's name and the folder's path, which are customer data,
                // so the client's span, which records the address, is never started.
                Effect.provideService(HttpClient.TracerDisabledWhen, () => true),
                Effect.flatMap((answer) =>
                    isNotReady(answer)
                        ? Effect.fail(new OrganizationNotReady())
                        : Effect.succeed(answer.entries.map(({ path, type }) => ({ name: nameOf(path), kind: type }))),
                ),
            ),
        removeKey: (project) =>
            Effect.gen(function* () {
                const organization = yield* OrganizationRepository;
                return yield* bounded(
                    client.broker
                        .removeKey({ params: { organization: organization.id, project } })
                        .pipe(Effect.mapError(refusedOrBusyStore)),
                );
            }).pipe(Effect.flatMap(readyOrNot)),
    });

/**
 * The domain's broker port, served by the broker at an address. It needs an `HttpClient`, which `main.ts` provides.
 * @param baseUrl where the broker listens
 */
export const CodeHostBrokerHttp = (baseUrl: string) =>
    Layer.effect(CodeHostBroker, HttpApiClient.make(BrokerApi, { baseUrl }).pipe(Effect.map(throughBroker)));
