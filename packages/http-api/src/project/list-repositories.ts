import { DefaultBranch } from "@repo-sandbox/domain/code-host/model";
import { Schema } from "effect";
import { CODE_HOST_GONE, CODE_HOST_NOT_CONNECTED } from "../middleware/error-codes";

/** One repository the project's installation reaches, as every answer shows it: its full name and its default branch. */
export class NamedRepository extends Schema.Class<NamedRepository>(
    "repo-sandbox/http-api/groups/project/NamedRepository",
)(
    Schema.Struct({
        name: Schema.NonEmptyString.annotate({
            description: "The repository's full name on the code host, `owner/name`.",
        }),
        defaultBranch: DefaultBranch.pipe(
            Schema.annotateEncoded({
                description:
                    "The branch the code host marks as the repository's main one, which is the branch analysed.",
            }),
        ),
    }).annotate({
        description: "A repository the project's installation reaches, by its full name and default branch.",
    }),
) {}

/** What `GET .../repositories` answers: every repository the project's installation reaches, in the order to show. */
export class NamedRepositoryList extends Schema.Class<NamedRepositoryList>(
    "repo-sandbox/http-api/groups/project/NamedRepositoryList",
)(
    Schema.Struct({
        repositories: Schema.Array(NamedRepository).annotate({
            description:
                "Every repository the installation reaches, none cut off, alphabetical by full name ignoring case; empty when it reaches none.",
        }),
    }).annotate({ description: "The repositories a project's installation reaches." }),
) {}

/** What `GET .../repositories` answers with 422 when the installation is gone: the code and nothing a person would read. */
export class CodeHostGoneBody extends Schema.Class<CodeHostGoneBody>(
    "repo-sandbox/http-api/groups/project/CodeHostGoneBody",
)(
    Schema.Struct({
        code: Schema.Literal(CODE_HOST_GONE).annotate({
            description:
                "Always `CODE_HOST_GONE`: the App was uninstalled or suspended on the code host, which only a person fixes there.",
        }),
    }).annotate({
        description: "The failure of a read of an installation the code host no longer reaches, with its code.",
    }),
) {}

/** What `GET .../repositories` answers with 409 for a project that is not connected: the code and nothing a person would read. */
export class CodeHostNotConnectedBody extends Schema.Class<CodeHostNotConnectedBody>(
    "repo-sandbox/http-api/groups/project/CodeHostNotConnectedBody",
)(
    Schema.Struct({
        code: Schema.Literal(CODE_HOST_NOT_CONNECTED).annotate({
            description:
                "Always `CODE_HOST_NOT_CONNECTED`: the project's code host connection is not made, so nothing was read from the code host.",
        }),
    }).annotate({ description: "The refusal of a read for a project that has no connection, with its code." }),
) {}
