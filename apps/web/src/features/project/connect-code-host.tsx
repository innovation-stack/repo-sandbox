import { CODE_HOST_BUSY, CODE_HOST_KEY_NOT_REMOVED, CODE_HOST_REFUSED } from "@repo-sandbox/http-api/error-codes";
import { Badge } from "@repo-sandbox/ui/components/badge";
import { Button, buttonVariants } from "@repo-sandbox/ui/components/button";
import { Detail, DetailList, DetailsSection } from "@repo-sandbox/ui/components/details";
import { NoDataState } from "@repo-sandbox/ui/components/no-data-state";
import { Dialog, DialogClose, DialogContent, DialogTitle, DialogTrigger } from "@repo-sandbox/ui/components/dialog";
import { ErrorState } from "@repo-sandbox/ui/components/error-state";
import { Field } from "@repo-sandbox/ui/components/field";
import { Label } from "@repo-sandbox/ui/components/label";
import { Skeleton } from "@repo-sandbox/ui/components/skeleton";
import { Textarea } from "@repo-sandbox/ui/components/textarea";
import { CircleAlert, CircleCheck, ExternalLink, LoaderCircle, Plus, RotateCw } from "lucide-react";
import { useForm } from "@tanstack/react-form";
import { useId, useState } from "react";
import { errorMessage, hasCode } from "@/lib/error-message";
import { m } from "@/lib/paraglide/messages.js";
import type { CodeHostAnswer } from "./answers-by-name";
import { DisconnectCodeHost, type Disconnection } from "./disconnect-code-host";
import { Rule, type Standing } from "./name-checklist";

/** GitHub's own documentation on creating a GitHub App: the only help the modal offers. */
const guideAddress =
    "https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/registering-a-github-app";

/** The two ids of a connection. */
type Ids = Pick<CodeHostAnswer, "appId" | "installationId">;

type IdName = keyof Ids;

/** What the person typed to connect: the two ids and the private key. */
export type Credentials = Ids & { readonly privateKey: string };

/**
 * The title of a failed attempt: what GitHub did, when the failure says it, and the general one otherwise.
 * @param failure what the attempt failed with
 * @returns the title
 */
const failureTitle = (failure: unknown) =>
    hasCode(failure, CODE_HOST_REFUSED)
        ? m.connect_refused_title()
        : hasCode(failure, CODE_HOST_BUSY)
          ? m.connect_busy_title()
          : hasCode(failure, CODE_HOST_KEY_NOT_REMOVED)
            ? m.connect_not_removed_title()
            : m.connect_failed_title();

/**
 * How an id stands as it is typed: unknown while empty, met when only digits.
 * @param value what the person typed
 * @returns the standing of the digits rule
 */
const digitsStanding = (value: string): Standing =>
    value.trim() === "" ? "unknown" : /^\d+$/.test(value.trim()) ? "met" : "broken";

/**
 * How the private key stands as it is typed: unknown while empty, met when it is a whole .pem file.
 * @param value what the person typed
 * @returns the standing of the key rule
 */
const keyStanding = (value: string): Standing => {
    const text = value.trim();
    return text === "" ? "unknown" : text.startsWith("-----BEGIN") && text.endsWith("-----") ? "met" : "broken";
};

/**
 * Why the attempt failed, as the create project form shows a failure: announced at once, above the buttons, with what is
 * true now.
 * @param props what the attempt failed with
 * @returns the notice
 */
function FailureNotice({ failure }: { readonly failure: unknown }) {
    return (
        <div role="alert" className="flex items-start gap-spacing-xs text-sm text-destructive">
            <CircleAlert aria-hidden="true" className="mt-spacing-3xs size-4 shrink-0" />
            <div>
                <p className="font-semibold">{failureTitle(failure)}</p>
                <p>{errorMessage(failure)}</p>
            </div>
        </div>
    );
}

/**
 * The one link of help, at the end of the title's line: GitHub's documentation on creating a GitHub App.
 * @returns the link, which opens in a new tab
 */
function GuideLink() {
    return (
        <a
            href={guideAddress}
            target="_blank"
            rel="noreferrer"
            aria-label={m.connect_guide_label()}
            className={buttonVariants({ variant: "link", size: "sm" })}
        >
            {m.connect_guide_link()}
            <ExternalLink data-icon="inline-end" aria-hidden="true" />
        </a>
    );
}

/**
 * The checklist of one field, as the create project form's checklist follows the name: its rule with an icon, and the
 * check once the rule is met.
 * @param props how the rule stands and its words
 * @returns the list of one rule
 */
function Rules({ standing, children }: { readonly standing: Standing; readonly children: string }) {
    return (
        <ul aria-label={m.connect_rules_label()} className="flex flex-col gap-spacing-3xs text-xs">
            <Rule standing={standing}>{children}</Rule>
        </ul>
    );
}

/**
 * An id: the field, its reason once the person has left it, and its rule as a checklist under it.
 * @param props the field's words and value, whether the person has left it, and what typing and leaving it do
 * @returns the field with its checklist
 */
function IdField({
    name,
    label,
    value,
    readOnly,
    left,
    onChange,
    onBlur,
}: {
    readonly name: IdName;
    readonly label: string;
    readonly value: string;
    readonly readOnly: boolean;
    readonly left: boolean;
    readonly onChange: (value: string) => void;
    readonly onBlur: () => void;
}) {
    const standing = digitsStanding(value);
    return (
        <div className="flex flex-col gap-spacing-md">
            <Field
                name={name}
                label={label}
                error={left && standing === "broken" ? m.connect_reason_digits() : undefined}
                autoComplete="off"
                inputMode="numeric"
                value={value}
                readOnly={readOnly}
                onChange={(event) => {
                    onChange(event.target.value);
                }}
                onBlur={onBlur}
            />
            <Rules standing={standing}>{m.connect_rule_digits()}</Rules>
        </div>
    );
}

/**
 * The private key box as a labelled multi-line field with its rule under it. Field takes only an input and a key has
 * lines, so this repeats Field's order (label above, the box, the reason, then the hint) and its read-only look.
 * @param props the value, whether it can be edited, whether the person has left it and what typing and leaving do
 * @returns the label, the box, the hint and the checklist
 */
function KeyField({
    value,
    readOnly,
    left,
    onChange,
    onBlur,
}: {
    readonly value: string;
    readonly readOnly: boolean;
    readonly left: boolean;
    readonly onChange: (value: string) => void;
    readonly onBlur: () => void;
}) {
    const id = useId();
    const standing = keyStanding(value);
    const reason = left && standing === "broken";
    return (
        <div className="flex flex-col gap-spacing-md">
            <div data-slot="field" className="flex w-full flex-col gap-spacing-xs [&_textarea:read-only]:bg-muted/50">
                <Label htmlFor={id}>{m.connect_private_key_label()}</Label>
                <Textarea
                    id={id}
                    name="privateKey"
                    rows={6}
                    className="field-sizing-fixed resize-none"
                    spellCheck={false}
                    autoComplete="off"
                    aria-invalid={reason ? true : undefined}
                    aria-describedby={`${id}-hint`}
                    value={value}
                    readOnly={readOnly}
                    onChange={(event) => {
                        onChange(event.target.value);
                    }}
                    onBlur={onBlur}
                />
                {reason ? (
                    <p role="alert" className="flex items-start gap-spacing-xs text-sm text-destructive">
                        <CircleAlert aria-hidden="true" className="mt-spacing-3xs size-4 shrink-0" />
                        {m.connect_reason_key()}
                    </p>
                ) : null}
                <p id={`${id}-hint`} data-slot="field-hint" className="text-xs font-medium text-muted-foreground">
                    {m.connect_private_key_hint()}
                </p>
            </div>
            <Rules standing={standing}>{m.connect_rule_key()}</Rules>
        </div>
    );
}

/**
 * The button that connects: its words, a spinner while GitHub is asked, and Try again after a failure, as the create
 * project form's button is.
 * @param props whether GitHub is being asked, whether the last try failed and whether every field passes
 * @returns the submit button; disabled until every field passes
 */
function ConnectButton({
    checking,
    failed,
    valid,
}: {
    readonly checking: boolean;
    readonly failed: boolean;
    readonly valid: boolean;
}) {
    return (
        <Button type="submit" size="lg" disabled={checking || !valid} aria-busy={checking}>
            {checking ? (
                <>
                    <LoaderCircle
                        data-icon="inline-start"
                        aria-hidden="true"
                        className="animate-spin motion-reduce:animate-none"
                    />
                    {m.connect_checking()}
                </>
            ) : failed ? (
                m.project_list_retry()
            ) : (
                m.connect_submit()
            )}
        </Button>
    );
}

/**
 * The connection once it is made: the code host with its status, the two ids, and where the private key is, never the key.
 * @param props the two ids
 * @returns the details
 */
function ConnectedDetails({ appId, installationId }: Ids) {
    return (
        <DetailList>
            <Detail label={m.connect_details_host()}>
                <div role="status" className="flex flex-wrap items-center gap-x-spacing-md gap-y-spacing-xs">
                    <span className="font-medium">{m.connect_host_github()}</span>
                    <Badge variant="default">
                        <CircleCheck data-icon="inline-start" aria-hidden="true" />
                        {m.connect_status_connected()}
                    </Badge>
                </div>
            </Detail>
            <Detail label={m.connect_app_id_label()}>
                <span className="font-medium">{appId}</span>
            </Detail>
            <Detail label={m.connect_installation_id_label()}>
                <span className="font-medium">{installationId}</span>
            </Detail>
            <Detail label={m.connect_private_key_label()}>{m.connect_key_kept()}</Detail>
        </DetailList>
    );
}

/**
 * The notice that stands in place of the whole step while the organization is being prepared; nothing can be submitted.
 * @returns the notice, in a status region
 */
function Waiting() {
    return (
        <div role="status" className="flex items-start gap-spacing-xs">
            <LoaderCircle
                aria-hidden="true"
                className="mt-spacing-3xs size-4 shrink-0 animate-spin motion-reduce:animate-none"
            />
            <div>
                <p className="font-semibold">{m.connect_waiting_title()}</p>
                <p className="text-muted-foreground">{m.connect_waiting_message()}</p>
            </div>
        </div>
    );
}

/** What the form is given. */
type FormProps = {
    readonly onConnect: (credentials: Credentials) => Promise<void>;
    readonly failure: unknown;
    readonly onFailed: (failure: unknown) => void;
    readonly onConnected: () => void;
};

/**
 * What a field must be for the form to be submitted: undefined when it is, a marker otherwise, so the form is valid
 * only once the two ids are digits and the key is a whole .pem file.
 * @param standing how the field's rule stands
 * @returns the validation result
 */
const problemOf = (standing: Standing) => (standing === "met" ? undefined : "invalid");

/**
 * The credentials in one form: the two ids, the key and one button that connects, disabled until every rule passes. The
 * key is emptied after every attempt: a refused credential leaves the ids and empties the key. Nothing is saved before
 * Connect is pressed.
 * @param props what happens on success and on failure
 * @returns the form
 */
function ConnectForm(props: FormProps) {
    const form = useForm({
        defaultValues: { appId: "", installationId: "", privateKey: "" },
        onSubmit: async ({ value, formApi }) => {
            try {
                await props.onConnect({
                    appId: value.appId.trim(),
                    installationId: value.installationId.trim(),
                    privateKey: value.privateKey.trim(),
                });
                formApi.setFieldValue("privateKey", "");
                props.onConnected();
            } catch (failure) {
                formApi.setFieldValue("privateKey", "");
                props.onFailed(failure);
            }
        },
    });
    const idField = (name: IdName, label: string) => (
        <form.Field
            name={name}
            validators={{
                onMount: ({ value }) => problemOf(digitsStanding(value)),
                onChange: ({ value }) => problemOf(digitsStanding(value)),
            }}
        >
            {(field) => (
                <form.Subscribe selector={(state) => state.isSubmitting}>
                    {(checking) => (
                        <IdField
                            name={name}
                            label={label}
                            value={field.state.value}
                            readOnly={checking}
                            left={field.state.meta.isBlurred}
                            onChange={field.handleChange}
                            onBlur={field.handleBlur}
                        />
                    )}
                </form.Subscribe>
            )}
        </form.Field>
    );
    return (
        <form
            noValidate
            onSubmit={(event) => {
                event.preventDefault();
                void form.handleSubmit();
            }}
            className="flex flex-col gap-spacing-4xl"
        >
            {idField("appId", m.connect_app_id_label())}
            {idField("installationId", m.connect_installation_id_label())}
            <form.Field
                name="privateKey"
                validators={{
                    onMount: ({ value }) => problemOf(keyStanding(value)),
                    onChange: ({ value }) => problemOf(keyStanding(value)),
                }}
            >
                {(field) => (
                    <form.Subscribe selector={(state) => state.isSubmitting}>
                        {(checking) => (
                            <KeyField
                                value={field.state.value}
                                readOnly={checking}
                                left={field.state.meta.isBlurred}
                                onChange={field.handleChange}
                                onBlur={field.handleBlur}
                            />
                        )}
                    </form.Subscribe>
                )}
            </form.Field>
            {props.failure === undefined ? null : <FailureNotice failure={props.failure} />}
            <form.Subscribe selector={(state) => ({ canSubmit: state.canSubmit, checking: state.isSubmitting })}>
                {({ canSubmit, checking }) => (
                    <div className="flex items-center gap-spacing-xs">
                        <ConnectButton checking={checking} failed={props.failure !== undefined} valid={canSubmit} />
                        <DialogClose render={<Button variant="ghost" size="lg" disabled={checking} />}>
                            {m.project_create_cancel()}
                        </DialogClose>
                    </div>
                )}
            </form.Subscribe>
        </form>
    );
}

/**
 * What shows while the code host connection loads: a skeleton shaped like its heading and the first-visit state.
 * @returns the placeholder, announced as a status
 */
export function CodeHostLoading() {
    return (
        <div role="status" className="flex flex-col gap-spacing-lg">
            <span className="sr-only">{m.connect_loading()}</span>
            <div aria-hidden="true" className="flex flex-col gap-spacing-lg">
                <div className="border-b pb-spacing-s">
                    <Skeleton className="h-6 w-32" />
                </div>
                <Skeleton className="h-5 w-3/4" />
                <Skeleton className="h-14 w-full" />
            </div>
        </div>
    );
}

/**
 * What shows when the code host connection cannot be read: what went wrong and the way to try again.
 * @param props what pressing Try again does
 * @returns the error state
 */
export function CodeHostUnreadable({ onRetry }: { readonly onRetry: () => void }) {
    return (
        <ErrorState title={m.connect_unreadable_title()} message={m.error_unknown()}>
            <Button size="lg" variant="outline" onClick={onRetry}>
                <RotateCw data-icon="inline-start" aria-hidden="true" />
                {m.project_list_retry()}
            </Button>
        </ErrorState>
    );
}

/**
 * The code host section as a first-visit page state and a modal that asks for all three credentials in one form: no
 * connection shows the no-data state with the control that opens the modal, a failure the person closed the modal on
 * shows the error state with Try again, which reopens it, a connection shows its details, and an organization still
 * being prepared shows the waiting notice in place of it all. A connection also offers Disconnect at the end of the
 * heading. The form is empty each time the modal opens.
 * @param props the connection as read, whether the organization is ready, and what connecting and disconnecting do
 * @returns the section
 * @user-journey connect-a-code-host
 */
export function CodeHostSection({
    connection,
    ready,
    onConnect,
    disconnection,
}: {
    readonly connection: CodeHostAnswer;
    readonly ready: boolean;
    readonly onConnect: (credentials: Credentials) => Promise<void>;
    readonly disconnection: Disconnection;
}) {
    const [open, setOpen] = useState(false);
    // The last failure, until the person tries again; the page shows it once the modal is closed.
    const [failure, setFailure] = useState<unknown>();
    const [attempt, setAttempt] = useState<unknown>();
    // The form is a new one each time the modal opens, so what was typed before it closed is gone.
    const [opening, setOpening] = useState(0);
    return (
        <Dialog
            open={open}
            onOpenChange={(next) => {
                if (next) {
                    setAttempt(undefined);
                    setOpening((count) => count + 1);
                }
                setOpen(next);
            }}
        >
            <DetailsSection
                title={m.connect_title()}
                action={connection.connected ? <DisconnectCodeHost {...disconnection} /> : undefined}
            >
                {connection.connected ? (
                    <ConnectedDetails appId={connection.appId} installationId={connection.installationId} />
                ) : !ready ? (
                    <Waiting />
                ) : failure === undefined ? (
                    <NoDataState compact title={m.connect_empty_title()} message={m.connect_empty_message()}>
                        <DialogTrigger render={<Button size="lg" />}>
                            <Plus data-icon="inline-start" aria-hidden="true" />
                            {m.connect_submit()}
                        </DialogTrigger>
                    </NoDataState>
                ) : (
                    <ErrorState compact title={m.connect_failed_title()} message={errorMessage(failure)}>
                        <DialogTrigger render={<Button size="lg" variant="outline" />}>
                            <RotateCw data-icon="inline-start" aria-hidden="true" />
                            {m.project_list_retry()}
                        </DialogTrigger>
                    </ErrorState>
                )}
            </DetailsSection>
            <DialogContent showCloseButton={false} className="sm:max-w-md">
                <div className="flex items-center justify-between gap-spacing-md">
                    <DialogTitle>{m.connect_submit()}</DialogTitle>
                    <GuideLink />
                </div>
                <ConnectForm
                    key={opening}
                    onConnect={onConnect}
                    failure={attempt}
                    onFailed={(reason) => {
                        setFailure(reason);
                        setAttempt(reason);
                    }}
                    onConnected={() => {
                        setFailure(undefined);
                        setOpen(false);
                    }}
                />
            </DialogContent>
        </Dialog>
    );
}
