import { Schema } from "effect";
import { REPOSITORY_NOT_CHOSEN, REPOSITORY_NOT_REACHED } from "../middleware/error-codes";

/** One repository a project analyses, as every answer shows it: its full name and nothing else. */
export class NamedChosenRepository extends Schema.Class<NamedChosenRepository>(
    "repo-sandbox/http-api/groups/project/NamedChosenRepository",
)(
    Schema.Struct({
        name: Schema.NonEmptyString.annotate({
            description: "The repository's full name on the code host, `owner/name`.",
        }),
    }).annotate({ description: "A repository a project analyses, by its full name." }),
) {}

/** What `GET .../chosen-repositories` answers: the repositories a project analyses, in the order to show. */
export class NamedChosenRepositoryList extends Schema.Class<NamedChosenRepositoryList>(
    "repo-sandbox/http-api/groups/project/NamedChosenRepositoryList",
)(
    Schema.Struct({
        repositories: Schema.Array(NamedChosenRepository).annotate({
            description:
                "The repositories the project analyses, alphabetical by full name ignoring case; empty when none is chosen.",
        }),
    }).annotate({ description: "The repositories a project analyses." }),
) {}

/** What `PUT .../chosen-repositories` takes: the full names of the whole set the project is to analyse. */
export class SaveChosenRepositoriesPayload extends Schema.Class<SaveChosenRepositoriesPayload>(
    "repo-sandbox/http-api/groups/project/SaveChosenRepositoriesPayload",
)(
    Schema.Struct({
        repositories: Schema.Array(Schema.NonEmptyString).annotate({
            description:
                "The full names, `owner/name`, of every repository the project is to analyse, in any order; a name given twice counts once, and none given leaves the project with none.",
        }),
    }).annotate({ description: "The whole set of repositories a project analyses." }),
) {}

/** What `PUT .../chosen-repositories` answers with 422 for a name the installation does not reach: the code and nothing a person would read. */
export class RepositoryNotReachedBody extends Schema.Class<RepositoryNotReachedBody>(
    "repo-sandbox/http-api/groups/project/RepositoryNotReachedBody",
)(
    Schema.Struct({
        code: Schema.Literal(REPOSITORY_NOT_REACHED).annotate({
            description:
                "Always `REPOSITORY_NOT_REACHED`: a name of the set is not a repository the project's installation reaches, and the set the project had is unchanged.",
        }),
    }).annotate({
        description: "The refusal of a set that holds a repository the installation does not reach, with its code.",
    }),
) {}

/** What `PUT .../exclusions` answers with 409 for a repository the project has not chosen: the code and nothing a person would read. */
export class RepositoryNotChosenBody extends Schema.Class<RepositoryNotChosenBody>(
    "repo-sandbox/http-api/groups/project/RepositoryNotChosenBody",
)(
    Schema.Struct({
        code: Schema.Literal(REPOSITORY_NOT_CHOSEN).annotate({
            description:
                "Always `REPOSITORY_NOT_CHOSEN`: the project has not chosen the repository, so nothing is excluded in it.",
        }),
    }).annotate({
        description: "The refusal of an exclusion in a repository the project has not chosen, with its code.",
    }),
) {}
