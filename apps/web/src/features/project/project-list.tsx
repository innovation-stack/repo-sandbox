import { Button } from "@repo-sandbox/ui/components/button";
import { DetailsSection } from "@repo-sandbox/ui/components/details";
import { ErrorState } from "@repo-sandbox/ui/components/error-state";
import { Item, ItemActions, ItemContent } from "@repo-sandbox/ui/components/item";
import { NoDataState } from "@repo-sandbox/ui/components/no-data-state";
import { Skeleton } from "@repo-sandbox/ui/components/skeleton";
import { RotateCw } from "lucide-react";
import type { ReactNode } from "react";
import { errorMessage } from "../../lib/error-message";
import { m } from "../../lib/paraglide/messages.js";
import { AddressNotFound } from "./address-not-found";
import { isOrganizationNotFound } from "./answers-by-name";

/** Rows shaped like the content while the projects load. */
const loadingRows = ["first", "second", "third", "fourth"] as const;

/**
 * What shows while the projects load: rows shaped like the content.
 * @returns the placeholder, announced as a status
 */
export function ProjectsLoading() {
    return (
        <div role="status" className="flex flex-col gap-spacing-md">
            <span className="sr-only">{m.project_list_loading()}</span>
            {loadingRows.map((row) => (
                <Item key={row} size="xs" variant="outline" aria-hidden="true">
                    <ItemContent>
                        <Skeleton className="h-5 w-32" />
                    </ItemContent>
                    <ItemActions>
                        <Skeleton shape="pill" className="size-4" />
                    </ItemActions>
                </Item>
            ))}
        </div>
    );
}

/**
 * What shows when the organization has no project, in the Projects section: the invitation to create a first one in one row, as the code host section shows its own, whose
 * button opens the form over the list, or, where the organization offers no way to create one, the plain note.
 * @param props the control to create a project, if any
 * @returns the no-data state
 * @user-journey open-the-application
 */
export function NoProjects({ create }: { readonly create: ReactNode }) {
    return (
        <DetailsSection title={m.projects_name()}>
            {create === undefined ? (
                <NoDataState
                    compact
                    title={m.project_list_empty_title()}
                    message={m.organization_no_projects_message()}
                />
            ) : (
                <NoDataState compact title={m.project_list_empty_title()} message={m.project_list_empty_message()}>
                    {create}
                </NoDataState>
            )}
        </DetailsSection>
    );
}

/**
 * What shows when the organization's projects cannot be read: the address does not exist, with the way back to the
 * application's start, or any other failure with the way to try again.
 * @param props the failure, as the router gave it, and what pressing Try again does
 * @returns the not found page, or the error state with its way to try again
 */
export function ProjectsError({ error, onRetry }: { readonly error: unknown; readonly onRetry: () => void }) {
    return isOrganizationNotFound(error) ? (
        <AddressNotFound />
    ) : (
        <ErrorState title={m.project_list_error_title()} message={errorMessage(error)}>
            <Button size="lg" variant="outline" onClick={onRetry}>
                <RotateCw data-icon="inline-start" aria-hidden="true" />
                {m.project_list_retry()}
            </Button>
        </ErrorState>
    );
}
