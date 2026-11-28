import { CircleAlert, LoaderCircle } from "lucide-react";
import { useId, useRef, useState } from "react";
import type { ReactElement, RefObject } from "react";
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
} from "./alert-dialog";
import { Input } from "./input";

/** Why the last try failed, in the person's language: what went wrong and what the message says. */
type ConfirmationFailure = {
    readonly title: string;
    readonly message: string;
};

/**
 * The window that asks a person to confirm what cannot be undone: it says what will happen, asks for a name to be
 * typed exactly, and keeps the confirm control waiting until it matches. While the work is on its way both controls
 * wait and the window stays, and Escape does nothing; after a failure the reason shows above the controls and the
 * confirm control reads as a way to try again. Closing it returns focus to the control that opened it.
 * @param props the control that opens it, the words it shows, the name to type, whether the work is on its way, the
 * failure of the last try if any, and what confirming and opening or closing do
 * @returns the control that opens the window, and the window itself while it is open
 */
function ConfirmationWindow({
    trigger,
    title,
    description,
    name,
    typeLabel,
    confirmLabel,
    cancelLabel,
    retryLabel,
    busyLabel,
    busy = false,
    failure,
    open,
    defaultOpen,
    onOpenChange,
    onConfirm,
}: {
    readonly trigger: ReactElement;
    readonly title: string;
    readonly description: string;
    readonly name: string;
    readonly typeLabel: string;
    readonly confirmLabel: string;
    readonly cancelLabel: string;
    readonly retryLabel: string;
    readonly busyLabel: string;
    readonly busy?: boolean;
    readonly failure?: ConfirmationFailure | undefined;
    readonly open?: boolean;
    readonly defaultOpen?: boolean;
    readonly onOpenChange?: (open: boolean) => void;
    readonly onConfirm: () => void;
}) {
    const fieldRef = useRef<HTMLInputElement>(null);
    return (
        <AlertDialog
            open={open}
            defaultOpen={defaultOpen}
            onOpenChange={(next, details) => {
                if (!next && busy) {
                    details.cancel();
                    return;
                }
                onOpenChange?.(next);
            }}
        >
            <AlertDialogTrigger render={trigger} />
            <AlertDialogContent initialFocus={fieldRef}>
                <ConfirmationBody
                    fieldRef={fieldRef}
                    title={title}
                    description={description}
                    name={name}
                    typeLabel={typeLabel}
                    confirmLabel={confirmLabel}
                    cancelLabel={cancelLabel}
                    retryLabel={retryLabel}
                    busyLabel={busyLabel}
                    busy={busy}
                    failure={failure}
                    onConfirm={onConfirm}
                />
            </AlertDialogContent>
        </AlertDialog>
    );
}

/**
 * What the window holds while it is open, so what was typed starts empty each time it opens.
 * @param props the window's words and state, and the field to focus first
 * @returns the title, the description, the failure when there is one, the field and the two controls
 */
function ConfirmationBody({
    fieldRef,
    title,
    description,
    name,
    typeLabel,
    confirmLabel,
    cancelLabel,
    retryLabel,
    busyLabel,
    busy,
    failure,
    onConfirm,
}: {
    readonly fieldRef: RefObject<HTMLInputElement | null>;
    readonly title: string;
    readonly description: string;
    readonly name: string;
    readonly typeLabel: string;
    readonly confirmLabel: string;
    readonly cancelLabel: string;
    readonly retryLabel: string;
    readonly busyLabel: string;
    readonly busy: boolean;
    readonly failure: ConfirmationFailure | undefined;
    readonly onConfirm: () => void;
}) {
    const [typed, setTyped] = useState("");
    const fieldId = useId();
    const matches = typed === name;
    return (
        <form
            noValidate
            onSubmit={(event) => {
                event.preventDefault();
                if (matches && !busy) {
                    onConfirm();
                }
            }}
            className="grid gap-spacing-xxl"
        >
            <AlertDialogHeader>
                <AlertDialogTitle>{title}</AlertDialogTitle>
                <AlertDialogDescription>{description}</AlertDialogDescription>
            </AlertDialogHeader>
            {failure === undefined ? null : (
                <div role="alert" className="flex items-start gap-spacing-xs text-sm text-destructive">
                    <CircleAlert aria-hidden="true" className="mt-spacing-3xs size-4 shrink-0" />
                    <div>
                        <p className="font-semibold">{failure.title}</p>
                        <p>{failure.message}</p>
                    </div>
                </div>
            )}
            <div className="flex flex-col gap-spacing-xs">
                <label htmlFor={fieldId} className="text-sm font-medium">
                    {typeLabel}
                </label>
                <Input
                    ref={fieldRef}
                    id={fieldId}
                    autoComplete="off"
                    value={typed}
                    readOnly={busy}
                    onChange={(event) => {
                        setTyped(event.target.value);
                    }}
                />
            </div>
            <p role="status" className="sr-only">
                {busy ? busyLabel : ""}
            </p>
            <AlertDialogFooter>
                <AlertDialogCancel variant="ghost" size="lg" disabled={busy}>
                    {cancelLabel}
                </AlertDialogCancel>
                <AlertDialogAction
                    type="submit"
                    variant="destructive"
                    size="lg"
                    disabled={busy || !matches}
                    aria-busy={busy}
                >
                    {busy ? (
                        <>
                            <LoaderCircle
                                data-icon="inline-start"
                                aria-hidden="true"
                                className="animate-spin motion-reduce:animate-none"
                            />
                            {busyLabel}
                        </>
                    ) : failure === undefined ? (
                        confirmLabel
                    ) : (
                        retryLabel
                    )}
                </AlertDialogAction>
            </AlertDialogFooter>
        </form>
    );
}

export { ConfirmationWindow };
