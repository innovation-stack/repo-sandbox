import { Schema } from "effect";
import { FOLDER_CUT_SHORT, FOLDER_GONE } from "../middleware/error-codes";

/** One thing directly inside a folder of a repository, as every answer shows it: its own name and whether it is a file or a folder. */
export class NamedFolderEntry extends Schema.Class<NamedFolderEntry>(
    "repo-sandbox/http-api/groups/project/NamedFolderEntry",
)(
    Schema.Struct({
        name: Schema.NonEmptyString.annotate({
            description: "The entry's own name, without the folders above it.",
        }),
        type: Schema.Literals(["file", "folder"]).annotate({ description: "Whether the entry is a file or a folder." }),
    }).annotate({ description: "A file or a folder git tracks, directly inside the folder read." }),
) {}

/** What `GET .../folder` answers: one level of a repository's tree, in the order to show. */
export class NamedFolder extends Schema.Class<NamedFolder>("repo-sandbox/http-api/groups/project/NamedFolder")(
    Schema.Struct({
        entries: Schema.Array(NamedFolderEntry).annotate({
            description:
                "The files and folders directly inside the folder, none cut off, folders before files and each alphabetical by name ignoring case; empty when it holds none.",
        }),
    }).annotate({ description: "One level of a repository's tree on its default branch." }),
) {}

/** What `GET .../folder` answers with 503 when the code host listed the folder only in part: the code and nothing a person would read. */
export class FolderCutShortBody extends Schema.Class<FolderCutShortBody>(
    "repo-sandbox/http-api/groups/project/FolderCutShortBody",
)(
    Schema.Struct({
        code: Schema.Literal(FOLDER_CUT_SHORT).annotate({
            description:
                "Always `FOLDER_CUT_SHORT`: the code host listed the folder only in part, so none of it is answered rather than a shorter list.",
        }),
    }).annotate({ description: "The failure of a read of a folder the code host cut short, with its code." }),
) {}

/** What `GET .../folder` answers with 422 when the folder is no longer on the default branch while the repository is still reached: the code and nothing a person would read. */
export class FolderGoneBody extends Schema.Class<FolderGoneBody>("repo-sandbox/http-api/groups/project/FolderGoneBody")(
    Schema.Struct({
        code: Schema.Literal(FOLDER_GONE).annotate({
            description:
                "Always `FOLDER_GONE`: the repository is still reached but the folder is not on its default branch any more.",
        }),
    }).annotate({ description: "The failure of a read of a folder the default branch no longer has, with its code." }),
) {}
