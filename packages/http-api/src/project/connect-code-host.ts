import { CodeHostAppId, CodeHostInstallationId } from "@repo-sandbox/domain/code-host/model";
import { Schema } from "effect";
import {
    CODE_HOST_ALREADY_CONNECTED,
    CODE_HOST_BUSY,
    CODE_HOST_KEY_NOT_REMOVED,
    CODE_HOST_REFUSED,
    ORGANIZATION_NOT_READY,
} from "../middleware/error-codes";

/** The App id as the api takes it. */
const appId = CodeHostAppId.pipe(
    Schema.annotateEncoded({ description: "The id of the GitHub App the person registered: digits only." }),
);

/** The installation id as the api takes it. */
const installationId = CodeHostInstallationId.pipe(
    Schema.annotateEncoded({
        description: "The id of the installation of the GitHub App on the chosen repositories: digits only.",
    }),
);

/**
 * What `PUT /api/organizations/{organization}/projects/{project}/code-host` takes: the two ids and the private key, which
 * is read as a redacted value so no log, error or description of the call holds it. It goes in and never comes back: no
 * answer of the api carries a key.
 */
export const ConnectCodeHostPayload = Schema.Struct({
    appId,
    installationId,
    privateKey: Schema.RedactedFromValue(
        Schema.NonEmptyString.annotate({ description: "The private key of the GitHub App, the whole .pem text." }),
    ),
});

/** What a call answers with 409 when the project's code host connection is already made: the code and nothing a person would read. */
export class CodeHostAlreadyConnectedBody extends Schema.Class<CodeHostAlreadyConnectedBody>(
    "repo-sandbox/http-api/groups/project/CodeHostAlreadyConnectedBody",
)(
    Schema.Struct({
        code: Schema.Literal(CODE_HOST_ALREADY_CONNECTED).annotate({
            description:
                "Always `CODE_HOST_ALREADY_CONNECTED`: the project's connection is made, so its ids no longer change.",
        }),
    }).annotate({ description: "The refusal of a change to a connection that is already made, with its code." }),
) {}

/** What a call answers with 409 while the organization's secret store is not prepared: the code and nothing a person would read. */
export class OrganizationNotReadyBody extends Schema.Class<OrganizationNotReadyBody>(
    "repo-sandbox/http-api/groups/project/OrganizationNotReadyBody",
)(
    Schema.Struct({
        code: Schema.Literal(ORGANIZATION_NOT_READY).annotate({
            description:
                "Always `ORGANIZATION_NOT_READY`: the organization is still being prepared, so ask again later.",
        }),
    }).annotate({ description: "The state of an organization that cannot keep a key yet, with its code." }),
) {}

/** What `PUT .../code-host` answers with 422 when the code host did not accept the credentials: the code and nothing a person would read. */
export class CodeHostRefusedBody extends Schema.Class<CodeHostRefusedBody>(
    "repo-sandbox/http-api/groups/project/CodeHostRefusedBody",
)(
    Schema.Struct({
        code: Schema.Literal(CODE_HOST_REFUSED).annotate({
            description:
                "Always `CODE_HOST_REFUSED`: the code host did not accept the ids or the key, or the app lacks read-only access to the code. No key is kept.",
        }),
    }).annotate({ description: "The refusal of credentials the code host did not accept, with its code." }),
) {}

/** What `PUT .../code-host` answers with 503 when the code host or the secret store could not answer: the code and nothing a person would read. */
export class CodeHostBusyBody extends Schema.Class<CodeHostBusyBody>(
    "repo-sandbox/http-api/groups/project/CodeHostBusyBody",
)(
    Schema.Struct({
        code: Schema.Literal(CODE_HOST_BUSY).annotate({
            description:
                "Always `CODE_HOST_BUSY`: the code host or the secret store could not be reached or was throttled; trying again later may work. No key is kept.",
        }),
    }).annotate({ description: "The failure of a connection nobody could answer, with its code." }),
) {}

/** What `PUT .../code-host` and `DELETE .../code-host` answer with 503 when the key could not be removed: the code and nothing a person would read. */
export class CodeHostKeyNotRemovedBody extends Schema.Class<CodeHostKeyNotRemovedBody>(
    "repo-sandbox/http-api/groups/project/CodeHostKeyNotRemovedBody",
)(
    Schema.Struct({
        code: Schema.Literal(CODE_HOST_KEY_NOT_REMOVED).annotate({
            description:
                "Always `CODE_HOST_KEY_NOT_REMOVED`: the key could not be removed from the secret store, after a connection failed or when disconnecting, so it may still be kept.",
        }),
    }).annotate({
        description: "The failure of a connection or a disconnection that may have left its key behind, with its code.",
    }),
) {}
