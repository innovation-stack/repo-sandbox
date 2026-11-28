import { Schema } from "effect";
import { STORAGE_UNAVAILABLE } from "./error-codes";

/** What a call answers with 503: the code of the failure and nothing a person would read. */
export class StorageUnavailableBody extends Schema.Class<StorageUnavailableBody>(
    "repo-sandbox/http-api/groups/project/StorageUnavailableBody",
)(
    Schema.Struct({
        code: Schema.Literal(STORAGE_UNAVAILABLE).annotate({
            description: "Always `STORAGE_UNAVAILABLE`: the store could not be reached or refused the call.",
        }),
    }).annotate({ description: "The failure of a call the store could not answer, with its code." }),
) {}
