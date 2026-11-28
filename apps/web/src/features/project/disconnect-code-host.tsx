import { CODE_HOST_KEY_NOT_REMOVED } from "@repo-sandbox/http-api/error-codes";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
    AlertDialogTrigger,
} from "@repo-sandbox/ui/components/alert-dialog";
import { Button } from "@repo-sandbox/ui/components/button";
import { CircleAlert, LoaderCircle, Unplug } from "lucide-react";
import { hasCode } from "@/lib/error-message";
import { m } from "@/lib/paraglide/messages.js";

/** What the disconnect control reads and does: whether its window is open, whether the disconnect is on its way, and why the last try failed. */
export type Disconnection = {
    readonly open: boolean;
    readonly disconnecting: boolean;
    /** What the last try failed with; nothing when it did not fail. */
    readonly failure: unknown;
    readonly onOpenChange: (open: boolean) => void;
    readonly onConfirm: () => void;
};

/**
 * What disconnecting does, told where the person acts: what goes, what stays, and that deleting the project removes
 * everything.
 * @returns the two lists and the closing sentence
 */
function Consequences() {
    return (
        <div className="flex flex-col gap-spacing-lg text-sm">
            <section aria-label={m.project_disconnect_goes_title()} className="flex flex-col gap-spacing-xs">
                <h3 className="font-medium">{m.project_disconnect_goes_title()}</h3>
                <ul className="flex list-disc flex-col gap-spacing-3xs ps-spacing-xl text-muted-foreground">
                    <li>{m.project_disconnect_goes_read()}</li>
                    <li>{m.project_disconnect_goes_key()}</li>
                </ul>
            </section>
            <section aria-label={m.project_disconnect_stays_title()} className="flex flex-col gap-spacing-xs">
                <h3 className="font-medium">{m.project_disconnect_stays_title()}</h3>
                <ul className="flex list-disc flex-col gap-spacing-3xs ps-spacing-xl text-muted-foreground">
                    <li>{m.project_disconnect_stays_held()}</li>
                    <li>{m.project_disconnect_stays_ids()}</li>
                    <li>{m.project_disconnect_stays_github()}</li>
                </ul>
            </section>
            <p className="text-muted-foreground">{m.project_disconnect_deleting()}</p>
        </div>
    );
}

/**
 * Why the last try failed and what is true now, announced at once: a key that could not be deleted changed nothing; any
 * other failure may have come after the key was deleted, so the connection may still read as connected without its key.
 * @param props what the last try failed with
 * @returns the notice
 */
function FailureNotice({ failure }: { readonly failure: unknown }) {
    const unchanged = hasCode(failure, CODE_HOST_KEY_NOT_REMOVED);
    return (
        <div role="alert" className="flex items-start gap-spacing-xs text-sm text-destructive">
            <CircleAlert aria-hidden="true" className="mt-spacing-3xs size-4 shrink-0" />
            <div>
                <p className="font-semibold">
                    {unchanged ? m.project_disconnect_failed_title() : m.project_disconnect_unfinished_title()}
                </p>
                <p>{unchanged ? m.project_disconnect_failed_message() : m.project_disconnect_unfinished_message()}</p>
            </div>
        </div>
    );
}

/**
 * The turning icon and the word of the confirming control while the disconnect is on its way.
 * @returns the icon and the word
 */
function Busy() {
    return (
        <>
            <LoaderCircle
                data-icon="inline-start"
                aria-hidden="true"
                className="animate-spin motion-reduce:animate-none"
            />
            {m.project_disconnect_busy()}
        </>
    );
}

/**
 * Disconnect, for the end of the code host section's heading, and the window it opens: what goes and what stays, with
 * Cancel and Disconnect. The window stays while the disconnect is on its way, and after a failure it says whether
 * anything changed and Disconnect reads Try again. Escape and Cancel close it, except while disconnecting; closing returns focus
 * to the control that opened it.
 * @param props whether the window is open, whether the disconnect is on its way, the failure of the last try if any,
 * and what opening, closing and confirming do
 * @returns the control and the window while it is open
 * @user-journey disconnect-the-code-host
 */
export function DisconnectCodeHost({ open, disconnecting, failure, onOpenChange, onConfirm }: Disconnection) {
    const failed = failure !== null && failure !== undefined;
    return (
        <AlertDialog
            open={open}
            onOpenChange={(next, details) => {
                if (!next && disconnecting) {
                    details.cancel();
                } else {
                    onOpenChange(next);
                }
            }}
        >
            <AlertDialogTrigger render={<Button variant="outline" size="lg" />}>
                <Unplug data-icon="inline-start" aria-hidden="true" />
                {m.project_disconnect_action()}
            </AlertDialogTrigger>
            <AlertDialogContent className="sm:max-w-md">
                <form
                    noValidate
                    onSubmit={(event) => {
                        event.preventDefault();
                        if (!disconnecting) {
                            onConfirm();
                        }
                    }}
                    className="grid gap-spacing-xxl"
                >
                    <AlertDialogHeader>
                        <AlertDialogTitle>{m.project_disconnect_title()}</AlertDialogTitle>
                        <AlertDialogDescription>{m.project_disconnect_summary()}</AlertDialogDescription>
                    </AlertDialogHeader>
                    <Consequences />
                    {failed ? <FailureNotice failure={failure} /> : null}
                    <p role="status" className="sr-only">
                        {disconnecting ? m.project_disconnect_busy() : ""}
                    </p>
                    <AlertDialogFooter>
                        <AlertDialogCancel variant="ghost" size="lg" disabled={disconnecting}>
                            {m.project_disconnect_cancel()}
                        </AlertDialogCancel>
                        <AlertDialogAction
                            type="submit"
                            variant="destructive"
                            size="lg"
                            disabled={disconnecting}
                            aria-busy={disconnecting}
                        >
                            {disconnecting ? (
                                <Busy />
                            ) : failed ? (
                                m.project_disconnect_retry()
                            ) : (
                                m.project_disconnect_confirm()
                            )}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </form>
            </AlertDialogContent>
        </AlertDialog>
    );
}
