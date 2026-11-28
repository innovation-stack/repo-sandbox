import { ConfirmationWindow } from "@repo-sandbox/ui/components/confirmation-window";
import type { ReactElement } from "react";
import { errorMessage } from "../../lib/error-message";
import { m } from "../../lib/paraglide/messages.js";

/**
 * The confirmation of a project's deletion, in the confirmation window of the design language: it names the project,
 * says the deletion cannot be undone, and asks for the name to be typed exactly before Delete project, which waits
 * until it matches. While the project is being deleted both controls wait and the window stays; after a failure the
 * reason shows above the controls and Delete project reads Try again. Escape cancels, except while deleting. Closing
 * returns focus to the control that opened it.
 * @param props the control that opens it, the project's name, whether the deletion is on its way, the failure of the
 * last try if any, and whether it is open with what opening, closing and confirming do
 * @returns the control that opens the window, and the window while it is open
 */
export function DeleteProjectDialog({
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
            title={`${m.project_delete_title()} ${name}`}
            description={m.project_delete_warning()}
            name={name}
            typeLabel={m.project_delete_type_label()}
            confirmLabel={m.project_delete_confirm()}
            cancelLabel={m.project_delete_cancel()}
            retryLabel={m.project_list_retry()}
            busyLabel={m.project_delete_deleting()}
            busy={deleting}
            failure={failed ? { title: m.project_delete_failed_title(), message: errorMessage(failure) } : undefined}
            open={open}
            onOpenChange={onOpenChange}
            onConfirm={onConfirm}
        />
    );
}
