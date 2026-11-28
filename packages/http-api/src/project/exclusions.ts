import { ExclusionPath } from "@repo-sandbox/domain/code-host/model";
import { Schema } from "effect";

/** What `GET .../exclusions` answers: the paths a project has excluded in one repository. */
export class NamedExclusions extends Schema.Class<NamedExclusions>(
    "repo-sandbox/http-api/groups/project/NamedExclusions",
)(
    Schema.Struct({
        paths: Schema.Array(ExclusionPath).annotate({
            description:
                "The files and folders excluded in the repository, from its root, in no order; none is inside another that is listed, and empty when none is excluded.",
        }),
    }).annotate({ description: "The files and folders a project has excluded from analysis in one repository." }),
) {}

/** What `PUT .../exclusions` takes: the repository, one path of it and whether it is excluded. */
export class ChangeExclusionPayload extends Schema.Class<ChangeExclusionPayload>(
    "repo-sandbox/http-api/groups/project/ChangeExclusionPayload",
)(
    Schema.Struct({
        repository: Schema.NonEmptyString.annotate({
            description: "The repository's full name, `owner/name`, as `listRepositories` gives it.",
        }),
        path: ExclusionPath.annotate({
            description:
                "The file's or folder's path from the repository's root, with `/` between names, none empty, `.` or `..`.",
        }),
        excluded: Schema.Boolean.annotate({
            description: "True to exclude the path from analysis, false to include it again.",
        }),
    }).annotate({ description: "Excludes one file or folder of a repository, or includes it again." }),
) {}
