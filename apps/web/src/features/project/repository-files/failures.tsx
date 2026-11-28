import {
    CODE_HOST_BUSY,
    CODE_HOST_GONE,
    CODE_HOST_REFUSED,
    FOLDER_CUT_SHORT,
    FOLDER_GONE,
} from "@repo-sandbox/http-api/error-codes";
import { Button } from "@repo-sandbox/ui/components/button";
import { ErrorState } from "@repo-sandbox/ui/components/error-state";
import { Skeleton } from "@repo-sandbox/ui/components/skeleton";
import { RotateCw } from "lucide-react";
import { errorMessage, hasCode } from "@/lib/error-message";
import { m } from "@/lib/paraglide/messages.js";

/**
 * What a person reads for a level that could not be read: what happened and whether trying again can help, each kind in
 * its own words so a person is never sent to check the wrong thing.
 * @param error what the failed read rejected with
 * @returns the title and the message of its kind; a failure of no kind the screen knows says so in general words
 */
function failureOf(error: unknown): { readonly title: string; readonly message: string } {
    if (hasCode(error, CODE_HOST_GONE)) {
        return { title: m.repository_files_gone_title(), message: m.repository_files_gone_message() };
    }
    if (hasCode(error, FOLDER_GONE)) {
        return { title: m.repository_files_folder_gone_title(), message: m.repository_files_folder_gone_message() };
    }
    if (hasCode(error, FOLDER_CUT_SHORT)) {
        return { title: m.repository_files_cut_short_title(), message: m.repository_files_cut_short_message() };
    }
    if (hasCode(error, CODE_HOST_REFUSED)) {
        return { title: m.repositories_refused_title(), message: m.repositories_refused_message() };
    }
    if (hasCode(error, CODE_HOST_BUSY)) {
        return { title: m.repositories_busy_title(), message: m.repositories_busy_message() };
    }
    return { title: m.repository_files_error_title(), message: errorMessage(error) };
}

const loadingRows = ["first", "second", "third", "fourth", "fifth", "sixth"] as const;

/**
 * The shape of a first level while it loads: rows with a name and, for some, an icon, announced as a status.
 * @returns the placeholder
 */
export function FirstLevelLoading() {
    return (
        <div role="status" className="flex flex-col gap-spacing-md">
            <span className="sr-only">{m.repository_files_loading_first()}</span>
            {loadingRows.map((row, index) => (
                <div key={row} aria-hidden="true" className="flex items-center gap-spacing-md">
                    <Skeleton className="size-4" />
                    <Skeleton className={index % 2 === 0 ? "h-5 w-40" : "h-5 w-56"} />
                </div>
            ))}
        </div>
    );
}

/**
 * A level that could not be read, in its own words, with the control that reads it again.
 * @param props what the read failed with, whether it is one level among others and what Try again does
 * @returns the error state
 */
export function LevelFailure({
    error,
    compact,
    onRetry,
}: {
    readonly error: unknown;
    readonly compact: boolean;
    readonly onRetry: () => void;
}) {
    const failure = failureOf(error);
    return (
        <ErrorState compact={compact} title={failure.title} message={failure.message}>
            <Button size="lg" variant="outline" tabIndex={compact ? -1 : 0} onClick={onRetry}>
                <RotateCw data-icon="inline-start" aria-hidden="true" />
                {m.project_list_retry()}
            </Button>
        </ErrorState>
    );
}
