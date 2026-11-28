import { ConfirmationWindow } from "@repo-sandbox/ui/components/confirmation-window";
import type { ReactElement } from "react";
import { errorMessage } from "../../lib/error-message";
import { m } from "../../lib/paraglide/messages.js";

/**
 * The confirmation of an organization's deletion, in the confirmation window of the design language, as a project's is:
 * it names the organization, says the deletion cannot be undone, and asks for the name to be typed exactly before Delete
 * organization, which waits until it matches. While the request is on its way both controls wait and the window stays;
 * after a failure the reason shows above the controls and Delete organization reads Try again, so pressing it asks
 * again. Escape and Cancel keep everything as it was, except while deleting. Closing returns focus to the control that
 * opened it.
 * @param props the control that opens it, the organization's name, whether the deletion is on its way, the failure of
 * the last try if any, and whether it is open with what opening, closing and confirming do
 * @returns the control that opens the window, and the window while it is open
 */
export function DeleteOrganizationDialog({
    trigger,
    name,
    deleting,
    failure,
    open,
    onOpenChange,
    onConfirm,
}: {
    readonly trigger: ReactElement;
    readonly name: string;
    readonly deleting: boolean;
    readonly failure: unknown;
    readonly open: boolean;
    readonly onOpenChange: (open: boolean) => void;
    readonly onConfirm: () => void;
}) {
    const failed = failure !== null && failure !== undefined;
    return (
        <ConfirmationWindow
            trigger={trigger}
            title={`${m.organization_delete_title()} ${name}`}
            description={m.organization_delete_warning()}
            name={name}
            typeLabel={m.organization_delete_type_label()}
            confirmLabel={m.organization_delete_confirm()}
            cancelLabel={m.organization_delete_cancel()}
            retryLabel={m.project_list_retry()}
            busyLabel={m.organization_delete_deleting()}
            busy={deleting}
            failure={
                failed ? { title: m.organization_delete_failed_title(), message: errorMessage(failure) } : undefined
            }
            open={open}
            onOpenChange={onOpenChange}
            onConfirm={onConfirm}
        />
    );
}
