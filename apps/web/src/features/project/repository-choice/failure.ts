import {
    CODE_HOST_BUSY,
    CODE_HOST_GONE,
    CODE_HOST_REFUSED,
    REPOSITORY_NOT_REACHED,
} from "@repo-sandbox/http-api/error-codes";
import { errorMessage, hasCode } from "@/lib/error-message";
import { m } from "@/lib/paraglide/messages.js";

/**
 * What a person reads for a failed read of the repositories: what happened and whether trying again can help, each
 * kind in its own words so a person is never sent to check the wrong thing.
 * @param error what the failed read rejected with
 * @returns the title and the message of its kind; a failure of no kind the screen knows says so in general words
 */
export function failureOf(error: unknown): { readonly title: string; readonly message: string } {
    if (hasCode(error, CODE_HOST_GONE)) {
        return { title: m.repositories_gone_title(), message: m.repositories_gone_message() };
    }
    if (hasCode(error, CODE_HOST_REFUSED)) {
        return { title: m.repositories_refused_title(), message: m.repositories_refused_message() };
    }
    if (hasCode(error, CODE_HOST_BUSY)) {
        return { title: m.repositories_busy_title(), message: m.repositories_busy_message() };
    }
    return { title: m.repositories_error_title(), message: errorMessage(error) };
}

/**
 * What a person reads when saving their choice failed: a repository GitHub no longer reaches has its own words, which
 * say what to untick, and any other failure says what it is in the words of a failed read.
 * @param error what the save rejected with
 * @returns the title and the message
 */
export function saveFailureOf(error: unknown): { readonly title: string; readonly message: string } {
    return {
        title: m.repositories_save_failed_title(),
        message: hasCode(error, REPOSITORY_NOT_REACHED)
            ? m.repositories_save_refused_message()
            : failureOf(error).message,
    };
}
