import { Button } from "@repo-sandbox/ui/components/button";
import { DetailsSection } from "@repo-sandbox/ui/components/details";
import { RotateCw } from "lucide-react";
import { errorMessage } from "../../lib/error-message";
import { m } from "../../lib/paraglide/messages.js";

/**
 * What a project's page shows in place of everything it lets a person change, once its deletion has started: the
 * words of its status and what is happening. While deleting nothing can be changed and nothing is offered; once the
 * deletion failed the one thing offered is Retry, which waits while it asks and shows why it could not start.
 * @param props the status, whether Retry is being asked, the failure of the last Retry if any, and what Retry does
 * @returns the section
 * @user-journey delete-a-project
 */
export function DeletionSection({
    status,
    retrying,
    failure,
    onRetry,
}: {
    readonly status: "deleting" | "deletion failed";
    readonly retrying: boolean;
    readonly failure: unknown;
    readonly onRetry: () => void;
}) {
    const failed = status === "deletion failed";
    return (
        <DetailsSection title={failed ? m.project_status_deletion_failed() : m.project_status_deleting()}>
            <div className="flex flex-col gap-spacing-lg sm:flex-row sm:items-center sm:justify-between">
                <p className="max-w-prose text-sm text-muted-foreground">
                    {failed ? m.project_deletion_failed_message() : m.project_deletion_progress()}
                </p>
                {failed ? (
                    <Button size="lg" variant="outline" disabled={retrying} className="shrink-0" onClick={onRetry}>
                        <RotateCw data-icon="inline-start" aria-hidden="true" />
                        {retrying ? m.project_deletion_retrying() : m.project_deletion_retry()}
                    </Button>
                ) : null}
            </div>
            {failure === null || failure === undefined ? null : (
                <p role="alert" className="text-sm text-destructive">
                    {m.project_deletion_retry_failed_title()}: {errorMessage(failure)}
                </p>
            )}
        </DetailsSection>
    );
}
